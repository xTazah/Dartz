import { describe, expect, it } from "vitest";
import { toGifPage } from "./klipy";

const media = (name: string, width = 220, height = 124) => ({
  url: `https://static.klipy.com/${name}.gif?a=1&b=2`,
  dims: [width, height],
});

describe("toGifPage", () => {
  it("shows the small version and sends the medium one with its address unchanged", () => {
    const page = toGifPage({
      results: [
        {
          id: 7,
          title: "",
          content_description: "Bullseye",
          media_formats: { tinygif: media("tiny"), mediumgif: media("medium", 640, 360), gif: media("full") },
        },
      ],
      next: "abc",
    });
    expect(page).toEqual({
      results: [
        {
          id: "7",
          previewUrl: "https://static.klipy.com/tiny.gif?a=1&b=2",
          gif: { url: "https://static.klipy.com/medium.gif?a=1&b=2", title: "Bullseye", width: 640, height: 360 },
        },
      ],
      next: "abc",
    });
  });

  it("falls back to other sizes and skips entries without a GIF", () => {
    const page = toGifPage({
      results: [
        { id: "ad", type: "ad" },
        { id: "broken", media_formats: { gif: { url: "https://static.klipy.com/x.gif", dims: [] } } },
        { id: "ok", media_formats: { gif: media("full") } },
      ],
      next: "",
    });
    expect(page.results.map((r) => [r.id, r.gif.title])).toEqual([["ok", null]]);
    expect(page.next).toBeNull();
  });

  it("survives an unexpected answer", () => {
    expect(toGifPage(null)).toEqual({ results: [], next: null });
    expect(toGifPage({ result: false })).toEqual({ results: [], next: null });
  });
});
