"""Temporary (branch feat/scouting only): is Afghanistan in Cricsheet's archives,
or in our build?

    python .github/scouting/afghanistan.py .cache/raw data/out
"""
import json
import sys
import zipfile
from collections import Counter
from pathlib import Path

raw, out = Path(sys.argv[1]), Path(sys.argv[2])
for archive in sorted(raw.rglob("*.zip")):
    teams, matches = Counter(), 0
    with zipfile.ZipFile(archive) as z:
        for name in z.namelist():
            if name.endswith(".json"):
                info = json.loads(z.read(name))["info"]
                matches += 1
                teams.update((t, info["gender"]) for t in info["teams"] if "afghan" in t.lower())
            elif name.lower().startswith("readme"):
                text = z.read(name).decode("utf-8", "replace")
                print(archive.name, [line.strip() for line in text.splitlines()
                                     if "withh" in line.lower() or "afghan" in line.lower()][:8])
    print(archive.name, matches, "matches; Afghanistan:", dict(teams) or "none")
matches = json.loads((out / "matches.json").read_text(encoding="utf-8"))["matches"]
print("build:", len(matches), "matches;",
      sum("afghan" in t["name"].lower() for m in matches for t in m["teams"]), "with Afghanistan;",
      "team files:", [p.name for p in (out / "teams").glob("*fghan*")] or "none")
