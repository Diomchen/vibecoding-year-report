"""Record the bundled fictional book, one live spread per frame, without audio.

Optional authoring dependencies: playwright, pillow and imageio-ffmpeg.
Reads only a fresh isolated editor fixture and makes no requests.
"""

import argparse
from datetime import datetime, timedelta, timezone
import io
from pathlib import Path
import subprocess
import sys
import tempfile

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tests"))
from folio_smoke import fixture, proof  # noqa: E402

# One pass through the story. Leave time for each gesture to finish.
CUES = (0, 2.4, 3.8, 4.8, 6.55, 10.6, 12.05, 13.4, 17.6)
DURATION = 20.4
LOOP_MS = (2130, 1320, 920, 1380, 1480, 1080, 880, 1780, 2060)


def smaller(jpeg):
    with Image.open(io.BytesIO(jpeg)) as src:
        image = src.convert("RGB")
        image.thumbnail((1088, 680), Image.Resampling.LANCZOS)
        return image


def record(out, fps=24, width=1440, webp_only=False):
    height = width * 5 // 8
    out.mkdir(parents=True, exist_ok=True)
    start = datetime(2026, 1, 1, tzinfo=timezone.utc)
    with tempfile.TemporaryDirectory() as scratch, sync_playwright() as pw:
        html = fixture(Path(scratch), "editor", poem="早发白帝城")
        browser = proof.launch(pw)
        page = browser.new_page(offline=True, viewport={"width": width, "height": height})
        errors, frames = [], []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("request", lambda r: errors.append(r.url) if r.url.startswith("http") else None)
        page.clock.install(time=start)
        page.goto(html.resolve().as_uri())
        page.wait_for_selector("#pool[data-ready]")
        page.evaluate("document.fonts.ready")
        page.clock.pause_at(start + timedelta(seconds=24))
        media = page.evaluate("Theatre.data.script.scenes.map(s=>s.medium)")
        if len(media) != len(CUES) or media[4] != "oil" or media[7] != "ink":
            raise ValueError("The sample changed. Review the pointer positions and cut times first.")
        movie = None
        if not webp_only:
            import imageio_ffmpeg

            # Pipe only the offline page's pixels to the encoder, never the desktop.
            movie = subprocess.Popen(
                [
                    imageio_ffmpeg.get_ffmpeg_exe(),
                    "-loglevel",
                    "error",
                    "-y",
                    "-f",
                    "image2pipe",
                    "-framerate",
                    str(fps),
                    "-vcodec",
                    "mjpeg",
                    "-i",
                    "pipe:0",
                    "-an",
                    "-pix_fmt",
                    "yuv420p",
                    "-c:v",
                    "libx264",
                    "-preset",
                    "medium",
                    "-crf",
                    "16",
                    "-movflags",
                    "+faststart",
                    str(out / "voyage.mp4"),
                ],
                stdin=subprocess.PIPE,
            )
        try:
            previous, index = 0, 0
            for n in range(round(DURATION * fps)):
                ms = round(n * 1000 / fps)
                if n:
                    page.clock.fast_forward(ms - previous)
                previous = ms
                if index + 1 < len(CUES) and ms >= round(1000 * CUES[index + 1]):
                    index += 1
                    page.evaluate("i=>Theatre.go(i,false)", index)
                # A real sweep over the hour chart and a flip of the reader's aside.
                if not webp_only:
                    if 7.54 <= n / fps < 9.84:
                        k = (n / fps - 7.54) / 2.3
                        page.mouse.move(width * (0.366 + 0.379 * k * k * (3 - 2 * k)), height * 0.756)
                    if n == round(9.88 * fps):
                        page.mouse.move(2, 2)
                    if n == round(15.13 * fps):
                        page.locator('section[data-scene="aside"] [data-explore]').evaluate("b=>b.click()")
                still = len(frames) == index and ms >= round(1000 * (CUES[index] + 0.73))
                if not still and not movie:
                    continue
                if still:
                    proof.require(
                        page.locator("#pool").get_attribute("data-medium") == media[index]
                        and page.locator("#stage > section:not([hidden])").count() == 1,
                        "Unexpected scene overlap or skipped frame",
                    )
                jpeg = page.screenshot(type="jpeg", quality=96)
                if movie:
                    movie.stdin.write(jpeg)
                if still:
                    frames.append(smaller(jpeg))
                    print(f"{ms / 1000:5.2f}s {media[index]}", flush=True)
        finally:
            if movie:
                movie.stdin.close()
                movie.wait()
            browser.close()
        if errors or (movie and movie.returncode) or len(frames) != len(CUES):
            raise ValueError(f"Preview failed. {errors} / {len(frames)} spreads.")
        frames[0].save(
            out / "voyage.webp",
            save_all=True,
            append_images=frames[1:],
            duration=list(LOOP_MS),
            quality=87,
            loop=0,
            method=5,
        )
        print(f"{out} / {len(frames)} spreads")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=ROOT / "output/preview")
    parser.add_argument("--width", type=int, choices=[1280, 1440, 1600, 1920], default=1440)
    parser.add_argument("--fps", type=int, choices=[20, 24, 30], default=24)
    parser.add_argument("--webp-only", action="store_true")
    args = parser.parse_args()
    record(args.out, args.fps, args.width, args.webp_only)
