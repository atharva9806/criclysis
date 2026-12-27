import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getPhotoFile } from "@/lib/data";
import { GET } from "./route";

vi.mock("@/lib/data", () => ({ getPhotoFile: vi.fn() }));

const FILE = "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/A_Batter.jpg/480px-A_Batter.jpg";
const SMALL = FILE.replace("/480px-", "/120px-");
const fetched = vi.fn<typeof fetch>();
const asked = () => fetched.mock.calls.map(([url]) => url);
const image = (type = "image/jpeg", bytes = 3) => new Response(new Uint8Array(bytes).fill(7), { headers: { "Content-Type": type } });
const get = (query = "") => GET(new NextRequest(`https://criclysis.example/api/photo/a-batter${query}`), { params: Promise.resolve({ slug: "a-batter" }) });
const maxAge = (res: Response, key: string) => Number(new RegExp(`(?:^|[ ,])${key}=(\\d+)`).exec(res.headers.get("Cache-Control") ?? "")?.[1] ?? 0);

beforeEach(() => {
  vi.stubGlobal("fetch", fetched);
  vi.mocked(getPhotoFile).mockResolvedValue(FILE);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

/** The browser is sent to the file itself, and the refusal is not kept. */
function expectRedirect(res: Response) {
  expect(res.status).toBe(302);
  expect(res.headers.get("Location")).toBe(FILE);
  expect(res.headers.get("Cache-Control")).toBe("no-store");
}

describe("GET /api/photo/[slug]", () => {
  it("serves the image, kept for a week by browsers and a month by the CDN", async () => {
    fetched.mockResolvedValueOnce(image("image/png"));
    const res = await get("?v=abc");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/png");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([7, 7, 7]));
    expect(maxAge(res, "max-age")).toBeGreaterThanOrEqual(7 * 86400);
    expect(maxAge(res, "s-maxage")).toBeGreaterThanOrEqual(30 * 86400);
    expect(getPhotoFile).toHaveBeenCalledWith("a-batter");
    expect(asked()).toEqual([FILE]);
  });

  it("asks for the small thumbnail for a list, and for no other size on demand", async () => {
    fetched.mockImplementation(async () => image());
    await get("?v=abc&s=120");
    await get("?v=abc&s=5000");
    expect(asked()).toEqual([SMALL, FILE]);
  });

  it("answers 404 without asking anyone when there is no photo, or one from elsewhere", async () => {
    for (const file of [null, "https://upload.wikimedia.org.evil.example/a.jpg"]) {
      vi.mocked(getPhotoFile).mockResolvedValueOnce(file);
      const res = await get();
      expect(res.status).toBe(404);
      expect(res.headers.get("Location")).toBeNull();
      // A photo can be found at the next refresh, so this is not kept for long.
      expect(maxAge(res, "s-maxage")).toBeLessThanOrEqual(3600);
    }
    expect(fetched).not.toHaveBeenCalled();
  });

  it("does not ask again for another size when told to slow down", async () => {
    fetched.mockImplementation(async () => new Response("Too many requests", { status: 429, headers: { "Content-Type": "image/jpeg" } }));
    expectRedirect(await get("?s=120"));
    expect(asked()).toEqual([SMALL]);
  });

  it("tries the file we hold when the small one is missing or does not answer", async () => {
    fetched.mockResolvedValueOnce(new Response("Not found", { status: 404 })).mockResolvedValueOnce(image());
    expect((await get("?s=120")).status).toBe(200);
    fetched.mockRejectedValueOnce(new DOMException("Timed out", "TimeoutError")).mockResolvedValueOnce(image());
    expect((await get("?s=120")).status).toBe(200);
    expect(asked()).toEqual([SMALL, FILE, SMALL, FILE]);
  });

  it("never passes on something that is not a photo", async () => {
    for (const type of ["text/html; charset=utf-8", "image/svg+xml", "application/json"]) {
      fetched.mockResolvedValueOnce(image(type));
      expectRedirect(await get());
    }
    fetched.mockResolvedValueOnce(image("image/jpeg", 3_000_001));
    expectRedirect(await get());
  });

  it("sends the browser to the file when Commons cannot be reached", async () => {
    fetched.mockRejectedValue(new TypeError("fetch failed"));
    expectRedirect(await get("?s=120"));
    expect(asked()).toEqual([SMALL, FILE]);
  });
});
