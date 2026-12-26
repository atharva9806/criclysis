"use client";

import { useLinkStatus } from "next/link";
import type { ReactNode } from "react";

/** A link's label that dims while its page loads, so a switch responds at once. Use inside <Link>. */
export function PendingLabel({ children }: { children: ReactNode }) {
  const { pending } = useLinkStatus();
  return <span className={pending ? "opacity-60 motion-safe:animate-pulse" : ""}>{children}</span>;
}
