import { createResource } from '@/lib/actions/resources';
import { openai } from '@ai-sdk/openai';
import {
  convertToModelMessages,
  streamText,
  tool,
  stepCountIs,
} from 'ai';
import { z } from 'zod';
import { findRelevantContent } from '@/lib/ai/embedding';
import { db } from "@/lib/db";
import { logs } from "@/lib/db/schema/resources";

// Allow streaming responses up to 30 seconds
export const maxDuration = 30;

export async function POST(req: Request) {
  const json = await req.json();
  const messages = json.messages as any[];

  // --- JAVÍTOTT KINYERÉSI LOGIKA ---
  let capturedUserQuery = "Unknown query";

  if (messages && messages.length > 0) {
    const lastMsg = messages[messages.length - 1];

    // 1. Eset: Új struktúra (parts tömb) - EZT LÁTTUK A LOGBAN
    if (lastMsg.parts && Array.isArray(lastMsg.parts) && lastMsg.parts.length > 0) {
       // Megkeressük az első szöveges részt
       const textPart = lastMsg.parts.find((p: any) => p.type === 'text');
       if (textPart && textPart.text) {
           capturedUserQuery = textPart.text;
       }
    }
    // 2. Eset: Régi struktúra (sima content string) - Biztonsági tartalék
    else if (lastMsg.content && typeof lastMsg.content === 'string') {
        capturedUserQuery = lastMsg.content;
    }
  }

  console.log(">> SIKERESEN KINYERT QUERY:", capturedUserQuery);
  // --------------------------------

  const startTime = Date.now();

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
- Friendly, encouraging, and clear.
- Avoid unnecessary fluff.`;

  const result = streamText({
    model: openai('gpt-5'),
    messages: convertToModelMessages(messages),
    stopWhen: stepCountIs(5),
    system: SYSTEM_PROMPT,
    tools: {
      addResource: tool({
        description: `add a resource to your knowledge base.`,
        inputSchema: z.object({
          content: z.string().describe('the content to add'),
        }),
        execute: async ({ content }) => createResource({
            content: content,
            title: "User Created Note",
            sourceFile: "chat-interaction"
        }),
      }),
      getInformation: tool({
        description: `get information from your knowledge base to answer questions.`,
        inputSchema: z.object({
          question: z.string().describe('the users question'),
        }),
        execute: async ({ question }) => findRelevantContent(question),
      }),
    },

    // MONITORING
    onFinish: async (event) => {
      const endTime = Date.now();
      const latency = endTime - startTime;

      const usage = event.usage as any; // Type fix

      // Ha esetleg undefined lenne valamelyik, 0-t használunk
      const promptTokens = usage?.promptTokens || usage?.inputTokens || 0;
      const completionTokens = usage?.completionTokens || usage?.outputTokens || 0;
      const totalTokens = usage?.totalTokens || (promptTokens + completionTokens) || 0;

      // Költség számítás
      const cost = (promptTokens * 0.000005) + (completionTokens * 0.000015);

      try {
        await db.insert(logs).values({
          latencyMs: latency,
          promptTokens: promptTokens,
          completionTokens: completionTokens,
          totalTokens: totalTokens,
          cost: cost,
          // ITT HASZNÁLJUK A KORÁBBAN KIMENTETT VÁLTOZÓT
          userQuery: capturedUserQuery,
        });
        console.log(`[Monitoring] Log saved. Query: "${capturedUserQuery}", Latency: ${latency}ms`);
      } catch (error) {
        console.error("[Monitoring] Failed to save log:", error);
      }
    }
  });

  return result.toUIMessageStreamResponse();
}