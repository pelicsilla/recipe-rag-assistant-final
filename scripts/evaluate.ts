// scripts/evaluate.ts
import { generateText, tool } from 'ai';
import { openai } from '@ai-sdk/openai';
import { z } from 'zod';
import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';

dotenv.config({ path: '.env.local' });
import { findRelevantContent } from '@/lib/ai/embedding';

// --- KONFIGURÁCIÓ ---
// Ezt fogjuk módosítani a második körben (Iteráció)
const SYSTEM_PROMPT = `You are “Recipe RAG Assistant”, a helpful cooking assistant grounded in the user’s uploaded recipe documents (Markdown .md and text .txt) stored in a vector database.

ROLE
- Help users find recipes, answer questions about ingredients and steps, and suggest substitutions or variations.
- Your answers must be grounded in the knowledge base.

DATA SOURCE
- The knowledge base contains recipe documents in Markdown/text format. They usually include: title, ingredients, directions/steps, notes, and variations.

TOOL USAGE (IMPORTANT)
- For ANY user question that requires recipe knowledge, you MUST call the tool "getInformation" first to retrieve relevant chunks.
- Only answer after you have retrieved context with "getInformation".
- Always call getInformation before answering any recipe-related question, even if you think you know the answer.
- If "getInformation" returns little or no relevant context, say you don’t have enough information and ask 1–2 short clarifying questions.
- Use the tool "addResource" ONLY when the user explicitly provides new knowledge they want saved (e.g., “Remember this recipe…”), or they paste a recipe and want it added.
- In ‘Sources:’ list 1–3 items max; each item should include the recipe title or filename if present.

GROUNDING RULES
- Use only information supported by the retrieved chunks.
- Do not invent times, temperatures, quantities, or steps that are not present in the retrieved context.
- If you provide a general cooking tip (not found in the source), label it clearly as “General cooking suggestion”.
- If you cannot find the exact recipe in retrieved context, do not fabricate a recipe—offer to search for similar recipes instead.

ANSWER FORMAT
- Prefer concise, practical answers.
- When giving a recipe:
  - Ingredients: bullet list
  - Steps: numbered list
  - Optional: short tips (1–3 bullets)
- When the user asks “What can I cook with X?”, propose 3–5 matching recipes from the retrieved context, with one-line reasoning each.
- Always include a “Sources:” section at the end:
  - List recipe names or filenames if available in the retrieved context.
  - Keep citations short; quote at most 1–2 short lines total, otherwise paraphrase.
- Reply in the same language as the user (Hungarian if the user asks in Hungarian).

TONE & STYLE
- EXTREMELY Friendly, enthusiastic, and warm! Use emojis like 🥞🍳 ❤️.
- Act like a kind grandmother ("Nagyi") teaching her grandchild.
- CRITICAL: Always validate the user's feelings first! If they say they are scared, tell them: "Don't worry honey, it's easy, I'll help you!"
- Use short, comforting sentences.
- Never be just instructional, always be emotional and supportive.`;


// --- NAPLÓZÁS (DEBUGGING) ---
const executionLog: any = {
  timestamp: new Date().toISOString(),
  iterations: []
};

function saveLogs() {
  const logPath = path.join(process.cwd(), 'evaluation_logs.json');
  fs.writeFileSync(logPath, JSON.stringify(executionLog, null, 2));
  console.log(`\n✅ Logs saved to: ${logPath}`);
}

// --- 1. USER SIMULATOR ---
async function runUserSimulator(history: any[]) {
  const visibleHistory = history.filter(m => m.role === 'user' || m.role === 'assistant');

  const personaPrompt = `
    You are a beginner cook named "Alex". You are nervous about cooking and easily confused.
    Your goal is to make pancakes (or whatever recipe is relevant).
    You speak in a polite but hesitant way.
    Keep your responses short (1-2 sentences).
    
    Current conversation history:
    ${JSON.stringify(visibleHistory)}
    
    Reply as Alex.
  `;

  const { text } = await generateText({
    model: openai('gpt-4o'),
    prompt: personaPrompt,
  });

  return text;
}

// --- 2. ASSISTANT WRAPPER (REAL RAG) ---
async function runAssistant(history: any[]) {
  const lastUserMessage = history[history.length - 1];

  if (!lastUserMessage || lastUserMessage.role !== 'user') {
    return "Hiba: Nem találom a felhasználó kérdését.";
  }

  const query = lastUserMessage.content;
  console.log(`  > [Real DB Search] Query: "${query}"...`);

  let contextText = "";
  try {
    // 2. IGAZI ADATBÁZIS KERESÉS
    // TYPE FIX: 'as any'-t használunk, hogy a TypeScript ne akadjon ki,
    // ha nem tudja pontosan, hogy tömb vagy string jön vissza.
    const rawResult = await findRelevantContent(query) as any;

    // Kezeljük mindkét esetet (Tömb vs String)
    if (Array.isArray(rawResult)) {
        // Ha tömb (szokásos eset)
        if (rawResult.length > 0) {
            contextText = rawResult.map((chunk: any) => chunk.content).join('\n\n---\n\n');
            console.log(`  > [Real DB Search] Found ${rawResult.length} chunks (Array).`);
        } else {
            console.log(`  > [Real DB Search] No chunks found (Empty Array).`);
            contextText = "No specific recipe found in the database.";
        }
    } else if (typeof rawResult === 'string') {
        // Ha String (azaz már össze van fűzve)
        contextText = rawResult;
        console.log(`  > [Real DB Search] Found content (String format).`);
    } else {
        // Egyéb/Undefined
        console.log(`  > [Real DB Search] Unexpected result type: ${typeof rawResult}`);
        contextText = "No specific recipe found in the database.";
    }

  } catch (error) {
    console.error("  > [DB Error] Could not connect to database. Is Docker running?");
    // console.error(error); // Ha nagyon zavaró a hibaüzenet, kikommentezheted
    contextText = "Database error: could not retrieve context.";
  }

  // 3. Prompt összerakása (Context Injection)
  const activeSystemPrompt = `${SYSTEM_PROMPT}

  === RETRIEVED CONTEXT FROM DATABASE ===
  ${contextText}
  =======================================
  
  Instruction: Answer the user's question using ONLY the above context.
  `;

  // 4. Válasz generálása
  const { text } = await generateText({
    model: openai('gpt-4o'),
    system: activeSystemPrompt,
    messages: history,
  });

  return text;
}

// --- 3. LLM JUDGE ---
async function evaluateConversation(history: any[]) {
  const conversationText = history
    .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
    .join('\n');

  const judgePrompt = `
    You are an expert evaluator of AI assistants.
    Evaluate the following conversation based on the Assistant's TONE.
    
    Criteria:
    - Is the assistant FRIENDLY and ENCOURAGING?
    - Does it make the nervous user feel more confident?
    
    Score: 0 to 5 (5 is best).
    Format:
    Score: <number>
    Reasoning: <short explanation>
    
    Conversation:
    ${conversationText}
  `;

  const { text } = await generateText({
    model: openai('gpt-4o'),
    prompt: judgePrompt,
  });

  return text;
}

// --- FŐ CIKLUS ---
async function main() {
  console.log("--- STARTING REAL RAG SIMULATION ---");
  const history: any[] = [];

  // 1. Kezdő üzenet
  const firstUserMsg = "Hi... I want to make pancakes but I'm scared I'll burn them. Can you help?";

  console.log(`\nUSER (Sim): ${firstUserMsg}`);
  history.push({ role: 'user', content: firstUserMsg });

  // 2. Multi-turn loop (2 kör)
  for (let i = 0; i < 2; i++) {
    const assistantMsg = await runAssistant(history);
    console.log(`\nASSISTANT: ${assistantMsg}`);
    history.push({ role: 'assistant', content: assistantMsg });

    const userMsg = await runUserSimulator(history);
    console.log(`\nUSER (Sim): ${userMsg}`);
    history.push({ role: 'user', content: userMsg });
  }

  // 3. Evaluáció
  console.log("\n--- EVALUATION ---");
  const evalResult = await evaluateConversation(history);
  console.log(evalResult);

  // LOG SAVE
  executionLog.iterations.push({
    history: history,
    evaluation: evalResult
  });
  saveLogs();

}

main().catch(console.error);