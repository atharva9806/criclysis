import { describe, expect, it } from "vitest";
import { commonsSources, isCommons, isWide, photoUrl, smallPhoto } from "./photo";

const FILE = "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/A_Batter.jpg/480px-A_Batter.jpg";

describe("photoUrl", () => {
  it("gives a Commons file our own address", () => {
    expect(photoUrl("a-batter", FILE)).toMatch(/^\/api\/photo\/a-batter\?v=[a-z0-9]+$/);
    for (const host of ["upload", "thumb", "commons"]) expect(isCommons(`https://${host}.wikimedia.org/wiki/A.jpg`)).toBe(true);
  });

  it("gives nothing to any other address, however alike", () => {
    for (const url of [
      "https://upload.wikimedia.org.evil.example/a.jpg",
      "https://upload.wikimedia.org@evil.example/a.jpg",
      "https://upload.wikimedia.org:8443/a.jpg",
      "https://upload-wikimedia.org/a.jpg",
      "https://uploadxwikimedia.org/a.jpg",
      "https://evil.upload.wikimedia.org/a.jpg",
      "https://evil.example/https://upload.wikimedia.org/a.jpg",
      "https://evil.example/?u=\nhttps://upload.wikimedia.org/a.jpg",
      "http://upload.wikimedia.org/a.jpg",
      "//upload.wikimedia.org/a.jpg",
      "",
    ]) {
      expect(isCommons(url), url).toBe(false);
      expect(photoUrl("a-batter", url), url).toBeNull();
    }
  });

  it("changes with the file, so an old copy is never shown for a new photo", () => {
    expect(photoUrl("a-batter", FILE)).toBe(photoUrl("a-batter", FILE));
    expect(photoUrl("a-batter", FILE)).not.toBe(photoUrl("a-batter", FILE.replaceAll("A_Batter", "A_Batter_2026")));
    expect(photoUrl("a-batter", FILE)).not.toBe(photoUrl("a-batter", FILE.replace("/a/ab/", "/a/ac/")));
  });
});

describe("small photos", () => {
  it("asks our own address for the small size, and leaves any other alone", () => {
    expect(smallPhoto(photoUrl("a-batter", FILE)!)).toBe(`${photoUrl("a-batter", FILE)}&s=120`);
    expect(smallPhoto(FILE)).toBe(FILE);
  });

  it("tries the 120 px thumbnail first, then the file we hold", () => {
    expect(commonsSources(FILE, true)).toEqual([FILE.replace("/480px-", "/120px-"), FILE]);
    expect(commonsSources(FILE, false)).toEqual([FILE]);
  });

  it("changes only the size, not a file name that looks like one", () => {
    const odd = "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/480px-Batter.jpg/480px-480px-Batter.jpg";
    expect(commonsSources(odd, true)[0]).toBe("https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/480px-Batter.jpg/120px-480px-Batter.jpg");
  });

  it("asks once for an address without a thumbnail width in it", () => {
    const path = "https://commons.wikimedia.org/wiki/Special:FilePath/A_Batter.jpg?width=480";
    expect(commonsSources(path, true)).toEqual([path]);
  });
});

describe("isWide", () => {
  it("is for photos clearly wider than tall; an unknown shape is not", () => {
    expect([0.75, 1, 1.15, 1.16, 1.78].map(isWide)).toEqual([false, false, false, true, true]);
    expect([isWide(null), isWide(undefined)]).toEqual([false, false]);
  });
});
