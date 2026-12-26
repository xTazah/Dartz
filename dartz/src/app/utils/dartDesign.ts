import type { User } from "./types";

/** The API has the same list (api/Dartz.Model/DartDesign.cs). */
export const DART_MATERIALS = [
  { value: "metal", label: "Metal" },
  { value: "glossy", label: "Glossy" },
  { value: "matte", label: "Matte" },
  { value: "carbon", label: "Carbon" },
  { value: "wood", label: "Wood" },
] as const;

export type DartMaterial = (typeof DART_MATERIALS)[number]["value"];

export interface DartDesign {
  /** Hex colour of the barrel and the flights. */
  color: string;
  /** What the barrel is made of. */
  material: DartMaterial;
  /** Picture on the flights as a data URL. */
  flightPicture: string | null;
}

export const DEFAULT_DART_DESIGN: DartDesign = {
  color: "#C0C0C0",
  material: "metal",
  flightPicture: null,
};

/** Longest flight picture the servers accept; it travels with every lobby update. */
export const MAX_FLIGHT_PICTURE_LENGTH = 8_000;

/** Width by height of a flight picture, which spans two opposite fins. */
export const FLIGHT_PICTURE_ASPECT = 0.73;

/** Falls back to the default, e.g. for a material this version doesn't know yet. */
export const toDartMaterial = (value: unknown): DartMaterial =>
  DART_MATERIALS.find((m) => m.value === value)?.value ?? DEFAULT_DART_DESIGN.material;

type DartFields = Pick<NonNullable<User>, "dartColor" | "dartMaterial" | "flightPicture">;

export function dartDesignOf(user: DartFields | null | undefined): DartDesign {
  return {
    color: user?.dartColor ?? DEFAULT_DART_DESIGN.color,
    material: toDartMaterial(user?.dartMaterial),
    flightPicture: user?.flightPicture || null,
  };
}

/** The design as fields of a user or an API request, where "" removes the picture. */
export const toDartFields = (design: DartDesign) => ({
  dartColor: design.color,
  dartMaterial: design.material,
  flightPicture: design.flightPicture ?? "",
});

export const sameDartDesign = (a: DartDesign, b: DartDesign): boolean =>
  a.color === b.color && a.material === b.material && a.flightPicture === b.flightPicture;
