import * as THREE from "three";

/** Parts of the dart, in the order of the geometry's material groups. */
export const DART_PARTS = ["tip", "barrel", "shaft", "flights"] as const;
type DartPart = (typeof DART_PARTS)[number];

/** Along the dart's axis: the tip is at 0, the flights end at the far side. */
export const DART_LENGTH = 9.73;
const BARREL_START = 1.45;
const BARREL_END = 5.15;
const FLIGHTS_START = 7.14;
const FLIGHT_RADIUS = 0.945;
const BARREL_CIRCUMFERENCE = 1.55;

/** For each vertex a number shared by all vertices it is connected to. */
function connectedPieces(position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, index: ArrayLike<number>) {
  // Vertices are duplicated along hard edges and texture seams, so join them by position first.
  const byPosition = new Map<string, number>();
  const parent = Array.from({ length: position.count }, (_, i) => {
    const key = `${position.getX(i)},${position.getY(i)},${position.getZ(i)}`;
    const first = byPosition.get(key) ?? i;
    byPosition.set(key, first);
    return first;
  });
  const find = (i: number) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  for (let i = 0; i < index.length; i += 3) {
    parent[find(index[i])] = find(index[i + 1]);
    parent[find(index[i])] = find(index[i + 2]);
  }
  return parent.map((_, i) => find(i));
}

/**
 * The model is a single mesh with one texture for everything. Splits it into
 * parts that can have their own material and gives the barrel and the flights
 * texture coordinates that fit a pattern and a picture.
 */
export function splitDart(mesh: THREE.Mesh): THREE.BufferGeometry {
  mesh.updateMatrix();
  const source = mesh.geometry;
  const position = source.getAttribute("position");
  const normal = source.getAttribute("normal");
  const index = source.getIndex()!.array;
  const pieces = connectedPieces(position, index);

  const points = pieces.map((_, i) => new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrix));
  const flightPiece = pieces[points.reduce((last, p, i) => (p.z > points[last].z ? i : last), 0)];

  const corners: Record<DartPart, number[][]> = { tip: [], barrel: [], shaft: [], flights: [] };
  for (let i = 0; i < index.length; i += 3) {
    const corner = [index[i], index[i + 1], index[i + 2]];
    const z = (points[corner[0]].z + points[corner[1]].z + points[corner[2]].z) / 3;
    const part =
      pieces[corner[0]] === flightPiece ? "flights" : z < BARREL_START ? "tip" : z < BARREL_END ? "barrel" : "shaft";
    corners[part].push(corner);
  }

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const geometry = new THREE.BufferGeometry();
  const n = new THREE.Vector3();
  DART_PARTS.forEach((part, materialIndex) => {
    geometry.addGroup(positions.length / 3, corners[part].length * 3, materialIndex);
    for (const triangle of corners[part]) {
      const p = triangle.map((v) => points[v]);
      uvs.push(...(part === "flights" ? flightUvs(p) : barrelUvs(p)));
      triangle.forEach((v, i) => {
        positions.push(p[i].x, p[i].y, p[i].z);
        n.fromBufferAttribute(normal, v).normalize();
        normals.push(n.x, n.y, n.z);
      });
    }
  });
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  return geometry;
}

/** Wraps a square pattern once around the barrel. */
function barrelUvs(triangle: THREE.Vector3[]): number[] {
  const around = triangle.map((p) => Math.atan2(p.y, p.x) / (2 * Math.PI) + 0.5);
  // A triangle across the seam must not squeeze the whole pattern into itself.
  const crossesSeam = Math.max(...around) - Math.min(...around) > 0.5;
  return triangle.flatMap((p, i) => [
    crossesSeam && around[i] < 0.5 ? around[i] + 1 : around[i],
    p.z / BARREL_CIRCUMFERENCE,
  ]);
}

/**
 * Lays a picture over each pair of opposite fins, its top at the end of the dart.
 * The fins are flat and lie in the xz and the yz plane.
 */
function flightUvs(triangle: THREE.Vector3[]): number[] {
  const [a, b, c] = triangle;
  const facing = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
  const inXzPlane = Math.abs(facing.y) > Math.abs(facing.x);
  // Mirrored on one side, so the picture reads correctly from both.
  const direction = inXzPlane ? -Math.sign(facing.y) : Math.sign(facing.x);
  return triangle.flatMap((p) => [
    0.5 + (direction * (inXzPlane ? p.x : p.y)) / (2 * FLIGHT_RADIUS),
    (p.z - FLIGHTS_START) / (DART_LENGTH - FLIGHTS_START),
  ]);
}
