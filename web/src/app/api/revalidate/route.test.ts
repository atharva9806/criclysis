import { revalidatePath, revalidateTag } from "next/cache";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDatasetMeta, readImportStatus } from "@/lib/data";
import { KEPT_BRIEFLY } from "@/lib/cdn";
import { POST } from "./route";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("@/lib/data", () => ({ CHECK_TAG: "source-check", DATASET_TAG: "dataset", getDatasetMeta: vi.fn(), readImportStatus: vi.fn() }));

const call = (query = "", secret = "s3cret") => POST(new Request(`https://criclysis.example/api/revalidate${query}`, { method: "POST", headers: { "x-revalidate-secret": secret } }));
const imports = (shown: string | null, newest: string | null) => {
  vi.mocked(getDatasetMeta).mockResolvedValue((shown && { importedAt: shown }) as never);
  vi.mocked(readImportStatus).mockResolvedValue((newest && { importedAt: newest }) as never);
};
const dropped = () => vi.mocked(revalidateTag).mock.calls.map(([tag]) => tag);

beforeEach(() => vi.stubEnv("REVALIDATE_SECRET", "s3cret"));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

describe("POST /api/revalidate", () => {
  it("does nothing without the secret", async () => {
    expect((await call("", "guess!")).status).toBe(401);
    expect(dropped()).toEqual([]);
  });

  it("drops everything after an import", async () => {
    expect((await call()).status).toBe(200);
    expect(dropped()).toEqual(["source-check", "dataset"]);
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("drops only the time after a check that found nothing new", async () => {
    imports("2027-01-01 15:43", "2027-01-01 15:43");
    expect(await (await call("?only=check")).json()).toEqual({ revalidated: true, only: "check" });
    expect(dropped()).toEqual(["source-check"]);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("catches up when the site still shows an older import", async () => {
    imports("2026-12-28 04:07", "2027-01-01 15:43");
    await call("?only=check");
    expect(dropped()).toEqual(["source-check", "dataset"]);
    imports(null, "2027-01-01 15:43"); // the very first import
    await call("?only=check");
    expect(revalidatePath).toHaveBeenCalledTimes(2);
  });
});

describe("answers a refresh can change", () => {
  it("are kept by the CDN for under an hour in all", () => {
    const seconds = (key: string) => Number(new RegExp(`\\b${key}=(\\d+)`).exec(KEPT_BRIEFLY)![1]);
    expect(seconds("max-age") + seconds("s-maxage") + seconds("stale-while-revalidate")).toBeLessThan(3600);
  });
});
