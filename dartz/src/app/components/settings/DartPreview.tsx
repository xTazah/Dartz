"use client";

import React, { Suspense } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import DartModel from "../dartboard/DartModel";

interface DartPreviewProps {
  color: string;
  /** Rendering stops while false, e.g. when scrolled out of view. */
  active: boolean;
}

/** Rotating 3D dart. Pulls in three.js, so only load it through next/dynamic. */
export default function DartPreview({ color, active }: DartPreviewProps) {
  return (
    <Canvas
      aria-hidden="true"
      frameloop={active ? "always" : "never"}
      camera={{ position: [0, 0, 1.8], fov: 45 }}
    >
      <ambientLight intensity={0.6} />
      <directionalLight position={[5, 5, 5]} intensity={1} />
      <pointLight position={[-5, -5, -5]} intensity={0.5} />
      <Suspense fallback={null}>
        <DartModel position={[0, 0, 0]} rotation={[0.3, 0.5, 0]} color={color} />
      </Suspense>
      <OrbitControls
        enableZoom={false}
        enablePan={false}
        enableRotate={false}
        autoRotate
        autoRotateSpeed={2}
      />
    </Canvas>
  );
}
