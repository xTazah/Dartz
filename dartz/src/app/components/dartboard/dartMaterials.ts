import * as THREE from "three";
import { DartDesign, DartMaterial, DEFAULT_DART_DESIGN, FLIGHT_PICTURE_ASPECT } from "@/app/utils/dartDesign";
import { DART_PARTS } from "./dartGeometry";

// Matcaps are pictures of a lit sphere: the look of a surface including its light.
// They need no lights or reflections in the scene, so a dart looks the same on the
// board and in the preview, and the picked colour doesn't get lost in the lighting.

type Finish = "metal" | "glossy" | "satin" | "matte";

const MATCAP_SIZE = 128;
const PATTERN_SIZE = 128;
const PICTURE_HEIGHT = 256;

const STEEL = "#d4d7dc";
const SHAFT = "#2c2d32";
const WHITE = "#ffffff";

const smooth = THREE.MathUtils.smoothstep;

/** Light a surface returns towards the viewer: its own colour's share, and white on top. */
function light(finish: Finish, x: number, y: number, z: number): { tint: number; white: number } {
  if (finish === "metal") {
    // A bright studio above, a dark horizon and a softly lit floor, as mirrored by the surface.
    const up = 2 * z * y;
    const side = 2 * z * x;
    const sky = smooth(up - side * 0.25, 0.05, 0.75);
    const floor = smooth(-up, 0.1, 0.9);
    return { tint: 0.2 + 1.05 * sky + 0.4 * floor, white: 0.55 * smooth(up - side * 0.35, 0.72, 1) };
  }
  const towardsLight = Math.max(0, -0.4 * x + 0.65 * y + 0.65 * z);
  const tint = 0.35 + 0.7 * towardsLight;
  if (finish === "matte") return { tint, white: 0 };
  return finish === "glossy"
    ? { tint, white: 0.8 * Math.pow(towardsLight, 60) + 0.1 * Math.pow(1 - z, 3) }
    : { tint, white: 0.12 * Math.pow(towardsLight, 12) };
}

function newCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return { canvas, context: canvas.getContext("2d")! };
}

function toTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function matcapTexture(finish: Finish, color: string): THREE.Texture {
  const { canvas, context } = newCanvas(MATCAP_SIZE, MATCAP_SIZE);
  const image = context.createImageData(MATCAP_SIZE, MATCAP_SIZE);
  const base = new THREE.Color(color);
  const pixel = new THREE.Color();
  for (let row = 0; row < MATCAP_SIZE; row++) {
    for (let column = 0; column < MATCAP_SIZE; column++) {
      let x = ((column + 0.5) / MATCAP_SIZE) * 2 - 1;
      let y = 1 - ((row + 0.5) / MATCAP_SIZE) * 2;
      // Outside the sphere repeat its edge, or a dark rim shows up on the dart.
      const radius = Math.max(1, Math.hypot(x, y));
      x /= radius;
      y /= radius;
      const { tint, white } = light(finish, x, y, Math.sqrt(Math.max(0, 1 - x * x - y * y)));
      pixel.setRGB(base.r * tint + white, base.g * tint + white, base.b * tint + white).convertLinearToSRGB();
      // The pixel array clamps to 0..255.
      image.data.set([pixel.r * 255, pixel.g * 255, pixel.b * 255, 255], (row * MATCAP_SIZE + column) * 4);
    }
  }
  context.putImageData(image, 0, 0);
  return toTexture(canvas);
}

const mix = (a: string, b: string, share: number) => `#${new THREE.Color(a).lerp(new THREE.Color(b), share).getHexString()}`;

function carbonTexture(color: string): THREE.Texture {
  const { canvas, context } = newCanvas(PATTERN_SIZE, PATTERN_SIZE);
  // Twill weave: each thread passes over two others, one further along in every row.
  const cells = 32;
  const cell = PATTERN_SIZE / cells;
  const dark = mix("#101114", color, 0.02);
  const bright = mix("#83868d", color, 0.2);
  for (let row = 0; row < cells; row++) {
    for (let column = 0; column < cells; column++) {
      const across = (row + column) % 4 < 2;
      const [x, y] = [column * cell, row * cell];
      const sheen = context.createLinearGradient(x, y, across ? x + cell : x, across ? y : y + cell);
      sheen.addColorStop(0, dark);
      sheen.addColorStop(0.5, across ? bright : mix(dark, bright, 0.3));
      sheen.addColorStop(1, dark);
      context.fillStyle = sheen;
      context.fillRect(x, y, cell, cell);
    }
  }
  return repeating(canvas);
}

function woodTexture(color: string): THREE.Texture {
  const { canvas, context } = newCanvas(PATTERN_SIZE, PATTERN_SIZE);
  const light = mix("#c08a4e", color, 0.1);
  const dark = mix("#6d421d", color, 0.1);
  // Fibres run along the dart. Whole waves, so the pattern continues at its edges.
  for (let x = 0; x < PATTERN_SIZE; x++) {
    for (let y = 0; y < PATTERN_SIZE; y += 2) {
      const u = (x / PATTERN_SIZE) * 2 * Math.PI;
      const bend = 0.5 * Math.sin((y / PATTERN_SIZE) * 2 * Math.PI + 2 * Math.sin(u));
      const grain = 0.5 + 0.3 * Math.sin(7 * u + bend * 3) + 0.2 * Math.sin(23 * u + bend * 5);
      context.fillStyle = mix(light, dark, grain * grain);
      context.fillRect(x, y, 1, 2);
    }
  }
  return repeating(canvas);
}

function repeating(canvas: HTMLCanvasElement): THREE.Texture {
  const texture = toTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

/** The picture on the dart's colour, which shows through where it is transparent. */
function flightTexture(color: string, picture: HTMLImageElement): THREE.Texture {
  const { canvas, context } = newCanvas(Math.round(PICTURE_HEIGHT * FLIGHT_PICTURE_ASPECT), PICTURE_HEIGHT);
  context.fillStyle = color;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  const texture = toTexture(canvas);
  texture.anisotropy = 4;
  return texture;
}

/** Shared by all darts. Dragging the colour picker yields many, so they aren't kept forever. */
const cache = new Map<string, THREE.MeshMatcapMaterial>();
const MAX_CACHED = 48;

function material(key: string, finish: Finish, color: string, map?: () => THREE.Texture): THREE.MeshMatcapMaterial {
  let result = cache.get(key);
  if (!result) {
    if (cache.size >= MAX_CACHED) {
      // One still in use just gets uploaded to the graphics card again.
      cache.forEach((m) => {
        m.map?.dispose();
        m.matcap?.dispose();
        m.dispose();
      });
      cache.clear();
    }
    result = new THREE.MeshMatcapMaterial({
      matcap: matcapTexture(finish, color),
      map: map?.() ?? null,
      toneMapped: false,
    });
    cache.set(key, result);
  }
  return result;
}

function barrelMaterial(kind: DartMaterial, color: string): THREE.MeshMatcapMaterial {
  const key = `barrel ${kind} ${color}`;
  if (kind === "carbon") return material(key, "glossy", WHITE, () => carbonTexture(color));
  if (kind === "wood") return material(key, "satin", WHITE, () => woodTexture(color));
  return material(key, kind, color);
}

/** three.js knows no alpha in hex colours, which bots and older accounts have. */
const opaque = (color: string) => /^#[0-9a-f]{6}/i.exec(color)?.[0].toLowerCase() ?? DEFAULT_DART_DESIGN.color;

/** The materials for a geometry made by splitDart. The picture is null until it is loaded. */
export function dartMaterials(design: DartDesign, picture: HTMLImageElement | null): THREE.Material[] {
  const color = opaque(design.color);
  const parts: Record<(typeof DART_PARTS)[number], THREE.Material> = {
    tip: material("tip", "metal", STEEL),
    barrel: barrelMaterial(design.material, color),
    shaft: material("shaft", "glossy", SHAFT),
    flights: picture
      ? material(`flights ${color} ${picture.src}`, "satin", WHITE, () => flightTexture(color, picture))
      : material(`flights ${color}`, "satin", color),
  };
  return DART_PARTS.map((part) => parts[part]);
}
