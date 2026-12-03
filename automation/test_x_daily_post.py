#!/usr/bin/env python3
"""Tests for x_daily_post.py. Run: python3 automation/test_x_daily_post.py"""
import unittest
from datetime import date, timedelta
import x_daily_post

from x_daily_post import MAX_WEIGHT, compose, weight

DAY = date(2026, 10, 19)


def app(i, sample=False):
    return {"id": f"a{i}", "name": f"アプリ{i}号", "tagline": "冷蔵庫の写真から今夜の献立を三つ提案するアプリ",
            "launch_date": DAY.isoformat(), "sample": sample}


class ComposeTest(unittest.TestCase):
    def test_nothing_to_post(self):
        self.assertIsNone(compose([], DAY, "https://example.jp"))

    def test_samples_are_never_posted(self):
        self.assertIsNone(compose([app(1, sample=True)], DAY, "https://example.jp"))

    def test_fits_the_length_limit_even_with_many_debuts(self):
        for n in (1, 3, 10, 40):
            with self.subTest(n=n):
                text = compose([app(i) for i in range(n)], DAY, "https://example.jp")
                self.assertLessEqual(weight(text), MAX_WEIGHT)
                self.assertIn("https://example.jp/", text)

    def test_weight_counts_cjk_double_and_urls_as_23(self):
        self.assertEqual(weight("あい"), 4)
        self.assertEqual(weight("x https://example.jp/very/long/path"), 1 + 1 + 23)


class SpotlightTest(unittest.TestCase):
    def test_spotlight_rotates_by_date_and_fits(self):
        import json as _j
        apps = [_j.loads(p.read_text(encoding="utf-8")) for p in sorted(x_daily_post.APPS.glob("*.json"))]
        hooks = _j.loads(x_daily_post.HOOKS.read_text(encoding="utf-8"))
        seen = set()
        for n in range(60):
            day = date(2026, 12, 1) + timedelta(days=n)
            for slot in (0, 1):  # 朝と夜
                text = x_daily_post.spotlight(apps, day, "https://ubugoe.jp", hooks, slot)
                self.assertIsNotNone(text)
                self.assertLessEqual(x_daily_post.weight(text), x_daily_post.MAX_WEIGHT)
                self.assertIn("https://ubugoe.jp/app-", text)
                seen.add(text.split("https://ubugoe.jp/app-")[1].split()[0])
        self.assertGreater(len(seen), 50)  # every live operator app comes round

    def test_morning_and_evening_differ_and_both_rotate(self):
        import json as _j
        apps = [_j.loads(p.read_text(encoding="utf-8")) for p in sorted(x_daily_post.APPS.glob("*.json"))]
        hooks = _j.loads(x_daily_post.HOOKS.read_text(encoding="utf-8"))
        seen = []
        for n in range(30):
            day = date(2026, 12, 1) + timedelta(days=n)
            am, pm = (x_daily_post.spotlight(apps, day, "https://ubugoe.jp", hooks, s) for s in (0, 1))
            self.assertNotEqual(am, pm)
            seen += [am, pm]
        self.assertEqual(len(set(seen[:56])), 56)  # 4週間で全部のアプリが一回ずつ出る


class RecruitTest(unittest.TestCase):
    def test_recruit_posts_fit_and_link_to_the_submit_page(self):
        for n in range(6):
            day = date(2026, 12, 6) + timedelta(weeks=n)  # 日曜
            text = x_daily_post.recruit(day, "https://ubugoe.jp")
            self.assertIn("https://ubugoe.jp/submit.html", text)
            self.assertLessEqual(x_daily_post.weight(text), x_daily_post.MAX_WEIGHT)


if __name__ == "__main__":
    unittest.main()
