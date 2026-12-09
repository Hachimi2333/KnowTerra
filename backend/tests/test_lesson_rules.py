import unittest

from scripts.lesson_rules import RULES, budget_rows, register_rules, render_rule_table


class LessonRuleRegistryTests(unittest.TestCase):
    def test_missing_grade_is_rejected_during_registration(self):
        with self.assertRaisesRegex(AssertionError, "Q01.*明确标记等级"):
            register_rules([{"id": "Q01", "recommended_chars": {}}])

    def test_budget_sums_independent_constraints_and_reports_overage(self):
        rules = register_rules([
            {**RULES["Q03"], "recommended_chars": {"hook": 100}},
            {**RULES["G13"], "recommended_chars": {"hook": 85}},
        ])
        row, = budget_rows(rules, {"hook": 150})
        self.assertEqual(row, ("hook", 185, 150, {"Q03": 100, "G13": 85}))
        self.assertIn("超出 35 字；Q03 100 + G13 85", render_rule_table(rules))
