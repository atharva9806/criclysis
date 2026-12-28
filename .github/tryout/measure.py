"""Temporary: what each source knows about every player, to choose and check the new styles."""
import base64, gzip, json, sys, textwrap
from collections import defaultdict
sys.path.insert(0, ".")
from pipeline import corpus as corpus_mod
from pipeline.enrich import resolve
from pipeline.photos import cricinfo_ids, match_people
from pipeline.records import CACHE_FILE, _sparql, article_url, load_cache, resolve_records

from pipeline.sources.cricsheet import iter_raw, load_register

corpus = corpus_mod.scan()
register = load_register()
old, stats = resolve(corpus, register=register)
print("now:", stats)
last = {pid: d for pid, (d, _n) in corpus.id_name.items()}
found, rstats = resolve_records(last, register)
print("wikipedia:", rstats)
cache = load_cache(CACHE_FILE)
ids = {p: c for p, c in cricinfo_ids(register).items() if p in last}
matched, skipped = match_people(ids, cache["wikidata"]["titles"])
qid = {pid: q for pid, (q, _t) in matched.items()}
def ask(prop):
    q = f'SELECT ?item ?v WHERE {{ ?item wdt:P2697 ?id ; wdt:{prop} ?s . ?s rdfs:label ?v . FILTER(LANG(?v) = "en") }}'
    out = defaultdict(list)
    for r in _sparql(q)["results"]["bindings"]:
        k = r["item"]["value"].rsplit("/", 1)[-1]
        if r["v"]["value"] not in out[k]: out[k].append(r["v"]["value"])
    return out
wd = {}
for name, prop in (("bowl", "P2545"), ("hand", "P741"), ("pos", "P413"), ("spec", "P2416")):
    try: wd[name] = ask(prop)
    except Exception as exc: print("wikidata", name, "failed", exc); wd[name] = {}
    print("wikidata", name, len(wd[name]))
labels = cache["wikidata"].get("labels", {})

# balls faced and bowled per player and format key, from the ball-by-ball files
faced, bowled, stump, keep = (defaultdict(lambda: defaultdict(int)) for _ in range(4))
for fmt in ("test", "odi", "t20i"):
    for _mid, raw in iter_raw(fmt, gender=None):
        info = raw["info"]; fk = f"{fmt}-{'w' if info.get('gender') == 'female' else 'm'}"
        reg = info.get("registry", {}).get("people", {})
        for inn in raw.get("innings", []):
            if inn.get("super_over"): continue
            for over in inn.get("overs", []):
                for d in over["deliveries"]:
                    e = d.get("extras", {})
                    b, w = reg.get(d["batter"]), reg.get(d["bowler"])
                    if "wides" not in e: faced[b][fk] += 1
                    if "wides" not in e and "noballs" not in e: bowled[w][fk] += 1
                    for k in d.get("wickets", []):
                        if k["kind"] == "stumped":
                            stump[w][fk] += 1
                            for f in k.get("fielders", []):
                                if f.get("name"): keep[reg.get(f["name"])][fk] += 1
rows = {}
for pid, (day, name) in corpus.id_name.items():
    o, b = old.get(pid, {}), found.bios.get(pid, {})
    rows[pid] = {"n": name, "last": day, "teams": sorted(corpus.id_teams.get(pid, ())), "g": "".join(sorted(x[0] for x in corpus.id_genders[pid])),
        "old": [o.get(k, "") for k in ("bowlingType", "battingHand", "role", "country", "fullName", "cricinfoId")],
        "wp": [b.get("bowling", ""), b.get("batting", ""), b.get("role", ""), b.get("fullName", ""), (b.get("source") or {}).get("title", ""), (b.get("source") or {}).get("revision", ""), (b.get("source") or {}).get("checked", "")],
        "wd": [qid.get(pid, ""), *[wd[k].get(qid.get(pid, ""), []) for k in ("bowl", "hand", "pos", "spec")], labels.get(qid.get(pid, ""), "")],
        "known": found.names.get(pid, ""), "faced": faced.get(pid, {}), "bowled": bowled.get(pid, {}), "st": sum(stump.get(pid, {}).values()), "keep": sum(keep.get(pid, {}).values()), "cid": list(ids.get(pid, []))[:3]}
data = base64.b64encode(gzip.compress(json.dumps(rows, ensure_ascii=False, separators=(",", ":")).encode(), 9)).decode()
print("ROWS", len(rows), len(data))
for i, line in enumerate(textwrap.wrap(data, 6000)): print(f"MEASURE64 {i:05d} {line}")
print("MEASURE-END")
