import json
import unittest
from pathlib import Path

from knowterra.atlas_recipes import CATALOGUE, PADS, assemble, resolve_world, valid_choices


class AtlasAssemblyTests(unittest.TestCase):
    def test_assets_match_all_anchors(self):
        directory = Path(__file__).resolve().parents[2]/"frontend/src/asset-lab/models"
        coasts = json.loads((directory/"coasts.json").read_text())
        for shape, (x, z) in zip(CATALOGUE["shape"], PADS, strict=True):
            a, b = coasts[shape]["anchor"]
            self.assertAlmostEqual(a, x, places=5)
            self.assertAlmostEqual(b, z, places=5)
        for key in ("shape", "landmark", "flora"):
            for name in CATALOGUE[key]:
                if name != "E01":  # original woodland is part of the coast
                    for suffix in [".glb", "-far.glb"]:
                        self.assertTrue((directory/(name+suffix)).is_file())

    def test_replay_extension_and_slot_isolation(self):
        scopes = {"root": ["a", "b", "c"], "a": ["d", "e"]}
        before = resolve_world("seed", scopes)
        self.assertEqual(before, resolve_world("seed", scopes))
        self.assertNotEqual(before, resolve_world("other", scopes))
        scopes["root"].insert(0, "new")
        after = resolve_world("newseed", scopes, {"a": {"ground": "C04"}}, json.loads(json.dumps(before)))
        for key, island in before["islands"].items():
            self.assertEqual(after["islands"][key], island)
        for seed in range(20):
            base = assemble(seed, "a", {}, set(), set())
            actual = assemble(seed, "a", {"landmark": "D07"}, set(), set())
            self.assertEqual(actual, dict(base, landmark="D07"))

    def test_extremes_and_unknown_ids(self):
        for value in [None, [], "https://invalid", {}, {"ground": [], "shape": "A00", "script": "x"}]:
            self.assertEqual(valid_choices(value), {})
        for n in range(1, 9):
            chosen = {key: list(ids)[n-1] for key, ids in CATALOGUE.items()}
            chosen.update(shape="A02", flora="E03", ground="C02")
            self.assertEqual(assemble("seed", "a", chosen, set(), set()), chosen)
        for invalid in ["F06", "F02", "F77", {}, []]:
            actual = assemble("s", "i", {"feature": invalid, "shape": "A07", "landmark": "D08"}, set(), set())
            self.assertEqual((actual["shape"], actual["landmark"]), ("A07","D08"))
            self.assertNotIn(actual["feature"], ("F02", "F06"))

    def test_batch_uniqueness_and_exhaustion(self):
        ids = [str(n) for n in range(75)]
        proposals = {key: {"landmark": "D03", "shape": "A01"} for key in ids}
        for seed in range(32):
            world = resolve_world(seed, {"root": ids}, proposals)
            islands = list(world["islands"].values())
            pairs = [(i["choices"]["shape"], i["choices"]["landmark"]) for i in islands]
            self.assertEqual(len(set(pairs[:64])), 64)
            self.assertEqual(len(set(i["choices"]["ground"] for i in islands[:8])), 8)
            self.assertEqual(len(set(tuple(i["position"]) for i in islands)), len(ids))
            for island in islands:
                self.assertEqual(len(valid_choices(island["choices"])),7)
                if len(island["mounts"]["feature"]) == 2:
                    self.assertEqual(island["choices"]["shape"], "A02")
