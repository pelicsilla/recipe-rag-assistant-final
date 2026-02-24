import os
import re
from typing import List


# Ez a függvény okosabban vágja a szöveget
def smart_chunk_text(text: str, max_chars: int = 1000, overlap: int = 200) -> List[str]:
    # 1. Először fejezetekre bontjuk (dupla soremelés)
    paragraphs = re.split(r'\n\s*\n', text)
    chunks = []
    current_chunk = ""

    for para in paragraphs:
        para = para.strip()
        if not para:
            continue

        # Ha a jelenlegi chunk + az új bekezdés még belefér
        if len(current_chunk) + len(para) + 2 <= max_chars:
            if current_chunk:
                current_chunk += "\n\n" + para
            else:
                current_chunk = para
        else:
            # Ha már nem fér bele, lezárjuk a jelenlegit
            if current_chunk:
                chunks.append(current_chunk)

            # Ha az új bekezdés önmagában is túl nagy, daraboljuk (fallback)
            if len(para) > max_chars:
                # Itt jöhetne a rekurzív vágás, de egyszerűsítünk:
                # Sima darabolás overlap-pel
                start = 0
                while start < len(para):
                    end = min(start + max_chars, len(para))
                    chunks.append(para[start:end])
                    start += (max_chars - overlap)
                current_chunk = ""  # Reset
            else:
                # Ha nem túl nagy, ez lesz az új chunk eleje
                # (Itt lehetne overlap-et kezelni az előző chunk végéből)
                current_chunk = para

    if current_chunk:
        chunks.append(current_chunk)

    return chunks

# ... (A többi rész a feltöltésről és embeddingről ugyanaz, mint a 3. háziban)