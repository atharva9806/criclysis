/** The question the page starts with. Picking a name opens the plan; without JavaScript it is an ordinary form. */
import type { Fmt } from "@/lib/contract/pipeline";
import { PlayerSearch } from "@/components/PlayerSearch";
import { Select } from "@/components/data";
import { namePattern, type NameMode } from "./href";

const WORDS: Record<NameMode, { who: string; ask: string; example: string }> = {
  out: { who: "Batter", ask: "Who do you want to get out?", example: "e.g. Steve Smith" },
  face: { who: "Bowler", ask: "Which bowler do you have to face?", example: "e.g. Jasprit Bumrah" },
};
const FORMATS: [string, string][] = [["", "Main format"], ["test", "Test"], ["odi", "ODI"], ["t20i", "T20I"]];

export function SearchForm({ mode, fmt, value = "", big = false }: { mode: NameMode; fmt?: Fmt; value?: string; big?: boolean }) {
  const words = WORDS[mode];
  const size = big ? "[&_.input]:min-h-14 [&_input.input]:text-lg [&_select.input]:text-sm sm:[&_select.input]:text-base" : "";
  return (
    <form
      method="get"
      action="/strategy"
      className={`grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] items-end gap-3 md:flex md:flex-wrap ${size} ${big ? "relative z-10 mt-6 max-w-4xl" : "card relative z-10 mt-6 p-4"}`}
    >
      <input type="hidden" name="mode" value={mode} />
      <label className="field col-span-2 min-w-56 flex-1">
        {big ? words.who : words.ask}
        <PlayerSearch key={value} name="p" defaultValue={value} href={namePattern(mode, fmt)} placeholder={words.example} />
      </label>
      <Select name="f" label="Format" value={fmt} options={FORMATS} />
      <button type="submit" className={`btn-primary ${big ? "min-h-14 whitespace-nowrap text-base sm:px-6" : ""}`}>Make the plan</button>
    </form>
  );
}
