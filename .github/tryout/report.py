"""Temporary: what a full build with match-ups and known names looks like."""
import json, re, sys, zlib
from collections import Counter
sys.path.insert(0, ".")
from pathlib import Path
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
    if INIT.match(p["name"]): unres.append((-sum(len(x["duels"]["faced"]) + len(x["duels"]["bowledTo"]) for x in p["formats"].values()), p["name"], p["meta"]["fullName"]))
    for fmt, x in p["formats"].items():
        for side in ("faced", "bowledTo"):
            b = json.dumps(x["duels"][side], separators=(",", ":")).encode()
            raw += len(b); packed += len(zlib.compress(b, 1)) if len(b) > 2000 else len(b)
        rows += 1; pairs += len(x["duels"]["faced"]); meet += sum(map(len, x["duels"]["faced"].values()))
    if p["id"] in ("ba607b88", "a343262c", "fe93fd9d"): per[p["id"]] = p
print("SIZE rows", rows, "pairs", pairs, "innings", meet, "raw MB", raw / 1e6, "packed MB", packed / 1e6)
print("NAMES players", all_players, "initials on scorecards", short, "left with initials", len(unres))
print("NAMES unresolved", sorted(unres)[:90])
k = per["ba607b88"]
index = json.loads((out / "players.json").read_text())["players"]
zampa = next(r["id"] for r in index if r["scorecardName"] == "A Zampa")
for fmt, x in k["formats"].items():
    m = x["duels"]["faced"].get(zampa, [])
    print("KOHLI v ZAMPA", fmt, len(m), [sum(i[j] for i in m) for j in range(2, 7)], sum(1 for i in m if i[7]), x["batting"]["vsBowler"].get(zampa))

# Biodata: how much there is, and a look at the least certain values.
bios, awards, odd = Counter(), Counter(), []
for path in (out / "players").glob("*.json"):
    p = json.loads(path.read_text())
    b = p.get("bio")
    if not b:
        continue
    bios["players"] += 1
    bios.update(k for k in b)
    awards.update(a["name"] for a in b.get("awards", []))
    for k in ("birthPlace", "role", "batting", "bowling", "span", "fullName"):
        if k in b and (len(b[k]) > 60 or any(c in b[k] for c in "{}[]|<>=")):
            odd.append(f"{p['name']} {k}: {b[k]}")
print("BIO", dict(bios))
print("BIO awards", awards.most_common(60))
print("BIO odd", len(odd), odd[:40])
print("BIO heights", Counter(json.loads(x.read_text()).get("bio", {}).get("heightCm") for x in (out / "players").glob("*.json")).most_common(8))
sides = {x.stem: json.loads(x.read_text()) for x in (out / "teams").glob("*.json") if x.stem != "index"}
print("BIO teams without", sorted(t for t, d in sides.items() if "bio" not in d))
for t, d in sorted(sides.items()):
    if d.get("bio", {}).get("tournaments"):
        print("BIO team", t, json.dumps({k: v for k, v in d["bio"].items() if k != "source"}, ensure_ascii=False)[:700])

# Photos: how many are wide, and which well-met players have one.
wide, shapes = [], Counter()
for r in index:
    ph = r.get("photo")
    if ph:
        shapes[None if "ratio" not in ph else "wide" if ph["ratio"] > 1.15 else "upright"] += 1
        if ph.get("ratio", 0) > 1.15:
            wide.append((-sum(r["matches"].values()) if isinstance(r.get("matches"), dict) else -(r.get("matches") or 0), r["name"], ph["ratio"], ph["pageUrl"].rsplit("File:", 1)[-1]))
print("PHOTOS", dict(shapes))
print("PHOTOS wide", json.dumps(sorted(wide)[:150], ensure_ascii=False))
for want in ("JE Root", "V Kohli", "SR Tendulkar", "A Zampa"):
    print("PHOTO", want, next(((r["photo"].get("ratio"), r["photo"]["pageUrl"]) for r in index if r["scorecardName"] == want and r.get("photo")), None))
