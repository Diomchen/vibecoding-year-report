"""Build proof sheets from the local, offline end-to-end test run."""

from pathlib import Path
from PIL import Image

output = Path(__file__).resolve().parents[1] / "output"


def sheet(paths, w, dest):
    with Image.open(paths[0]) as im:
        h = round(im.height / im.width * w)
    out = Image.new("RGB", (len(paths) * (w + 14) + 14, h + 28), "#dfdad0")
    for i, p in enumerate(paths):
        with Image.open(p) as im:
            out.paste(im.convert("RGB").resize((w, h), Image.Resampling.LANCZOS), (14 + i * (w + 14), 14))
    out.save(output / dest, quality=92)


if __name__ == "__main__":
    sheet([output / (s + ".png") for s in ("年度称号", "年度短句", "同频时刻")], 398, "海报预览.jpg")
    sheet([output / "qa" / f"p1-{i}.png" for i in (0, 3, 4, 5, 10)], 300, "内页选读.jpg")
