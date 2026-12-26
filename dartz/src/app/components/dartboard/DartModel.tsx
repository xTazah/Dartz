import React, { useMemo } from "react";
import { useLoader } from "@react-three/fiber";
import { GLTFLoader } from "three-stdlib";
import * as THREE from "three";

interface DartModelProps {
  position: [number, number, number];
  rotation?: [number, number, number];
  color?: string; // Hex color code for dart customization
}

const MODEL_URL = "/models/Dart/dart.glb";
const TEXTURE_URL = "/models/Dart/throwing_dart_diffuse.jpg";

// Fetch ahead of the first throw. Not during SSR: the URLs are relative.
if (typeof window !== "undefined") {
  useLoader.preload(GLTFLoader, MODEL_URL);
  useLoader.preload(THREE.TextureLoader, TEXTURE_URL);
}

/** One material per colour, shared by every dart. */
const materials = new Map<string, THREE.MeshPhongMaterial>();

function dartMaterial(texture: THREE.Texture, color?: string): THREE.MeshPhongMaterial {
  const key = color ?? "";
  let material = materials.get(key);
  if (!material) {
    // Dragging the custom colour picker yields many colours; don't keep them all.
    if (materials.size >= 16) materials.clear();
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    // Colour space is deliberately left unset: the dart is shaded with the raw texture values.
    material = new THREE.MeshPhongMaterial({
      map: texture,
      specular: new THREE.Color().fromArray([0.9, 0.9, 0.9]),
      shininess: 50,
    });
    if (color) {
      material.color.set(color);
      material.emissive.set(color).multiplyScalar(0.1);
    }
    materials.set(key, material);
  }
  return material;
}

/**
 * Renders the dart 3D model; all instances share its geometry.
 * Color prop applies a custom color to the dart barrel
 */
export default function DartModel({ position, rotation = [0, 0, 0], color }: DartModelProps) {
  const gltf = useLoader(GLTFLoader, MODEL_URL);
  const texture = useLoader(THREE.TextureLoader, TEXTURE_URL);

  const mesh = useMemo(() => gltf.scene.getObjectByProperty("type", "Mesh") as THREE.Mesh, [gltf]);
  const material = useMemo(() => dartMaterial(texture, color), [texture, color]);

  // Default rotation to point the dart into the board
  const defaultRotation: [number, number, number] = [
    -50, // Point forward
    0,
    0,
  ];

  const finalRotation: [number, number, number] = [
    defaultRotation[0] + rotation[0],
    defaultRotation[1] + rotation[1],
    defaultRotation[2] + rotation[2],
  ];

  return (
    <group position={position} rotation={finalRotation} scale={0.1}>
      {/* The mesh's own transform undoes the GLB's vertex quantisation. */}
      <mesh
        geometry={mesh.geometry}
        material={material}
        position={mesh.position}
        scale={mesh.scale}
      />
    </group>
  );
}
