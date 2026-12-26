import React, { useMemo } from "react";
import { useLoader } from "@react-three/fiber";
import { GLTFLoader } from "three-stdlib";
import * as THREE from "three";
import { DartDesign } from "@/app/utils/dartDesign";
import { DART_LENGTH, splitDart } from "./dartGeometry";
import { dartMaterials } from "./dartMaterials";
import { useFlightPicture } from "./useFlightPicture";

const MODEL_URL = "/models/Dart/dart.glb";
const SCALE = 0.1;

/** Length of the rendered dart in scene units. */
export const DART_MODEL_LENGTH = DART_LENGTH * SCALE;

// Fetch ahead of the first throw. Not during SSR: the URL is relative.
if (typeof window !== "undefined") useLoader.preload(GLTFLoader, MODEL_URL);

/** The model is loaded once, so all darts share one geometry. */
const geometries = new WeakMap<object, THREE.BufferGeometry>();

function dartGeometry(scene: THREE.Object3D): THREE.BufferGeometry {
  let geometry = geometries.get(scene);
  if (!geometry) {
    geometry = splitDart(scene.getObjectByProperty("type", "Mesh") as THREE.Mesh);
    geometries.set(scene, geometry);
  }
  return geometry;
}

/** The dart, with its tip at the origin and its flights towards positive z. */
export default function DartModel({ design }: { design: DartDesign }) {
  const { scene } = useLoader(GLTFLoader, MODEL_URL);
  const picture = useFlightPicture(design.flightPicture);
  const materials = useMemo(() => dartMaterials(design, picture), [design, picture]);

  return <mesh geometry={dartGeometry(scene)} material={materials} scale={SCALE} />;
}
