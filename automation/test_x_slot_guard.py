#!/usr/bin/env python3
"""Tests for x_slot_guard.decide. Run: cd automation && python3 -m unittest test_x_slot_guard"""
import unittest
from datetime import datetime
from x_slot_guard import JST, decide

def at(h, m=0):
    return datetime(2026, 12, 1, h, m, tzinfo=JST)

class DecideTest(unittest.TestCase):
    def test_slot_comes_from_the_cron_not_the_clock(self):
        self.assertEqual(decide("5 23 * * *", "", at(13), False)[:2], (0, True))   # 朝の回が5時間遅れても朝
        self.assertEqual(decide("35 12 * * *", "", at(22), False)[:2], (1, True))
    def test_backup_skips_when_already_posted(self):
        self.assertEqual(decide("35 0 * * *", "", at(9, 40), True)[:2], (0, False))
        self.assertEqual(decide("35 12 * * *", "", at(21, 40), True)[:2], (1, False))
    def test_far_too_late_runs_do_not_post(self):
        self.assertFalse(decide("5 23 * * *", "", at(19, 30), False)[1])
        self.assertFalse(decide("5 11 * * *", "", at(1), False)[1])
    def test_manual_runs_post_the_chosen_slot(self):
        self.assertEqual(decide("", "1", at(10), True)[:2], (1, True))
        self.assertEqual(decide("", "", at(22), True)[:2], (0, True))

if __name__ == "__main__":
    unittest.main()
