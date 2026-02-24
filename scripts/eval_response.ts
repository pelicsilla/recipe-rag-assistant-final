import { generateText } from 'ai';
import { openai } from '@ai-sdk/openai';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

// 15 Teszteset (Kérdés + Kontextus)
// A valóságban ezt a RAG-ból kellene kinyerni, de a prompt teszteléshez
// szimulálhatjuk a "Retrieval" részt fix kontextussal, hogy csak az LLM-et mérjük.
const TEST_CASES = [
  { q: "How much flour for pancakes?", ctx: "Recipe: Pancakes. 2 cups flour.", hall: false },
  { q: "Can I use almond milk?", ctx: "Recipe: Pancakes. Notes: You can substitute dairy milk with almond milk.", hall: false },
  { q: "Oven temp for Pizza?", ctx: "Recipe: Pizza. Bake at 450F.", hall: false },
  { q: "How to make cement?", ctx: "Recipe: Pancakes.", hall: true }, // Hallucináció teszt
  { q: "Is Pho vegetarian?", ctx: "Recipe: Vegetarian Pho. Uses vegetable broth.", hall: false },
  { q: "Who won the World Cup?", ctx: "Recipe: Tacos.", hall: true }, // Irreleváns
  { q: "Pad Thai peanuts?", ctx: "Recipe: Pad Thai. Garnish with crushed peanuts.", hall: false },
  { q: "Mac and Cheese cheese type?", ctx: "Recipe: Mac & Cheese. Use Cheddar and Gruyere.", hall: false },
  { q: "Salsa ingredients?", ctx: "Recipe: Salsa. Tomatoes, onions, cilantro.", hall: false },
  { q: "Pita bread rising time?", ctx: "Recipe: Pita. Let rise for 1 hour.", hall: false },
  { q: "Teriyaki sauce base?", ctx: "Recipe: Teriyaki. Soy sauce and sugar.", hall: false },
  { q: "Salmon baking time?", ctx: "Recipe: Salmon. Bake for 15 mins.", hall: false },
  { q: "Curry spices?", ctx: "Recipe: Curry. Cumin, Coriander, Turmeric.", hall: false },
  { q: "Raspberry dessert?", ctx: "Recipe: Raspberry Tart.", hall: false },
  { q: "Lemon dressing oil?", ctx: "Recipe: Lemon Dressing. Olive oil.", hall: false }
];

async function runPromptEval() {
  console.log("⚖️  3.2 PROMPT LEVEL EVALUATION (LLM-as-a-Judge)");
  console.log("--------------------------------------------------");

  let totalRelevance = 0;
  let totalFaithfulness = 0;

  for (const test of TEST_CASES) {
    // 1. GENERÁLÁS (Az Asszisztens válaszol)
    const { text: assistantAnswer } = await generateText({
        model: openai('gpt-3.5-turbo'), // A tesztelt modell
        system: "You are a helpful assistant. Use the context to answer. If not in context, say I don't know.",
        prompt: `Context: ${test.ctx}\nQuestion: ${test.q}`
    });

    // 2. ÉRTÉKELÉS (A Bíró dönt)
    const judgePrompt = `
    EVALUATE THE FOLLOWING:
    Question: "${test.q}"
    Context: "${test.ctx}"
    Answer: "${assistantAnswer}"

    Metrics:
    1. Context Relevance (1-5): How relevant is the context to the question?
    2. Faithfulness (0 or 1): Is the answer derived ONLY from context? (0=Hallucinated, 1=Faithful)

    Output format: JSON { "relevance": number, "faithfulness": number }
    `;

    const { text: judgeJson } = await generateText({
        model: openai('gpt-4o'), // A Bíró (okosabb modell)
        prompt: judgePrompt,
    });

    try {
        // JSON tisztítás (ha a modell szöveget is írna mellé)
        const jsonStr = judgeJson.replace(/```json/g, '').replace(/```/g, '').trim();
        const metrics = JSON.parse(jsonStr);

        totalRelevance += metrics.relevance;
        totalFaithfulness += metrics.faithfulness;

        console.log(`Q: "${test.q}" | Rel: ${metrics.relevance}/5 | Faithful: ${metrics.faithfulness}/1`);
    } catch (e) {
        console.error("Judge JSON Error", e);
    }
  }

  const count = TEST_CASES.length;
  console.log("\n--------------------------------------------------");
  console.log(`📊 PROMPT QUALITY METRICS`);
  console.log(`⭐ Context Relevance: ${(totalRelevance / count).toFixed(1)} / 5.0`);
  console.log(`🛡️  Hallucination Rate: ${((1 - (totalFaithfulness / count)) * 100).toFixed(1)}% (Lower is better)`);
  console.log("--------------------------------------------------");
}

runPromptEval().catch(console.error);