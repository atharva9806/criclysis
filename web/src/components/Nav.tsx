"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { genderParam } from "@/lib/params";
import { SiteSearch } from "./SiteSearch";
import { ThemeToggle } from "./theme";

/** `gendered` sections carry the Men/Women choice from the URL to the next page. */
const LINKS = [
  { href: "/teams", label: "Teams", gendered: true },
  { href: "/players", label: "Players", gendered: true },
  { href: "/matches", label: "Matches", gendered: true },
  { href: "/live", label: "Live", gendered: true },
  { href: "/compare", label: "Compare", gendered: false },
  { href: "/strategy", label: "Strategy", gendered: false },
  { href: "/method", label: "Method", gendered: false },
] as const;

type LinksProps = { path: string; variant: "bar" | "menu"; onNavigate?: () => void };

function Links({ women, path, variant, onNavigate }: LinksProps & { women: boolean }) {
  return (
    <ul className={variant === "bar" ? "flex items-center gap-0.5" : "grid gap-1 py-2 sm:grid-cols-2"}>
      {LINKS.map((l) => {
        const active = path === l.href || path.startsWith(`${l.href}/`);
        return (
          <li key={l.href}>
            <Link
              href={l.gendered && women ? `${l.href}?gender=women` : l.href}
              aria-current={active ? "page" : undefined}
              onClick={onNavigate}
              className={
                variant === "bar"
                  ? "relative inline-flex min-h-10 items-center rounded-control px-3 text-sm font-medium text-muted transition-colors after:absolute after:inset-x-3 after:-bottom-[0.6875rem] after:h-0.5 after:bg-accent after:opacity-0 hover:text-fg aria-[current=page]:text-fg aria-[current=page]:after:opacity-100"
                  : "flex min-h-11 items-center gap-3 rounded-control px-3 text-base font-medium text-fg transition-colors hover:bg-surface-2 aria-[current=page]:bg-surface-2 aria-[current=page]:font-semibold"
              }
            >
              {l.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Reads ?gender from the URL; needs a Suspense boundary on statically rendered pages. */
function GenderLinks(props: LinksProps) {
  const sp = useSearchParams();
  const women = genderParam(sp.get("gender") ?? sp.get("g") ?? undefined) === "female";
  return <Links women={women} {...props} />;
}

function NavLinks(props: LinksProps) {
  return (
    <Suspense fallback={<Links women={false} {...props} />}>
      <GenderLinks {...props} />
    </Suspense>
  );
}

function Logo() {
  return (
    <Link href="/" className="flex min-h-10 shrink-0 items-center gap-2.5 rounded-control pr-2 text-fg">
      {/* Three stumps and the bails. */}
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="text-accent">
        <path d="M4 18V6.5M10 18V6.5M16 18V6.5M4 3h4.5M11.5 3H16" />
      </svg>
      <span className="text-lg font-semibold leading-none tracking-[-0.02em]">Criclysis</span>
    </Link>
  );
}

export default function Nav() {
  const path = usePathname();
  // The menu belongs to the page it was opened on, so it closes on navigation.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === path;
  const [searchOn, setSearchOn] = useState<string | null>(null);
  const searching = searchOn === path;

  useEffect(() => {
    if (!open && !searching) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpenOn(null);
      setSearchOn(null);
      document.getElementById(open ? "menu-button" : "search-button")?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, searching]);

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-bg">
      <div className="mx-auto flex h-15 max-w-page items-center gap-2 px-4 sm:px-6">
        <Logo />
        <nav aria-label="Main" className="ml-4 hidden lg:block">
          <NavLinks path={path} variant="bar" />
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <div className="mr-1 hidden w-40 lg:block xl:w-60">
            <SiteSearch variant="bar" />
          </div>
          {/* A link to the search page until the script has loaded, then a button that opens the box right here. */}
          <Link
            id="search-button"
            href="/search"
            prefetch={false}
            className="icon-btn lg:hidden"
            role="button"
            aria-expanded={searching}
            aria-controls="mobile-search"
            onClick={(e) => {
              e.preventDefault();
              setOpenOn(null);
              setSearchOn(searching ? null : path);
            }}
          >
            <span className="sr-only">Search</span>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-4-4" />
            </svg>
          </Link>
          <ThemeToggle />
          <button
            id="menu-button"
            type="button"
            className="icon-btn lg:hidden"
            aria-expanded={open}
            aria-controls="mobile-menu"
            onClick={() => {
              setSearchOn(null);
              setOpenOn(open ? null : path);
            }}
          >
            <span className="sr-only">Menu</span>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
              {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
            </svg>
          </button>
        </div>
      </div>
      <div id="mobile-search" hidden={!searching} className="border-t border-line bg-bg px-4 py-3 sm:px-6 lg:hidden">
        {searching ? <SiteSearch variant="big" autoFocus onDone={() => setSearchOn(null)} /> : null}
      </div>
      <nav id="mobile-menu" aria-label="Main" hidden={!open} className="border-t border-line bg-bg lg:hidden">
        <div className="mx-auto max-w-page px-2 sm:px-4">
          <NavLinks path={path} variant="menu" onNavigate={() => setOpenOn(null)} />
        </div>
      </nav>
    </header>
  );
}
