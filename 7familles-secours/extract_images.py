import fitz  # PyMuPDF
from PIL import Image
import os

PDF_PATH = "les.pdf"
OUTPUT_DIR = "public/images"
FAMILIES = ["avc", "dt", "asthme", "ccg", "hypo", "rag", "hme"]

os.makedirs(OUTPUT_DIR, exist_ok=True)
doc = fitz.open(PDF_PATH)

for page_index in range(len(doc)):
    page = doc[page_index]
    fam_index = page_index // 7
    card_num = (page_index % 7) + 1

    if fam_index >= len(FAMILIES):
        break

    filename = f"{FAMILIES[fam_index]}-{card_num}.webp"
    output_path = os.path.join(OUTPUT_DIR, filename)

    # Rendu propre de la page (sans transparence) en haute qualité
    pix = page.get_pixmap(dpi=200, alpha=False)
    img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)

    # Optionnel : si tu veux recadrer UNIQUEMENT le dessin en bas de la carte,
    # décommente les 2 lignes ci-dessous et ajuste les pourcentages :
    # w, h = img.size
    # img = img.crop((int(w * 0.05), int(h * 0.42), int(w * 0.95), int(h * 0.95)))

    img.save(output_path, "WEBP", quality=85)
    print(f"Page {page_index + 1} -> {output_path}")

print(f"\nTerminé ! {len(doc)} images propres enregistrées dans '{OUTPUT_DIR}/'.")