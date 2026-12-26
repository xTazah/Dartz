import { describe, expect, it } from "vitest";
import { dartDesignOf, DEFAULT_DART_DESIGN, sameDartDesign, toDartFields } from "./dartDesign";
import { centerCrop } from "./shrinkPicture";

const picture = "data:image/webp;base64,UklGRg==";

describe("dart design", () => {
  it("falls back to the default for players without one", () => {
    expect(dartDesignOf(null)).toEqual(DEFAULT_DART_DESIGN);
    expect(dartDesignOf({ dartMaterial: "from-the-future", flightPicture: "" })).toEqual(DEFAULT_DART_DESIGN);
  });

  it("survives the way to the server and back", () => {
    const design = { color: "#112233", material: "carbon", flightPicture: picture } as const;
    expect(dartDesignOf(toDartFields(design))).toEqual(design);
    expect(toDartFields({ ...design, flightPicture: null }).flightPicture).toBe("");
  });

  it("notices every kind of change", () => {
    const change = (part: object) => sameDartDesign(DEFAULT_DART_DESIGN, { ...DEFAULT_DART_DESIGN, ...part });
    expect(change({})).toBe(true);
    expect(change({ color: "#112233" })).toBe(false);
    expect(change({ material: "wood" })).toBe(false);
    expect(change({ flightPicture: picture })).toBe(false);
  });
});

describe("centerCrop", () => {
  it("cuts off the sides or the top and bottom", () => {
    expect(centerCrop(200, 100, 0.5)).toEqual({ x: 75, y: 0, width: 50, height: 100 });
    expect(centerCrop(100, 400, 0.5)).toEqual({ x: 0, y: 100, width: 100, height: 200 });
    expect(centerCrop(300, 100, 3)).toEqual({ x: 0, y: 0, width: 300, height: 100 });
  });
});
