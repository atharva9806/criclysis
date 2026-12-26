"""Temporary: what the comparison found, for the log."""
import base64, collections, json, lzma, sys
from pathlib import Path
root = Path(sys.argv[1])
blocks, reasons, where, only = {}, collections.Counter(), collections.defaultdict(list), collections.Counter()
gaps = collections.defaultdict(list)
for path in sorted((root / "players").glob("*.json")):
    p = json.loads(path.read_text())
    r = p.get("record")
    if not r:
        continue
    blocks[p["slug"]] = r
    for fmt, e in r["formats"].items():
        for reason in e.get("reasons", []):
            reasons[reason] += 1
            if len(where[reason]) < 6:
                where[reason].append(f"{p['name']} {fmt} " + json.dumps({k: e[k] for k in ("matches", "runs", "batAvg", "hundreds", "fifties", "highest", "wickets", "bestWickets", "fiveWickets", "balls")}))
        if e["status"] in ("fuller", "behind") and p["formats"].get(fmt):
            gaps[(p["gender"], fmt, e["status"])].append(e["matches"] - (p["formats"][fmt].get("matches") or 0))
print("players with a record block", len(blocks))
for k, v in sorted(gaps.items()):
    v.sort(); print("gap", k, "n", len(v), "median", v[len(v) // 2], "max", v[-1], "min", v[0], "ones", sum(1 for x in v if abs(x) == 1))
for reason, n in reasons.most_common():
    print("unusable:", reason, n)
    for w in where[reason]:
        print("   ", w)
for slug in ("v-kohli-ba607b88", "ea-perry-be150fc8"):
    print(slug, json.dumps(blocks.get(slug)))
q = json.loads((root / "manifest.json").read_text())["quality"]
print(json.dumps(q.get("coverage")))
data = base64.b85encode(lzma.compress(json.dumps({"quality": q, "records": blocks}, separators=(",", ":")).encode(), preset=9)).decode()
print("PAYLOAD-BEGIN", len(data))
for i in range(0, len(data), 8000):
    print("P85 " + data[i:i + 8000])
print("PAYLOAD-END")
