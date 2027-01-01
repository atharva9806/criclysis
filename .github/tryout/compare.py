"""Temporary: the old and the new build of the full data, file by file."""
import json, sys
from collections import Counter, defaultdict
from pathlib import Path
old, new = Path(sys.argv[1]), Path(sys.argv[2])
BIG = {"India", "Australia", "England", "South Africa", "New Zealand", "Pakistan", "Sri Lanka", "West Indies", "Bangladesh", "Zimbabwe", "Ireland"}
load = lambda p: json.loads(p.read_text())
size = lambda d: sum(f.stat().st_size for f in d.rglob("*.json")) / 1e6
print(f"size of the build: {size(old):.1f} MB -> {size(new):.1f} MB")
A, B = load(old / "matches.json")["matches"], load(new / "matches.json")["matches"]
a = {m["id"]: m for m in A}; b = {m["id"]: m for m in B}
print("matches", len(a), len(b), "| no country:", sum(not m["country"] for m in A), "->", sum(not m["country"] for m in B))
fields = Counter(k for i in a for k in a[i] if a[i][k] != b[i][k]); print("match fields that differ:", dict(fields))
print("a country that changed:", Counter((a[i]["country"], b[i]["country"]) for i in a if a[i]["country"] and a[i]["country"] != b[i]["country"]))
print("keys that changed:", Counter((a[i]["venueKey"], b[i]["venueKey"]) for i in a if a[i]["venueKey"] != b[i]["venueKey"]))
def paths(x, y, at=""):
    if type(x) != type(y): yield at; return
    if isinstance(x, dict):
        for k in x.keys() | y.keys():
            if x.get(k) != y.get(k): yield from (paths(x[k], y[k], f"{at}.{k}") if k in x and k in y and at.count(".") < 3 else [f"{at}.{k}"])
    elif x != y: yield at
diff, claims_big, claims_small, names = Counter(), [], Counter(), sorted(p.name for p in (old / "players").glob("*.json"))
for n in names:
    x, y = load(old / "players" / n), load(new / "players" / n)
    team = (x.get("meta") or {}).get("teams") or []
    for fk in x["formats"]:
        f, g = x["formats"][fk], y["formats"][fk]
        for p in set(paths(f, g)): diff[p] += 1
        ids = lambda q, k: {c["id"] for c in q["analysis"][k]} if "analysis" in q else {c["id"] for c in q.get(k, [])}
        for k in ("strengths", "weaknesses"):
            p, q = ids(f, k), ids(g, k)
            if p != q:
                big = bool(BIG & set(team))
                for c in q - p: claims_small["added " + c.split(".")[1]] += not big; (claims_big.append(("+", n, fk, k, c)) if big else None)
                for c in p - q: claims_small["gone " + c.split(".")[1]] += not big; (claims_big.append(("-", n, fk, k, c)) if big else None)
print("player parts that differ:"); [print("  ", k, v) for k, v in diff.most_common(25)]
print("claims of smaller sides:", dict(claims_small)); print("claims of the big sides changed:", len(claims_big)); [print("  ", *c) for c in claims_big[:40]]
for t in ("rwanda-m", "thailand-w", "oman-m", "india-m", "australia-m", "west-indies-w"):
    x, y = load(old / "teams" / f"{t}.json"), load(new / "teams" / f"{t}.json")
    for fk in x["formats"]:
        u = lambda z: {k: v["matches"] for k, v in z["formats"][fk]["venueType"].items()}
        if u(x) != u(y): print(t, fk, u(x), "->", u(y))

print("== why claims of the big sides changed")
import base64, gzip
total = Counter(); why = Counter(); near = []; same_numbers = Counter()
for n in names:
    x, y = load(old / "players" / n), load(new / "players" / n)
    if not BIG & set((x.get("meta") or {}).get("teams") or []): continue
    for fk in x["formats"]:
        f, g = x["formats"][fk], y["formats"][fk]
        ca = {(k, c["id"]): c for k in ("strengths", "weaknesses") for c in f.get(k, [])}
        cb = {(k, c["id"]): c for k in ("strengths", "weaknesses") for c in g.get(k, [])}
        total["old"] += len(ca); total["new"] += len(cb)
        full = {k: len(f.get(k, [])) == 12 or len(g.get(k, [])) == 12 for k in ("strengths", "weaknesses")}
        for key in ca.keys() ^ cb.keys():
            k, cid = key; d, dim, subj = cid.split(".", 2)
            part = {"home": "byHome", "country": "byCountry"}.get(dim)
            p, q = ((f.get(d) or {}).get(part) or {}).get(subj), ((g.get(d) or {}).get(part) or {}).get(subj)
            moved = part and p != q
            sign = "added" if key in cb else "gone"
            reason = "the player's own figures gained matches" if moved else "pushed in or out of the list of 12" if full[k] else "same figures, ranked among more players" if part else "other"
            why[(dim if part else "other dimension", sign, reason)] += 1
            if reason == "other" and len(near) < 12: near.append((n, fk, key, (ca.get(key) or cb.get(key))["percentile"], (ca.get(key) or cb.get(key))["balls"]))
print(dict(total)); [print("  ", *k, v) for k, v in why.most_common()]; print("other examples:"); [print("  ", *m) for m in near]
pct = [(abs(ca - cb)) for ca, cb in []]
blob = {t: load(new / "teams" / f"{t}.json") for t in ("rwanda-m", "thailand-w")}
print("BLOB " + base64.b64encode(gzip.compress(json.dumps(blob).encode(), 9)).decode())
