/** The question the page starts with. Picking a name opens the plan; without JavaScript it is an ordinary form. */
import type { Fmt } from "@/lib/contract/pipeline";
import { PlayerSearch } from "@/components/PlayerSearch";
import { Select } from "@/components/data";
import { outPattern } from "./href";

const FORMATS: [string, string][] = [["", "Main format"], ["test", "Test"], ["odi", "ODI"], ["t20i", "T20I"]];

export function SearchForm({ fmt, value = "", big = false }: { fmt?: Fmt; value?: string; big?: boolean }) {
  const size = big ? "[&_.input]:min-h-14 [&_input.input]:text-lg [&_select.input]:text-sm sm:[&_select.input]:text-base" : "";
  return (
    <form
      method="get"
      action="/strategy"
      className={`grid grid-cols-2 items-end gap-3 md:flex md:flex-wrap ${size} ${big ? "rise rise-2 relative z-10 mt-6 max-w-4xl" : "card relative z-10 mt-6 p-4"}`}
    >
      <input type="hidden" name="mode" value="out" />
      <label className="field col-span-2 min-w-56 flex-1">
        {big ? "Batter" : "Who do you want to get out?"}
        <PlayerSearch key={value} name="p" defaultValue={value} href={outPattern(fmt)} placeholder="e.g. Steve Smith" />
      </label>
      <Select name="f" label="Format" value={fmt} options={FORMATS} />
      <button type="submit" className={`btn-primary ${big ? "min-h-14 whitespace-nowrap text-base sm:px-6" : ""}`}>Make the plan</button>
    </form>
  );
}
