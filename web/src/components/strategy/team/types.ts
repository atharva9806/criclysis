import type { FlagMark } from "@/components/broadcast/Flag";

/** One side as the plan's charts draw it. Built on the server, because the flag table never ships to the browser. */
export type PlanSide = {
  id: string;
  /** "India" */
  name: string;
  /** "IND" */
  code: string;
  mark: FlagMark;
  /** A chart colour that tells the two sides apart in both themes: a CSS value. */
  color: string;
};
