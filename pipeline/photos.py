"""Player photos: freely licensed images from Wikimedia Commons.

Optional enrichment for the player header (docs/ARCHITECTURE.md §1.4). Never
Cricsheet data, and never scraped: every image is a Commons file whose licence
lets anyone reuse it with credit.

How a photo finds its player (all by id, never by name):

1. Cricsheet's people register (``register/people.csv``, which ``fetch``
   downloads) gives each person id their ESPNcricinfo ids (``key_cricinfo``,
   ``key_cricinfo_2``). This is :func:`sources.cricsheet.load_register`
   reversed, so an ESPNcricinfo id the register gives to two people is
   already left out.
2. One SPARQL query to the Wikidata Query Service lists every item with an
   ESPNcricinfo player id (P2697) and its image (P18), if it has one. The
   same query returns P2697's formatter URL, and the join is refused unless
   it points at espncricinfo.com, so a wrong property id can never attach
   strangers' photos.
3. The player's Wikipedia infobox can name a picture too (``records.py`` reads
   the article, found through the same Wikidata item). It is usually a closer
   portrait than P18, so it goes first.
4. Commons API calls, 50 files each, give a 480px thumbnail, the author, the
   licence and the shape of every image. A player gets the first acceptable
   image that is not a wide one: the site shows photos in upright frames, and
   the middle of a wide action shot can be the crowd instead of the player.

Nothing is guessed. An ESPNcricinfo id claimed by two Wikidata items is
skipped, and so is a player whose ids lead to two items and an item that two
players lead to. Only CC0, public domain, CC BY and CC BY-SA images (any
version) and the Government Open Data Licence - India are kept; everything
else is dropped and counted by licence.

Fail safe: photos never block a build. Results are cached in
``.cache/photos/photos.json`` (kept between CI runs by actions/cache) and
reused for :data:`MAX_AGE`. When Wikidata or Commons is down or slow, the
step uses whatever is cached, however old, or goes without; it stops making
requests once :data:`BUDGET_SECONDS` is spent.
"""
from __future__ import annotations

import json
import logging
import os
import re
import sys
import time
import unicodedata
import urllib.parse
from collections import Counter, defaultdict
from collections.abc import Iterable
from datetime import datetime, timedelta, timezone
from html.parser import HTMLParser
from pathlib import Path

from . import net
from .config import CACHE_DIR

log = logging.getLogger(__name__)

WIKIDATA_SPARQL = "https://query.wikidata.org/sparql"
COMMONS_API = "https://commons.wikimedia.org/w/api.php"
#: Wikidata's "ESPNcricinfo.com player ID". Checked at query time through
#: its formatter URL (P1630), which must contain FORMATTER_HOST.
CRICINFO_PROPERTY = "P2697"
FORMATTER_HOST = "espncricinfo.com"

#: Wikimedia's User-Agent policy asks for a client name and a way to reach
#: the operator; the repository is the contact.
USER_AGENT = (f"criclysis-photos/1.0 (https://github.com/atharva9806/criclysis) "
              f"python-urllib/{sys.version_info.major}.{sys.version_info.minor}")

CACHE_FILE = CACHE_DIR / "photos" / "photos.json"
#: 2: canonical file names, and entries without a thumbnail are asked for again.
#: 3: the shape of each image.
#: refresh.yml puts this in the actions/cache key.
CACHE_VERSION = 3
#: Cached answers younger than this are reused without asking again. Below a
#: week, so the first run after the weekly cache key rotates refreshes them.
MAX_AGE = timedelta(days=6)
#: Wall-clock budget for all requests; after it, cached values or nothing.
#: About 2,000 photos take 40 Commons calls, roughly two minutes.
BUDGET_SECONDS = 600
COMMONS_BATCH = 50
#: Keep each Commons GET comfortably below URL length limits.
MAX_URL_LENGTH = 6000
THUMB_WIDTH = 480
#: Width over height above which an image counts as wide.
WIDE = 1.15
#: Consecutive failed Commons calls after which the step stops asking.
MAX_FAILURES = 2
#: Commons scales only so many images per request and leaves `thumburl` out for
#: the rest, so a batch asks again for those, this many times at most.
THUMB_ROUNDS = 6
SPARQL_TIMEOUT, COMMONS_TIMEOUT = 75, 30
RETRIES = 2

QUERY = f"""SELECT ?item ?id ?image ?formatter WHERE {{
  {{ wd:{CRICINFO_PROPERTY} wdt:P1630 ?formatter . }}
  UNION
  {{ ?item wdt:{CRICINFO_PROPERTY} ?id . OPTIONAL {{ ?item wdt:P18 ?image . }} }}
}}"""


class PhotoSourceError(RuntimeError):
    """Wikidata or Commons gave no usable answer."""


# ---------------------------------------------------------------------------
# Licences and credits
# ---------------------------------------------------------------------------
_CC0 = re.compile(r"(cc0|cc zero)( \d+(\.\d+)?)?( universal)?")
_PD = re.compile(r"(public domain|pd|pdm)( .*)?")
_CC_BY = re.compile(r"cc by( sa)?( \d+(\.\d+)?)?( [a-z]+)*")
#: Government Open Data Licence - India: reuse with attribution.
_GODL = re.compile(r"godl( india)?")

# Why a file is not used, other than its licence. The log names examples.
MISSING = "file missing on Commons"
INVALID = "invalid file title"
NO_THUMB = "no thumbnail from Commons"
NOT_WIKIMEDIA = "thumbnail or page not on Wikimedia"
NO_LICENCE = "no licence given"
FILE_REASONS = (MISSING, INVALID, NO_THUMB, NOT_WIKIMEDIA, NO_LICENCE)


def licence_accepted(short_name: str) -> bool:
    """CC0, public domain, CC BY or CC BY-SA (any version or port), or GODL-India.

    ``short_name`` is Commons' ``LicenseShortName`` ("CC BY-SA 4.0",
    "Public domain", "CC0", "GODL-India"). NonCommercial and NoDerivatives
    variants, GFDL, FAL and every other licence are refused.
    """
    norm = " ".join(re.sub(r"[-_]", " ", short_name.lower()).split())
    if not norm or {"nc", "nd"} & set(norm.split()):
        return False
    return any(p.fullmatch(norm) for p in (_CC0, _PD, _CC_BY, _GODL))


class _Text(HTMLParser):
    """Text content of an HTML fragment (script and style dropped)."""

    BREAKS = {"br", "p", "div", "li", "tr"}

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self.skip = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style"):
            self.skip += 1
        elif tag in self.BREAKS:
            self.parts.append(" ")

    def handle_endtag(self, tag):
        if tag in ("script", "style") and self.skip:
            self.skip -= 1

    def handle_data(self, data):
        if not self.skip:
            self.parts.append(data)


def plain_text(html: str) -> str:
    """``<a href="…">Jane&nbsp;Doe</a>`` -> ``Jane Doe``, whitespace collapsed."""
    parser = _Text()
    parser.feed(html or "")
    parser.close()
    return " ".join("".join(parser.parts).split())


def _https(url: str) -> str:
    return "https:" + url if url.startswith("//") else url


def _parts(url: str) -> tuple[str, str, str, str]:
    """(scheme, host, decoded path, query) of a possibly protocol-relative URL."""
    parts = urllib.parse.urlsplit(_https(url.strip()))
    return parts.scheme.lower(), (parts.hostname or ""), urllib.parse.unquote(parts.path), parts.query


def wikimedia_thumb(url: str) -> str | None:
    """The thumbnail URL as https, if it is one of Wikimedia's shapes, else None:
    https://upload.wikimedia.org/... or https://thumb.wikimedia.org/wikipedia/commons/...
    (Wikimedia's thumbnail host), or on commons.wikimedia.org /w/thumb.php or
    /wiki/Special:FilePath/. Any other host is refused, so the site never
    hotlinks from elsewhere."""
    scheme, host, path, query = _parts(url)
    if scheme not in ("http", "https"):
        return None
    if host == "upload.wikimedia.org" or (
            host == "thumb.wikimedia.org" and path.startswith("/wikipedia/commons/")) or (
            host == "commons.wikimedia.org" and
            (path == "/w/thumb.php" or path.startswith("/wiki/Special:FilePath/"))):
        return urllib.parse.urlunsplit(("https", host, urllib.parse.urlsplit(_https(url.strip())).path,
                                        query, ""))
    return None


def wikimedia_page(url: str) -> str | None:
    """The file page as https://commons.wikimedia.org/wiki/File:..., from the
    desktop or mobile host, else None."""
    scheme, host, path, query = _parts(url)
    if scheme in ("http", "https") and host in ("commons.wikimedia.org", "commons.m.wikimedia.org") \
            and path.startswith("/wiki/File:"):
        return urllib.parse.urlunsplit(("https", "commons.wikimedia.org",
                                        urllib.parse.urlsplit(_https(url.strip())).path, query, ""))
    return None


def filepath_thumb(original: str) -> str | None:
    """A 480px thumbnail through Special:FilePath (documented: it redirects to a
    scaled copy for ``?width=``), for an original on upload.wikimedia.org."""
    scheme, host, path, _query = _parts(original)
    name = path.rsplit("/", 1)[-1]
    if scheme not in ("http", "https") or host != "upload.wikimedia.org" or not name:
        return None
    return (f"https://commons.wikimedia.org/wiki/Special:FilePath/"
            f"{urllib.parse.quote(name.replace(' ', '_'))}?width={THUMB_WIDTH}")


def url_shape(url: str) -> str:
    """Scheme, host and the start of the path, for the log: never the whole URL."""
    if not url:
        return "(none)"
    parts = urllib.parse.urlsplit(url.strip())
    prefix = "/".join(parts.path.split("/")[:3])[:40]
    return f"{parts.scheme + '://' if parts.scheme else ''}{'//' if url.startswith('//') else ''}" \
           f"{parts.netloc}{prefix}..."


def to_photo(info: dict) -> tuple[dict | None, str | None]:
    """(photo, None) for an acceptable Commons file, else (None, why not):
    the licence's name, or one of FILE_REASONS."""
    if info.get("missing"):
        return None, MISSING
    if info.get("invalid"):
        return None, INVALID
    licence = plain_text(info.get("license", ""))
    if not licence:
        return None, NO_LICENCE
    if not licence_accepted(licence):
        return None, licence
    if info.get("thumbUrl"):
        thumb = wikimedia_thumb(info["thumbUrl"])
    else:
        # No thumbnail URL in the answer: scale the original through Special:FilePath.
        thumb = filepath_thumb(info.get("url", ""))
        if thumb is None:
            return None, NO_THUMB
    page = wikimedia_page(info.get("pageUrl", ""))
    if thumb is None or page is None:
        return None, NOT_WIKIMEDIA
    licence_url = _https(plain_text(info.get("licenseUrl", "")))
    # Commons usually gives the licence URL. When a GODL-India file has none,
    # link the file page, which carries the full licence
    # template, rather than a licence URL we cannot verify.
    if not licence_url and _GODL.fullmatch(" ".join(re.sub(r"[-_]", " ", licence.lower()).split())):
        licence_url = page
    return {
        "thumbUrl": thumb,
        "pageUrl": page,
        "author": plain_text(info.get("artist", "")) or "Unknown author",
        "license": licence,
        "licenseUrl": licence_url if licence_url.startswith(("https://", "http://")) else None,
        **({"ratio": info["ratio"]} if info.get("ratio") else {}),
    }, None


def choose_photo(candidates: list[dict]) -> dict | None:
    """The first photo that is not wide, else the least wide; one of unknown
    shape counts as not wide."""
    upright = next((p for p in candidates if p.get("ratio", 0) <= WIDE), None)
    return upright or min(candidates, key=lambda p: p["ratio"], default=None)


# ---------------------------------------------------------------------------
# Wikidata
# ---------------------------------------------------------------------------
def file_name(value: str) -> str:
    """A P18 value as Commons' canonical file name (the title without "File:").

    P18 comes back from SPARQL as a Special:FilePath URL with the name
    percent-encoded ("Kagiso_Rabada_%282%29.jpg"). Decoded, underscores and
    runs of spaces become one space, direction marks go, Unicode is NFC and
    the first letter is upper case, as MediaWiki normalises titles. Anything
    this misses, Commons reports in ``normalized`` and parse_imageinfo maps it
    back. File names cannot contain "/", so the last path segment is the name.
    """
    name = urllib.parse.unquote(value.rsplit("/", 1)[-1])
    if name[:5].lower() == "file:":
        name = name[5:]
    name = re.sub(r"[\u200e\u200f\u202a-\u202e]", "", name)
    name = " ".join(unicodedata.normalize("NFC", name).replace("_", " ").split())
    first = name[:1].upper()
    return first + name[1:] if len(first) == 1 else name


def parse_claims(payload: dict) -> dict[str, dict[str, str | None]]:
    """SPARQL JSON -> {cricinfo id: {Wikidata item: image file or None}}.

    Raises :class:`PhotoSourceError` unless the property's formatter URL
    points at ESPNcricinfo. An item with several images keeps the first by
    name, so the choice is stable between runs.
    """
    rows = payload.get("results", {}).get("bindings", [])
    formatters = [r["formatter"]["value"] for r in rows if "formatter" in r]
    if not any(FORMATTER_HOST in f.lower() for f in formatters):
        raise PhotoSourceError(
            f"Wikidata {CRICINFO_PROPERTY} has formatter URL(s) {formatters or 'none'}, not "
            f"{FORMATTER_HOST}: refusing to join on it")
    claims: dict[str, dict[str, str | None]] = defaultdict(dict)
    for r in rows:
        if "item" not in r or "id" not in r:
            continue
        cid = r["id"]["value"].strip()
        qid = r["item"]["value"].rsplit("/", 1)[-1]
        image = file_name(r["image"]["value"]) if "image" in r else None
        known = claims[cid].get(qid)
        if qid not in claims[cid] or (image is not None and (known is None or image < known)):
            claims[cid][qid] = image
    return dict(claims)


def fetch_claims() -> dict[str, dict[str, str | None]]:
    url = WIKIDATA_SPARQL + "?" + urllib.parse.urlencode({"query": QUERY, "format": "json"})
    text = net.get(url, use_cache=False, timeout=SPARQL_TIMEOUT, retries=RETRIES,
                   headers={"User-Agent": USER_AGENT,
                            "Accept": "application/sparql-results+json"})
    try:
        payload = json.loads(text)
    except ValueError as exc:
        raise PhotoSourceError(f"Wikidata answered with something other than JSON ({exc})") from exc
    return parse_claims(payload)


# ---------------------------------------------------------------------------
# Commons
# ---------------------------------------------------------------------------
def commons_url(files: list[str], extra: dict | None = None) -> str:
    params = {
        "action": "query", "format": "json", "formatversion": "2", "maxlag": "5",
        "redirects": "1", "prop": "imageinfo", "iiprop": "url|size|extmetadata",
        "iiurlwidth": str(THUMB_WIDTH),
        "iiextmetadatafilter": "Artist|LicenseShortName|LicenseUrl",
        "titles": "|".join(f"File:{f}" for f in files),
        **(extra or {}),
    }
    return COMMONS_API + "?" + urllib.parse.urlencode(params)


def batches(files: list[str]) -> list[list[str]]:
    """At most COMMONS_BATCH files per call, and URLs below MAX_URL_LENGTH."""
    out: list[list[str]] = []
    for f in files:
        if out and len(out[-1]) < COMMONS_BATCH and len(commons_url(out[-1] + [f])) <= MAX_URL_LENGTH:
            out[-1].append(f)
        else:
            out.append([f])
    return out


def parse_imageinfo(payload: dict) -> dict[str, dict]:
    """Commons query JSON (formatversion 2) -> {file name: info}."""
    if "error" in payload:
        err = payload["error"]
        raise PhotoSourceError(f"Commons error {err.get('code')}: {err.get('info', '')}".strip())
    query = payload.get("query", {})
    # Back from the page Commons answered with to the title we asked for:
    # through a redirect (a renamed file), then title normalisation.
    asked = {n["to"]: n["from"] for key in ("normalized", "redirects") for n in query.get(key, [])}
    out: dict[str, dict] = {}
    for page in query.get("pages", []):
        title, seen = page.get("title", ""), set()
        while title in asked and title not in seen:
            seen.add(title)
            title = asked[title]
        name = title.split(":", 1)[-1].replace("_", " ")
        if page.get("invalid"):
            out[name] = {"invalid": True, "error": str(page.get("invalidreason") or "")}
            continue
        if page.get("missing"):
            out[name] = {"missing": True}
            continue
        info = (page.get("imageinfo") or [None])[0]
        if not info:
            continue  # held back by a continuation; asked for again
        meta = info.get("extmetadata") or {}
        value = lambda key: str((meta.get(key) or {}).get("value") or "")  # noqa: E731
        out[name] = {"thumbUrl": info.get("thumburl") or "", "pageUrl": info.get("descriptionurl") or "",
                     "url": info.get("url") or "",
                     "artist": value("Artist"), "license": value("LicenseShortName"),
                     "licenseUrl": value("LicenseUrl")}
        if info.get("width") and info.get("height"):
            out[name]["ratio"] = round(info["width"] / info["height"], 2)
        if info.get("thumberror"):
            out[name]["error"] = str(info["thumberror"])
    return out


def complete(info: dict | None) -> bool:
    """Whether a Commons answer is final: a thumbnail, or no such file."""
    return bool(info) and bool(info.get("thumbUrl") or info.get("missing") or info.get("invalid"))


def fetch_commons_batch(files: list[str]) -> tuple[dict[str, dict], int]:
    """One batch: {file name: info} and the number of requests it took.

    Commons gives a thumbnail URL for only so many files per request and
    leaves ``thumburl`` out for the rest, so the files answered without one
    are asked for again, up to THUMB_ROUNDS times while that makes progress.
    """
    out: dict[str, dict] = {}
    todo, requests = list(files), 0
    for _round in range(THUMB_ROUNDS):
        got, n = _fetch_titles(todo)
        requests += n
        for name, info in got.items():
            if complete(info) or not complete(out.get(name)):
                out[name] = info
        done = [f for f in todo if complete(out.get(f))]
        todo = [f for f in todo if not complete(out.get(f))]
        if not todo or not done:
            break
    return out, requests


def _fetch_titles(files: list[str]) -> tuple[dict[str, dict], int]:
    """One query, following continuations and waiting out maxlag (twice at most)."""
    out: dict[str, dict] = {}
    extra: dict = {}
    requests = 0
    for _ in range(4):
        requests += 1
        text = net.get(commons_url(files, extra), use_cache=False, timeout=COMMONS_TIMEOUT,
                       retries=RETRIES, headers={"User-Agent": USER_AGENT})
        try:
            payload = json.loads(text)
        except ValueError as exc:
            raise PhotoSourceError(f"Commons answered with something other than JSON ({exc})") from exc
        if payload.get("error", {}).get("code") == "maxlag":
            time.sleep(min(30, float(payload["error"].get("lag") or 5)))
            continue
        for name, info in parse_imageinfo(payload).items():
            if complete(info) or not complete(out.get(name)):
                out[name] = info
        if "continue" not in payload:
            break
        extra = {k: str(v) for k, v in payload["continue"].items()}
    return out, requests


# ---------------------------------------------------------------------------
# Cache
# ---------------------------------------------------------------------------
def load_cache(path: Path) -> dict:
    try:
        cache = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {}
    except (OSError, ValueError) as exc:
        log.warning("photos: cache %s is unreadable (%s); starting without it", path, exc)
        return {}
    return cache if isinstance(cache, dict) and cache.get("version") == CACHE_VERSION else {}


def save_cache(path: Path, cache: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(cache, ensure_ascii=False, sort_keys=True, separators=(",", ":")),
                   encoding="utf-8")
    os.replace(tmp, path)


def _age(entry: dict | None, now: datetime) -> timedelta | None:
    try:
        return now - datetime.fromisoformat(entry["fetched"])  # type: ignore[index]
    except (TypeError, KeyError, ValueError):
        return None


def _fresh(entry: dict | None, now: datetime) -> bool:
    age = _age(entry, now)
    return age is not None and age < MAX_AGE


# ---------------------------------------------------------------------------
# The join
# ---------------------------------------------------------------------------
def cricinfo_ids(register: dict[str, str]) -> dict[str, list[str]]:
    """Cricsheet person id -> ESPNcricinfo ids, from load_register()'s map."""
    out: dict[str, list[str]] = defaultdict(list)
    for cid, pid in register.items():
        out[pid].append(cid)
    return {pid: sorted(ids) for pid, ids in out.items()}


def match_people(ids: dict[str, list[str]], claims: dict[str, dict[str, str | None]]) -> tuple[dict, Counter]:
    """{person id: (Wikidata item, image file or None)} and what was skipped."""
    skipped: Counter = Counter()
    items: dict[str, tuple[str, str | None]] = {}
    duplicate_ids: set[str] = set()
    for pid, cids in ids.items():
        found: dict[str, str | None] = {}
        for cid in cids:
            claim = claims.get(cid)
            if not claim:
                continue
            if len(claim) > 1:
                duplicate_ids.add(cid)
                continue
            (qid, image), = claim.items()
            found[qid] = image
        if len(found) > 1:
            skipped["player's ids lead to different Wikidata items"] += 1
        elif found:
            items[pid] = next(iter(found.items()))
    if duplicate_ids:
        skipped["cricinfo id on two or more Wikidata items"] = len(duplicate_ids)
    people = Counter(qid for qid, _image in items.values())
    shared = {pid for pid, (qid, _image) in items.items() if people[qid] > 1}
    if shared:
        skipped["Wikidata item leads to two or more players"] = len(shared)
    return {pid: v for pid, v in items.items() if pid not in shared}, skipped


def _brief(exc: Exception) -> str:
    """The error without the long query string of the URL it names."""
    return re.sub(r"(https?://[^\s?]+)\?\S*?(:?)(?=\s|$)", r"\1?...\2", str(exc))


def _counts(counter: Counter, examples: dict[str, list[str]] | None = None) -> str:
    """"GFDL 2, file missing on Commons 1 [File:X.jpg]", largest first."""
    return ", ".join(f"{k} {n}" + (f" [{'; '.join(examples[k])}]" if examples and examples.get(k) else "")
                     for k, n in sorted(counter.items(), key=lambda kv: (-kv[1], kv[0])))


def resolve_photos(person_ids: Iterable[str], register: dict[str, str], *,
                   portraits: dict[str, str] | None = None, cache_file: Path | None = None, now: datetime | None = None,
                   budget: float = BUDGET_SECONDS) -> tuple[dict[str, dict], dict]:
    """Photos for the given Cricsheet person ids, and counts for the log.
    ``portraits`` are the infobox pictures (person id -> file name).

    Network faults are logged and fall back to the cache; this only raises on
    a programming error (and :func:`photos_for_build` catches even those).
    """
    now = now or datetime.now(timezone.utc)
    cache_file = cache_file or CACHE_FILE
    deadline = time.monotonic() + budget
    wanted = set(person_ids)
    ids = {pid: cids for pid, cids in cricinfo_ids(register).items() if pid in wanted}
    stats: dict = {"players": len(wanted), "withCricinfoId": len(ids), "matched": 0, "withImage": 0,
                   "accepted": 0, "rejected": 0, "unavailable": 0, "wikidata": "", "commonsCalls": 0,
                   "commonsFailed": 0, "wide": 0}
    if not register:
        log.warning("photos: no people register (run `python -m pipeline fetch`), so no player has "
                    "an ESPNcricinfo id; building without photos")
        stats["wikidata"] = "skipped"
        return {}, stats

    cache = load_cache(cache_file)
    wikidata = cache.get("wikidata")
    if _fresh(wikidata, now):
        stats["wikidata"] = f"cached from {wikidata['fetched'][:10]}"
    else:
        try:
            claims = fetch_claims()
            wikidata = {"fetched": now.isoformat(timespec="seconds"), "claims": claims}
            stats["wikidata"] = f"queried, {len(claims)} ESPNcricinfo ids"
        except (net.Blocked, net.FetchError, PhotoSourceError, OSError) as exc:
            if wikidata:
                fallback = f"using the cached snapshot from {wikidata['fetched'][:10]}"
            else:
                fallback = "no cached snapshot, so no photos in this build"
            stats["wikidata"] = f"unavailable ({fallback})"
            log.warning("photos: Wikidata query failed (%s); %s", _brief(exc), fallback)
    claims = (wikidata or {}).get("claims", {})
    matched, skipped = match_people(ids, claims)
    portraits = {pid: file_name(f) for pid, f in (portraits or {}).items()}
    with_image = {pid: files for pid, (_qid, image) in matched.items()
                  if (files := list(dict.fromkeys(f for f in (portraits.get(pid), image) if f)))}
    stats["matched"], stats["withImage"] = len(matched), len(with_image)

    commons: dict[str, dict] = cache.get("commons", {})
    files = sorted({f for wanted_files in with_image.values() for f in wanted_files})
    # Files never seen first, then the oldest, so a run cut short by the
    # budget still moves the cache forward. An answer without a thumbnail is
    # asked for again on every run.
    stale = sorted((f for f in files if not (_fresh(commons.get(f), now) and complete(commons.get(f)))),
                   key=lambda f: (f in commons, str(commons.get(f, {}).get("fetched", "")), f))
    failures = 0
    fetched: set[str] = set()
    pending = batches(stale)
    for i, batch in enumerate(pending):
        why = (f"the {budget:.0f}s budget is spent" if time.monotonic() > deadline else
               f"{failures} Commons calls failed in a row" if failures >= MAX_FAILURES else "")
        if why:
            log.warning("photos: %s; %d files keep their cached Commons metadata or go without",
                        why, sum(len(b) for b in pending[i:]))
            break
        try:
            got, requests = fetch_commons_batch(batch)
            stats["commonsCalls"] += requests
        except (net.Blocked, net.FetchError, PhotoSourceError, OSError) as exc:
            failures += 1
            stats["commonsCalls"] += 1
            stats["commonsFailed"] += 1
            log.warning("photos: Commons call for %d files failed (%s)", len(batch), _brief(exc))
            continue
        failures = 0
        stamp = now.isoformat(timespec="seconds")
        for name, info in got.items():
            if complete(info) or not complete(commons.get(name)):
                commons[name] = {**info, "fetched": stamp}
                fetched.add(name)

    photos: dict[str, dict] = {}
    licences: Counter = Counter()
    rejected: Counter = Counter()
    examples: dict[str, list[str]] = defaultdict(list)
    for pid in sorted(with_image):
        known = [(f, commons[f]) for f in with_image[pid] if f in commons]
        if not known:
            stats["unavailable"] += 1
            continue
        answers = [(f, info, *to_photo(info)) for f, info in known]
        photo = choose_photo([p for _f, _i, p, _r in answers if p])
        if photo:
            photos[pid] = photo
            licences[photo["license"]] += 1
            stats["wide"] += photo.get("ratio", 0) > WIDE
        else:
            # The reason of the last one, Wikidata's image when there is one.
            name, info, _photo, reason = answers[-1]
            rejected[reason] += 1
            if reason in FILE_REASONS and len(examples[reason]) < 3:
                if reason == NOT_WIKIMEDIA:
                    detail = (f" (thumb {url_shape(info.get('thumbUrl', ''))}, "
                              f"page {url_shape(info.get('pageUrl', ''))})")
                else:
                    detail = f" ({info['error']})" if info.get("error") else ""
                examples[reason].append(f"File:{name}{detail}")
    stats["accepted"], stats["rejected"] = len(photos), sum(rejected.values())

    if wikidata:
        try:
            save_cache(cache_file, {"version": CACHE_VERSION, "wikidata": wikidata,
                                    "commons": {f: commons[f] for f in files if f in commons}})
        except OSError as exc:
            log.warning("photos: could not write the cache %s (%s)", cache_file, exc)

    line = (f"photos: {stats['withCricinfoId']} players with a cricinfo id, {stats['matched']} matched "
            f"on Wikidata, {stats['withImage']} with an image, {stats['accepted']} accepted "
            f"(licences: {_counts(licences) or 'none'}), {stats['wide']} of them wide, {stats['rejected']} rejected"
            + (f" ({_counts(rejected, examples)})" if rejected else ""))
    if stats["unavailable"]:
        line += f", {stats['unavailable']} without Commons metadata"
    log.info("%s", line)
    cached = [f for f in files if f in commons and f not in fetched]
    old = sum(1 for f in cached if not _fresh(commons[f], now))
    log.info("photos: wikidata %s; commons %d calls (%d failed), %d files fetched, %d from the "
             "cache%s%s", stats["wikidata"], stats["commonsCalls"], stats["commonsFailed"],
             len(fetched & set(files)), len(cached),
             f" ({old} older than {MAX_AGE.days} days)" if old else "",
             f"; skipped: {_counts(skipped)}" if skipped else "")
    stats["licences"] = dict(licences)
    stats["skipped"] = dict(skipped)
    return photos, stats


def photos_for_build(person_ids: Iterable[str], register: dict[str, str], **kwargs) -> tuple[dict, dict | None]:
    """:func:`resolve_photos`, but an unexpected error means no photos, never a failed build."""
    try:
        return resolve_photos(person_ids, register, **kwargs)
    except Exception:  # noqa: BLE001 - photos are optional; the build must go on
        log.exception("photos: failed unexpectedly; building without photos")
        return {}, None
