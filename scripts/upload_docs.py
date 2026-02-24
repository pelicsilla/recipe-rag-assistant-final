import os
import json
import glob
from pathlib import Path

import requests
from dotenv import load_dotenv

# Betölti a .env.local-t is (ha ott vannak a változók)
# A load_dotenv default a ".env"-t keresi, ezért megadjuk:
load_dotenv(".env.local")

UPLOAD_URL = os.getenv("UPLOAD_URL", "http://localhost:3000/api/documents/upload")
TOKEN = os.getenv("DOCUMENT_UPLOAD_TOKEN", "")
DATA_DIR = os.getenv("DATA_DIR", "data\\RecipesSource\\recipes")

MAX_CHARS = int(os.getenv("CHUNK_MAX_CHARS", "2000"))
OVERLAP = int(os.getenv("CHUNK_OVERLAP", "200"))

def read_text_file(path: Path) -> str:
    # md/txt esetén általában elég sima olvasás
    return path.read_text(encoding="utf-8", errors="ignore")

def simple_md_cleanup(text: str) -> str:
    # nagyon enyhe "tisztítás": frontmatter (--- ... ---) eltávolítás (opcionális)
    lines = text.splitlines()
    if len(lines) >= 3 and lines[0].strip() == "---":
        # keresd a következő ---
        for i in range(1, min(len(lines), 200)):
            if lines[i].strip() == "---":
                return "\n".join(lines[i+1:])
    return text

def chunk_text(text: str, max_chars: int = 2000, overlap: int = 200) -> list[str]:
    text = text.replace("\r\n", "\n").strip()
    if not text:
        return []

    # először bekezdések szerint
    parts = [p.strip() for p in text.split("\n\n") if p.strip()]
    chunks = []
    buf = ""

    for p in parts:
        if len(buf) + len(p) + 2 <= max_chars:
            buf = (buf + "\n\n" + p).strip() if buf else p
        else:
            if buf:
                chunks.append(buf)
            # ha egy bekezdés önmagában túl nagy, daraboljuk
            if len(p) > max_chars:
                start = 0
                step = max_chars - overlap
                if step <= 0:
                    step = max_chars  # biztonsági fallback

                while start < len(p):
                    end = min(start + max_chars, len(p))
                    chunks.append(p[start:end].strip())

                    # ha elértük a végét, kilépünk (különben overlap miatt visszaléphetünk)
                    if end >= len(p):
                        break

                    start += step

            else:
                buf = p

    if buf:
        chunks.append(buf)

    # overlap a chunkok között (szöveg-visszahagyás)
    if overlap > 0 and len(chunks) > 1:
        overlapped = []
        prev = ""
        for c in chunks:
            if prev:
                prefix = prev[-overlap:]
                overlapped.append((prefix + "\n" + c).strip())
            else:
                overlapped.append(c)
            prev = c
        chunks = overlapped

    return chunks

def upload_document(title: str, source_file: str, chunks: list[str]) -> dict:
    headers = {"Content-Type": "application/json"}
    if TOKEN:
        headers["Authorization"] = f"Bearer {TOKEN}"

    payload = {
        "title": title,
        "sourceFile": source_file,
        "chunks": [{"content": c} for c in chunks]
    }

    r = requests.post(UPLOAD_URL, headers=headers, data=json.dumps(payload))
    if r.status_code != 200:
        raise RuntimeError(f"Upload failed: {r.status_code} {r.text}")
    return r.json()

def main():
    base = Path(DATA_DIR)
    if not base.exists():
        raise SystemExit(f"Nincs ilyen mappa: {base.resolve()}  (hozd létre: data/ )")

    files = []
    files += [Path(p) for p in glob.glob(str(base / "**" / "*.md"), recursive=True)]
    files += [Path(p) for p in glob.glob(str(base / "**" / "*.txt"), recursive=True)]

    if not files:
        raise SystemExit(f"Nem találtam .md/.txt fájlt a mappában: {base.resolve()}")

    print(f"Fájlok száma: {len(files)}")
    for fp in files:
        text = read_text_file(fp)
        MAX_FILE_CHARS = int(os.getenv("MAX_FILE_CHARS", "300000"))  # ~300k karakter
        if len(text) > MAX_FILE_CHARS:
            text = text[:MAX_FILE_CHARS]
            print(f"FIGYELEM: {fp.name} túl hosszú, levágva {MAX_FILE_CHARS} karakterre.")

        if fp.suffix.lower() == ".md":
            text = simple_md_cleanup(text)

        chunks = chunk_text(text, MAX_CHARS, OVERLAP)

        # Védőkorlát: az endpoint max 500 chunkot enged (nálatok BodySchema-ban)
        if len(chunks) > 500:
            chunks = chunks[:500]
            print(f"FIGYELEM: {fp.name} túl hosszú volt, 500 chunkra vágva.")

        resp = upload_document(
            title=fp.stem,
            source_file=str(fp.name),
            chunks=chunks
        )
        print(f"OK: {fp.name} -> resourceId={resp.get('resourceId')} inserted={resp.get('inserted')}")

if __name__ == "__main__":
    main()
