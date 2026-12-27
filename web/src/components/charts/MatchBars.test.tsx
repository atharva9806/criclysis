import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MatchBars, niceTop, type MatchBar } from "./MatchBars";

describe("niceTop", () => {
  it("is a round number at or above the value", () => {
    expect([0, 1, 5, 6, 10, 34, 100, 139, 254, 400].map(niceTop)).toEqual([1, 1, 5, 6, 10, 40, 100, 150, 300, 400]);
  });

  it("is never below the value, never a fraction, and leaves no chart mostly empty", () => {
    for (let n = 0; n <= 1100; n += 0.25) {
      const top = niceTop(n);
      expect(top, `${n}`).toBeGreaterThanOrEqual(n);
      expect(Number.isInteger(top), `${n}`).toBe(true);
      if (n > 1) expect(top, `${n}`).toBeLessThan(2 * n);
    }
  });
});

const bar = (key: string, value: number, more: Partial<MatchBar> = {}): MatchBar => ({ key, href: `/matches/${key}`, value, text: String(value), label: `${value} off ${value + 10} balls v Australia`, ...more });
const render = (data: MatchBar[], average?: number | null) => renderToStaticMarkup(<MatchBars data={data} color="#1d4fa3" average={average} />);
/** The bars from left to right: the link, what is drawn on it, and the bar itself. */
const bars = (html: string) =>
  [...html.matchAll(/<li[^>]*>(.*?)<\/li>/g)].map(([, li]) => ({
    href: /<a [^>]*href="([^"]*)"/.exec(li)?.[1],
    name: /aria-label="([^"]*)"/.exec(li)?.[1],
    text: li.replace(/<[^>]+>/g, ""),
    height: Number(/height:([\d.]+)%/.exec(li)?.[1]),
    hollow: /background:color-mix/.test(li),
    mark: li.includes("bg-negative"),
  }));

describe("MatchBars", () => {
  const data = [bar("101", 50), bar("102", 100, { text: "100*", hollow: true, label: "100* off 80 balls v England" }), bar("103", 0, { mark: true })];

  it("makes every bar a link to its own match, named with its figures", () => {
    expect(bars(render(data)).map((b) => [b.href, b.name, b.text])).toEqual([
      ["/matches/101", "50 off 60 balls v Australia. Open the match.", "50"],
      ["/matches/102", "100* off 80 balls v England. Open the match.", "100*"],
      ["/matches/103", "0 off 10 balls v Australia. Open the match.", "0"],
    ]);
  });

  it("draws heights in proportion, and a nought as next to nothing", () => {
    const [fifty, hundred, nought] = bars(render(data)).map((b) => b.height);
    expect([fifty, hundred]).toEqual([50, 100]);
    expect(nought).toBeLessThan(1);
  });

  it("leaves only a not-out bar hollow, and marks a dismissal only where one is set", () => {
    expect(bars(render(data)).map((b) => [b.hollow, b.mark])).toEqual([[false, false], [true, false], [false, true]]);
  });

  it("keeps an average above every score on the chart", () => {
    const html = render([bar("1", 10), bar("2", 20)], 58.5);
    expect(html).toContain(">60<");
    expect(Number(/bottom:([\d.]+)%/.exec(html)![1])).toBeCloseTo(97.5, 5);
    expect(bars(html).map((b) => Math.round(b.height))).toEqual([17, 33]);
    expect(render([bar("1", 10)], null)).not.toContain("bottom:");
  });

  it("writes only the best score on a crowded chart, but names every bar", () => {
    const many = Array.from({ length: 30 }, (_, i) => bar(String(i), i));
    const shown = bars(render(many));
    expect(shown.filter((b) => b.text).map((b) => b.text)).toEqual(["29"]);
    expect(shown.every((b, i) => b.name?.startsWith(`${i} off`))).toBe(true);
  });
});
