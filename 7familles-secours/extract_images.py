import fitz  # PyMuPDF
from PIL import Image, ImageChops
import os

PDF_PATH = "49 cartes imprimables.pdf"
OUTPUT_DIR = "public/images"
os.makedirs(OUTPUT_DIR, exist_ok=True)

# Ordre exact des 7 familles (7 cartes chacune = 49 pages)
families = ["avc", "dt", "asthme", "ccg", "hypo", "rag", "hme"]
filenames = [f"{fam}-{i}.webp" for fam in families for i in range(1, 8)]

doc = fitz.open(PDF_PATH)
assert len(doc) == 49, f"Attendu 49 pages, trouvé {len(doc)}"

for i, page in enumerate(doc):
    pix = page.get_pixmap(dpi=150)
    img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)

    # Rogne automatiquement les bordures blanches
    bg = Image.new("RGB", img.size, (255, 255, 255))
    diff = ImageChops.difference(img, bg).convert("L")
    mask = diff.point(lambda p: 255 if p > 12 else 0)
    bbox = mask.getbbox()
    if bbox:
        img = img.crop(bbox)

    out_path = os.path.join(OUTPUT_DIR, filenames[i])
    img.save(out_path, "WEBP", quality=88)
    print(f"Page {i+1:02d} -> {filenames[i]}")

print("\nExtraction des 49 cartes terminée !")