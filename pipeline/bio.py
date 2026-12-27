"""Biodata from Wikipedia infoboxes: who a player is, and what a team has won.

Read from the same articles as the career records (``records.py``), which finds
them by id. A value this module cannot read plainly is left out: the page then
does not show that line. So is one that our own matches contradict
(:func:`check_player_bio`, :func:`check_team_bio`). Nothing here is worked into
any figure.
"""
from __future__ import annotations

import re
from datetime import date

FORMATS = ("test", "odi", "t20i")
MAX_NICKNAMES, MAX_CLUBS, MAX_TEXT = 4, 24, 120
HEIGHT_CM = (130, 220)

_NOTE = re.compile(r"\{\{\s*(?:efn|sfn|sfnp|sfnm|refn|cn|citation needed|notetag|r|fact)\b", re.IGNORECASE)
_LIST = re.compile(r"\{\{\s*(?:hlist|ubl|ublist|unbulleted list|plainlist|plain list|flatlist|cslist)\s*\|?", re.IGNORECASE)
_BREAK = re.compile(r"<br\s*/?\s*>", re.IGNORECASE)
_YEAR = re.compile(r"\b(1[89]\d\d|20\d\d)\b")


def without_notes(text: str) -> str:
    """The wikitext without its footnote templates, which can nest."""
    while m := _NOTE.search(text):
        depth, i = 0, m.start()
        while i < len(text):
            pair = text[i:i + 2]
            if pair in ("{{", "}}"):
                depth += 1 if pair == "{{" else -1
                i += 2
                if not depth:
                    break
            else:
                i += 1
        text = text[:m.start()] + text[i:]
    return text


def _pieces(value: str) -> list[str]:
    """The entries of a list template, or of a value with breaks or bullets."""
    text = _BREAK.sub("\n", without_notes(value))
    if _LIST.search(text):
        text = re.sub(r"\}\}\s*$", "", _LIST.sub("\n", text).strip())
        text = re.sub(r"\|(?![^\[]*\]\])", "\n", text)
    return [p.strip(" *,;\t") for p in text.split("\n") if p.strip(" *,;\t")]


class Reader:
    """Plain values from one infobox. ``plain`` and ``when`` are records.py's."""

    def __init__(self, box: dict[str, str], plain, when) -> None:
        # records.plain makes every dash an en dash; between letters it was a hyphen.
        self.plain = lambda text: re.sub(r"(?<=[A-Za-z])–(?=[A-Za-z])", "-", plain(text))
        self.box, self.when = box, when

    def text(self, key: str) -> str:
        value = self.plain(re.sub(r",?\s*<br\s*/?\s*>", ", ", without_notes(self.box.get(key, "")), flags=re.I))
        return "" if "\0" in value or len(value) > MAX_TEXT or not re.search(r"\w", value) else value.strip(" ,;")

    def texts(self, key: str) -> list[str]:
        out = [self.plain(p) for p in _pieces(self.box.get(key, ""))]
        return [t for t in out if "\0" not in t and re.search(r"\w", t) and len(t) <= MAX_TEXT]

    def day(self, key: str) -> str | None:
        return self.when(without_notes(self.box.get(key, "")))

    def year(self, key: str) -> int | None:
        found = _YEAR.search(self.box.get(key, ""))
        return int(found.group(1)) if found else None

    def number(self, key: str) -> int | None:
        found = re.fullmatch(r"\d{1,4}", self.text(key))
        return int(found.group()) if found else None


def height_cm(read: Reader) -> int | None:
    def num(text: str) -> float | None:
        m = re.search(r"\d+(?:\.\d+)?", text)
        return float(m.group()) if m else None

    box = read.box
    cm = num(box.get("heightcm", ""))
    metres = num(box.get("heightm", ""))
    # "5.6 ft" can be 5 ft 6 in or 5.6 feet, so a fraction of a foot is not read.
    feet = float(m.group()) if (m := re.fullmatch(r"\s*[4-7]\s*", without_notes(box.get("heightft", "")))) else None
    inches = num(box.get("heightin", "")) or 0
    text = without_notes(box.get("height", ""))
    if m := re.search(r"(\d{3})(?:\.\d+)?\s*(?:&nbsp;)?\|?\s*cm\b", text):
        cm = float(m.group(1))
    elif m := re.search(r"\b([12]\.\d{1,2})\s*(?:&nbsp;)?\|?\s*m\b|\bm\s*=\s*([12]\.\d{1,2})", text):
        metres = float(m.group(1) or m.group(2))
    elif m := (re.search(r"(?<![\d.])([4-7])\s*(?:&nbsp;)?\|?\s*(?:ft|feet|')\W*(\d{1,2}(?:\.\d+)?)?", text)
               or re.search(r"\bft\s*=\s*([4-7])\s*\|\s*in\s*=\s*(\d{1,2}(?:\.\d+)?)", text)):
        feet, inches = float(m.group(1)), float(m.group(2) or 0)
    if cm is None:
        cm = metres * 100 if metres else (feet * 30.48 + inches * 2.54) if feet else None
    return round(cm) if cm and HEIGHT_CM[0] <= cm <= HEIGHT_CM[1] else None


def player_bio(box: dict[str, str], plain, when) -> dict:
    """What an article says about the player; only the keys it has."""
    read = Reader(box, plain, when)
    born, died = read.day("birthdate"), read.day("deathdate")
    out: dict = {
        "fullName": read.text("fullname"),
        "born": born if born and born < date.today().isoformat() else None,
        "birthPlace": read.text("birthplace"),
        "died": died if died and born and died > born else None,
        "heightCm": height_cm(read),
        "nicknames": [n for part in read.texts("nickname") for n in re.split(r",\s*| / ", part)
                      if 1 < len(n) <= 40][:MAX_NICKNAMES],
        "role": read.text("role"),
        "batting": read.text("batting"),
        "bowling": ", ".join(read.texts("bowling"))[:MAX_TEXT],
        "span": read.text("internationalspan"),
    }
    debuts, last = {}, {}
    for fmt in FORMATS:
        for side, target in ((f"{fmt}debut", debuts), (f"last{fmt}", last)):
            day = when(f"{plain(box.get(side + 'date'))} {plain(box.get(side + 'year'))}")
            if day:
                target[fmt] = {"date": day, "against": read.text(f"{side}against")}
        if fmt in debuts and (cap := read.number(f"{fmt}cap")):
            debuts[fmt]["cap"] = cap
    clubs = []
    for n in range(1, MAX_CLUBS + 1):
        if name := read.text(f"club{n}"):
            clubs.append({"name": name, "years": read.text(f"year{n}")})
    out |= {"debuts": debuts, "last": last, "clubs": clubs}
    return {k: v for k, v in out.items() if v}


def check_player_bio(bio: dict, spans: dict[str, tuple[str, str]]) -> dict:
    """The biodata without what the player's innings here contradict.
    ``spans`` has the first and last innings date per format."""
    debuts = {f: d for f, d in bio.get("debuts", {}).items()
              if f not in spans or d["date"] <= spans[f][0]}
    last = {f: d for f, d in bio.get("last", {}).items()
            if f not in spans or d["date"] >= spans[f][1]}
    out = {**bio, "debuts": debuts, "last": last}
    first = min([d["date"] for d in debuts.values()] + [s for s, _e in spans.values()], default="")
    if "born" in bio and first and not 10 <= int(first[:4]) - int(bio["born"][:4]) <= 60:
        out.pop("born")
        out.pop("died", None)
    if "died" in out and any(e > out["died"] for _s, e in spans.values()):
        out.pop("died")
    return {k: v for k, v in out.items() if v}


#: Infobox key -> the tournament, for men and for women.
TITLES = {"male": {"wc": "World Cup", "wt20": "T20 World Cup", "wtc": "World Test Championship"},
          "female": {"wwc": "World Cup", "wwt20": "T20 World Cup", "wc": "World Cup", "wt20": "T20 World Cup"}}
_BEST = (("champion", "won"), ("winner", "won"), ("runner", "final"))


_FORMAT_WORDS = {"test": "test", "tests": "test", "odi": "odi", "odis": "odi", "t20": "t20i", "t20i": "t20i",
                 "t20s": "t20i", "t20is": "t20i"}


def _captains(read: Reader) -> dict[str, str]:
    """Captain per format, or ``all`` when the article names one for the side.
    'A (ODI), B (T20)' in the one field is read as two; anything else with
    several names is left out."""
    named = {fmt: name for fmt, name in (
        ("test", read.text("testcaptain")), ("odi", read.text("odcaptain") or read.text("odicaptain")),
        ("t20i", read.text("t20icaptain"))) if name}
    parts = [re.fullmatch(r"([^()]+?)\s*(?:\(([^()]*)\))?", p) for p in re.split(r",\s*", read.text("captain"))]
    if named or not all(parts):
        return named
    if len(parts) == 1:
        return {"all": parts[0].group(1)}
    found = {_FORMAT_WORDS.get((p.group(2) or "").lower()): p.group(1) for p in parts}
    return {} if None in found or len(found) < len(parts) else found


def _icc(read: Reader) -> tuple[str, int | None]:
    """The side's status in the ICC and since when. Sides that were promoted
    have a numbered pair of fields for each step; the last one stands."""
    status, since = "", None
    for n in ("", "2", "3"):
        if text := read.text(f"iccstatus{n}"):
            status, since = text, read.year(f"iccmemberyear{n}")
    status = re.sub(r"(?i)\s*member(ship)?\b", " member", status).strip().capitalize()
    if status in ("Full", "Associate"):
        status += " member"
    return re.sub(r"\b(odi|t20i|test)\b", lambda m: m.group().upper().replace("TEST", "Test"), status), since


def agreed_status(bios: dict[str, dict]) -> dict[str, dict]:
    """The same bios without an ICC status that is out of date. A country's
    board is the member, so where the articles on its two sides differ one is
    old, usually the women's: then the men's side keeps its own and the other
    shows none. The ICC ended affiliate membership in 2017."""
    kind = {tid: bio.get("iccStatus", "").split(" ")[0] for tid, bio in bios.items()}
    out = {}
    for tid, bio in bios.items():
        men = kind.get(f"{tid[:-2]}-m", "") if tid.endswith("-w") else ""
        old = kind[tid] == "Affiliate" or men not in ("", "Affiliate", kind[tid])
        out[tid] = {k: v for k, v in bio.items() if k not in ("iccStatus", "iccSince")} if old else bio
    return out


def team_bio(box: dict[str, str], gender: str, plain, when) -> dict:
    """What an article says about a national side; only the keys it has."""
    read = Reader(box, plain, when)
    icc_status, icc_since = _icc(read)
    tournaments: dict[str, dict] = {}
    for key, name in TITLES[gender].items():
        entries = read.number(f"{key}apps")
        best = without_notes(box.get(f"{key}best", ""))
        words = read.plain(re.sub(r"\{\{\s*(?:gold|silver|bronze)\d*\s*\}\}", "", best))
        if not entries or name in tournaments or "\0" in words:
            continue
        result = next((r for word, r in _BEST if word in words.lower()), "")
        # An edition over two years is named by the second: "2019–21" and "2019–2021" are 2021.
        ends = re.sub(r"\b(\d\d)\d\d[–-](\d\d)\b", r"\1\2", re.sub(r"\d{4}[–-](?=\d{4})", "", words))
        years = sorted({int(y) for y in _YEAR.findall(ends)})
        tournaments[name] = {"entries": entries, "best": re.sub(r"\s*\(.*", "", words),
                             **({"result": result, "years": years} if result and years else {})}
    out = {
        "nicknames": [n for part in read.texts("nickname") for n in re.split(r",\s*|\s*/\s+", part)][:MAX_NICKNAMES],
        "association": read.text("association"),
        "captains": _captains(read),
        "coach": "; ".join(read.texts("coach"))[:MAX_TEXT],
        "iccStatus": icc_status,
        "iccSince": icc_since,
        "testSince": read.year("teststatusyear"),
        "tournaments": tournaments,
    }
    return {k: v for k, v in out.items() if v}


_EVENTS = ((re.compile(r"(icc )?(men's |women's )?world test championship", re.I), "World Test Championship"),
           (re.compile(r"(icc )?(men's |women's )?(t20 world cup|world twenty20|world t20)", re.I), "T20 World Cup"),
           (re.compile(r"(icc )?(men's |women's )?(cricket )?world cup", re.I), "World Cup"))


def tournament_of(event: str | None) -> str | None:
    """'ICC World Twenty20' -> 'T20 World Cup'; None for a qualifier or any other event."""
    return next((name for pattern, name in _EVENTS if pattern.fullmatch(event or "")), None)


def finals_played(matches: list[dict]) -> dict[tuple[str, str], dict[int, str | None]]:
    """(tournament, gender) -> {year: winning team id} for the finals we hold."""
    out: dict[tuple[str, str], dict[int, str | None]] = {}
    for m in matches:
        name = tournament_of(m["event"]["name"])
        if name and m["event"]["stage"] == "Final":
            result = m["result"]
            by_super_over = next((t["id"] for t in m["teams"] if t["name"] == result["eliminator"]), None)
            out.setdefault((name, m["gender"]), {})[int(m["endDate"][:4])] = result["winnerId"] or by_super_over
    return out


def check_team_bio(bio: dict, team: str, gender: str, finals: dict) -> tuple[dict, list[str]]:
    """The biodata with only the titles our finals do not contradict, plus any
    final won that the article has not caught up with; and what was wrong."""
    wrong = []
    tournaments = {}
    for name, entry in bio.get("tournaments", {}).items():
        held = finals.get((name, gender), {})
        won = {y for y, winner in held.items() if winner == team}
        said = set(entry.get("years", [])) if entry.get("result") == "won" else set()
        false = {y for y in said if held.get(y, team) != team}
        if false or won - said:
            wrong.append(f"{name}: article says won {sorted(said)}, our finals say "
                         f"won {sorted(won)} and not {sorted(false)}")
        years = sorted((said - false) | won)
        if years:
            entry = {**entry, "best": "Champions", "result": "won", "years": years}
        elif false:
            continue
        tournaments[name] = entry
    return {**{k: v for k, v in bio.items() if k != "tournaments"},
            **({"tournaments": tournaments} if tournaments else {})}, wrong


_ARTICLE_NAMES = {"United States of America": "United States", "Turks and Caicos Island": "Turks and Caicos Islands",
                  "St Helena": "Saint Helena"}


def team_name(name: str) -> str:
    """Wikipedia's spelling of one of Cricsheet's team names."""
    return _ARTICLE_NAMES.get(name, name)


def team_article(name: str, gender: str) -> str | None:
    """The article a national side should have; None for the composite sides."""
    if re.search(r"\bXI\b", name):
        return None
    women = "women's " if gender == "female" else ""
    return f"{team_name(name)} {women}national cricket team"
