"""A cheap "anything new?" check against Cricsheet, for the hourly refresh.

The refresh workflow runs every hour. Most hours Cricsheet has published
nothing, and downloading its archives again (and waking the database) to find
that out would be wasteful for a free, volunteer-run site. So the workflow
first asks for each archive's headers only (an HTTP HEAD request, no body) and
reduces what the server says about the files to one short marker:

* the ``ETag`` (an identifier the server changes whenever the file changes),
* the ``Last-Modified`` date,
* the ``Content-Length`` (size in bytes).

The marker only exists when every archive reported an ``ETag`` or a
``Last-Modified`` date. Without either, a size alone could miss a change, so
the marker is ``None`` and the workflow falls back to its once-a-day full
check. ``scripts/ci/refresh-gate.sh`` decides from the marker whether this
hour's refresh runs.

The archives probed are the ones the build reads and ``fingerprint`` hashes,
so the probe and the fingerprint agree on what counts as a change.
"""
from __future__ import annotations

import hashlib
import json
from collections.abc import Callable, Iterable

from . import net
from .config import ALL_FORMATS
from .sources import cricsheet

#: Headers kept from each answer, in this order.
FIELDS = ("etag", "last-modified", "content-length")


def archive_url(fmt: str) -> str:
    """The cricsheet.org URL that ``fetch --no-mirror`` downloads for ``fmt``."""
    return f"{cricsheet.BASE}/downloads/{ALL_FORMATS[fmt]['archive']}"


def marker(archives: dict[str, dict[str, str | None]]) -> str | None:
    """A short hash of what the server said, or None if it cannot be trusted.

    None when there are no archives, or when any archive came back with
    neither an ``ETag`` nor a ``Last-Modified`` date.
    """
    if not archives:
        return None
    for fields in archives.values():
        if not (fields.get("etag") or fields.get("last-modified")):
            return None
    canonical = json.dumps(archives, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode()).hexdigest()[:32]


def probe(formats: Iterable[str],
          head: Callable[..., dict[str, str]] = net.head) -> dict:
    """Ask Cricsheet for each archive's headers.

    Returns ``{"status", "marker", "archives", "error"}``, plus ``received``
    (the header names seen) once every archive has answered. ``status`` is
    ``ok`` (marker set), ``no-validators`` (the server answered without an
    ``ETag`` or ``Last-Modified``), ``unreachable`` or ``blocked`` (robots.txt
    disallows the request). Network trouble never raises: the workflow treats
    an unanswered probe as "nothing to decide this hour".
    """
    archives: dict[str, dict[str, str | None]] = {}
    received: set[str] = set()
    for fmt in formats:
        url = archive_url(fmt)
        try:
            headers = head(url, timeout=20, retries=2)
        except net.Blocked as exc:
            return {"status": "blocked", "marker": None, "archives": archives, "error": str(exc)}
        except net.FetchError as exc:
            return {"status": "unreachable", "marker": None, "archives": archives, "error": str(exc)}
        archives[ALL_FORMATS[fmt]["archive"]] = {f: headers.get(f) for f in FIELDS}
        received.update(headers)
    m = marker(archives)
    # The names (not values) of every header received, so a run's log shows
    # what the server does send when it sends none of FIELDS.
    return {"status": "ok" if m else "no-validators", "marker": m,
            "archives": archives, "error": None, "received": sorted(received)}
