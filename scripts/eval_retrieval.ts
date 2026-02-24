import { findRelevantContent } from '../lib/ai/embedding';
import dotenv from 'dotenv';


dotenv.config({ path: '.env.local' });

// 1. ADATHALMAZ (20 Teszteset a meglévő receptek alapján)
const TEST_CASES = [
  // Pancakes
  { query: "How to make pancakes?", expected: "Pancakes" },
  { query: "Ingredients for diner style pancakes", expected: "Pancakes" },
  { query: "Tips for fluffy pancakes", expected: "Pancakes" },
  // Pho
  { query: "Vegetarian soup recipe", expected: "Pho" },
  { query: "Vietnamese noodle soup ingredients", expected: "Pho" },
  // Pork Chops
  { query: "How to cook pork chops?", expected: "Pork" },
  { query: "Vietnamese pork marinade", expected: "Pork" },
  // Pad Thai
  { query: "Pad Thai recipe", expected: "Pad Thai" },
  { query: "Noodle dish with peanuts", expected: "Pad Thai" },
  // Mac and Cheese
  { query: "Classic Mac and Cheese", expected: "Mac and Cheese" },
  { query: "Cheese sauce ingredients", expected: "Mac and Cheese" },
  // Egyéb (a képernyőképed alapján)
  { query: "How to make Pizza Dough?", expected: "Pizza" },
  { query: "Spicy salsa recipe", expected: "Salsa" },
  { query: "Chicken Teriyaki steps", expected: "Teriyaki" },
  { query: "Vegetarian curry", expected: "Curry" }, // Vagy Masala
  { query: "Mexican dip recipe", expected: "Queso" },
  { query: "How to make Pita bread?", expected: "Pita" },
  { query: "Roasted vegetables side dish", expected: "Roasted" },
  { query: "Lemon dressing ingredients", expected: "Lemon" },
  { query: "Dessert with raspberries", expected: "Raspberry" }
];

async function runRetrievalEval() {
  console.log("🚀 3.1 RAG ADVANCED RETRIEVAL EVALUATION (20 Tests)");
  console.log("--------------------------------------------------");

  let totalPrecision = 0;
  let totalRecall = 0;
  let totalMRR = 0;
  let totalSimilarity = 0;
  let validChunks = 0;

  for (const test of TEST_CASES) {
    const results = await findRelevantContent(test.query);

    // --- METRIKÁK SZÁMÍTÁSA ---

    // 1. RECALL (Megtaláltuk-e egyáltalán a top K-ban?)
    const matchIndex = results.findIndex((r: any) => {
       const content = typeof r === 'string' ? r : r.content;
       // A te adatbázisodban a Title benne van a content-ben ("TITLE: ...")
       return content.toLowerCase().includes(test.expected.toLowerCase());
    });

    const isHit = matchIndex !== -1;
    const recall = isHit ? 1 : 0;

    // 2. MRR (Mean Reciprocal Rank - Hányadik helyen volt?)
    // Ha 1. helyen van = 1.0, ha 2. helyen = 0.5, ha nincs = 0.
    const mrr = isHit ? 1 / (matchIndex + 1) : 0;

    // 3. PRECISION (Hány releváns találat volt a visszaküldött halmazban?)
    // Feltételezzük, hogy a Top 5-ből hány tartalmazza a kulcsszót
    const relevantCount = results.filter((r: any) => {
        const content = typeof r === 'string' ? r : r.content;
        return content.toLowerCase().includes(test.expected.toLowerCase());
    }).length;
    const precision = results.length > 0 ? relevantCount / results.length : 0;

    // 4. CHUNKING & EMBEDDING QUALITY
    // Átlagos hasonlósági pontszám (ha van reranking score, azt használjuk)
    if (results.length > 0 && typeof results[0] !== 'string' && 'relevanceScore' in results[0]) {
        totalSimilarity += (results[0] as any).relevanceScore;
    }

    // Chunk méret ellenőrzés (túl rövid chunk = rossz chunking stratégia)
    const avgChunkLength = results.reduce((sum, r: any) => sum + (typeof r === 'string' ? r.length : r.content.length), 0) / (results.length || 1);
    if (avgChunkLength > 100) validChunks++; // Legalább 100 karakter legyen

    // --- AGGREGÁLÁS ---
    totalRecall += recall;
    totalMRR += mrr;
    totalPrecision += precision;

    console.log(`Query: "${test.query}" -> Rank: ${matchIndex + 1} | MRR: ${mrr.toFixed(2)} | Precision: ${precision.toFixed(2)}`);
  }

  // --- ÖSSZESÍTÉS ---
  const count = TEST_CASES.length;
  console.log("\n--------------------------------------------------");
  console.log("📊 RAG PERFORMANCE METRICS");
  console.log("--------------------------------------------------");
  console.log(`✅ RECALL:    ${((totalRecall / count) * 100).toFixed(1)}%  (Találati arány)`);
  console.log(`🎯 MRR:       ${(totalMRR / count).toFixed(3)}   (Átlagos helyezés jósága)`);
  console.log(`💎 PRECISION: ${((totalPrecision / count) * 100).toFixed(1)}%  (Zajszűrés hatékonysága)`);
  console.log(`🧩 CHUNKING:  ${((validChunks / count) * 100).toFixed(0)}% valid chunk size`);
  console.log("--------------------------------------------------");
}

runRetrievalEval().catch(console.error);