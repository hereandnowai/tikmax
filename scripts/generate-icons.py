"""
Generates the tikmax app icons from the brand tokens.

Run from the repo root:   python3 scripts/generate-icons.py
Needs Pillow:             pip install Pillow

Kept as a script rather than hand-drawn art so the marks can be regenerated
whenever the palette moves. The colours below are the same ones in
src/constants/theme.ts — if you change the palette there, change them here and
re-run, rather than editing the PNGs.

Writes: assets/images/{icon,favicon,splash-icon,android-icon-*}.png
        public/{apple-touch-icon,icon-192,icon-512}.png (the web app's
        home-screen icons, copied into the web build by `expo export`)
"""
from PIL import Image, ImageDraw, ImageFont

PRIMARY_DEEP = (8, 104, 182)    # #0868B6
PRIMARY      = (10, 120, 208)   # #0A78D0
CYAN         = (15, 223, 227)   # #0FDFE3
WHITE        = (255, 255, 255)

DISPLAY = 'node_modules/@expo-google-fonts/space-grotesk/700Bold/SpaceGrotesk_700Bold.ttf'


def gradient(size):
    """Diagonal blue → cyan, matching the gradient the app draws at runtime."""
    w = h = size
    img = Image.new('RGB', (w, h))
    px = img.load()
    for y in range(h):
        for x in range(w):
            # Progress along the diagonal, 0 at top-left, 1 at bottom-right.
            tt = (x / (w - 1) + y / (h - 1)) / 2
            if tt < 0.62:
                k = tt / 0.62
                a, b = PRIMARY_DEEP, PRIMARY
            else:
                k = (tt - 0.62) / 0.38
                a, b = PRIMARY, CYAN
            px[x, y] = tuple(round(a[i] + (b[i] - a[i]) * k) for i in range(3))
    return img


def monogram(size, colour=WHITE, dot=CYAN, scale=0.62):
    """Transparent layer with the lowercase 't' and the punch dot."""
    layer = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    font = ImageFont.truetype(DISPLAY, int(size * scale))
    box = draw.textbbox((0, 0), 't', font=font)
    tw, th = box[2] - box[0], box[3] - box[1]
    x = (size - tw) / 2 - box[0] - size * 0.045
    y = (size - th) / 2 - box[1]
    draw.text((x, y), 't', font=font, fill=colour)
    # The punch: a cyan dot sitting on the baseline, right of the stem.
    r = size * 0.058
    cx = x + tw + size * 0.075
    cy = y + th - r
    draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=dot)
    return layer


def rounded(img, radius_ratio=0.0):
    if radius_ratio <= 0:
        return img
    size = img.size[0]
    mask = Image.new('L', (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, size - 1, size - 1], int(size * radius_ratio), fill=255)
    out = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    return out


def wordmark(width, height, colour=WHITE, dot=CYAN):
    """Transparent 'tikmax' wordmark for the splash screen."""
    img = Image.new('RGBA', (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    font = ImageFont.truetype(DISPLAY, int(height * 0.34))
    box = draw.textbbox((0, 0), 'tikmax', font=font)
    tw, th = box[2] - box[0], box[3] - box[1]
    x = (width - tw) / 2 - box[0]
    y = (height - th) / 2 - box[1]
    draw.text((x, y), 'tikmax', font=font, fill=colour)
    r = height * 0.028
    cx, cy = x + tw + height * 0.045, y + th - r
    draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=dot)
    return img


# App icon: gradient square with the monogram. iOS and the Play Store both
# apply their own mask, so this stays square.
icon = gradient(1024).convert('RGBA')
icon.alpha_composite(monogram(1024))
icon.convert('RGB').save('assets/images/icon.png')

favicon = icon.resize((196, 196), Image.LANCZOS)
favicon = rounded(favicon, 0.22)
favicon.save('assets/images/favicon.png')

# Android adaptive icon: the foreground must stay inside the middle 66%, or the
# launcher's circular mask clips it.
gradient(512).convert('RGB').save('assets/images/android-icon-background.png')
fg = Image.new('RGBA', (512, 512), (0, 0, 0, 0))
fg.alpha_composite(monogram(512, scale=0.40))
fg.save('assets/images/android-icon-foreground.png')

# Splash: the wordmark on transparency, over the solid splash colour.
wordmark(600, 600).save('assets/images/splash-icon.png')

# Web home-screen icons. Square and opaque: iOS rounds the corners itself, and
# a transparent corner would show up as black on the springboard.
import os
os.makedirs('public', exist_ok=True)
flat = icon.convert('RGB')
flat.resize((180, 180), Image.LANCZOS).save('public/apple-touch-icon.png')
flat.resize((192, 192), Image.LANCZOS).save('public/icon-192.png')
flat.resize((512, 512), Image.LANCZOS).save('public/icon-512.png')
print('icons written')
