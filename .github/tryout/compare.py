"""Temporary: every player's file from the old and the new ranking, on the full data."""
import json, sys
from collections import Counter
from pathlib import Path
old, new = Path(sys.argv[1]), Path(sys.argv[2])
SPLIT = {"vsPace", "vsSpin", "vsRight", "vsLeft"}
files = sorted(p.name for p in (old / "players").glob("*.json"))
assert files == sorted(p.name for p in (new / "players").glob("*.json")), "different players"
moves, dropped, added, other, axes = [], [], [], 0, Counter()
def strip(d):
    d = json.loads(json.dumps(d))
    for f in d["formats"].values() if isinstance(d["formats"], dict) else d["formats"]:
        f.pop("profile", None)
    d.pop("generated", None); d.pop("buildId", None)
    return d
for name in files:
    a, b = json.loads((old / "players" / name).read_text()), json.loads((new / "players" / name).read_text())
    if strip(a) != strip(b): other += 1
    fa, fb = a["formats"], b["formats"]
    for fk in fa:
        pa, pb = fa[fk].get("profile") or {}, fb[fk].get("profile") or {}
        for k in set(pa) | set(pb):
            axes[("split" if k in SPLIT else "overall", "both" if k in pa and k in pb else "dropped" if k in pa else "added")] += 1
            if k not in pb: dropped.append((name, fk, k, pa[k]["balls"], pa[k]["percentile"]))
            elif k not in pa: added.append((name, fk, k))
            else:
                if k not in SPLIT: assert pa[k] == pb[k], (name, fk, k)
                assert pa[k]["value"] == pb[k]["value"] and pa[k]["balls"] == pb[k]["balls"]
                if k in SPLIT: moves.append((pb[k]["percentile"] - pa[k]["percentile"], name, fk, k, pa[k]["value"], pa[k]["balls"], pa[k]["percentile"], pb[k]["percentile"]))
print("players", len(files), "| files that differ anywhere but in the percentiles:", other)
print("axes", dict(axes))
n = len(moves)
for g in (1, 5, 10, 20, 40): print(f"moved by {g}+ points: {sum(abs(m[0]) >= g for m in moves)} of {n}")
for lo, hi in ((0, 60), (60, 150), (150, 300), (300, 600), (600, 1500), (1500, 10**9)):
    rows = [abs(m[0]) for m in moves if lo <= m[5] < hi]
    if rows: print(f"balls {lo}-{hi}: {len(rows)} rows, mean move {sum(rows)/len(rows):.1f}, 10+ points {sum(r >= 10 for r in rows)}")
print("dropped balls:", min((d[3] for d in dropped), default=None), "to", max((d[3] for d in dropped), default=None))
print("== biggest moves"); [print(*m) for m in sorted(moves, key=lambda m: -abs(m[0]))[:30]]
want = ("elgar", "washington", "vettori", "kohli", "root-", "steve", "bumrah", "sharma-7", "babar", "warne", "starc")
print("== known players"); [print(*m) for m in sorted(moves, key=lambda m: m[1]) if any(w in m[1] for w in want) and abs(m[0]) >= 0][:0]
for m in sorted(moves, key=lambda m: (m[1], m[2], m[3])):
    if any(w in m[1] for w in ("elgar", "washington-sundar", "dl-vettori", "v-kohli", "je-root", "jj-bumrah", "sk-warne", "ma-starc", "sps-", "spd-smith")): print(*m[1:])
