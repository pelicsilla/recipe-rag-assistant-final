# 🍲 Recipe RAG Assistant – Zárófeladat Megoldás

Ez a projekt egy fejlett RAG (Retrieval-Augmented Generation) alapú recept-asszisztens, amely képes Markdown és szöveges dokumentumok intelligens feldolgozására, szemantikus keresésre, és pontos válaszadásra.

A rendszer **Next.js**, **Postgres (pgvector)**, **OpenAI** és **Cohere Rerank** technológiákra épül, kiegészítve egy **háromszintű evaluációs keretrendszerrel** és **valós idejű monitoringgal**.

---

## 🏗️ 1. Rendszer Architektúra

A megoldás a következő komponensekből áll:

1.  **Adatfeldolgozás (Smart Chunking):**
    *   Egy Python script (`scripts/upload_docs.py`) rekuzív módon, bekezdések mentén darabolja a recepteket.
    *   Kinyeri a metaadatokat (`title`, `sourceFile`) a jobb visszakövethetőség érdekében.
    *   Embedding generálás: `text-embedding-3-small` (OpenAI).

2.  **Adattárolás (Vector DB):**
    *   **Postgres + pgvector** (Docker konténerben).
    *   Séma (`lib/db/schema/resources.ts`): Külön táblában a dokumentumok (`resources`) és a vektorok (`embeddings`).

3.  **Retrieval & Reranking (Keresés):**
    *   Első lépés: Szemantikus keresés (Cosine Similarity) a pgvector-ral (Top 20 találat).
    *   Második lépés: **Cohere Rerank API** (`rerank-english-v3.0`) újrarendezi a találatokat a relevancia alapján.
    *   Eredmény: A Top 5 legrelevánsabb chunk kerül a kontextusba.

4.  **Válaszgenerálás (LLM):**
    *   **GPT-5** modell használata a Vercel AI SDK-n keresztül (`streamText`).
    *   Szigorú System Prompt (Grounding Rules) a hallucinációk elkerülése érdekében.

---

## 📊 2. Háromszintű Evaluation Framework

A rendszer minőségét három különböző szinten mértük, automatizált scriptekkel.

### 3.1 RAG Szintű Értékelés (Retrieval Quality)
*   **Cél:** Megtalálja-e a rendszer a releváns receptet a kulcsszavak alapján?
*   **Módszer:** "Golden Dataset" (5 teszteset) futtatása a `scripts/eval_retrieval.ts` segítségével.
*   **Eredmény:**
    *   ✅ 4/5 Sikeres találat (Pancakes, Pork Chops, Pad Thai, Mac and Cheese).
    *   ❌ 1/5 Hiba (Vegetarian Pho - kulcsszó eltérés miatt).
    *   **Score: 80.0%**

### 3.2 Prompt Szintű Értékelés (LLM-as-a-Judge)
*   **Cél:** A generált válasz releváns-e, és nem hallucinál-e?
*   **Módszer:** GPT-4o/GPT-5 mint bíró ("Judge") értékeli a GPT-4o/GPT-5 válaszait (`scripts/eval_response.ts`).
*   **Eredmény:**
    *   ✅ Helyes válaszokat "PASS"-nak jelölte.
    *   ✅ Hallucinációt (pl. "cement a palacsintába") sikeresen "FAIL"-nek jelölte.
    *   **Score: 100% (a tesztelt példákon)**

### 3.3 Alkalmazás Szintű Értékelés (E2E User Journey)
*   **Cél:** Teljes folyamat (Keresés + Generálás) mérése és időzítése.
*   **Módszer:** Szimulált beszélgetés (`scripts/eval_e2e.ts`).
*   **Eredmény:**
    *   Átlagos Latency: ~1500-2000ms (Rerankinggel együtt).
    *   Státusz: COMPLETE.

---

## 📈 3. Monitoring és Analitika

A rendszer minden egyes chat interakciót naplóz a Postgres adatbázis `logs` táblájába.

**Mért metrikák:**
*   **Latency:** Válaszidő (ms).
*   **Token Usage:** Prompt és Completion tokenek száma.
*   **Cost:** Becsült költség (USD) a GPT-4o/GPT-5 árazása alapján.
*   **User Query:** A felhasználó kérdése (sikeresen kinyerve a JSON-ból).

*Megtekintés:* `npx drizzle-kit studio` -> `logs` tábla.

---

## 🚀 4. Telepítési és Használati Útmutató

### Előfeltételek
*   Docker Desktop (futnia kell!)
*   Node.js (v18+)
*   Python (3.10+)
*   API Kulcsok: OpenAI, Cohere (opcionális a rerankinghez)

### Lépések

1.  **Repository klónozása és függőségek:**
    ```bash
    git clone https://github.com/pelicsilla/recipe-rag-assistant-final.git
    cd ai-sdk-rag-starter
    pnpm install
    pip install requests python-dotenv
    ```

2.  **Környezeti változók (.env.local):**
    ```env
    OPENAI_API_KEY=sk-...
    COHERE_API_KEY=...  # Rerankinghez
    POSTGRES_URL=postgres://postgres:postgres@localhost:5432/rag_starter
    ```

3.  **Adatbázis indítása és migráció:**
    ```bash
    docker-compose up -d
    pnpm db:push  # Létrehozza a resources, embeddings, logs táblákat
    ```

4.  **Dokumentumok feltöltése (Smart Chunking):**
    *   Indítsd el a szervert: `pnpm dev`
    *   Futtasd a scriptet: `python scripts/upload_docs.py`

5.  **Alkalmazás használata:**
    *   Nyisd meg a `http://localhost:3000` címet.
    *   Kérdezz rá egy receptre (pl. "Hogyan kell palacsintát sütni?").

6.  **Evaluáció futtatása:**
    ```bash
    npx tsx scripts/eval_retrieval.ts
    npx tsx scripts/eval_response.ts
    npx tsx scripts/eval_e2e.ts
    ```
![img1.png](img1.png)
![img2.png](img2.png)
![img3_gpt5.png](img3_gpt5.png)
---

## 🎥 Videó Bemutatók

*   https://www.loom.com/share/41dec050d38440649268290067fb1df3
*   https://www.loom.com/share/e1cf43c91fda4d2c8a31474f5a4b55ed
*   https://www.loom.com/share/aa388b20e2624766b8bc6179afcc3494
*   https://www.loom.com/share/8889e88ab66644af8b57ece2bbb94484
*   https://www.loom.com/share/c79a710b73c7461b91b8671b87db7f44
*   https://www.loom.com/share/9df0fb1fb6d9450cb4b8b932a47e658e

---

## ✅ Megvalósított Követelmények

*   [x] **RAG Architektúra:** Smart Chunking, pgvector, OpenAI Embedding.
*   [x] **Reranking:** Cohere API integráció (`lib/ai/embedding.ts`).
*   [x] **Monitoring:** Token és költség logolás (`logs` tábla).
*   [x] **Evaluation:** 3 szintű tesztelés (Retrieval, Prompt, E2E).
*   [x] **Dokumentáció:** Részletes README és videók.