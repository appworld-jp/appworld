#!/usr/bin/env python3
"""Tests for x_slot_guard.decide. Run: cd automation && python3 -m unittest test_x_slot_guard"""
import unittest
from datetime import datetime
from x_slot_guard import JST, decide, slot_of

def at(h, m=0):
    return datetime(2026, 12, 1, h, m, tzinfo=JST)

class DecideTest(unittest.TestCase):
    def test_slot_comes_from_the_current_time(self):
        self.assertEqual(slot_of(at(8, 7)), 0)
        self.assertEqual(slot_of(at(19, 59)), 0)
        self.assertEqual(slot_of(at(20, 7)), 1)
        self.assertIsNone(slot_of(at(3)))
    def test_posts_once_per_slot(self):
        self.assertEqual(decide(False, "", at(8, 7), set())[:2], (0, True))
        self.assertEqual(decide(False, "", at(8, 27), {0})[:2], (0, False))
        self.assertEqual(decide(False, "", at(20, 7), {0})[:2], (1, True))
        self.assertEqual(decide(False, "", at(21, 7), {0, 1})[:2], (1, False))
    def test_late_morning_still_posts_but_not_at_night(self):
        self.assertEqual(decide(False, "", at(13), set())[:2], (0, True))
        self.assertFalse(decide(False, "", at(2), set())[1])
    def test_manual_runs_post_the_chosen_slot(self):
        self.assertEqual(decide(True, "1", at(10), {0, 1})[:2], (1, True))

if __name__ == "__main__":
    unittest.main()
