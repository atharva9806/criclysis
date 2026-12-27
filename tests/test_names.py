"""The name a player is shown by."""
from __future__ import annotations

import unittest

from pipeline.names import display_name, known_name


class DisplayName(unittest.TestCase):
    def test_the_known_name_wins(self):
        self.assertEqual(known_name("Steve Smith (cricketer)"), "Steve Smith")
        self.assertEqual(known_name("David Miller (South African cricketer)"), "David Miller")
        self.assertEqual(display_name("RA Jadeja", full="Ravindrasinh Anirudhsinh Jadeja",
                                      known="Ravindra Jadeja"), "Ravindra Jadeja")
        self.assertEqual(display_name("MS Dhoni", full="Mahendra Singh Dhoni", known="MS Dhoni"), "MS Dhoni")

    def test_without_one_the_full_name_replaces_the_initials(self):
        for scorecard, full, shown in [
                ("V Kohli", "Virat Kohli", "Virat Kohli"),
                ("Q de Kock", "Quinton de Kock", "Quinton de Kock"),
                ("A Someone", "Anna Maria Someone", "Anna Someone"),
                ("DI Dusabemungu", "Diane Ishimwe Dusabemungu", "Diane Ishimwe Dusabemungu"),
                ("TT Aung", "Thae Thae Aung", "Thae Thae Aung"),
                ("A Patmore", "Alexander Shirai-Patmore", "Alexander Shirai-Patmore")]:
            self.assertEqual(display_name(scorecard, full=full), shown)

    def test_what_we_do_not_know_stays(self):
        self.assertEqual(display_name("K Amuge", full="K Amuge"), "K Amuge")
        self.assertEqual(display_name("KJ Stagno", full="Kayron J Stagno"), "KJ Stagno")
        self.assertEqual(display_name("WPUJC Vaas", full="Warnakulasuriya Patabendige Ushantha Joseph Chaminda Vaas"),
                         "WPUJC Vaas")
        self.assertEqual(display_name("Babar Azam", full="Mohammad Babar Azam"), "Babar Azam")
        self.assertEqual(display_name("Mohammad Nawaz (3)"), "Mohammad Nawaz")


if __name__ == "__main__":
    unittest.main()
