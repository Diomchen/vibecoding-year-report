"""Ship only runtime assets and skill instructions; never include a user's output directory."""

import re
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

root = Path(__file__).resolve().parents[1]
skill = root / "agent-yearbook"
out = root / "output/agent-yearbook.zip"
out.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
files = [
    skill / "SKILL.md",
    skill / "agents/openai.yaml",
    skill / "scripts/yearbook.py",
    skill / "scripts/folio.py",
    skill / "scripts/voyage.py",
    skill / "scripts/voice.py",
    skill / "scripts/proof.py",
    skill / "references/editing.md",
    skill / "references/custom.md",
    skill / "scripts/poems.py",
    skill / "scripts/verses.py",
    skill / "scripts/moments.py",
    skill / "scripts/sources.py",
    skill / "scripts/threads.py",
    skill / "references/aesthetic-seed.md",
    skill / "references/cinematography.md",
    skill / "references/content-director.md",
    skill / "references/poster-algorithms.md",
    skill / "references/poster-design-system.md",
    skill / "references/sources.md",
    skill / "references/visual-director.md",
    skill / "references/visual-dramaturgy.md",
    skill / "assets/credits.txt",
    skill / "assets/p5.min.js",
    skill / "assets/poster-shell.html",
]
for pattern in (
    "theatre.html",
    "theatre.css",
    "theatre.js",
    "printmaking.js",
    "folio.js",
    "media.js",
    "voyage.js",
    "voyage.css",
    "folio.css",
    "mineral.js",
    "report.html",
    "report.css",
    "report.js",
    "score.js",
    "landscape.js",
    "pond.js",
    "storystage.js",
    "postcard.js",
    "press/pulp.webp",
    "press/*.woff2",
):
    assets = sorted((skill / "assets").glob(pattern))
    if not assets:
        raise FileNotFoundError(pattern)
    files.extend(assets)
version = re.search(r'^VERSION = "([0-9.]+(?:-[a-z0-9.]+)?)"', (skill / "scripts/yearbook.py").read_text(), re.M)[1]
if f'version: "{version}"' not in (skill / "SKILL.md").read_text():
    raise ValueError("Version mismatch with SKILL.md")
with ZipFile(out, "w", compression=ZIP_DEFLATED) as z:
    z.comment = f"Agent Yearbook v{version}".encode()
    for file in files:
        if file.is_symlink() or not file.resolve().is_relative_to(skill):
            raise ValueError("Unexpected path in bundle")
        z.write(file, file.relative_to(root))
with ZipFile(out) as bundle:
    if bundle.testzip() is not None:
        raise ValueError("Corrupted package")
out.with_suffix(".skill").write_bytes(out.read_bytes())
print(f"v{version}", out, out.with_suffix(".skill"))
