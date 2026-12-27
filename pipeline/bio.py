"""Biodata from Wikipedia infoboxes: who a player is, and what a team has won.

Read from the same articles as the career records (``records.py``), which finds
them by id. A value this module cannot read plainly is left out: the page then
does not show that line. So is one that our own matches contradict
(:func:`check_player_bios`, :func:`check_player_bio`, :func:`check_team_bio`).
Nothing here is worked into any figure.
"""
from __future__ import annotations

import re
from collections import Counter, defaultdict
from datetime import date, timedelta
from typing import NamedTuple

from .config import BOWLING_TYPES
from .styles import normalise_batting_style, normalise_bowling_style

FORMATS = ("test", "odi", "t20i")
MAX_NICKNAMES, MAX_CLUBS, MAX_TEXT = 4, 24, 120
HEIGHT_CM = (130, 220)

_NOTE = re.compile(r"\{\{\s*(?:efn|sfn|sfnp|sfnm|refn|cn|citation needed|notetag|r|fact)\b", re.IGNORECASE)
#: Hlist, plainlist, unbulleted list ... and the short names of those that do not end in "list".
_LIST = re.compile(r"\{\{\s*(?:[a-z -]*list|ubl|(?:un)?bulleted|comma[ -]separated entries)\s*(?=[|}])", re.IGNORECASE)
_BREAK = re.compile(r"<br\s*/?\s*>", re.IGNORECASE)
_YEAR = re.compile(r"\b(1[89]\d\d|20\d\d)\b")
_MARKUP = re.compile(r"\{\{|\}\}|\[\[|\]\]|\||\0")     # NUL marks a template records.plain does not know
_NOTHING = re.compile(r"none|nil|n/?a|unknown|not known|tb[acd]", re.IGNORECASE)
#: A composite side such as the ICC World XI: nobody's country.
_XI = re.compile(r"\bXI\b")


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


def split_params(text: str, start: int) -> tuple[list[str], int] | None:
    """The parameters of the template whose name ends at ``start``, and where
    it ends. Pipes in links and in templates inside it are left alone. None
    when it is never closed."""
    params: list[str] = []
    piece_start = i = start
    braces, links = 0, 0
    while i < len(text):
        pair = text[i:i + 2]
        if pair == "{{":
            braces += 1
            i += 2
        elif pair == "}}":
            if braces == 0:
                return [*params, text[piece_start:i]], i + 2
            braces -= 1
            i += 2
        elif pair == "[[":
            links += 1
            i += 2
        elif pair == "]]":
            links = max(0, links - 1)
            i += 2
        elif text[i] == "|" and not braces and not links:
            params.append(text[piece_start:i])
            i += 1
            piece_start = i
        else:
            i += 1
    return None


def _pieces(value: str) -> list[str]:
    """The entries of a list template, or of a value with breaks or bullets."""
    text = _BREAK.sub("\n", without_notes(value))
    while (m := _LIST.search(text)) and (found := split_params(text, m.end())):
        entries = [p for p in found[0] if not re.match(r"\s*\w+\s*=", p)]     # "class=..." styles the list
        text = "\n".join([text[:m.start()], *entries, text[found[1]:]])
    return [p.strip(" *,;\t") for p in text.split("\n") if p.strip(" *,;\t")]


def fit_to_show(text: str) -> bool:
    """False for a value with wiki markup left in it, and for one that says there is nothing to say."""
    return bool(re.search(r"\w", text)) and not _MARKUP.search(text) and not _NOTHING.fullmatch(text.strip(" .,()–"))


class Reader:
    """Plain values from one infobox. ``plain`` and ``when`` are records.py's."""

    def __init__(self, box: dict[str, str], plain, when) -> None:
        # records.plain makes every dash an en dash; between letters it was a hyphen.
        self.plain = lambda text: re.sub(r"(?<=[A-Za-z])–(?=[A-Za-z])", "-", plain(text))
        self.box, self.when = box, when

    def text(self, key: str) -> str:
        value = self.plain(re.sub(r",?\s*<br\s*/?\s*>", ", ", without_notes(self.box.get(key, "")), flags=re.I))
        return value.strip(" ,;") if len(value) <= MAX_TEXT and fit_to_show(value) else ""

    def texts(self, key: str) -> list[str]:
        out = [self.plain(p) for p in _pieces(self.box.get(key, ""))]
        return [t for t in out if len(t) <= MAX_TEXT and fit_to_show(t)]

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


_SPAN = re.compile(r"(\d{4})(?:\s*–\s*(\d{4}|\d\d|present))?(?!\d)", re.IGNORECASE)


def span_years(text: str) -> tuple[int, int | None] | None:
    """The first and last year in '2006–2009, 2012–14'; no last one while the career goes on."""
    start, ends = 0, []
    for first, last in _SPAN.findall(text):
        year = int(first)
        start = min(start or year, year)
        if not last.isdigit():
            ends.append(None if last else year)
        else:
            end = int(last) if len(last) == 4 else year - year % 100 + int(last)
            ends.append(end if end >= year else end + 100)      # "1999–02"
    return (start, None if None in ends else max(ends)) if ends else None


def _span(read: Reader, countries: list[str]) -> str:
    """The years of the international career. An infobox gives each country's
    in a field of its own: together they are one span, unless one is missing."""
    given = [read.text(key) for n in ("", "2", "3") if read.box.get(key := f"internationalspan{n}")]
    if len(given) < 2 and len(countries) < 2:
        return "".join(given)
    if len(given) < len(countries) or not all(_SPAN.fullmatch(text) for text in given):
        return ""
    start, end = span_years(", ".join(given))
    return str(start) if start == end else f"{start}–{end or 'present'}"


def player_bio(box: dict[str, str], plain, when) -> dict:
    """What an article says about the player; only the keys it has. A second
    country is under ``countries``, for :func:`check_player_bios` to take out."""
    read = Reader(box, plain, when)
    today = date.today().isoformat()
    countries = [read.text(key) or "?" for n in ("", "2", "3") if box.get(key := f"country{n}")]
    countries = [name for name in countries if not _XI.search(name)]
    born, died = read.day("birthdate"), read.day("deathdate")
    out: dict = {
        "fullName": read.text("fullname"),
        "born": born if born and born < today else None,
        "birthPlace": read.text("birthplace"),
        "died": died if died and born and died > born else None,
        "heightCm": height_cm(read),
        "nicknames": [n for part in read.texts("nickname") for n in re.split(r",\s*| / ", part)
                      if 1 < len(n) <= 40][:MAX_NICKNAMES],
        "role": read.text("role"),
        "batting": read.text("batting"),
        "bowling": ", ".join(read.texts("bowling"))[:MAX_TEXT],
        "span": _span(read, countries),
        "countries": countries if len(countries) > 1 else [],
    }
    debuts, last = {}, {}
    for fmt in FORMATS:
        for side, target in ((f"{fmt}debut", debuts), (f"last{fmt}", last)):
            day = when(f"{plain(box.get(side + 'date'))} {plain(box.get(side + 'year'))}")
            if day and day <= today:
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


# ---------------------------------------------------------------------------
# The biodata of everyone against our matches (called by the build)
# ---------------------------------------------------------------------------
class Played(NamedTuple):
    """A match of ours in which a player was in the side, at the crease or not."""

    start: str
    end: str
    side: str
    against: str


class Career(NamedTuple):
    """What we hold on a player, to check their biodata with."""

    gender: str
    played: dict[str, list[Played]]     # per format
    record: dict | None = None          # the article's career figures (records.parse_article)
    hand: str = ""                      # ours (enrich.py)
    style: str = ""

    def countries(self) -> set[str]:
        return {m.side for played in self.played.values() for m in played if not _XI.search(m.side)}


#: Matches that start within so many days are not always numbered in order, and a last match may be dated by its last day.
_MARGIN = {"test": 5, "odi": 1, "t20i": 1}


class Held:
    """The matches we hold: can one that we lack have been played on a day?"""

    def __init__(self, matches: list[dict]) -> None:
        self.days: dict[tuple[str, str, str], list[tuple[str, str]]] = defaultdict(list)
        self.numbers: dict[tuple[str, str], list[tuple[str, int]]] = defaultdict(list)
        for m in matches:
            for team in m["teams"]:
                self.days[m["format"], m["gender"], team["name"]].append((m["startDate"], m["endDate"]))
            if m["matchTypeNumber"]:
                self.numbers[m["format"], m["gender"]].append((m["startDate"], m["matchTypeNumber"]))

    def played_on(self, day: str, fmt: str, gender: str, side: str) -> bool:
        return any(start <= day <= end for start, end in self.days.get((fmt, gender, side), ()))

    def newest(self, fmt: str, gender: str) -> str:
        return max((start for start, _n in self.numbers.get((fmt, gender), ())), default="")

    def may_lack(self, day: str, fmt: str, gender: str) -> bool:
        """Official matches are numbered in order, so one that we lack leaves a
        number out: False when none is missing around that day."""
        numbers, margin = self.numbers.get((fmt, gender), []), timedelta(days=_MARGIN[fmt])
        first, last = ((date.fromisoformat(day) + d).isoformat() for d in (-margin, margin))
        before = max((n for start, n in numbers if start < first), default=None)
        after = min((n for start, n in numbers if start > last), default=None)
        if before is None or after is None or before >= after:
            return True
        return bool(set(range(before + 1, after)) - {n for _start, n in numbers})


def _same_side(a: str, b: str) -> bool:
    a, b = (team_name(re.sub(r"(?i)\s+women('s)?$", "", name)).lower() for name in (a, b))
    return a == b


def _can_be(day: str, fmt: str, last: str | None, career: Career, held: Held) -> bool:
    """Can the player have played on a day on which no match of theirs here was?
    ``last`` is the date the article gives for their last match in the format."""
    countries, mine = career.countries(), career.played.get(fmt, [])
    # Their side's match of that day is here, and they were not in it.
    if len(countries) == 1 and held.played_on(day, fmt, career.gender, *countries):
        return False
    if not held.may_lack(day, fmt, career.gender):
        return False
    # As many matches here as the article counts up to its own date or last
    # match: we lack none. With fewer than ours it is out of date, and says nothing.
    record = career.record or {}
    count = record.get("formats", {}).get(fmt, {}).get("matches")
    until = min(filter(None, (record.get("asOf"), last, held.newest(fmt, career.gender))), default="")
    return not count or day > until or count != sum(m.start <= until for m in mine)


def check_dates(bio: dict, career: Career, held: Held) -> dict:
    """The biodata with only first and last matches that ours allow. One that
    we hold has our first day and opponent; an opponent that is the player's
    own side is left empty."""
    out = dict(bio)
    own = career.countries() | set(bio.get("countries", []))
    for key in ("debuts", "last"):
        kept = {}
        for fmt, entry in bio.get(key, {}).items():
            day, against = entry["date"], entry["against"]
            mine = sorted(career.played.get(fmt, []))
            if those := [m for m in mine if m.start <= day <= m.end]:
                day = those[0].start
                named = [m.against for m in those if _same_side(m.against, against)]
                against = (named or [m.against for m in those])[0] if named or len(those) == 1 else ""
            elif not _can_be(day, fmt, bio.get("last", {}).get(fmt, {}).get("date"), career, held):
                continue
            elif any(_same_side(against, side) for side in own):
                against = ""
            if mine and (day > mine[0].start if key == "debuts" else day < mine[-1].start):
                continue
            kept[fmt] = {**entry, "date": day, "against": against}
        out[key] = kept
    return out


def check_span(bio: dict, career: Career) -> dict:
    """The biodata without a career span that leaves out a year of ours."""
    years = [int(m.start[:4]) for played in career.played.values() for m in played]
    span = span_years(bio.get("span", ""))
    if span and (not years or span[0] <= min(years) and (span[1] or 9999) >= max(years)):
        return bio
    return {k: v for k, v in bio.items() if k != "span"}


def check_styles(bio: dict, hand: str, style: str) -> dict:
    """The biodata without a batting or bowling line that is at odds with our
    own on left or right, or on pace or spin: the page then shows ours."""
    def kind(bowling_type: str) -> tuple[str, str]:
        return BOWLING_TYPES[bowling_type]["arm"], BOWLING_TYPES[bowling_type]["family"]

    out = dict(bio)
    if hand and normalise_batting_style(bio.get("batting", "")) not in ("", hand):
        del out["batting"]
    said = {normalise_bowling_style(text) for text in re.split(r"[,;/]", bio.get("bowling", ""))} - {""}
    if style in BOWLING_TYPES and said and kind(style) not in map(kind, said):
        del out["bowling"]
    return out


def _capped_by(fmt: str, bio: dict, career: Career) -> str | None:
    """The country a cap number is from. For a player of two, only when every
    match of theirs in the format, from the debut on, was for the one."""
    countries, mine = career.countries(), career.played.get(fmt, [])
    debut = next((m.side for m in mine if m.start == bio["debuts"][fmt]["date"]), "")
    if _XI.search(debut):
        return None
    if len(countries) == 1 and not bio.get("countries"):
        return next(iter(countries))
    return debut if {m.side for m in mine if not _XI.search(m.side)} == {debut} else None


def caps_in_order(caps: list[tuple[str, int]]) -> set[int]:
    """Of one country's (debut date, cap) pairs, the caps that rise with the
    date: the largest such set, without those that another one as large leaves
    out. A cap that two players share is nobody's."""
    given = Counter(cap for _day, cap in caps)
    caps = sorted((day, cap) for day, cap in caps if given[cap] == 1)      # one day's debuts by cap: any order is right
    up, down = [1] * len(caps), [1] * len(caps)      # the longest run that ends, and that starts, at each
    for i, (_day, cap) in enumerate(caps):
        up[i] += max((up[j] for j in range(i) if caps[j][1] < cap), default=0)
    for i in reversed(range(len(caps))):
        down[i] += max((down[j] for j in range(i + 1, len(caps)) if caps[j][1] > caps[i][1]), default=0)
    longest = [i for i in range(len(caps)) if up[i] + down[i] - 1 == max(up)]
    places = Counter(up[i] for i in longest)
    return {caps[i][1] for i in longest if places[up[i]] == 1}


def check_caps(bios: dict[str, dict], careers: dict[str, Career]) -> dict[str, dict]:
    """The same bios without a cap number that cannot be right. A country gives
    them in the order of debut, for men and women and each format apart."""
    given: dict[tuple, list[tuple[str, int, str]]] = defaultdict(list)
    for pid, bio in bios.items():
        for fmt, debut in bio.get("debuts", {}).items():
            if "cap" in debut and (country := _capped_by(fmt, bio, careers[pid])):
                given[country, careers[pid].gender, fmt].append((debut["date"], debut["cap"], pid))
    right = set()
    for (_country, _gender, fmt), caps in given.items():
        good = caps_in_order([(day, cap) for day, cap, _pid in caps])
        right |= {(pid, fmt) for _day, cap, pid in caps if cap in good}
    return {pid: {**bio, "debuts": {fmt: {k: v for k, v in debut.items() if k != "cap" or (pid, fmt) in right}
                                    for fmt, debut in bio.get("debuts", {}).items()}}
            for pid, bio in bios.items()}


def check_player_bios(bios: dict[str, dict], careers: dict[str, Career],
                      matches: list[dict]) -> tuple[dict[str, dict], Counter]:
    """Everyone's biodata without what our data contradicts, and how many
    values of each kind that took out or put right."""
    held = Held(matches)
    out = {pid: check_styles(check_span(check_dates(bio, careers[pid], held), careers[pid]),
                             careers[pid].hand, careers[pid].style) for pid, bio in bios.items()}
    out = check_caps(out, careers)
    counts: Counter = Counter()
    for pid, bio in bios.items():
        new = out[pid]
        counts.update(f"{key} left out" for key in ("span", "batting", "bowling") if key in bio and key not in new)
        for key, name in (("debuts", "debut"), ("last", "last match")):
            for fmt, old in bio.get(key, {}).items():
                entry = new[key].get(fmt)
                if entry is None:
                    counts[f"{name} left out"] += 1
                    continue
                counts["cap left out"] += "cap" in old and "cap" not in entry
                counts["date put right"] += old["date"] != entry["date"]
                counts["opponent put right"] += old["against"] != entry["against"]
    return {pid: {k: v for k, v in bio.items() if v and k != "countries"} for pid, bio in out.items()}, +counts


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
        if not entries or name in tournaments or not fit_to_show(words):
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
#: The matches of one edition of a tournament fall within this.
EDITION = timedelta(days=62)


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


def editions_played(matches: list[dict]) -> Counter:
    """(tournament, gender, team id) -> the editions that the matches we hold are from."""
    days: dict[tuple[str, str, str], list[str]] = defaultdict(list)
    for m in matches:
        if name := tournament_of(m["event"]["name"]):
            for team in m["teams"]:
                days[name, m["gender"], team["id"]].append(m["startDate"])
    out: Counter = Counter()
    for key, starts in days.items():
        until = ""
        for day in sorted(starts):
            if day > until:
                out[key] += 1
                until = (date.fromisoformat(day) + EDITION).isoformat()
    return out


def check_team_bio(bio: dict, team: str, gender: str, finals: dict, editions: Counter) -> tuple[dict, list[str]]:
    """The biodata with only the titles our finals do not contradict, plus any
    final won that the article has not caught up with, and without a number of
    tournaments below what we hold matches from; and what was wrong."""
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
        if (held_from := editions[name, gender, team]) > entry["entries"]:
            wrong.append(f"{name}: article says played in {entry['entries']}, we hold matches from {held_from}")
            entry = {k: v for k, v in entry.items() if k != "entries"}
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
