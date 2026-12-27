"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * A photo that gives way to its `fallback` (the initials avatar) when it does
 * not load, instead of leaving a blank box. The sources are tried in order. An
 * image can fail before React attaches its handler, so the first effect checks.
 */
export function PhotoImage({ sources, alt, className, fallback }: { sources: string[]; alt: string; className: string; fallback: ReactNode }) {
  const [at, setAt] = useState(0);
  const img = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const el = img.current;
    if (el?.complete && el.naturalWidth === 0 && el.currentSrc) setAt((n) => n + 1);
  }, [at]);
  if (at >= sources.length) return fallback;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a Commons thumbnail, deliberately not next/image (no Vercel image quota)
    <img ref={img} src={sources[at]} alt={alt} loading="lazy" decoding="async" className={className} onError={() => setAt((n) => n + 1)} />
  );
}
