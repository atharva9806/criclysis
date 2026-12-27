"""Full career records from Wikipedia, checked against our own figures.

Cricsheet has no ball-by-ball data for some matches: it withholds Afghanistan
men's matches, and older matches were never recorded ball by ball. So a career
total worked out from it can be lower than the official one (V Kohli's only
T20I hundred was against Afghanistan). This step reads each player's career
figures from the infobox of their English Wikipedia article and compares them
with ours, format by format.

How a player is matched: Cricsheet's people register gives the ESPNcricinfo
id, Wikidata's P2697 gives the item with that id, and the item names the
article. Ids only, never names, and anything ambiguous is skipped
(``photos.match_people``).

What is trusted: Wikipedia is edited by volunteers, so a format's figures are
used only when they agree with each other (:func:`problems`) and with ours
(:func:`compare`): more matches than ours, and no figure lower. In every other
case the site keeps its own figures, and disagreements are listed on the site's
fact-check page.

The same articles give each player's biodata, and the articles of the national
sides theirs (``bio.py``). Awards are Wikidata's.

Network: two SPARQL queries and one MediaWiki API call per 50 articles, serial,
two seconds apart, with a budget. An outage means cached records or none, never
a failed build.
"""
from __future__ import annotations

import json
import logging
import re
import time
import urllib.parse
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import NamedTuple

from . import net
from .bio import agreed_status, player_bio, team_article, team_bio, team_name
from .config import CACHE_DIR
from .names import known_name
from .photos import (CRICINFO_PROPERTY, FORMATTER_HOST, MAX_URL_LENGTH, USER_AGENT,
                     WIKIDATA_SPARQL, _brief, _counts, cricinfo_ids, match_people)

log = logging.getLogger(__name__)

WIKIPEDIA_API = "https://en.wikipedia.org/w/api.php"
ARTICLE_BASE = "https://en.wikipedia.org/wiki/"

CACHE_FILE = CACHE_DIR / "records" / "records.json"
#: refresh.yml puts this in the actions/cache key.
CACHE_VERSION = 5
#: A record younger than this is reused. Active players' articles change after
#: every match; the others hardly ever.
MAX_AGE_ACTIVE = timedelta(hours=20)
MAX_AGE = timedelta(days=6)
#: "Active": played within this long before the newest match in the data.
ACTIVE_WINDOW = timedelta(days=120)
BUDGET_SECONDS = 600
BATCH = 50
MAX_FAILURES = 3
SPARQL_TIMEOUT, API_TIMEOUT = 75, 45
RETRIES = 3

QUERY = f"""SELECT ?item ?id ?article ?formatter WHERE {{
  {{ wd:{CRICINFO_PROPERTY} wdt:P1630 ?formatter . }}
  UNION
  {{ ?item wdt:{CRICINFO_PROPERTY} ?id .
     OPTIONAL {{ ?article schema:about ?item ;
                schema:isPartOf <{ARTICLE_BASE.removesuffix("wiki/")}> . }}
     OPTIONAL {{ ?item rdfs:label ?label . FILTER(LANG(?label) = "en") }} }}
}}"""

AWARDS_QUERY = f"""SELECT ?item ?award ?when WHERE {{
  ?item wdt:{CRICINFO_PROPERTY} ?id ; p:P166 ?given .
  ?given ps:P166 [ rdfs:label ?award ] . FILTER(LANG(?award) = "en")
  OPTIONAL {{ ?given pq:P585 ?when }}
}}"""


class RecordSourceError(RuntimeError):
    """Wikidata or Wikipedia gave no usable answer."""


# ---------------------------------------------------------------------------
# Wikitext
# ---------------------------------------------------------------------------
_TEMPLATE = re.compile(r"\{\{\s*infobox[ _]+(?:historic[ _]+)?cricketer(?:[ _]+biography)?\s*(?=[|}\n])",
                       re.IGNORECASE)
_TEAM_TEMPLATE = re.compile(r"\{\{\s*infobox[ _]+(?:national[ _]+)?cricket[ _]+team\s*(?=[|}\n])", re.IGNORECASE)
_COMMENT = re.compile(r"<!--.*?-->", re.DOTALL)
_REF = re.compile(r"<ref\b[^>/]*/>|<ref\b[^>]*>.*?</ref\s*>", re.DOTALL | re.IGNORECASE)
_TAG = re.compile(r"</?[a-zA-Z][^>]*>")
_LINK = re.compile(r"\[\[(?:[^\[\]|]*\|)?([^\[\]|]*)\]\]")
_INNER = re.compile(r"\{\{([^{}]*)\}\}")
_NOT_OUT = {"not out", "notout", "no", "*"}
#: Templates that only style their first argument.
_WRAPPERS = {"nowrap", "small", "nobold", "nobr", "nts", "ntsh", "formatnum", "val", "abbr",
             "sronly", "center"}
_DASHES = "-‐‑‒–—−"


def _key(name: str) -> str:
    """Articles write the same parameter as 'bat avg1', 'bat_avg1' and
    '100s/50s1', '100s_50s1': only the letters and digits count."""
    return re.sub(r"[^a-z0-9]", "", name.lower())


def infobox(text: str, template: re.Pattern = _TEMPLATE) -> dict[str, str] | None:
    """The parameters of the article's one infobox of a kind, by :func:`_key`.

    None when there is none, or more than one: then nothing says which holds
    the career figures.
    """
    text = _REF.sub("", _COMMENT.sub("", text))
    found = list(template.finditer(text))
    if len(found) != 1:
        return None
    start = found[0].end()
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
                params.append(text[piece_start:i])
                break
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
    else:
        return None  # never closed
    out: dict[str, str] = {}
    for param in params:
        key, eq, value = param.partition("=")
        key, value = _key(key), value.strip()
        if eq and value:
            # Two spellings of one parameter with different values: neither can be trusted.
            out[key] = value if out.get(key, value) == value else "\0"
    return out


def _template_text(match: re.Match) -> str:
    parts = [p.strip() for p in match.group(1).split("|")]
    name = parts[0].lower().replace("_", " ")
    args = [p for p in parts[1:] if "=" not in p]
    if name in _NOT_OUT:
        return (args[0] if args else "") + "*"
    if name in _WRAPPERS:
        return args[0] if args else ""
    if name in {"nbsp", "spaces", "0"}:
        return " "
    if name in {"ndash", "snd", "spaced ndash", "endash", "mdash", "dash", "n/a", "na"}:
        return "–"
    return "\0"  # something we do not know: the value stays unread


def plain(value: str | None) -> str:
    """A parameter's visible text. Contains NUL when a template is not known."""
    text = value or ""
    for _ in range(5):
        new = _INNER.sub(_template_text, text)
        if new == text:
            break
        text = new
    text = _LINK.sub(r"\1", text)
    text = _TAG.sub("", text.replace("'''", "").replace("''", ""))
    text = text.replace("&nbsp;", " ").replace("&ndash;", "–").replace("&minus;", "–").replace("\xa0", " ")
    text = "".join("–" if c in _DASHES else c for c in text)
    return re.sub(r"\s+", " ", text).strip()


def _int(text: str) -> int | None:
    text = text.replace(",", "").replace(" ", "")
    return int(text) if re.fullmatch(r"\d{1,6}", text) else None


def _decimal(text: str) -> float | None:
    text = text.replace(",", "").replace(" ", "")
    return float(text) if re.fullmatch(r"\d{1,4}(\.\d{1,3})?", text) else None


def _pair(text: str) -> tuple[int | None, int | None]:
    a, slash, b = text.partition("/")
    return (_int(a), _int(b)) if slash else (None, None)


def _format_of(column: str) -> str | None:
    """'WT20I' or "Women's Test cricket" -> our format; None for FC, List A, T20 ..."""
    name = re.sub(r"[^a-z0-9 ]", "", column.lower()).strip()
    name = re.sub(r"^(womens |mens |w(?=test|odi|t20i))", "", name)
    name = re.sub(r"( cricket)?( match(es)?)?$", "", name)
    return {
        "test": "test", "tests": "test",
        "odi": "odi", "odis": "odi", "one day international": "odi", "one day internationals": "odi",
        "t20i": "t20i", "t20is": "t20i", "it20": "t20i", "twenty20 international": "t20i",
        "twenty20 internationals": "t20i", "t20 international": "t20i",
        "t20 internationals": "t20i",
    }.get(name)


_MONTHS = {m: i for i, m in enumerate(
    ("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"), 1)}


def _date(value: str) -> str | None:
    """'25 December 2025', 'December 25, 2025', '2025-12-25' or a date template."""
    text = re.sub(r"\{\{[^|{}]*\|([^{}]*)\}\}", lambda m: "-".join(
        p.strip() for p in m.group(1).split("|") if "=" not in p), value)
    text = plain(text)
    m = re.search(r"\b(\d{4})[-–](\d{1,2})[-–](\d{1,2})\b", text)
    if m:
        y, mo, d = (int(x) for x in m.groups())
    else:
        m = re.search(r"\b(\d{1,2})(?:st|nd|rd|th)?[ -–]([A-Za-z]{3})[a-z]*\.?,?[ -–](\d{4})\b", text)
        if m:
            d, mon, y = int(m.group(1)), m.group(2), int(m.group(3))
        else:
            m = re.search(r"\b([A-Za-z]{3})[a-z]*\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})\b", text)
            if not m:
                return None
            mon, d, y = m.group(1), int(m.group(2)), int(m.group(3))
        mo = _MONTHS.get(mon.lower(), 0)
    try:
        return datetime(y, mo, d).date().isoformat()
    except ValueError:
        return None


def image_file(value: str) -> str | None:
    """The file an infobox shows ("Joe Root 2023.jpg"). None for a template that
    crops a bigger picture: the site could not show the same part of it."""
    if "{{" in value:
        return None
    found = re.search(r"(?:^|\[\[|:)\s*(?:file|image)?\s*:?\s*([^\[\]|:<>{}\n]+?\.(?:jpe?g|png|webp))\s*(?:$|[|\]<])",
                      value.strip(), re.IGNORECASE)
    return found.group(1).strip() if found else None


def parse_article(text: str) -> dict | None:
    """{"asOf": date or None, "formats": {format: figures}, "bio": biodata, "image": file}
    from an article's lead section; None when it has no single cricketer
    infobox."""
    box = infobox(text)
    if box is None:
        return None
    formats: dict[str, dict] = {}
    repeated: set[str] = set()
    for n in range(1, 9):
        fmt = _format_of(plain(box.get(f"column{n}")))
        if not fmt:
            continue
        if fmt in formats:
            repeated.add(fmt)
            continue

        def get(*names: str, n: int = n) -> str:
            return next((plain(box[f"{_key(k)}{n}"]) for k in names if box.get(f"{_key(k)}{n}")), "")

        hundreds, fifties = _pair(get("100s/50s"))
        catches, stumpings = _pair(get("catches/stumpings"))
        top = get("top score").replace(" ", "")
        best = re.fullmatch(r"(\d{1,2})/(\d{1,3})", get("best bowling").replace(" ", ""))
        wickets = _int(get("wickets"))
        formats[fmt] = {
            "matches": _int(get("matches")),
            "runs": _int(get("runs")),
            "batAvg": _decimal(get("bat avg")),
            "hundreds": hundreds,
            "fifties": fifties,
            "highest": _int(top.rstrip("*")),
            "highestNotOut": top.endswith("*"),
            "balls": _int(get("deliveries", "balls")),
            "wickets": wickets,
            # Some articles write 0 for a bowler without a wicket, who has no average.
            "bowlAvg": _decimal(get("bowl avg")) if wickets != 0 else None,
            "fiveWickets": _int(get("fivefor")),
            "bestWickets": int(best.group(1)) if best else None,
            "bestRuns": int(best.group(2)) if best else None,
            "catches": catches,
            "stumpings": stumpings,
        }
    for fmt in repeated:
        del formats[fmt]
    return {"asOf": _date(box.get("date", "")), "formats": formats,
            "bio": player_bio(box, plain, _date), "image": image_file(box.get("image", ""))}


def parse_team_article(title: str, text: str, name: str, gender: str) -> dict | None:
    """A national side's biodata, if this is its article (followed redirects
    can end somewhere else)."""
    if (name.lower() not in title.lower() or "cricket team" not in title.lower()
            or ("women" in title.lower()) != (gender == "female")):
        return None
    box = infobox(text, _TEAM_TEMPLATE)
    return box and team_bio(box, gender, plain, _date)


# ---------------------------------------------------------------------------
# Do the figures agree with each other?
# ---------------------------------------------------------------------------
#: Averages are printed to two decimals, rounded or cut off.
AVERAGE_SLACK = 0.0101


def outs_from_average(runs: int | None, average: float | None) -> int | None:
    """Dismissals, when runs and a two-decimal average leave only one answer."""
    if not runs or not average:
        return None
    guess = round(runs / average)
    fits = [n for n in range(max(1, guess - 3), guess + 4)
            if abs(runs / n - average) <= AVERAGE_SLACK]
    return fits[0] if len(fits) == 1 else None


def problems(fmt: str, r: dict) -> list[str]:
    """Why these figures cannot all be right; empty when they can.

    Catches vandalism, typing errors and half-finished updates. Unknown
    values are never a problem.
    """
    out = []
    matches, runs, highest = r["matches"], r["runs"], r["highest"]
    hundreds, fifties, wickets, balls = r["hundreds"], r["fifties"], r["wickets"], r["balls"]
    if not matches:
        return ["no match count"]
    if runs is None and (balls is None or wickets is None):
        return ["no run count"]  # a bowler who never batted has a dash
    if highest is not None and highest > (runs or 0):
        out.append("highest score above the run total")
    if hundreds is not None and fifties is not None:
        if 100 * hundreds + 50 * fifties > (runs or 0):
            out.append("more hundreds and fifties than the runs allow")
        if highest is not None:
            if (highest >= 100) != (hundreds > 0):
                out.append("highest score and hundreds disagree")
            elif 50 <= highest < 100 and not fifties:
                out.append("highest score and fifties disagree")
    per_match = 2 if fmt == "test" else 1
    if hundreds is not None and hundreds + (fifties or 0) > per_match * matches:
        out.append("more hundreds and fifties than innings")
    if runs and r["batAvg"]:
        low = runs / (r["batAvg"] + AVERAGE_SLACK)
        high = runs / max(0.01, r["batAvg"] - AVERAGE_SLACK)
        if int(high) < low:
            out.append("runs and batting average disagree")
        elif low > per_match * matches:
            out.append("more dismissals than innings")
    if wickets is not None:
        if wickets > 10 * per_match * matches:
            out.append("more wickets than the matches allow")
        if wickets and balls is not None and balls < wickets:
            out.append("more wickets than balls bowled")
        best = r["bestWickets"]
        if best is not None:
            if best > wickets:
                out.append("best bowling above the wicket total")
            if r["fiveWickets"] is not None and (best >= 5) != (r["fiveWickets"] > 0):
                out.append("best bowling and five-wicket hauls disagree")
        if r["fiveWickets"] and 5 * r["fiveWickets"] > wickets:
            out.append("more five-wicket hauls than the wickets allow")
    limit = {"odi": 60, "t20i": 24}.get(fmt)
    if limit and balls is not None and balls > limit * matches:
        out.append("more balls bowled than the matches allow")
    return out


# ---------------------------------------------------------------------------
# Do they agree with ours?
# ---------------------------------------------------------------------------
#: Figures that can only grow over a career, and what the log calls them.
GROWING = {"matches": "matches", "runs": "runs", "hundreds": "hundreds", "fifties": "fifties",
           "highest": "highest score", "balls": "balls bowled", "wickets": "wickets",
           "fiveWickets": "five-wicket hauls", "bestWickets": "wickets in the best bowling"}
COMPARED = {**GROWING, "bestRuns": "runs in the best bowling", "batAvg": "batting average",
            "bowlAvg": "bowling average"}
#: What each discipline's career is made of: the counts that decide which
#: source has seen more of it, the average, the milestones, and the count that tells
#: whether two records of as many matches are of the same matches.
CAREER_PARTS = (
    (("runs",), "batAvg", ("hundreds", "fifties", "highest"), "runs"),
    (("wickets", "balls"), "bowlAvg", ("fiveWickets", "bestWickets"), "balls"),
)
#: The best bowling is one figure in two parts.
TOGETHER = {"bestWickets": ("bestRuns",)}
FIGURES = ("runs", "batAvg", "hundreds", "fifties", "highest",
           "balls", "wickets", "bowlAvg", "fiveWickets", "bestWickets", "bestRuns")
#: The most one more match could add to a figure: the matches we lack cannot
#: explain a bigger gap. (The highest innings to date are 400, 264 and 175.)
MOST_PER_MATCH = {
    "test": {"runs": 800, "hundreds": 2, "wickets": 20, "fiveWickets": 2},
    "odi": {"runs": 280, "hundreds": 1, "wickets": 10, "fiveWickets": 1, "balls": 60},
    "t20i": {"runs": 190, "hundreds": 1, "wickets": 10, "fiveWickets": 1, "balls": 24},
}
#: When each source has matches the other lacks, how many of those a higher
#: figure may stand for before it is taken for a mistake.
MOST_UNSEEN = 10
#: At equal matches, a gap this big means they are not the same matches. A
#: smaller one is a typing error or a scoring correction, and ours stands.
OTHER_MATCHES = {"runs": 10, "balls": 6}


def our_figures(payload: dict) -> dict:
    """The same figures from our own data, for one format of a player file.
    None where the player has too few balls for us to keep a record."""
    bat, bowl = payload.get("batting"), payload.get("bowling")
    b, bm = (bat["overall"], bat["milestones"]) if bat else ({}, {})
    w, wm = (bowl["overall"], bowl["milestones"]) if bowl else ({}, {})
    best = wm.get("best") or {}
    return {
        "matches": payload.get("matches"),
        "runs": b.get("runs"), "batAvg": b.get("avg"),
        "hundreds": bm.get("hundreds"), "fifties": bm.get("fifties"),
        "highest": bm.get("highest"),
        "balls": w.get("balls"), "wickets": w.get("wickets"), "bowlAvg": w.get("avg"),
        "fiveWickets": wm.get("fiveWickets"),
        "bestWickets": best.get("wickets"), "bestRuns": best.get("runs"),
    }


def _apart(ours: dict, theirs: dict) -> tuple[list[str], list[str]]:
    """The growing figures of theirs that are lower than ours, and higher."""
    lower, higher = [], []
    for k in GROWING:
        a, b = ours.get(k), theirs.get(k)
        if a is not None and b is not None and a != b:
            (lower if b < a else higher).append(k)
    # Of two best performances with as many wickets, fewer runs is better.
    if ours.get("bestWickets") and ours["bestWickets"] == theirs.get("bestWickets"):
        a, b = ours.get("bestRuns"), theirs.get("bestRuns")
        if a is not None and b is not None and a != b:
            (lower if b > a else higher).append("bestRuns")
    return lower, higher


def compare(fmt: str, ours: dict, theirs: dict) -> tuple[str, list[str]]:
    """(status, the figures that disagree) for one format.

    * ``agrees``: as many matches as ours, and every figure the same.
    * ``fuller``: more matches than ours, no figure lower and none higher
      than those matches could make it: the site shows Wikipedia's figures as
      the career record.
    * ``behind``: fewer matches, and no figure higher: an article not yet
      updated.
    * ``differs``: as many matches, but some figure is different.
    * ``conflict``: more matches with a lower figure or with more than those
      matches could add, or fewer matches with a higher figure.

    ``settle`` then turns some of the last two into ``mixed``.
    """
    lower, higher = _apart(ours, theirs)
    ahead = theirs["matches"] - ours["matches"]
    if ahead == 0:
        off = lower + higher + [
            k for k in ("batAvg", "bowlAvg") if ours.get(k) is not None and theirs.get(k) is not None
            and abs(ours[k] - theirs[k]) > AVERAGE_SLACK]
        return ("differs", off) if off else ("agrees", [])
    if ahead < 0:
        return ("conflict", higher) if higher else ("behind", [])
    off = lower + _too_much(fmt, ours, theirs, ahead)
    return ("conflict", off) if off else ("fuller", [])


def _too_much(fmt: str, ours: dict, theirs: dict, matches: int) -> list[str]:
    """The figures further above ours than this many more matches could take them."""
    return [k for k, most in MOST_PER_MATCH[fmt].items()
            if ours.get(k) is not None and theirs.get(k) is not None
            and theirs[k] - ours[k] > most * matches]


def settle(fmt: str, ours: dict, theirs: dict) -> dict | None:
    """The career record when each source has matches the other lacks, or None
    when ours should simply stand.

    Cricsheet withholds some matches, and an article can be months old, so
    often neither is complete. A career only grows, so the true figure is at
    least the higher of the two. Runs and average, and the bowling figures,
    belong together and come from the source that has counted more. Hundreds,
    fifties, the highest score, five-wicket hauls and the best bowling then
    never go below what the other source has.

    Returned are the figures to lay over ours: None means that ours is shown.
    """
    ahead = theirs["matches"] - ours["matches"]
    if _too_much(fmt, ours, theirs, max(ahead, 0) + MOST_UNSEEN):
        return None
    lower, higher = _apart(ours, theirs)
    shown: dict = {}
    for core, average, milestones, gap in CAREER_PARTS:
        if any(theirs[k] is None for k in core):
            continue
        known = ours.get(core[0]) is not None
        if not known and ahead <= 0:
            continue  # too few balls for a record of ours, as in any other career
        if ahead == 0 and abs(theirs[gap] - ours[gap]) < OTHER_MATCHES[gap]:
            continue
        a, b = ([f.get(k) for k in core] for f in (ours, theirs))
        if not known or b > a or (b == a and ahead > 0):
            keys = [*core, average]
            keys += [k for k in milestones if not {k, *TOGETHER.get(k, ())} & set(lower)]
        else:
            keys = [k for k in milestones if {k, *TOGETHER.get(k, ())} & set(higher)]
        for k in keys:
            for key in (k, *TOGETHER.get(k, ())):
                shown[key] = theirs[key]
    if not shown and ahead <= 0:
        return None  # nothing there is higher than ours
    return {**dict.fromkeys(FIGURES), **shown, "matches": max(ours["matches"], theirs["matches"])}


def check_player(record: dict, payloads: dict[str, dict]) -> dict:
    """The ``record`` block of a player file: each format's figures from
    Wikipedia with what our own say about them. For ``mixed`` they are the
    ones to show (see ``settle``), and ``theirs`` has Wikipedia's own."""
    formats: dict[str, dict] = {}
    for fmt, figures in record["formats"].items():
        wrong = problems(fmt, figures)
        entry = {"status": "", **figures, "outs": outs_from_average(figures["runs"], figures["batAvg"])}
        payload = payloads.get(fmt)
        if wrong:
            entry.update(status="unusable", reasons=wrong)
        elif payload is None or payload.get("matches") is None:
            # We hold too little of this format to keep a record of it.
            entry["status"] = "only"
        else:
            ours = our_figures(payload)
            entry["status"], off = compare(fmt, ours, figures)
            if off:
                entry["differs"] = off
                shown = settle(fmt, ours, figures)
                if shown:
                    entry.update(shown, status="mixed", outs=outs_from_average(shown["runs"], shown["batAvg"]),
                                 theirs={k: figures[k] for k in ("matches", *off)})
        formats[fmt] = entry
    return {"source": "wikipedia", "title": record["title"], "url": article_url(record["title"]),
            "revision": record["revision"], "checked": record["fetched"][:10],
            "asOf": record["asOf"], "formats": formats}


class Tally:
    """Counts of every comparison, and each disagreement, for the manifest."""

    def __init__(self) -> None:
        self.statuses: dict[str, Counter] = defaultdict(Counter)
        self.players = 0
        self.disagreements: list[dict] = []

    def add(self, player: dict, block: dict, payloads: dict[str, dict]) -> None:
        self.players += 1
        for fmt, entry in block["formats"].items():
            self.statuses[fmt][entry["status"]] += 1
            if "differs" in entry:
                ours, theirs = our_figures(payloads[fmt]), entry.get("theirs", entry)
                self.disagreements.append({
                    "slug": player["slug"], "name": player["name"], "gender": player["gender"],
                    "format": fmt, "status": entry["status"], "url": block["url"],
                    "figures": {k: [ours[k], theirs[k]] for k in entry["differs"]},
                    "matches": [ours["matches"], theirs["matches"]]})

    def totals(self) -> Counter:
        total: Counter = Counter()
        for counter in self.statuses.values():
            total.update(counter)
        return total

    def to_json(self) -> dict:
        self.disagreements.sort(key=lambda d: (d["name"], d["format"]))
        return {"players": self.players,
                "formats": {fmt: dict(sorted(c.items())) for fmt, c in sorted(self.statuses.items())},
                "disagreements": self.disagreements}


# ---------------------------------------------------------------------------
# Network
# ---------------------------------------------------------------------------
def article_url(title: str) -> str:
    return ARTICLE_BASE + urllib.parse.quote(title.replace(" ", "_"), safe="/:(),'!*")


def parse_articles(payload: dict) -> dict[str, dict[str, str | None]]:
    """SPARQL JSON -> {cricinfo id: {Wikidata item: article title, or None
    for an item without an article}}."""
    rows = payload.get("results", {}).get("bindings", [])
    formatters = [r["formatter"]["value"] for r in rows if "formatter" in r]
    if not any(FORMATTER_HOST in f.lower() for f in formatters):
        raise RecordSourceError(f"Wikidata {CRICINFO_PROPERTY} no longer points at "
                                f"{FORMATTER_HOST}: refusing to join on it")
    out: dict[str, dict[str, str | None]] = defaultdict(dict)
    for r in rows:
        if "item" not in r or "id" not in r:
            continue
        url = r.get("article", {}).get("value", "")
        title = (urllib.parse.unquote(url[len(ARTICLE_BASE):]).replace("_", " ")
                 if url.startswith(ARTICLE_BASE) else None)
        out[r["id"]["value"].strip()][r["item"]["value"].rsplit("/", 1)[-1]] = title
    return dict(out)


def parse_labels(payload: dict) -> dict[str, str]:
    """{Wikidata item: its English name}, for the items without an article."""
    return {r["item"]["value"].rsplit("/", 1)[-1]: r["label"]["value"].strip()
            for r in payload.get("results", {}).get("bindings", [])
            if "item" in r and "label" in r and "article" not in r}


def parse_awards(payload: dict) -> dict[str, list[dict]]:
    """{Wikidata item: [{"name", "years"}]}, in the order they were first given."""
    found: dict[str, dict[str, set[int]]] = {}
    for r in payload.get("results", {}).get("bindings", []):
        if "item" not in r or "award" not in r:
            continue
        qid = r["item"]["value"].rsplit("/", 1)[-1]
        years = found.setdefault(qid, {}).setdefault(r["award"]["value"].strip(), set())
        if m := re.match(r"\d{4}", r.get("when", {}).get("value", "")):
            years.add(int(m.group()))
    return {qid: sorted(({"name": n, "years": sorted(y)} for n, y in given.items()),
                        key=lambda a: (min(a["years"], default=9999), a["name"]))
            for qid, given in found.items()}


def _get_json(url: str, timeout: float, accept: str) -> dict:
    text = net.get(url, use_cache=False, timeout=timeout, retries=RETRIES,
                   headers={"User-Agent": USER_AGENT, "Accept": accept})
    try:
        return json.loads(text)
    except ValueError as exc:
        raise RecordSourceError(f"answered with something other than JSON ({exc})") from exc


def _sparql(query: str) -> dict:
    url = WIKIDATA_SPARQL + "?" + urllib.parse.urlencode({"query": query, "format": "json"})
    return _get_json(url, SPARQL_TIMEOUT, "application/sparql-results+json")


def fetch_titles() -> dict[str, dict]:
    payload = _sparql(QUERY)
    return {"titles": parse_articles(payload), "labels": parse_labels(payload)}


def api_url(titles: list[str]) -> str:
    return WIKIPEDIA_API + "?" + urllib.parse.urlencode({
        "action": "query", "prop": "revisions", "rvprop": "ids|content", "rvslots": "main",
        "rvsection": "0", "redirects": "1", "format": "json", "formatversion": "2",
        "maxlag": "5", "titles": "|".join(titles)})


def batches(titles: list[str]) -> list[list[str]]:
    out: list[list[str]] = []
    for title in titles:
        if out and len(out[-1]) < BATCH and len(api_url([*out[-1], title])) <= MAX_URL_LENGTH:
            out[-1].append(title)
        else:
            out.append([title])
    return out


def parse_pages(payload: dict, asked: list[str]) -> dict[str, dict]:
    """MediaWiki JSON -> {asked title: {"title", "revision", "text"}}; titles
    without an article are left out."""
    if "error" in payload:
        raise RecordSourceError(f"Wikipedia API error {payload['error'].get('code')}")
    query = payload.get("query", {})
    renamed = {r["from"]: r["to"] for key in ("normalized", "redirects")
               for r in query.get(key, [])}
    pages = {}
    for page in query.get("pages", []):
        for rev in page.get("revisions", [])[:1]:
            text = rev.get("slots", {}).get("main", {}).get("content")
            if text is not None:
                pages[page["title"]] = {"title": page["title"], "revision": rev.get("revid"),
                                        "text": text}
    out = {}
    for title in asked:
        final, hops = title, 0
        while final in renamed and hops < 5:
            final, hops = renamed[final], hops + 1
        if final in pages:
            out[title] = pages[final]
    return out


def fetch_articles(titles: list[str]) -> dict[str, dict]:
    return parse_pages(_get_json(api_url(titles), API_TIMEOUT, "application/json"), titles)


# ---------------------------------------------------------------------------
# Cache and the whole step
# ---------------------------------------------------------------------------
def load_cache(path: Path) -> dict:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) and data.get("version") == CACHE_VERSION else {}


def _age(entry: dict | None, now: datetime) -> timedelta:
    try:
        return now - datetime.fromisoformat((entry or {})["fetched"])
    except (KeyError, TypeError, ValueError):
        return timedelta.max


class Found(NamedTuple):
    """What Wikipedia and Wikidata know, by person id and by team id."""

    records: dict[str, dict]   # career figures (parse_article)
    names: dict[str, str]      # the name each matched player is known by (names.py)
    bios: dict[str, dict]      # biodata (bio.py), with its source
    teams: dict[str, dict]
    images: dict[str, str]     # the picture in the infobox, for photos.py


NOTHING = Found({}, {}, {}, {}, {})


def _source(page: dict, fetched: str) -> dict:
    return {"title": page["title"], "url": article_url(page["title"]),
            "revision": page["revision"], "checked": fetched[:10]}


def resolve_records(last_played: dict[str, str], register: dict[str, str], *,
                    teams: dict[str, tuple[str, str]] | None = None,
                    cache_file: Path | None = None, now: datetime | None = None,
                    budget: float = BUDGET_SECONDS) -> tuple[Found, dict]:
    """What is known of the players in ``last_played`` (person id -> date of
    their latest match) and of ``teams`` (team id -> name and gender), and counts."""
    now = now or datetime.now(timezone.utc)
    cache_file = cache_file or CACHE_FILE
    deadline = time.monotonic() + budget
    stats: dict = {"players": len(last_played), "matched": 0, "withInfobox": 0, "calls": 0,
                   "failedCalls": 0, "fetched": 0, "wikidata": ""}
    ids = {pid: cids for pid, cids in cricinfo_ids(register).items() if pid in last_played}
    if not ids:
        log.warning("records: no people register, so no player can be matched; "
                    "building without career records")
        return NOTHING, stats

    cache = load_cache(cache_file)
    wikidata = cache.get("wikidata")
    if _age(wikidata, now) <= MAX_AGE:
        stats["wikidata"] = f"cached from {wikidata['fetched'][:10]}"
    else:
        try:
            old = wikidata or {}
            wikidata = {**{k: old[k] for k in ("awards", "awardsFetched") if k in old},
                        "fetched": now.isoformat(timespec="seconds"), **fetch_titles()}
            stats["wikidata"] = f"queried, {len(wikidata['titles'])} players"
        except (net.Blocked, net.FetchError, RecordSourceError, OSError) as exc:
            stats["wikidata"] = (f"unavailable, using the list from {wikidata['fetched'][:10]}"
                                 if wikidata else "unavailable, and nothing cached")
            log.warning("records: Wikidata query failed (%s); %s", _brief(exc), stats["wikidata"])
    # Timed apart from the titles, so that a failed query is tried again at the next build.
    if _age(wikidata, now) <= MAX_AGE < _age({"fetched": wikidata.get("awardsFetched")}, now):
        try:
            wikidata["awards"] = parse_awards(_sparql(AWARDS_QUERY))
            wikidata["awardsFetched"] = now.isoformat(timespec="seconds")
        except (net.Blocked, net.FetchError, RecordSourceError, OSError) as exc:
            log.warning("records: the awards query failed (%s); using the last list", _brief(exc))
    matched, skipped = match_people(ids, (wikidata or {}).get("titles", {}))
    titles = {pid: title for pid, (_qid, title) in matched.items() if title}
    # One article for two players (a pair of brothers, say) is nobody's record.
    shared = {t for t, n in Counter(titles.values()).items() if n > 1}
    titles = {pid: t for pid, t in titles.items() if t not in shared}
    stats["matched"] = len(titles)
    labels = (wikidata or {}).get("labels", {})
    names = {pid: known_name(titles.get(pid) or labels[qid])
             for pid, (qid, _title) in matched.items() if pid in titles or qid in labels}
    sides = {tid: (article, name, gender) for tid, (name, gender) in (teams or {}).items()
             if (article := team_article(name, gender))}
    side_of = {article: (name, gender) for article, name, gender in sides.values()}

    newest = max((d for d in last_played.values() if d), default="")
    active_from = ((datetime.fromisoformat(newest) - ACTIVE_WINDOW).date().isoformat()
                   if newest else "")
    articles: dict[str, dict] = cache.get("articles", {})
    limits = {title: MAX_AGE_ACTIVE if last_played[pid] >= active_from else MAX_AGE
              for pid, title in titles.items()}
    limits |= dict.fromkeys(side_of, MAX_AGE_ACTIVE)
    stale = sorted((t for t in limits if _age(articles.get(t), now) > limits[t]),
                   key=lambda t: (limits[t], str(articles.get(t, {}).get("fetched", "")), t))
    failures = 0
    pending = batches(stale)
    for i, batch in enumerate(pending):
        why = (f"the {budget:.0f}s budget is spent" if time.monotonic() > deadline else
               f"{failures} calls failed in a row" if failures >= MAX_FAILURES else "")
        if why:
            log.warning("records: %s; %d articles keep their cached record or go without",
                        why, sum(len(b) for b in pending[i:]))
            break
        stats["calls"] += 1
        try:
            pages = fetch_articles(batch)
        except (net.Blocked, net.FetchError, RecordSourceError, OSError) as exc:
            failures += 1
            stats["failedCalls"] += 1
            log.warning("records: call for %d articles failed (%s)", len(batch), _brief(exc))
            continue
        failures = 0
        stamp = now.isoformat(timespec="seconds")
        for title in batch:
            page = pages.get(title)
            parsed = None
            if page and title in side_of:
                name, gender = side_of[title]
                side = parse_team_article(page["title"], page["text"], team_name(name), gender)
                parsed = side and {"bio": side}
            elif page:
                parsed = parse_article(page["text"])
            articles[title] = {"fetched": stamp, "record": parsed and {
                "title": page["title"], "revision": page["revision"], **parsed}}
            stats["fetched"] += 1

    if wikidata:
        try:
            cache_file.parent.mkdir(parents=True, exist_ok=True)
            cache_file.write_text(json.dumps(
                {"version": CACHE_VERSION, "wikidata": wikidata,
                 "articles": {t: articles[t] for t in sorted(limits) if t in articles}},
                ensure_ascii=False), encoding="utf-8")
        except OSError as exc:
            log.warning("records: could not write the cache %s (%s)", cache_file, exc)

    def biodata(title: str) -> dict | None:
        entry = articles.get(title) or {}
        page = entry.get("record")
        return {**page["bio"], "source": _source(page, entry["fetched"])} if page and page["bio"] else None

    out, bios, images = {}, {}, {}
    awards = (wikidata or {}).get("awards", {})
    for pid, title in titles.items():
        entry = articles.get(title)
        if entry and entry.get("record") and entry["record"]["formats"]:
            out[pid] = {**entry["record"], "fetched": entry["fetched"]}
        if entry and entry.get("record") and entry["record"].get("image"):
            images[pid] = entry["record"]["image"]
        if bio := biodata(title):
            given = awards.get(matched[pid][0])
            bios[pid] = {**bio, "awards": given} if given else bio
    team_bios = agreed_status({tid: bio for tid, (article, _n, _g) in sides.items() if (bio := biodata(article))})
    stats["withInfobox"] = len(out)
    log.info("records: %d players, %d matched to a Wikipedia article, %d with international "
             "figures in the infobox%s", stats["players"], stats["matched"], len(out),
             f"; skipped: {_counts(skipped)}" if skipped else "")
    log.info("records: wikidata %s; %d calls (%d failed), %d articles read, the rest cached",
             stats["wikidata"], stats["calls"], stats["failedCalls"], stats["fetched"])
    log.info("records: biodata of %d players and %d of %d sides; awards of %d players",
             len(bios), len(team_bios), len(sides), sum("awards" in b for b in bios.values()))
    return Found(out, names, bios, team_bios, images), stats


def records_for_build(last_played: dict[str, str], register: dict[str, str],
                      **kwargs) -> Found:
    """:func:`resolve_records`, but an unexpected error means nothing found,
    never a failed build."""
    try:
        return resolve_records(last_played, register, **kwargs)[0]
    except Exception:  # noqa: BLE001 - optional; the build must go on
        log.exception("records: failed unexpectedly; building without career records")
        return NOTHING


def log_tally(tally: Tally) -> None:
    log.info("records: %d players compared; formats: %s", tally.players,
             _counts(tally.totals()) or "none")
    for d in tally.disagreements[:40]:
        log.info("records: %s, %s %s (matches %s): %s", d["status"], d["name"], d["format"],
                 " / ".join(str(v) for v in d["matches"]),
                 ", ".join(f"{COMPARED[k]} {a} here, {b} on Wikipedia"
                           for k, (a, b) in d["figures"].items()))

