import json
import pathlib
import sys
import unittest
from datetime import date

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import ig_reel  # noqa: E402
import x_daily_post  # noqa: E402


class IgReelTest(unittest.TestCase):
    def setUp(self):
        self.apps = ig_reel.load_apps()
        self.hooks = json.loads(ig_reel.HOOKS.read_text(encoding="utf-8"))

    def test_same_app_as_x_evening(self):
        for d in (date(2026, 12, 15), date(2027, 1, 3), date(2027, 6, 30)):
            a = ig_reel.pick(self.apps, d, self.hooks)
            x = x_daily_post.spotlight(self.apps, d, "https://ubugoe.jp", self.hooks, slot=1)
            self.assertIn(f"/app-{a['id']}", x)

    def test_caption(self):
        a = next(x for x in self.apps if x["id"] == "bento")
        c = ig_reel.caption(a, self.hooks["bento"])
        self.assertIn("お弁当ローテ", c)
        self.assertIn("ubugoe.jp", c)
        self.assertLessEqual(len(c), 2200)          # Instagram のキャプションの上限
        self.assertLessEqual(c.count("#"), 30)      # ハッシュタグの上限

    def test_every_hook_fits_without_breaking_a_phrase(self):
        font = ig_reel.jp_font(64)
        for k, hook in self.hooks.items():
            self.assertIsNotNone(ig_reel.wrap(hook, font, ig_reel.W - 160, strict=True), k)


if __name__ == "__main__":
    unittest.main()
