"""Temporary: the build, with the infobox parameter names in use listed afterwards."""
import collections, re, sys
from pipeline import records
from pipeline.cli import main
real, names, samples = records.infobox, collections.Counter(), []
def spy(text):
    box = real(text)
    if box:
        names.update(re.sub(r"\d+$", "#", k) for k in box)
        if len(samples) < 400:
            samples.append(box)
    return box
records.infobox = spy
code = main(["build", "--records"])
print("NAMES", names.most_common(120))
wanted = [b for b in samples if any("125" == str(v) for v in b.values())][:1] + samples[:3]
for b in wanted:
    print("SAMPLE", {k: v[:80] for k, v in b.items() if re.search(r"\d$", k)})
sys.exit(code or 0)
