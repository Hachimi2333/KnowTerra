import unittest

from backend.knowterra.bst import BstCase, BstDraft, evaluate, verified_question


class BstTests(unittest.TestCase):
    def test_search_path_and_insertion_parent(self):
        keys = [41, 30, 50, 15, 35, 34, 45, 55]
        missing = evaluate("find", BstCase(keys=keys, target=33))
        self.assertEqual(missing.path, [41, 30, 35, 34])
        inserted = evaluate("insert", BstCase(keys=keys, target=33))
        self.assertEqual(inserted.answer, 34)
        self.assertEqual(inserted.ordered, sorted([*keys, 33]))

    def test_deletion_relinks_successor_child_and_preserves_keys(self):
        keys = [41, 30, 50, 15, 35, 34, 45, 55, 47]
        for strategy, replacement, path in (("successor", 45, [50, 45]), ("predecessor", 35, [30, 35])):
            with self.subTest(strategy=strategy):
                result = evaluate("delete", BstCase(keys=keys, target=41, strategy=strategy))
                self.assertEqual(result.root, replacement)
                self.assertEqual(result.replacement_path, path)
                self.assertEqual(result.ordered, sorted(set(keys) - {41}))
        immediate = evaluate("delete", BstCase(keys=[41, 30, 50, 55], target=41))
        self.assertEqual((immediate.root, immediate.ordered), (50, [30, 50, 55]))

    def test_model_replacement_from_the_wrong_subtree_is_rejected(self):
        draft = BstDraft(keys=[41, 30, 50, 45], target=41, options=[30, 45, 50], answer_index=0)
        with self.assertRaisesRegex(ValueError, r"computed answer \(45\)"):
            verified_question("delete", draft, "lab")
