import sys
from pathlib import Path

from PIL import Image

for n in sys.argv[1:]:
    sample = Image.open(f"output/qa/p{n}-0.png")
    w = 440 if sample.width > sample.height else 213
    h = round(sample.height / sample.width * w)
    count = int(Path(f"output/qa/count{n}.txt").read_text())
    cols = 4 if n not in ("1", "3", "5", "6") else 6
    c = Image.new("RGB", (w * cols, h * ((count + cols - 1) // cols)), "#ded9ce")
    for i in range(count):
        im = Image.open(f"output/qa/p{n}-{i}.png")
        c.paste(im.resize((w, h)), (i % cols * w, i // cols * h))
    c.save(f"output/qa/matrix{n}.jpg", quality=93)
