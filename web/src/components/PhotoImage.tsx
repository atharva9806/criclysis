"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * A photo that gives way to its `fallback` (the initials avatar) when it does
 * not load, instead of leaving a blank box. An image can fail before React
 * attaches its handler, so the first effect checks.
 */
export function PhotoImage({ src, alt, className, fallback }: { src: string; alt: string; className: string; fallback: ReactNode }) {
  const [failed, setFailed] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const el = img.current;
    if (el?.complete && el.naturalWidth === 0 && el.currentSrc) setFailed(true);
  }, []);
  if (failed) return fallback;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a small ready-made thumbnail, deliberately not next/image (no Vercel image quota)
    <img ref={img} src={src} alt={alt} loading="lazy" decoding="async" className={className} onError={() => setFailed(true)} />
  );
}
