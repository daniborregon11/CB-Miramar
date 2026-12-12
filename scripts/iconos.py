"""Genera los iconos de la app a partir del escudo del club (iconos/escudo-cbm-original.png).

Uso:  python3 scripts/iconos.py      (necesita Pillow: pip install pillow)

- Recorta el escudo en círculo y quita el fondo blanco (borde suavizado).
- Iconos normales (192 y 512): el escudo redondo sobre fondo transparente.
- Icono adaptable de Android (maskable, 512): escudo sobre fondo blanco con un 70 % de
  transparencia, al 78 % para que quede dentro de la zona segura (Android lo recorta en
  círculo o cuadrado).
- Icono de Apple (180): fondo blanco sin transparencia (iOS convierte la transparencia en negro).
"""
from PIL import Image, ImageDraw

ORIGEN = "iconos/escudo-cbm-original.png"
CENTRO, RADIO = (236.5, 236.5), 226.0   # círculo del escudo en la imagen original (474×474)
GRANDE = 4                               # se dibuja la máscara 4 veces más grande para suavizar el borde

def escudo_redondo():
    im = Image.open(ORIGEN).convert("RGBA")
    w, h = im.size
    mascara = Image.new("L", (w * GRANDE, h * GRANDE), 0)
    cx, cy, r = CENTRO[0] * GRANDE, CENTRO[1] * GRANDE, RADIO * GRANDE
    ImageDraw.Draw(mascara).ellipse((cx - r, cy - r, cx + r, cy + r), fill=255)
    im.putalpha(mascara.resize((w, h), Image.LANCZOS))
    lado = int(RADIO * 2)
    x0, y0 = int(CENTRO[0] - RADIO), int(CENTRO[1] - RADIO)
    return im.crop((x0, y0, x0 + lado, y0 + lado))

def guardar(escudo, ruta, tam, fondo=None, escala=1.0):
    lienzo = Image.new("RGBA", (tam, tam), fondo or (0, 0, 0, 0))
    lado = round(tam * escala)
    e = escudo.resize((lado, lado), Image.LANCZOS)
    lienzo.alpha_composite(e, ((tam - lado) // 2, (tam - lado) // 2))
    if fondo and fondo[3] == 255:
        # Fondo opaco: paleta de 256 colores (pesa mucho menos y no se nota)
        lienzo = lienzo.convert("RGB").quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG)
    # Con transparencia se deja a todo color: con paleta salían franjas en el degradado naranja
    lienzo.save(ruta, optimize=True)
    print("creado", ruta)

e = escudo_redondo()
guardar(e, "public/icono-192.png", 192)
guardar(e, "public/icono-512.png", 512)
guardar(e, "public/icono-adaptable-512.png", 512, fondo=(255, 255, 255, round(255 * 0.30)), escala=0.78)  # blanco, 70 % transparente
guardar(e, "public/apple-touch-icon.png", 180, fondo=(255, 255, 255, 255), escala=0.86)
guardar(e, "public/favicon-48.png", 48)

# Iconos del APK de Android (android/app/src/main/res)
import os
DENS = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}
for d, f in DENS.items():
    carpeta = "android/app/src/main/res/mipmap-" + d
    os.makedirs(carpeta, exist_ok=True)
    guardar(e, carpeta + "/ic_launcher.png", round(48 * f))               # icono clásico: escudo redondo
    # Icono adaptable (Android 8+): capa delantera de 108 dp; el escudo en la zona segura (66 dp)
    guardar(e, carpeta + "/ic_launcher_foreground.png", round(108 * f), escala=66 / 108)
