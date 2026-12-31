import { describe, expect, it } from "vitest";
import { parseLobbyCode } from "./lobbyCode";

describe("parseLobbyCode", () => {
  it.each([
    ["ABCD2345", "ABCD2345"],
    [" abcd 2345\n", "ABCD2345"],
    ["https://dartz.example/lobby?id=ABCD2345", "ABCD2345"],
    ["Join my Dartz lobby: ABCD2345 https://dartz.example/lobby?x=1&id=abcd2345", "ABCD2345"],
    ["", ""],
  ])("reads %j as %j", (raw, code) => {
    expect(parseLobbyCode(raw)).toBe(code);
  });
});
