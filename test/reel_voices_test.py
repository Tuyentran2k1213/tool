import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "media-worker"))
from speech import PRESET, speaker_plan


class SpeakerSelection(unittest.TestCase):
    bank = [PRESET, "Trúc Ly", "Thiện Minh", "Mai Anh"]

    def test_sequence_uses_explicit_order_and_independent_narrator(self):
        chosen = ["Mai Anh", "Trúc Ly"]
        data = {"narratorVoice":"Thiện Minh", "commentVoices":chosen}
        self.assertEqual(speaker_plan(self.bank, data, 5), ["Thiện Minh", *chosen, *chosen, chosen[0]])
        self.assertEqual(speaker_plan(self.bank, {"commentVoices":["Mai Anh"]}, 2), [PRESET, "Mai Anh", "Mai Anh"])

    def test_shuffle_is_reproducible_across_retries_and_exhausts_each_cycle(self):
        data = {"voiceMode":"random", "voiceSeed":"same-reel", "commentVoices":self.bank[1:]}
        plan = speaker_plan(self.bank, data, 18)
        self.assertEqual(plan, speaker_plan(self.bank, data, 18))
        for start in range(1,19,3):
            self.assertEqual(set(plan[start:start+3]), set(data["commentVoices"]))
            self.assertNotEqual(plan[start], plan[start-1])

    def test_missing_or_empty_custom_list_is_rejected(self):
        for fields in [{"narratorVoice":"missing"}, {"commentVoices":["missing"]}, {"commentVoices":[]}]:
            with self.assertRaises(ValueError):
                speaker_plan(self.bank, fields, 5)
        self.assertEqual(speaker_plan(self.bank, {}, 1),[PRESET, "Trúc Ly"])


if __name__ == "__main__":
    unittest.main()
