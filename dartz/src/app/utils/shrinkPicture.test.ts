import { afterEach, describe, expect, it, vi } from "vitest";
import PlayerService from "@/app/services/backend/playerService";
import { validateProfilePicture } from "@/app/(pages)/(protected)/profile/format";
import { hubPicture, MAX_INLINE_PICTURE_LENGTH } from "./profilePicture";
import { encodeWithinLimit, fileError, fitWithin, MAX_FILE_BYTES, shrinkInlinePicture } from "./shrinkPicture";
import { shrinkStoredPicture } from "./shrinkStoredPicture";
import type { User } from "./types";

const inline = (length: number) => "data:image/png;base64,".padEnd(length, "A");
const small = inline(MAX_INLINE_PICTURE_LENGTH);
const big = inline(MAX_INLINE_PICTURE_LENGTH + 1);

describe("picture limits", () => {
  it("never sends an oversized inline picture to the hub", () => {
    expect(hubPicture(big)).toBeNull();
    expect(hubPicture("")).toBeNull();
    expect(hubPicture(small)).toBe(small);
    expect(hubPicture("https://example.com/me.png")).toBe("https://example.com/me.png");
  });

  it("validates like the server", () => {
    expect(validateProfilePicture(small)).toBeNull();
    expect(validateProfilePicture(big)).toMatch(/too large/);
  });

  it("leaves pictures within the limit and links untouched", async () => {
    await expect(shrinkInlinePicture(small)).resolves.toBe(small);
    await expect(shrinkInlinePicture("https://example.com/a.gif")).resolves.toBe("https://example.com/a.gif");
  });

  it("keeps the aspect ratio and never upscales", () => {
    expect(fitWithin(1000, 500, 256)).toEqual({ width: 256, height: 128 });
    expect(fitWithin(100, 40, 256)).toEqual({ width: 100, height: 40 });
    expect(fitWithin(5000, 1, 256)).toEqual({ width: 256, height: 1 });
  });

  it("lowers quality, then size, until the result fits", () => {
    const tried: [number, number][] = [];
    const result = encodeWithinLimit((size, quality) => {
      tried.push([size, quality]);
      return inline(size === 192 && quality === 0.7 ? 100 : 500);
    }, 200);
    expect(result).toHaveLength(100);
    expect(tried[0]).toEqual([256, 0.85]);
    expect(tried).toHaveLength(6);
    expect(() => encodeWithinLimit(() => big)).toThrow();
  });

  it("refuses files that are no image or absurdly large", () => {
    expect(fileError({ type: "text/plain", size: 10 })).toMatch(/image file/);
    expect(fileError({ type: "image/png", size: MAX_FILE_BYTES + 1 })).toMatch(/too large/);
    expect(fileError({ type: "image/png", size: 10 })).toBeNull();
  });
});

describe("shrinkStoredPicture", () => {
  afterEach(() => vi.restoreAllMocks());

  const run = async (id: number, shrink: () => Promise<string>, change?: Partial<NonNullable<User>>) => {
    let user = { id, username: "p", bio: "b", profilePicture: big } as User;
    const update = vi
      .spyOn(PlayerService.prototype, "updateUserProfile")
      .mockResolvedValue({ data: null, status: 200 });
    const work = () =>
      shrinkStoredPicture(
        () => user,
        (next) => (user = typeof next === "function" ? next(user) : next),
        async () => {
          if (change) user = { ...user!, ...change };
          return shrink();
        }
      );
    await Promise.all([work(), work()]);
    await work();
    return { update, user: () => user };
  };

  it("saves the smaller picture exactly once", async () => {
    const { update, user } = await run(1, async () => small);
    expect(update).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith(1, "p", small, "b");
    expect(user()?.profilePicture).toBe(small);
  });

  it("fails silently and does not retry", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const shrink = vi.fn().mockRejectedValue(new Error("broken"));
    const { update, user } = await run(2, shrink);
    expect(shrink).toHaveBeenCalledTimes(1);
    expect(update).not.toHaveBeenCalled();
    expect(user()?.profilePicture).toBe(big);
  });

  it("saves nothing when another account signed in meanwhile", async () => {
    const { update } = await run(3, async () => small, { id: 4, profilePicture: "" });
    expect(update).not.toHaveBeenCalled();
  });
});
