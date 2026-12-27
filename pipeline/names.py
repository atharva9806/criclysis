"""The name to show for a player.

Cricsheet names most players the way a scorecard does: "JE Root", "HE van der
Dussen". The site shows the name people use instead. For players with an
English Wikipedia article or a Wikidata entry (matched by id, never by name:
``records.py``) that is its title. For the others the initials give way to the
full name we hold, shortened to first name and surname when that is plainly
the same name. Where initials are all we hold, they stay. The scorecard name is
kept in any case, as ``scorecardName``.
"""
from __future__ import annotations

import re

_NOTE = re.compile(r"\s+\([^()]*\)$")
_PARTICLE = re.compile(r"[a-z']+")
_INITIALS = re.compile(r"[A-Z]{1,6}")
#: A full name with more words than this is a legal one, not one to show.
MAX_WORDS = 4


def known_name(title: str) -> str:
    """'Steve Smith (cricketer)' -> 'Steve Smith'."""
    return _NOTE.sub("", title.strip())


def spelled_out(scorecard: str, full: str) -> str:
    """'V Kohli' with 'Virat Kohli' -> 'Virat Kohli', 'RS Mooney' with
    'Rhea Sana Mooney' -> 'Rhea Sana Mooney'; without a fuller name the
    scorecard name."""
    plain = _NOTE.sub("", scorecard.strip())       # Cricsheet numbers namesakes: "Mohammad Nawaz (3)"
    initial, _, surname = plain.partition(" ")
    first = full.split()[0] if full.split() else ""
    particles = surname.split()[:-1]
    if (len(initial) == 1 and initial.isupper() and surname and len(first) > 1
            and first[0].upper() == initial and full.lower().endswith(f" {surname.lower()}")
            and all(_PARTICLE.fullmatch(w) for w in particles)):
        return f"{first} {surname}"
    words = full.split()
    if (surname and _INITIALS.fullmatch(initial) and 1 < len(words) <= MAX_WORDS
            and not any(_INITIALS.fullmatch(w.strip(".")) for w in words)):
        return " ".join(words)
    return plain


def display_name(scorecard: str, *, full: str = "", known: str = "") -> str:
    return known or spelled_out(scorecard, full)
