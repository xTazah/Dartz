import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { DART_PARTS, splitDart } from "./dartGeometry";

/** A mesh of separate triangles, given by their corners. */
function meshOf(triangles: number[][][]): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(triangles.flat(2), 3));
  geometry.setIndex(triangles.flatMap((_, i) => [3 * i, 3 * i + 1, 3 * i + 2]));
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry);
}

const across = (z: number) => [[0.1, 0, z], [0, 0.1, z], [0, 0, z + 0.1]];
/** Fin in the xz plane; the order of the corners decides which side is its front. */
const fin = [[0, 0, 7.2], [0.945, 0, 7.2], [0, 0, 9.73]];

describe("splitDart", () => {
  it("sorts the triangles into the parts of the dart", () => {
    const geometry = splitDart(meshOf([across(7.2), fin, across(3), across(0.5), across(4)]));
    expect(geometry.groups.map((g) => [DART_PARTS[g.materialIndex!], g.count / 3])).toEqual([
      ["tip", 1],
      ["barrel", 2],
      ["shaft", 1],
      ["flights", 1],
    ]);
  });

  it("mirrors the picture on the back of a fin", () => {
    const outerU = (mesh: THREE.Mesh, corner: number) => splitDart(mesh).getAttribute("uv").getX(corner);
    const front = outerU(meshOf([fin]), 1);
    const back = outerU(meshOf([[fin[0], fin[2], fin[1]]]), 2);
    expect(Math.min(front, back)).toBeCloseTo(0);
    expect(Math.max(front, back)).toBeCloseTo(1);
  });
});
