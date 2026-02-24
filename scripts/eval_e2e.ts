import { generateText } from 'ai';
import { openai } from '@ai-sdk/openai';
import { findRelevantContent } from '../lib/ai/embedding'; // A saját retrieval logikád
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

// 10 Komplex User Journey (Persona + Goal)
const SCENARIOS = [
  { persona: "Beginner Cook", goal: "Make simple pancakes" },
  { persona: "Vegan Athlete", goal: "Find high protein plant meal" },
  { persona: "Busy Mom", goal: "Quick dinner under 30 mins" },
  { persona: "Italian Chef", goal: "Critique the pizza dough recipe" },
  { persona: "Budget Student", goal: "Cheap meal with pasta" },
  { persona: "Gluten Free User", goal: "Find GF substitute for soy sauce" },
  { persona: "Spicy Food Lover", goal: "Find the hottest salsa" },
  { persona: "Dessert Fan", goal: "Something sweet with fruit" },
  { persona: "Meal Prepper", goal: "Dish that freezes well" },
  { persona: "Tech Geek", goal: "Ask about cooking temperatures precision" }
];

async function runAppEval() {
  console.log("🚀 3.3 E2E APPLICATION EVALUATION (User Satisfaction & Latency)");
  console.log("--------------------------------------------------");

  let totalLatency = 0;
  let totalSatisfaction = 0;

  for (const scenario of SCENARIOS) {
    console.log(`\n👤 Persona: ${scenario.persona} | Goal: ${scenario.goal}`);

    const startTime = Date.now();
    let conversationHistory = [];

    // 1. A User Sim felteszi a kérdést
    const { text: userQuestion } = await generateText({
        model: openai('gpt-4o'),
        prompt: `Act as a ${scenario.persona}. Ask a question to achieve: ${scenario.goal}. Keep it short.`
    });
    console.log(`   User: "${userQuestion}"`);

    // 2. A Rendszer Válaszol (Retrieval + Generation)
    const chunks = await findRelevantContent(userQuestion);
    const context = chunks.map((c: any) => typeof c === 'string' ? c : c.content).join("\n");

    const { text: systemAnswer } = await generateText({
        model: openai('gpt-4o'), // A Chatbot modellje
        system: "You are a helpful Recipe Assistant. Use the context.",
        prompt: `Context: ${context}\n\nUser: ${userQuestion}`
    });
    // console.log(`   Bot: "${systemAnswer.substring(0, 50)}..."`);

    // 3. Mérés
    const latency = Date.now() - startTime;
    totalLatency += latency;

    // 4. User Satisfaction (A User Sim értékeli a választ)
    const { text: ratingStr } = await generateText({
        model: openai('gpt-4o'),
        prompt: `You are ${scenario.persona}. You asked: "${userQuestion}". The bot answered: "${systemAnswer}".
        Rate your satisfaction (1-5) based on whether it solved your goal.
        Output ONLY the number.`
    });
    const rating = parseInt(ratingStr) || 3;
    totalSatisfaction += rating;

    console.log(`   ⏱️ Latency: ${latency}ms | ⭐ Satisfaction: ${rating}/5`);
  }

  const count = SCENARIOS.length;
  console.log("\n--------------------------------------------------");
  console.log(`📊 APPLICATION KPI SUMMARY`);
  console.log(`⏱️  Avg Latency: ${(totalLatency / count).toFixed(0)}ms`);
  console.log(`😍 Avg User Satisfaction: ${(totalSatisfaction / count).toFixed(1)} / 5.0`);
  console.log("--------------------------------------------------");
}

runAppEval().catch(console.error);