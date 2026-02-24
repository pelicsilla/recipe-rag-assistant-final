import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { embedMany } from "ai";
import { openai } from "@ai-sdk/openai";

import { db } from "@/lib/db";
// IMPORTÁLJUK AZ ÚJ SÉMÁT (beleértve a title és sourceFile mezőket)
import { resources, embeddings } from "@/lib/db/schema/resources";

export const runtime = "nodejs";

// Validációs séma (BodySchema)
const BodySchema = z.object({
  title: z.string().optional(),     // Most már opcionális, de ajánlott
  sourceFile: z.string().optional(), // Fájlnév
  chunks: z
    .array(
      z.object({
        content: z.string().min(1),
        metadata: z.record(z.any()).optional(),
      })
    )
    .min(1)
    .max(500),
});

export async function POST(req: NextRequest) {
  // 1) Auth ellenőrzés (Token)
  const token = process.env.DOCUMENT_UPLOAD_TOKEN;
  if (token) {
    const auth = req.headers.get("authorization");
    // "Bearer TOKEN" formátum kezelése
    const expectedAuth = `Bearer ${token}`;
    if (auth !== expectedAuth && auth !== token) { // Megengedjük a sima tokent is
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  // 2) Body parse
  const body = await req.json();
  const parsed = BodySchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { title, sourceFile, chunks } = parsed.data;

  // 3) Resource (Dokumentum) létrehozása
  // Most már KÜLÖN mentjük a címet és fájlnevet!

  // Összefűzzük a tartalmat a teljes szöveghez (kereshetőség miatt jó)
  const fullContent = chunks.map((c) => c.content).join("\n\n");

  const [resource] = await db
    .insert(resources)
    .values({
      content: fullContent,
      title: title || "Untitled Document", // Ha nincs cím, legyen alapértelmezett
      sourceFile: sourceFile || "unknown.txt", // Ha nincs fájlnév
    })
    .returning({ id: resources.id });

  const resourceId = resource.id;

  // 4) Embedding generálás (OpenAI)
  // Tisztítjuk a szöveget (felesleges szóközök, sortörések)
  const cleanedChunks = chunks.map((c) => c.content.replace(/\s+/g, " ").trim());

  const { embeddings: vectors } = await embedMany({
    model: openai.textEmbeddingModel("text-embedding-3-small"),
    values: cleanedChunks,
  });

  // 5) Embeddings (Chunkok) mentése
  const embeddingRows = cleanedChunks.map((content, i) => ({
    resourceId: resourceId,
    content: content,
    embedding: vectors[i],
  }));

  if (embeddingRows.length > 0) {
    await db.insert(embeddings).values(embeddingRows);
  }

  return NextResponse.json({
    ok: true,
    resourceId,
    insertedChunks: embeddingRows.length,
    title: title
  });
}