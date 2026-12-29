#!/usr/bin/env python3
"""Generate Android adaptive, Material You monochrome, legacy icons and branded splash screens from native/icon.png."""

from pathlib import Path
import sys
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SRC_ICON = ROOT / "native" / "icon.png"
SRC_MONO = ROOT / "native" / "icon-monochrome.png"
RES_DIR = ROOT / "android" / "app" / "src" / "main" / "res"

ADAPTIVE_SIZES = {
    "mipmap-mdpi": 108,
    "mipmap-hdpi": 162,
    "mipmap-xhdpi": 216,
    "mipmap-xxhdpi": 324,
    "mipmap-xxxhdpi": 432,
}

LEGACY_SIZES = {
    "mipmap-mdpi": 48,
    "mipmap-hdpi": 72,
    "mipmap-xhdpi": 96,
    "mipmap-xxhdpi": 144,
    "mipmap-xxxhdpi": 192,
}

SPLASH_SIZES = {
    "drawable": (480, 800),
    "drawable-port-mdpi": (320, 480),
    "drawable-port-hdpi": (480, 800),
    "drawable-port-xhdpi": (720, 1280),
    "drawable-port-xxhdpi": (960, 1600),
    "drawable-port-xxxhdpi": (1280, 1920),
    "drawable-land-mdpi": (480, 320),
    "drawable-land-hdpi": (800, 480),
    "drawable-land-xhdpi": (1280, 720),
    "drawable-land-xxhdpi": (1600, 960),
    "drawable-land-xxxhdpi": (1920, 1280),
}


def make_rounded_mask(size: int, radius_ratio: float) -> Image.Image:
    scale = 4
    big = size * scale
    mask = Image.new("L", (big, big), 0)
    draw = ImageDraw.Draw(mask)
    r = int(round(big * radius_ratio))
    draw.rounded_rectangle([0, 0, big - 1, big - 1], radius=r, fill=255)
    return mask.resize((size, size), Image.Resampling.LANCZOS)


def make_circle_mask(size: int) -> Image.Image:
    scale = 4
    big = size * scale
    mask = Image.new("L", (big, big), 0)
    draw = ImageDraw.Draw(mask)
    draw.ellipse([0, 0, big - 1, big - 1], fill=255)
    return mask.resize((size, size), Image.Resampling.LANCZOS)


def make_monochrome(full_sq: Image.Image) -> Image.Image:
    """Fallback Material You monochrome silhouette if vector-rendered monochrome PNG is absent."""
    mono = Image.new("RGBA", full_sq.size, (0, 0, 0, 0))
    src = full_sq.load()
    dst = mono.load()
    w, h = full_sq.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = src[x, y]
            max_c = max(r, g, b)
            min_c = min(r, g, b)
            sat = max_c - min_c
            lum = 0.299 * r + 0.587 * g + 0.114 * b
            is_mark = a > 128 and (lum < 210 or sat > 38)
            if is_mark:
                dst[x, y] = (255, 255, 255, 255)
    return mono


def make_splash(w: int, h: int, logo_src: Image.Image) -> Image.Image:
    """Render clean acrylic dot-grid Drawdle splash screen aligned with web intro."""
    bg = Image.new("RGB", (w, h), (245, 247, 250))  # #F5F7FA
    draw = ImageDraw.Draw(bg)
    step = max(20, int(round(min(w, h) * 0.055)))
    dot_r = max(1, int(round(step * 0.055)))
    for y in range(step // 2, h, step):
        for x in range(step // 2, w, step):
            draw.ellipse([x - dot_r, y - dot_r, x + dot_r, y + dot_r], fill=(203, 213, 225))

    # Rounded icon badge aligned slightly above vertical center to match #splashOverlay
    logo_size = int(round(min(w, h) * 0.34))
    logo_size = max(120, min(logo_size, 320))
    logo = logo_src.resize((logo_size, logo_size), Image.Resampling.LANCZOS)
    mask = make_rounded_mask(logo_size, 0.24)

    cx = (w - logo_size) // 2
    cy = int(round((h - logo_size) / 2 - logo_size * 0.24))

    # Soft shadow under badge
    shadow_off = max(5, int(round(logo_size * 0.04)))
    shadow_mask = make_rounded_mask(logo_size, 0.24)
    shadow_layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    shadow_fill = Image.new("RGBA", (logo_size, logo_size), (15, 23, 42, 42))
    shadow_layer.paste(shadow_fill, (cx, cy + shadow_off), shadow_mask)
    bg_rgba = Image.alpha_composite(bg.convert("RGBA"), shadow_layer)

    bg_rgba.paste(logo, (cx, cy), mask)
    return bg_rgba.convert("RGB")


def main() -> int:
    if not SRC_ICON.exists():
        print(f"Icon source not found: {SRC_ICON}", file=sys.stderr)
        return 1
    if not RES_DIR.exists():
        print(f"Android res dir not found: {RES_DIR}", file=sys.stderr)
        return 1

    img = Image.open(SRC_ICON).convert("RGBA")
    w, h = img.size
    side = min(w, h)
    left = (w - side) // 2
    top = (h - side) // 2
    full_sq = img.crop((left, top, left + side, top + side))

    if SRC_MONO.exists():
        mono_img = Image.open(SRC_MONO).convert("RGBA")
        mw, mh = mono_img.size
        mside = min(mw, mh)
        mleft = (mw - mside) // 2
        mtop = (mh - mside) // 2
        mono_full = mono_img.crop((mleft, mtop, mleft + mside, mtop + mside))
    else:
        mono_full = make_monochrome(full_sq)

    # Adaptive foreground + Material You monochrome icon
    for folder, px in ADAPTIVE_SIZES.items():
        out_dir = RES_DIR / folder
        out_dir.mkdir(parents=True, exist_ok=True)
        fg = full_sq.resize((px, px), Image.Resampling.LANCZOS)
        fg.save(out_dir / "ic_launcher_foreground.png", "PNG", optimize=True)
        mono = mono_full.resize((px, px), Image.Resampling.LANCZOS)
        mono.save(out_dir / "ic_launcher_monochrome.png", "PNG", optimize=True)

    # Adaptive icon XMLs + Studio Ink background color
    values_dir = RES_DIR / "values"
    values_dir.mkdir(parents=True, exist_ok=True)
    (values_dir / "ic_launcher_background.xml").write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n'
        "<resources>\n"
        '    <color name="ic_launcher_background">#0F172A</color>\n'
        "</resources>\n",
        encoding="utf-8",
    )

    anydpi_dir = RES_DIR / "mipmap-anydpi-v26"
    anydpi_dir.mkdir(parents=True, exist_ok=True)
    adaptive_xml = (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
        '    <background android:drawable="@color/ic_launcher_background"/>\n'
        '    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n'
        '    <monochrome android:drawable="@mipmap/ic_launcher_monochrome"/>\n'
        "</adaptive-icon>\n"
    )
    (anydpi_dir / "ic_launcher.xml").write_text(adaptive_xml, encoding="utf-8")
    (anydpi_dir / "ic_launcher_round.xml").write_text(adaptive_xml, encoding="utf-8")

    # Legacy icons & splash logo: center-crop inner 78% so spark and cap clear circular mask comfortably
    crop_ratio = 0.78
    crop_side = int(round(side * crop_ratio))
    c_off = (side - crop_side) // 2
    legacy_src = full_sq.crop((c_off, c_off, c_off + crop_side, c_off + crop_side))

    for folder, px in LEGACY_SIZES.items():
        out_dir = RES_DIR / folder
        out_dir.mkdir(parents=True, exist_ok=True)
        resized = legacy_src.resize((px, px), Image.Resampling.LANCZOS)

        sq_icon = Image.new("RGBA", (px, px), (0, 0, 0, 0))
        sq_icon.paste(resized, (0, 0), make_rounded_mask(px, 0.22))
        sq_icon.save(out_dir / "ic_launcher.png", "PNG", optimize=True)

        rd_icon = Image.new("RGBA", (px, px), (0, 0, 0, 0))
        rd_icon.paste(resized, (0, 0), make_circle_mask(px))
        rd_icon.save(out_dir / "ic_launcher_round.png", "PNG", optimize=True)

    # Branded acrylic dot-grid splash screens across all densities
    for folder, (sw, sh) in SPLASH_SIZES.items():
        out_dir = RES_DIR / folder
        out_dir.mkdir(parents=True, exist_ok=True)
        splash = make_splash(sw, sh, legacy_src)
        splash.save(out_dir / "splash.png", "PNG", optimize=True)

    print("Generated Drawdle Option A adaptive, vector monochrome, legacy icons and aligned splash screens")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
