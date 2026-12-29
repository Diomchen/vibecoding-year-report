"""An alternate impression may change the medium, never the evidence."""

import copy
import itertools
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from zoneinfo import ZoneInfo

from folio_fixtures import write

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "agent-yearbook/scripts"))
import folio  # noqa: E402
import poems  # noqa: E402
import voyage  # noqa: E402
import yearbook as y  # noqa: E402


def sample():
    with TemporaryDirectory() as name:
        path = Path(name)
        source = path / "messages.jsonl"
        write(source, "editor")
        reader = y.Reader(path / "empty", 2024, ZoneInfo("Asia/Shanghai"))
        brief = y.summarize(reader.collect([source], use_env=False, only_extra=True))
    return brief, folio.default_edit(brief, folio.observations(brief), poem="早发白帝城")


class VoyageTest(unittest.TestCase):
    def test_every_poem_has_exactly_one_subject(self):
        expected = {a["id"] for a in poems.INSPIRATIONS} | {"sunset-heron"}
        roles = [pid for _, keys in voyage.CAST.values() for pid in keys.split()]
        self.assertCountEqual(expected, roles)
        for pid in expected:
            item = poems.lookup(pid).copy()
            voyage.illuminate(item)
            self.assertIn(item["excerpt"], item["couplet"])
            self.assertIn(item["couplet"], "".join(item["lines"]))
            self.assertTrue(item["subject"] and item["traveller"] in voyage.CAST)
        self.assertEqual(voyage.BY_ID["light-boat"], "junk")
        self.assertEqual(voyage.BY_ID["spring-night-rain"], "drop")

    def test_typography_and_medium_leave_the_reading_intact(self):
        b, draft = sample()
        untouched = copy.deepcopy((b, draft))

        def capture(*args):
            return args

        original, html, css, classic = folio.publish(b, draft, capture, "classic")
        other, new_html, new_css, extra = folio.publish(b, draft, capture)
        self.assertEqual(html, new_html)
        self.assertTrue(new_css.startswith(css))
        self.assertNotIn("const Impressions =", classic)
        self.assertNotIn("const Voyage =", classic)
        self.assertIn("const Impressions =", extra)
        self.assertIn("const Voyage =", extra)
        self.assertEqual(untouched, (b, draft))
        script = other["script"]
        self.assertEqual(script.pop("edition"), "multiverse")
        self.assertEqual(script["poem"]["traveller"], "junk")
        self.assertEqual(script["poem"]["couplet"], "两岸猿声啼不住，轻舟已过万重山。")
        for item in [script["poem"], *script["library"]]:
            for key in ("couplet", "subject", "traveller"):
                del item[key]
        self.assertEqual(
            [scene.pop("medium") for scene in script["scenes"]],
            ["mineral", "paper", "geometry", "ascii", "oil", "comic", "wash", "ink", "line"],
        )
        self.assertEqual(original, other)

    def test_short_books_and_manual_scene_orders(self):
        possibilities = [name for name in voyage.PREFERRED if name not in ("cover", "coda")]
        for k in (1, 3, 7):
            for order in itertools.combinations(possibilities, k):
                self.check_media(order)
        self.check_media(("leaves", "orbit", "leaves", "voices", "orbit", "leaves", "hours"))
        self.check_media(("rift", "hours", "months", "curl", "petals", "orbit", "lights"))

    def check_media(self, order):
        names = ("cover", *order, "coda")
        pages = [{"art": name} for name in names]
        voyage.bind({"poem": poems.lookup("小池").copy(), "library": [], "scenes": pages})
        self.assertEqual(tuple(item["art"] for item in pages), names)
        self.assertEqual(len(pages), len({item["medium"] for item in pages}))
        for item in pages:
            if item["art"] in ("hours", "months", "fleet", "cover", "coda"):
                self.assertEqual(item["medium"], voyage.PREFERRED[item["art"]])
            if item["medium"] == "paper":
                self.assertEqual(item["art"], "fleet")

    def test_fonts_embedded_only_in_alternate_edition(self):
        b, draft = sample()
        for edition in ["classic", "multiverse"]:
            doc = folio.publish(b, draft, y.bind_theatre, edition)
            self.assertNotIn("@@press/", doc)
            self.assertNotIn("HiddenOrchard", doc)
            self.assertNotIn("private-sentence-marker", doc)
            self.assertEqual(doc.count("data:font/woff2;base64,"), 2 if edition == "classic" else 5)
            self.assertEqual("font-family: Matrix" in doc, edition == "multiverse")

    def test_unknown_edition(self):
        with self.assertRaisesRegex(ValueError, "edition"):
            folio.publish(None, None, None, "typo")


if __name__ == "__main__":
    unittest.main()
