from PIL import Image, ImageChops, ImageDraw
import os

INPUT_PATH = "image.png"
OUTPUT_PATH = "public/logo-sss.png"

os.makedirs(os.path.dirname(OUTPUT_PATH), exist_ok=True)

img = Image.open(INPUT_PATH).convert("RGBA")

# 1. Détecte et rogne la marge blanche autour du logo
bg = Image.new("RGBA", img.size, (255, 255, 255, 255))
diff = ImageChops.difference(img, bg).convert("RGB")
bbox = diff.getbbox()
if bbox:
    img = img.crop(bbox)

# 2. Met le logo dans un carré parfait
w, h = img.size
size = max(w, h)
square = Image.new("RGBA", (size, size), (0, 0, 0, 0))
square.paste(img, ((size - w) // 2, (size - h) // 2), img)

# 3. Crée un masque circulaire avec bords lissés (anti-aliasing)
scale = 4
mask_large = Image.new("L", (size * scale, size * scale), 0)
draw = ImageDraw.Draw(mask_large)
draw.ellipse((0, 0, size * scale - 1, size * scale - 1), fill=255)
mask = mask_large.resize((size, size), Image.LANCZOS)

# 4. Applique le masque : l'extérieur du rond devient totalement transparent
square.putalpha(mask)

square.save(OUTPUT_PATH, "PNG")
print(f"Logo rond et transparent généré : {OUTPUT_PATH} ({size}x{size}px)")