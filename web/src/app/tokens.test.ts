import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SURFACE, contrast } from "@/lib/teams/colors";

const css = readFileSync(new URL("./globals.css", import.meta.url), "utf8");
function tokens(selector: string): Record<string, string> {
  const at = css.indexOf(`\n${selector} {`);
  const body = css.slice(at, css.indexOf("\n}", at));
  return Object.fromEntries([...body.matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]]));
}

describe.each([
  ["light", ":root"],
  ["dark", ':root[data-theme="dark"]'],
] as const)("%s theme", (theme, selector) => {
  const t = tokens(selector);
  const grounds = ["bg", "surface", "surface-2", "surface-3"];

  it("has the surface the team colours are checked against", () => expect(t.surface).toBe(SURFACE[theme]));
  it.each(["fg", "muted"])("%s is readable on every surface", (c) => {
    for (const g of grounds) expect(contrast(t[c], t[g]), g).toBeGreaterThanOrEqual(4.5);
  });
  it.each(["accent", "positive", "negative", "warning"])("%s is readable on the page and on its own tint", (c) => {
    for (const g of ["bg", "surface", "surface-2", `${c}-soft`]) expect(contrast(t[c], t[g]), g).toBeGreaterThanOrEqual(4.5);
  });
  it("has readable text on the accent and on ink", () => {
    expect(contrast(t["on-accent"], t.accent)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.bg, t.fg)).toBeGreaterThanOrEqual(4.5);
  });
  it("has control borders and chart colours of at least 3:1", () => {
    for (const g of ["bg", "surface"]) expect(contrast(t.control, t[g])).toBeGreaterThanOrEqual(3);
    for (const n of [1, 2, 3, 4, 5, 6]) expect(contrast(t[`chart-${n}`], t.surface)).toBeGreaterThanOrEqual(3);
  });
});
