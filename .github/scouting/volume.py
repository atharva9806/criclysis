"""Temporary (branch feat/scouting only): rows and bytes of a build, and, given
an older build of the same archives, every figure that changed.

    python .github/scouting/volume.py data/out [data/out-before]
"""
import json
import sys
from collections import Counter
from pathlib import Path

DIMS = {"batting": ["byType", "byFamily", "byPhase", "byEntry", "byTypePhase", "byOpposition",
                    "byCountry", "byVenue", "byGroundAssist", "byGroundScoring", "byHome",
                    "byInningsNo", "byChase", "byPosition", "vsBowler"],
        "bowling": ["byHand", "byHandPhase", "byBatOrder", "byPhase", "byOpposition", "byCountry",
                    "byVenue", "byGroundAssist", "byGroundScoring", "byHome", "byInningsNo",
                    "vsBatter"]}
read = lambda p: json.loads(p.read_text(encoding="utf-8"))   # noqa: E731


def volume(root):
    rows, claims = Counter(), Counter()
    for p in (root / "players").glob("*.json"):
        for fp in read(p)["formats"].values():
            for disc, dims in DIMS.items():
                for dim in dims:
                    rows[f"{disc}.{dim}"] += len(fp.get(disc, {}).get(dim, {}))
            for c in fp["strengths"] + fp["weaknesses"]:
                claims[f"{c['discipline']}.{c['dimensionKey']}.{c['kind']}"] += 1
    size = lambda d: sum(p.stat().st_size for p in d.glob("*.json"))     # noqa: E731
    return rows, claims, {"players": size(root / "players"), "teams": size(root / "teams"),
                          "venues.json": (root / "venues.json").stat().st_size}


def differ(old, new, path, out):
    if isinstance(old, dict) and isinstance(new, dict):
        for k, v in old.items():
            if k in ("strengths", "weaknesses"):
                continue
            if k not in new:
                out.append(f"{path}.{k} missing")
            else:
                differ(v, new[k], f"{path}.{k}", out)
    elif isinstance(old, list) and isinstance(new, list) and len(old) == len(new):
        for i, (a, b) in enumerate(zip(old, new)):
            differ(a, b, f"{path}[{i}]", out)
    elif old != new:
        out.append(f"{path}: {str(old)[:80]} -> {str(new)[:80]}")


root = Path(sys.argv[1])
rows, claims, sizes = volume(root)
print("split rows", sum(rows.values()), dict(rows))
print("claims", sum(claims.values()), dict(sorted(claims.items())))
print("bytes", sizes)
labels = Counter()
for v in read(root / "venues.json")["venues"].values():
    for fk, f in v["formats"].items():
        labels[f"{fk} assist {f['ground']['assist']}"] += 1
        labels[f"{fk} scoring {f['ground']['scoring']}"] += 1
print("ground labels", dict(sorted(labels.items())))
if len(sys.argv) > 2:
    before = Path(sys.argv[2])
    b_rows, b_claims, b_sizes = volume(before)
    print("before: split rows", sum(b_rows.values()), "claims", sum(b_claims.values()),
          dict(sorted(b_claims.items())), "bytes", b_sizes)
    changed = []
    for p in sorted(before.rglob("*.json")):
        rel = p.relative_to(before)
        if rel.name in ("manifest.json", "winprob.json"):
            continue
        if not (root / rel).exists():
            changed.append(f"{rel} missing")
        else:
            differ(read(p), read(root / rel), str(rel), changed)
    print(len(changed), "figures changed from the old build", changed[:20])
