"""Temporary: does Cricsheet's own list of name variants spell out the initials?"""
import base64, csv, gzip, io, json, sys, textwrap
from collections import defaultdict
sys.path.insert(0, ".")
from pipeline import net
text = net.get("https://cricsheet.org/register/names.csv", use_cache=False, timeout=60)
rows = list(csv.reader(io.StringIO(text)))
print("NAMES", rows[:3], len(rows))
out = defaultdict(list)
for r in rows[1:]: out[r[0]].append(r[1])
data = base64.b64encode(gzip.compress(json.dumps(out, ensure_ascii=False, separators=(",", ":")).encode(), 9)).decode()
for i, line in enumerate(textwrap.wrap(data, 6000)): print(f"NAMES64 {i:05d} {line}")
