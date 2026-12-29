#!/usr/bin/env python3
"""Generate Android adaptive and legacy launcher icons from native/icon.png."""

from pathlib import Path
import sys
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SRC_ICON = ROOT / "native" / "icon.png"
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
    # Center square if non-square
    left = (w - side) // 2
    top = (h - side) // 2
    full_sq = img.crop((left, top, left + side, top + side))

    # Adaptive foreground (full 108dp canvas; artwork already fits inside 66dp safe circle)
    for folder, px in ADAPTIVE_SIZES.items():
        out_dir = RES_DIR / folder
        out_dir.mkdir(parents=True, exist_ok=True)
        fg = full_sq.resize((px, px), Image.Resampling.LANCZOS)
        fg.save(out_dir / "ic_launcher_foreground.png", "PNG", optimize=True)

    # Adaptive icon XMLs + background color
    values_dir = RES_DIR / "values"
    values_dir.mkdir(parents=True, exist_ok=True)
    (values_dir / "ic_launcher_background.xml").write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n'
        "<resources>\n"
        '    <color name="ic_launcher_background">#F8FAFC</color>\n'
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
        "</adaptive-icon>\n"
    )
    (anydpi_dir / "ic_launcher.xml").write_text(adaptive_xml, encoding="utf-8")
    (anydpi_dir / "ic_launcher_round.xml").write_text(adaptive_xml, encoding="utf-8")

    # Legacy icons: center-crop inner 70% so legacy launchers show balanced proportions
    crop_ratio = 0.70
    crop_side = int(round(side * crop_ratio))
    c_off = (side - crop_side) // 2
    legacy_src = full_sq.crop((c_off, c_off, c_off + crop_side, c_off + crop_side))

    for folder, px in LEGACY_SIZES.items():
        out_dir = RES_DIR / folder
        out_dir.mkdir(parents=True, exist_ok=True)
        resized = legacy_src.resize((px, px), Image.Resampling.LANCZOS)

        sq_icon = Image.new("RGBA", (px, px), (0, 0, 0, 0))
        sq_icon.paste(resized, (0, 0), make_rounded_mask(px, 0.21))
        sq_icon.save(out_dir / "ic_launcher.png", "PNG", optimize=True)

        rd_icon = Image.new("RGBA", (px, px), (0, 0, 0, 0))
        rd_icon.paste(resized, (0, 0), make_circle_mask(px))
        rd_icon.save(out_dir / "ic_launcher_round.png", "PNG", optimize=True)

    print("Generated Android adaptive and legacy launcher icons from native/icon.png")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
