"""Temporary (branch feat/face-to-face only): a small, importable subset of a full
build, for checking the strategy pages locally.

    python .github/facts/preview.py data/out data/preview

Everything except players and replays is copied whole. Players: the leading
recent and all-time players of nine teams, plus the leading run-scorers and
wicket-takers of every formatKey.
"""
import json
import shutil
import sys
from pathlib import Path

src, out = Path(sys.argv[1]), Path(sys.argv[2])
TEAMS = ["india-m", "australia-m", "england-m", "south-africa-m", "pakistan-m", "new-zealand-m",
         "india-w", "australia-w", "england-w"]
ALWAYS = ["ba607b88", "462411b3"]        # V Kohli, JJ Bumrah

read = lambda p: json.loads(p.read_text(encoding="utf-8"))   # noqa: E731
index = read(src / "players.json")["players"]
known = {p["id"] for p in index}
ids = list(ALWAYS)
for team in TEAMS:
    for tf in read(src / "teams" / f"{team}.json")["formats"].values():
        recent = tf["recent"] or {"topBatters": [], "topBowlers": []}
        for rows, n in ((recent["topBatters"], 3), (recent["topBowlers"], 3),
                        (tf["topBatters"], 1), (tf["topBowlers"], 1)):
            ids += [r["playerId"] for r in rows[:n]]
for fmt in ("test", "odi", "t20i"):
    for gender in ("male", "female"):
        rows = [p for p in index if p["gender"] == gender and fmt in p["formats"]]
        runs = lambda p: -p["formats"][fmt].get("bat", {}).get("runs", 0)      # noqa: E731
        wkts = lambda p: -p["formats"][fmt].get("bowl", {}).get("wkts", 0)     # noqa: E731
        ids += [p["id"] for p in sorted(rows, key=runs)[:3]]
        ids += [p["id"] for p in sorted(rows, key=wkts)[:3]]
WANTED = {"v-kohli", "ea-perry", "ac-kerr", "nazmul-hossain-shanto", "ishan-kishan", "sc-williams", "rashid-khan",
          "rr-pant", "jj-smit", "m-kapp", "sr-tendulkar", "js-warne", "sk-warne", "mithali-raj", "m-raj", "bkg-mendis"}
ids += [p["id"] for p in index if p["slug"].rsplit("-", 1)[0] in WANTED]
# The players these have met most often, so that a list of rivals has its names.
for pid in [p["id"] for p in index if p["slug"].rsplit("-", 1)[0] in {
        "v-kohli", "sr-tendulkar", "je-root", "a-zampa", "jj-bumrah", "ea-perry", "ra-jadeja"}]:
    ids.append(pid)
    file = read(src / "players" / f"{next(p['slug'] for p in index if p['id'] == pid)}.json")
    for f in file["formats"].values():
        for side in ("faced", "bowledTo"):
            ids += list(f["duels"][side])[:14]
keep = {i for i in ids if i in known}

shutil.rmtree(out, ignore_errors=True)
(out / "players").mkdir(parents=True)
for name in ("cohorts.json", "fingerprint.json", "matches.json", "venues.json", "winprob.json"):
    if (src / name).exists():
        shutil.copy(src / name, out / name)
shutil.copytree(src / "teams", out / "teams")
players = [p for p in index if p["id"] in keep]
for p in players:
    shutil.copy(src / "players" / f"{p['slug']}.json", out / "players" / f"{p['slug']}.json")
dumps = lambda o: json.dumps(o, separators=(",", ":"), ensure_ascii=False)     # noqa: E731
(out / "players.json").write_text(dumps({"players": players}), encoding="utf-8")
manifest = read(src / "manifest.json")
manifest["playerCount"] = len(players)
manifest["provenance"]["sources"].append({
    "id": "preview", "used": True,
    "note": f"Preview subset: {len(players)} of {len(index)} players and no replays; "
            "everything else is the full build."})
(out / "manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False),
                                   encoding="utf-8")
print(len(players), "players:", ", ".join(sorted(p["name"] for p in players)))
