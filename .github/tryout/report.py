"""Temporary: what a full build with match-ups and known names looks like."""
import collections, json, re, sys, zlib, urllib.parse, urllib.request
sys.path.insert(0, ".")
from pathlib import Path
from pipeline import records, net
from pipeline.photos import USER_AGENT, WIKIDATA_SPARQL, cricinfo_ids
from pipeline.sources.cricsheet import load_register
out = Path(sys.argv[1])
man = json.loads((out / "manifest.json").read_text())
for c in man["quality"]["checks"]:
    print("CHECK", c["key"], c["checked"], c["failed"], json.dumps(c["examples"][:6], ensure_ascii=False)[:900])
raw = packed = rows = pairs = meet = 0
short, all_players, unres = 0, 0, []
INIT = re.compile(r"^[A-Z]{1,6} ")
per = {}
for f in (out / "players").glob("*.json"):
    p = json.loads(f.read_text()); all_players += 1
    if INIT.match(p["scorecardName"]): short += 1
    if INIT.match(p["name"]): unres.append((p["id"], p["name"], p["meta"]["fullName"], p["meta"]["cricinfoId"]))
    for fmt, x in p["formats"].items():
        for side in ("faced", "bowledTo"):
            b = json.dumps(x["duels"][side], separators=(",", ":")).encode()
            raw += len(b); packed += len(zlib.compress(b, 1)) if len(b) > 2000 else len(b)
        rows += 1; pairs += len(x["duels"]["faced"]); meet += sum(map(len, x["duels"]["faced"].values()))
    if p["id"] in ("ba607b88", "a343262c", "fe93fd9d"): per[p["id"]] = p
print("SIZE rows", rows, "pairs", pairs, "innings", meet, "raw MB", raw / 1e6, "packed MB", packed / 1e6)
print("NAMES players", all_players, "initials on scorecards", short, "left with initials", len(unres))
print("NAMES unresolved", unres[:80])
k = per["ba607b88"]
index = json.loads((out / "players.json").read_text())["players"]
zampa = next(r["id"] for r in index if r["scorecardName"] == "A Zampa")
for fmt, x in k["formats"].items():
    m = x["duels"]["faced"].get(zampa, [])
    print("KOHLI v ZAMPA", fmt, len(m), [sum(i[j] for i in m) for j in range(2, 7)], sum(1 for i in m if i[7]), x["batting"]["vsBowler"].get(zampa))
def ask(url, accept="application/json"):
    return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": accept}), timeout=100)
# labels and facts Wikidata holds for the same ids
def sparql(q):
    return json.load(ask(WIKIDATA_SPARQL + "?" + urllib.parse.urlencode({"query": q, "format": "json"}), "application/sparql-results+json"))["results"]["bindings"]
ids = cricinfo_ids(load_register()); mine = {r["id"] for r in index}
want = {c: pid for pid, cs in ids.items() if pid in mine for c in cs}
def cover(name, q):
    try:
        got = sparql(q); hit = collections.defaultdict(list)
        for b in got:
            if b["id"]["value"] in want: hit[want[b["id"]["value"]]].append(b.get("v", {}).get("value"))
        print("WIKIDATA", name, "rows", len(got), "of our players", len(hit), {k: hit.get(k, [])[:12] for k in ("ba607b88", "a343262c", "462411b3")})
        return hit
    except Exception as e: print("WIKIDATA", name, "failed", e)
labels = cover("labels", 'SELECT ?id ?v WHERE { ?i wdt:P2697 ?id ; rdfs:label ?v . FILTER(LANG(?v)="en") }')
if labels:
    left = [u for u in unres if u[0] not in labels]
    print("LABELS left with initials", len(left), left[:40]); print("LABELS sample", [(u[1], u[2], labels[u[0]]) for u in unres if u[0] in labels][:80])
cover("born", "SELECT ?id ?v WHERE { ?i wdt:P2697 ?id ; wdt:P569 ?v }")
cover("birthplace", 'SELECT ?id ?v WHERE { ?i wdt:P2697 ?id ; wdt:P19 ?p . ?p rdfs:label ?v . FILTER(LANG(?v)="en") }')
cover("height", "SELECT ?id ?v WHERE { ?i wdt:P2697 ?id ; wdt:P2048 ?v }")
cover("awards", 'SELECT ?id ?v WHERE { ?i wdt:P2697 ?id ; wdt:P166 ?p . ?p rdfs:label ?v . FILTER(LANG(?v)="en") }')
# the infoboxes themselves
people = ["Sachin Tendulkar", "Virat Kohli", "Joe Root", "Ellyse Perry", "Adam Zampa", "Ravindra Jadeja", "Harmanpreet Kaur"]
teams = ["India national cricket team", "Australia national cricket team", "England cricket team", "India women's national cricket team", "Australia women's national cricket team", "Nepal national cricket team", "West Indies cricket team"]
for group in (people, teams):
    pages = records.fetch_articles(group)
    for t in group:
        text = records._REF.sub("", records._COMMENT.sub("", pages.get(t, {}).get("text", "")))
        i = text.lower().find("{{infobox"); print("INFOBOX", t, "->", pages.get(t, {}).get("title")); print(text[i:i + 6500].replace("\n", " ⏎ "))
r = next(r for r in index if r["id"] == "a343262c"); print("ROOT", r["name"], r.get("photo"))
for u in ("https://thumb.wikimedia.org/wikipedia/commons/thumb/1/19/England_captain_Joe_Root_2019.jpg/500px-England_captain_Joe_Root_2019.jpg",
          "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/ef/Virat_Kohli_during_the_India_vs_Aus_4th_Test_match_at_Narendra_Modi_Stadium_on_09_March_2023.jpg/500px-Virat_Kohli_during_the_India_vs_Aus_4th_Test_match_at_Narendra_Modi_Stadium_on_09_March_2023.jpg"):
    try:
        x = ask(u, "image/*"); b = x.read(); print("PHOTO", x.status, x.headers.get("content-type"), len(b), u[-50:])
    except Exception as e: print("PHOTO failed", e, u[-50:])
