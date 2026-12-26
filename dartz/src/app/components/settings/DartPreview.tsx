"use client";

import React, { Suspense, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { DartDesign } from "@/app/utils/dartDesign";
import DartModel, { DART_MODEL_LENGTH } from "../dartboard/DartModel";

interface DartPreviewProps {
  design: DartDesign;
  /** Rendering stops while false, e.g. when scrolled out of view. */
  active: boolean;
}

/** Slope of the dart in the box, tip down. */
const TILT = 0.42;
const SPIN_SPEED = 0.7;

/** Spins the dart around its own axis, so it stays centred and shows all of its fins. */
function SpinningDart({ design }: { design: DartDesign }) {
  const sway = useRef<THREE.Group>(null);
  const spin = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    if (!sway.current || !spin.current) return;
    // The first frame after a pause must not jump.
    spin.current.rotation.z += Math.min(delta, 0.1) * SPIN_SPEED;
    sway.current.rotation.y = 1.2 + 0.25 * Math.sin(spin.current.rotation.z / 2);
  });

  return (
    <group rotation={[0, 0, TILT]}>
      <group ref={sway} rotation={[0, 1.2, 0]}>
        <group ref={spin}>
          <group position={[0, 0, -DART_MODEL_LENGTH / 2]}>
            <DartModel design={design} />
          </group>
        </group>
      </group>
    </group>
  );
}

/** Spinning 3D dart. Pulls in three.js, so only load it through next/dynamic. */
export default function DartPreview({ design, active }: DartPreviewProps) {
  return (
    <Canvas
      aria-hidden="true"
      frameloop={active ? "always" : "never"}
      camera={{ position: [0, 0, 1.25], fov: 30 }}
    >
      <Suspense fallback={null}>
        <SpinningDart design={design} />
      </Suspense>
    </Canvas>
  );
}
