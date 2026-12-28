"""Temporary: Wikipedia's squad tables and lists of cricketers, to see whose style and name they give."""
import base64, gzip, json, re, sys, textwrap, urllib.parse
from collections import defaultdict
sys.path.insert(0, ".")
from pipeline import corpus as corpus_mod
from pipeline.bio import team_article, team_name
from pipeline.records import WIKIPEDIA_API, _get_json, parse_pages
corpus = corpus_mod.scan()
sides = set()
for pid, teams in corpus.id_teams.items():
    for g in corpus.id_genders[pid]:
        for t in teams: sides.add((t, g))
want = {}
for name, g in sorted(sides):
    art = team_article(name, g)
    if not art: continue
    n, w = team_name(name), "women " if g == "female" else ""
    want[art] = (name, g, "team")
    for kind in ("Twenty20 International", "ODI", "Test"):
        want[f"List of {n} {w}{kind} cricketers"] = (name, g, kind)
print("SIDES", len(sides), "titles", len(want))
def url(titles):
    return WIKIPEDIA_API + "?" + urllib.parse.urlencode({"action": "query", "prop": "revisions", "rvprop": "ids|content", "rvslots": "main", "redirects": "1", "format": "json", "formatversion": "2", "maxlag": "5", "titles": "|".join(titles)})
got = {}
titles = list(want)
for i in range(0, len(titles), 25):
    batch = titles[i:i + 25]
    try: got.update(parse_pages(_get_json(url(batch), 60, "application/json"), batch))
    except Exception as exc: print("failed", i, exc)
print("PAGES", len(got), {k: sum(want[t][2] == k for t in got) for k in ("team", "Twenty20 International", "ODI", "Test")})
out = {}
for t, p in got.items():
    text = re.sub(r"<!--.*?-->", "", p["text"], flags=re.S)
    text = re.sub(r"<ref\b[^>/]*/>|<ref\b[^>]*>.*?</ref\s*>", "", text, flags=re.S | re.I)
    tables = re.findall(r"^\{\|.*?^\|\}", text, flags=re.S | re.M)
    if want[t][2] == "team": tables = [x for x in tables if re.search(r"bowling|batting", x, re.I)]
    out[t] = [*want[t], p["title"], p["revision"], tables]
raw = json.dumps(out, ensure_ascii=False, separators=(",", ":")).encode()
data = base64.b64encode(gzip.compress(raw, 9)).decode()
print("SIZE", len(raw), len(data))
for i, line in enumerate(textwrap.wrap(data, 6000)): print(f"LISTS64 {i:05d} {line}")
