from PIL import Image, ImageChops, ImageDraw
import os

IMAGES_DIR = "public/images"

# Tolérance pour le blanc des bords rectangulaires
WHITE_THRESHOLD = 245

# Rayon des coins arrondis en % de la largeur de la carte
# (ajuste entre 0.06 et 0.10 selon l'arrondi exact de ta bordure bleue)
CORNER_RADIUS_RATIO = 0.100

def process_card(img_path):
    img = Image.open(img_path).convert("RGBA")

    # 1. Rogne la marge blanche rectangulaire extérieure
    bg = Image.new("RGBA", img.size, (255, 255, 255, 255))
    diff = ImageChops.difference(img, bg).convert("L")
    bbox = diff.point(lambda p: 255 if p > (255 - WHITE_THRESHOLD) else 0).getbbox()
    if bbox:
        img = img.crop(bbox)

    w, h = img.size
    radius = int(min(w, h) * CORNER_RADIUS_RATIO)

    # 2. Crée un masque aux coins arrondis avec lissage (anti-aliasing x4)
    scale = 4
    mask_large = Image.new("L", (w * scale, h * scale), 0)
    draw = ImageDraw.Draw(mask_large)
    draw.rounded_rectangle(
        [(0, 0), (w * scale - 1, h * scale - 1)],
        radius=radius * scale,
        fill=255
    )
    mask = mask_large.resize((w, h), Image.LANCZOS)

    # 3. Applique la transparence sur les 4 coins
    img.putalpha(mask)

    # 4. Sauvegarde en WebP RGBA (conserve la transparence et le même nom)
    img.save(img_path, "WEBP", quality=90)
    return w, h, radius

count = 0
for filename in sorted(os.listdir(IMAGES_DIR)):
    if filename.lower().endswith(".webp"):
        path = os.path.join(IMAGES_DIR, filename)
        w, h, r = process_card(path)
        print(f"{filename}: {w}x{h}px (rayon coins: {r}px)")
        count += 1

print(f"\nTerminé ! {count} cartes traitées avec coins transparents.")