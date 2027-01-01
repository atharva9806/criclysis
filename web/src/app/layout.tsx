import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";
import Nav from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { InlineScript, THEME_SCRIPT } from "@/components/InlineScript";

// The face is downloaded at build time and served from this site (next/font), so no request goes to Google.
// One family: the width axis gives the scores their slightly condensed figures (.score in globals.css).
const sans = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--ff-sans", display: "swap" });

export const metadata: Metadata = {
  title: "Criclysis: international cricket analytics",
  description:
    "Career records, strengths and weaknesses, team records and match results for international cricket, built from Cricsheet ball-by-ball data.",
  // Each page's own title and description fill the preview; the picture is app/opengraph-image.png.
  openGraph: { siteName: "Criclysis", type: "website", locale: "en_GB" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  // Light is the default theme.
  themeColor: "#fcfdfd",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // The inline script may set data-theme before React hydrates.
    <html lang="en" suppressHydrationWarning className={sans.variable}>
      <head>
        <InlineScript html={THEME_SCRIPT} />
      </head>
      <body className="flex min-h-dvh flex-col">
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <Nav />
        <main id="main" tabIndex={-1} className="flex-1">
          {children}
        </main>
        <Footer />
      </body>
    </html>
  );
}
