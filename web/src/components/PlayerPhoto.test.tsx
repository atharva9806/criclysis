import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PlayerPhoto as Photo } from "@/lib/contract/pipeline";
import { PhotoCredits, PlayerPhoto, initials } from "./PlayerPhoto";

const photo: Photo = {
  thumbUrl: "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Virat_Kohli.jpg/480px-Virat_Kohli.jpg",
  pageUrl: "https://commons.wikimedia.org/wiki/File:Virat_Kohli.jpg",
  author: "Jane Doe",
  license: "CC BY-SA 4.0",
  licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0",
};
const text = (html: string) => html.replace(/<[^>]+>/g, "");

describe("PlayerPhoto", () => {
  it("falls back to a neutral initials avatar without a photo", () => {
    for (const p of [undefined, null]) {
      const html = renderToStaticMarkup(<PlayerPhoto photo={p} name="V Kohli" team="India" size="lg" />);
      expect(html).not.toContain("<img");
      expect(html).not.toContain("Photo:");
      expect(html).toContain('role="img"');
      expect(html).toContain('aria-label="V Kohli, India: no photo available"');
      expect(text(html)).toBe("VK");
    }
  });

  it("names the avatar without a team when there is none", () => {
    const html = renderToStaticMarkup(<PlayerPhoto name="Sikandar" />);
    expect(html).toContain('aria-label="Sikandar: no photo available"');
    expect(text(html)).toBe("S");
  });

  it("renders the Commons thumbnail lazily with the player's name as alt", () => {
    const html = renderToStaticMarkup(<PlayerPhoto photo={photo} name="V Kohli" team="India" />);
    expect(html).toContain(`src="${photo.thumbUrl}"`);
    expect(html).toContain('alt="V Kohli"');
    expect(html).toContain('loading="lazy"');
    expect(html).toContain("aspect-[4/5]");
    expect(html).toContain("object-cover");
  });

  it("shows the credit, linked to the file page and the licence", () => {
    const html = renderToStaticMarkup(<PlayerPhoto photo={photo} name="V Kohli" />);
    expect(html).toContain("<figcaption");
    expect(text(html)).toBe("Photo: Jane Doe, CC BY-SA 4.0");
    expect(html).toContain(`href="${photo.pageUrl}"`);
    expect(html).toContain(`href="${photo.licenseUrl}"`);
  });

  it("shows a licence without a licence page as plain text", () => {
    const html = renderToStaticMarkup(<PlayerPhoto photo={{ ...photo, license: "Public domain", licenseUrl: null }} name="V Kohli" />);
    expect(text(html)).toBe("Photo: Jane Doe, Public domain");
    expect(html.match(/<a /g)).toHaveLength(1);
  });
});

describe("PlayerPhoto compact credit", () => {
  it("keeps a visible credit link whose name is the full credit", () => {
    const html = renderToStaticMarkup(<PlayerPhoto photo={photo} name="V Kohli" credit="compact" />);
    expect(html).toContain("<figcaption");
    expect(html).toContain(`href="${photo.pageUrl}"`);
    expect(html).toContain(">©<");
    // The link's accessible name (visible symbol plus screen-reader text) carries author and licence.
    expect(text(html)).toContain("Photo: Jane Doe, CC BY-SA 4.0 (Wikimedia Commons)");
  });

  it("tints an avatar with the given colour without a photo", () => {
    const html = renderToStaticMarkup(<PlayerPhoto name="V Kohli" credit="compact" avatar={{ background: "#1d4fa3", color: "#ffffff" }} />);
    expect(html).not.toContain("<img");
    expect(html).toContain("background:color-mix(in oklab, #1d4fa3 12%, var(--surface-2))");
  });
});

describe("PlayerPhoto in a list", () => {
  it("carries no credit of its own, and asks for the small photo", () => {
    const html = renderToStaticMarkup(<PlayerPhoto photo={{ ...photo, thumbUrl: "/api/photo/v-kohli?v=abc" }} name="V Kohli" size="sm" credit="list" />);
    expect(html).toContain('src="/api/photo/v-kohli?v=abc&amp;s=120"');
    expect(html).not.toContain("<figcaption");
    expect(html).not.toContain("<a ");
    expect(text(html)).toBe("");
  });

  it("asks for the full photo in the larger sizes", () => {
    expect(renderToStaticMarkup(<PlayerPhoto photo={{ ...photo, thumbUrl: "/api/photo/v-kohli?v=abc" }} name="V Kohli" size="lg" />)).toContain('src="/api/photo/v-kohli?v=abc"');
  });
});

describe("PhotoCredits", () => {
  const other: Photo = { ...photo, pageUrl: "https://commons.wikimedia.org/wiki/File:JE_Root.jpg", author: "John Roe", license: "Public domain", licenseUrl: null };

  it("credits each photo once, with its author and licence, and no one without a photo", () => {
    const html = renderToStaticMarkup(<PhotoCredits people={[{ name: "V Kohli", photo }, { name: "JE Root", photo: other }, { name: "V Kohli", photo }, { name: "KL Rahul", photo: null }]} />);
    expect([...html.matchAll(/<li[^>]*>(.*?)<\/li>/g)].map(([, li]) => text(li))).toEqual(["V Kohli: Jane Doe, CC BY-SA 4.0", "JE Root: John Roe, Public domain"]);
    expect([...html.matchAll(/href="([^"]*)"/g)].map(([, href]) => href)).toEqual([photo.pageUrl, photo.licenseUrl, other.pageUrl]);
  });

  it("is nothing when nobody has a photo", () => {
    expect(renderToStaticMarkup(<PhotoCredits people={[]} />)).toBe("");
    expect(renderToStaticMarkup(<PhotoCredits people={[{ name: "KL Rahul", photo: null }]} />)).toBe("");
  });
});

describe("a photo's shape", () => {
  const img = (ratio: number | null | undefined, props: Partial<Parameters<typeof PlayerPhoto>[0]>) =>
    /<img[^>]*>/.exec(renderToStaticMarkup(<PlayerPhoto photo={{ ...photo, ratio }} name="V Kohli" {...props} />))![0];

  it("never crops a wide photo", () => {
    for (const size of ["xs", "sm", "md", "lg", "xl", "fill"] as const) {
      for (const credit of ["full", "compact", "list"] as const) {
        const html = img(1.5, { size, credit });
        if (size === "md" || size === "lg" || size === "xl") {
          // Its own shape, so filling the box cuts nothing away.
          expect(html, `${size} ${credit}`).toContain("aspect-ratio:1.5");
          expect(html, `${size} ${credit}`).not.toContain("aspect-[4/5]");
        } else {
          // Whole inside the upright frame, so a row or a grid of cards stays even.
          expect(html, `${size} ${credit}`).toContain("aspect-[4/5]");
          expect(html, `${size} ${credit}`).toContain("object-contain");
          expect(html, `${size} ${credit}`).not.toContain("object-cover");
        }
      }
    }
  });

  it("fills the frame with an upright photo, or one whose shape is unknown", () => {
    for (const ratio of [0.8, 1, null, undefined]) {
      for (const size of ["xs", "sm", "md", "lg", "xl", "fill"] as const) {
        const html = img(ratio, { size });
        expect(html, `${size} ${ratio}`).toContain("aspect-[4/5]");
        expect(html, `${size} ${ratio}`).toContain("object-cover");
        expect(html, `${size} ${ratio}`).not.toContain("object-contain");
      }
    }
  });
});

describe("initials", () => {
  it("takes the first and last words", () => {
    expect(initials("V Kohli")).toBe("VK");
    expect(initials("Shakib Al Hasan")).toBe("SH");
    expect(initials("  rashid   khan ")).toBe("RK");
    expect(initials("Sikandar")).toBe("S");
    expect(initials("")).toBe("?");
  });
});
