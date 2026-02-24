import { embed, embedMany } from "ai";
import { openai } from "@ai-sdk/openai";
import { db } from "@/lib/db";
import { embeddings } from "@/lib/db/schema/resources";
import { cosineDistance, desc, gt, sql } from "drizzle-orm";
import { CohereClient } from "cohere-ai";

// Cohere kliens inicializálása (ha van kulcs)
const cohere = process.env.COHERE_API_KEY
  ? new CohereClient({ token: process.env.COHERE_API_KEY })
  : null;

export const generateEmbedding = async (value: string): Promise<number[]> => {
  const input = value.replaceAll("\\n", " ");
  const { embedding } = await embed({
    model: openai.embedding("text-embedding-3-small"),
    value: input,
  });
  return embedding;
};

export const generateEmbeddings = async (
  values: string[],
): Promise<Array<{ embedding: number[]; content: string }>> => {
  const inputs = values.map((v) => v.replaceAll("\\n", " "));
  const { embeddings } = await embedMany({
    model: openai.embedding("text-embedding-3-small"),
    values: inputs,
  });
  return embeddings.map((e, i) => ({ embedding: e, content: values[i] }));
};

export const findRelevantContent = async (userQuery: string) => {
  // 1. Embedding generálás a kérdéshez
  const userEmbedding = await generateEmbedding(userQuery);

  // 2. Vektoros keresés (Retrieval) - Most többet kérünk le (pl. 20-at)!
  // A limitet 20-ra emeltük a reranking miatt.
  const similarity = sql<number>`1 - (${cosineDistance(
    embeddings.embedding,
    userEmbedding,
  )})`;

  const vectorResults = await db
    .select({
      name: embeddings.content, // Vagy title, ha van join (de most content elég)
      content: embeddings.content,
      similarity,
    })
    .from(embeddings)
    .where(gt(similarity, 0.5)) // Küszöbérték (hasonlóság)
    .orderBy((t) => desc(t.similarity))
    .limit(20);

  if (vectorResults.length === 0) return [];

  // 3. Reranking (Cohere) - Ha van kulcs
  if (cohere) {
    try {
      console.log(`[Rerank] Sending ${vectorResults.length} docs to Cohere...`);

      const reranked = await cohere.rerank({
        documents: vectorResults.map(r => r.content),
        query: userQuery,
        topN: 5, // Csak a legjobb 5 kell a végén
        model: 'rerank-english-v3.0', // Vagy multilingual-v3.0 magyarhoz
      });

      console.log(`[Rerank] Success! Top score: ${reranked.results[0]?.relevanceScore}`);

      // Visszaadjuk az újrarendezett tartalmat
      return reranked.results.map((result) => ({
        content: vectorResults[result.index].content,
        relevanceScore: result.relevanceScore,
      }));
    } catch (error) {
      console.error("[Rerank] Error:", error);
      // Fallback: Ha hiba van (pl. nincs quota), visszaadjuk az eredeti top 5-öt
      return vectorResults.slice(0, 5);
    }
  }

  // Ha nincs Cohere kulcs, marad a sima top 5
  return vectorResults.slice(0, 5);
};