"""The name to show for a player.

Cricsheet names most players the way a scorecard does: "JE Root", "HE van der
Dussen". The site shows the name people use instead. For players with an
English Wikipedia article (matched by id, never by name: ``records.py``) that
is the article's title. For the others a single initial is spelled out when
the full name we hold is plainly the same name; otherwise the scorecard name
stays. It is kept in any case, as ``scorecardName``.
"""
from __future__ import annotations

import re

_NOTE = re.compile(r"\s+\([^()]*\)$")
_PARTICLE = re.compile(r"[a-z']+")


def known_name(title: str) -> str:
    """'Steve Smith (cricketer)' -> 'Steve Smith'."""
    return _NOTE.sub("", title.strip())


def spelled_out(scorecard: str, full: str) -> str:
    """'V Kohli' with 'Virat Kohli' -> 'Virat Kohli'. Anything less plain
    ('KL Rahul', 'RG Sharma', 'B Sai Sudharsan') keeps the scorecard name."""
    plain = _NOTE.sub("", scorecard.strip())       # Cricsheet numbers namesakes: "Mohammad Nawaz (3)"
    initial, _, surname = plain.partition(" ")
    first = full.split()[0] if full.split() else ""
    particles = surname.split()[:-1]
    if (len(initial) == 1 and initial.isupper() and surname and len(first) > 1
            and first[0].upper() == initial and full.lower().endswith(f" {surname.lower()}")
            and all(_PARTICLE.fullmatch(w) for w in particles)):
        return f"{first} {surname}"
    return plain


def display_name(scorecard: str, *, full: str = "", title: str = "") -> str:
    return known_name(title) if title else spelled_out(scorecard, full)
