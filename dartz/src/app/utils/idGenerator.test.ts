import { describe, expect, it } from "vitest";
import IdGenerator from "./idGenerator";

describe("IdGenerator", () => {
  it("makes codes of the requested length, eight by default", () => {
    expect(IdGenerator.generateId()).toHaveLength(8);
    expect(IdGenerator.generateId(20)).toHaveLength(20);
  });

  it("uses every upper-case letter and digit except the ones that sound or look alike", () => {
    const used = Array.from(new Set(IdGenerator.generateId(5000)));
    expect(used.sort().join("")).toBe("23456789ABCDEFGHJKMNPQRSTUVWXYZ");
  });
});
