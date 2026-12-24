#!/usr/bin/env python3
"""Makes the small copies the lists show: diagrams/thumbs/<name>.webp. Run after adding or changing a diagram.
Needs Pillow. Run: python3 tools/diagrams/make_thumbs.py"""
import pathlib
from PIL import Image

root = pathlib.Path(__file__).resolve().parents[2] / 'diagrams'
out = root / 'thumbs'
out.mkdir(exist_ok=True)
made = 0
for src in sorted(p for p in root.iterdir() if p.suffix in ('.png', '.jpg')):
    to = out / (src.stem + '.webp')
    if to.exists() and to.stat().st_mtime >= src.stat().st_mtime:
        continue
    img = Image.open(src).convert('RGB')
    img.thumbnail((252, 252), Image.LANCZOS)
    img.save(to, 'WEBP', quality=82, method=6)
    made += 1
print(f'{made} small copies made, {len(list(out.iterdir()))} in all')
