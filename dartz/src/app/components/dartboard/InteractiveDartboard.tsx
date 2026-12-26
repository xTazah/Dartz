"use client";

import React, { useState, useMemo, Suspense, memo, useCallback, useRef } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls, Html, useTexture } from "@react-three/drei";
import * as THREE from "three";
import {
  DARTBOARD_SEGMENTS,
  DartboardSegment,
} from "@/app/utils/dartboardSegments";
import { Multiplier } from "@/app/utils/types";
import { DartCoordinates } from "@/app/utils/dartCoordinates";
import { DartDesign, dartDesignOf } from "@/app/utils/dartDesign";
import AnimatedDart from "./AnimatedDart";

const BOARD_TEXTURE_URL = "/models/Dartboard/dartboard.jpg?v=564a900b8c6b";

// Fetched as soon as this chunk loads (the dart model preloads itself in DartModel).
if (typeof window !== "undefined") useTexture.preload(BOARD_TEXTURE_URL);

export interface DartInstance {
  id: string;
  position: DartCoordinates;
}

interface DartboardProps {
  onSegmentClick: (score: number, multiplier: Multiplier, coordinates: DartCoordinates) => void;
  onMiss?: () => void;
  disabled?: boolean;
  darts?: DartInstance[];
  onDartAnimationComplete?: (id: string) => void;
  /* Look of the darts, as separate values so that memo can compare them. */
  dartColor?: string;
  dartMaterial?: string;
  flightPicture?: string | null;
}

// Create a ring sector geometry for segment overlays
function createSectorGeometry(
  innerRadius: number,
  outerRadius: number,
  startAngle: number,
  endAngle: number,
  segments: number = 32
): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  const vertices: number[] = [];
  const indices: number[] = [];

  const angleSpan = endAngle - startAngle;
  const angleStep = angleSpan / segments;

  // Create vertices for inner and outer arcs
  for (let i = 0; i <= segments; i++) {
    const angle = startAngle + i * angleStep;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);

    // Inner vertex
    vertices.push(innerRadius * cos, innerRadius * sin, 0.01);
    // Outer vertex
    vertices.push(outerRadius * cos, outerRadius * sin, 0.01);
  }

  // Create triangles
  for (let i = 0; i < segments; i++) {
    const baseIndex = i * 2;
    // First triangle
    indices.push(baseIndex, baseIndex + 1, baseIndex + 2);
    // Second triangle
    indices.push(baseIndex + 1, baseIndex + 3, baseIndex + 2);
  }

  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(vertices, 3)
  );
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  return geometry;
}

// Hover color based on segment type
function getHoverColor(segment: DartboardSegment): string {
  if (segment.score === 25){
    if(segment.multiplier === Multiplier.Double)
      return "#ffd93d";
    
    return "#43ccf5";
  } 
  if (segment.multiplier === Multiplier.Tripple) return "#ff6b6b";
  if (segment.multiplier === Multiplier.Double) return "#4ecdc4";
  return "#95e1d3";
}

// Individual segment overlay component - memoized to prevent re-renders
const SegmentOverlay = memo(function SegmentOverlay({
  segment,
  boardRadius,
  isHovered,
  onPointerEnter,
  onPointerLeave,
  onClick,
  disabled,
}: {
  segment: DartboardSegment;
  boardRadius: number;
  isHovered: boolean;
  onPointerEnter: (id: string) => void;
  onPointerLeave: () => void;
  onClick: (segment: DartboardSegment, event: any) => void; // Use any for now, Three.js event types are complex
  disabled: boolean;
}) {
  const geometry = useMemo(() => {
    const inner = segment.radiusInner * boardRadius;
    const outer = segment.radiusOuter * boardRadius;

    // For bulls, create a circle
    if (segment.id === "double-bull" || segment.id === "single-bull") {
      return new THREE.RingGeometry(inner, outer, 32);
    }

    return createSectorGeometry(
      inner,
      outer,
      segment.angleStart,
      segment.angleEnd,
      16
    );
  }, [segment, boardRadius]);

  const hoverColor = useMemo(() => getHoverColor(segment), [segment]);

  return (
    <mesh
      geometry={geometry}
      onPointerEnter={(e) => {
        e.stopPropagation();
        if (!disabled) onPointerEnter(segment.id);
      }}
      onPointerLeave={(e) => {
        e.stopPropagation();
        onPointerLeave();
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled) onClick(segment, e);
      }}
    >
      {/* Invisible materials still receive pointer events but cost no draw call. */}
      <meshBasicMaterial
        visible={isHovered}
        color={hoverColor}
        transparent
        opacity={isHovered ? 0.4 : 0}
        side={THREE.DoubleSide}
        depthWrite={false}
      />
    </mesh>
  );
});

// Separate tooltip component - rendered outside the segment to prevent click blocking
const HoverTooltip = memo(function HoverTooltip({
  segment,
  boardRadius,
}: {
  segment: DartboardSegment;
  boardRadius: number;
}) {
  const hoverColor = getHoverColor(segment);
  
  // Position tooltip at center of screen, above the board
  const tooltipPosition = useMemo(() => {
    return new THREE.Vector3(0, -1.7, 0.5);
  }, []);

  return (
    <Html position={tooltipPosition} center style={{ pointerEvents: "none" }}>
      <div
        style={{
          background: "rgba(0, 0, 0, 0.9)",
          color: hoverColor,
          padding: "8px 16px",
          borderRadius: "8px",
          fontSize: "20px",
          fontWeight: "bold",
          whiteSpace: "nowrap",
          border: `2px solid ${hoverColor}`,
          boxShadow: `0 0 20px ${hoverColor}60`,
          pointerEvents: "none",
          userSelect: "none",
        }}
      >
        {segment.label}
        <span style={{ opacity: 0.6, marginLeft: "8px", fontSize: "14px" }}>
          = {segment.score * segment.multiplier}
        </span>
      </div>
    </Html>
  );
});

// Dartboard texture background - memoized
const DartboardTexture = memo(function DartboardTexture({
  radius,
}: {
  radius: number;
}) {
  const texture = useTexture(BOARD_TEXTURE_URL);

  return (
    <mesh>
      <circleGeometry args={[radius, 64]} />
      <meshBasicMaterial map={texture} side={THREE.FrontSide} />
    </mesh>
  );
});

// Miss tooltip component
const MissTooltip = memo(function MissTooltip() {
  return (
    <Html position={[0, -1.7, 0.5]} center style={{ pointerEvents: "none" }}>
      <div
        style={{
          background: "rgba(0, 0, 0, 0.9)",
          color: "#888",
          padding: "8px 16px",
          borderRadius: "8px",
          fontSize: "20px",
          fontWeight: "bold",
          whiteSpace: "nowrap",
          border: "2px solid #555",
          boxShadow: "0 0 20px rgba(80,80,80,0.4)",
          pointerEvents: "none",
          userSelect: "none",
        }}
      >
        MISS
        <span style={{ opacity: 0.6, marginLeft: "8px", fontSize: "14px" }}>
          = 0
        </span>
      </div>
    </Html>
  );
});

// Main dartboard scene - memoized
const DartboardScene = memo(function DartboardScene({
  onSegmentClick,
  onMiss,
  disabled,
  darts,
  onDartAnimationComplete,
  dartDesign,
}: {
  onSegmentClick: (score: number, multiplier: Multiplier, coordinates: DartCoordinates) => void;
  onMiss?: () => void;
  disabled: boolean;
  darts?: DartInstance[];
  onDartAnimationComplete?: (id: string) => void;
  dartDesign: DartDesign;
}) {
  const [hoveredSegment, setHoveredSegment] = useState<string | null>(null);
  const [isHoveringMiss, setIsHoveringMiss] = useState(false);
  const boardRadius = 2;

  // Stable callbacks, so the memoised segments only re-render when they change
  const onSegmentClickRef = useRef(onSegmentClick);
  onSegmentClickRef.current = onSegmentClick;
  const handlePointerEnter = useCallback((id: string) => setHoveredSegment(id), []);
  const handlePointerLeave = useCallback(() => setHoveredSegment(null), []);
  const handleClick = useCallback((segment: DartboardSegment, event: any) => {
    // Extract click position from the raycaster event
    const intersection = event.intersections?.[0];
    const clickPosition = intersection?.point || new THREE.Vector3(0, 0, 0);

    const coordinates: DartCoordinates = {
      x: clickPosition.x,
      y: clickPosition.y,
      z: 0,
    };

    onSegmentClickRef.current(segment.score, segment.multiplier, coordinates);
  }, []);

  // find hovered segment for tooltip
  const hoveredSegmentData = useMemo(
    () => DARTBOARD_SEGMENTS.find((s) => s.id === hoveredSegment),
    [hoveredSegment]
  );

  return (
    <>
      {/* Ambient lighting */}
      <ambientLight intensity={1} />

      {/* Dartboard texture */}
      <Suspense
        fallback={
          <mesh>
            <circleGeometry args={[boardRadius, 64]} />
            <meshBasicMaterial color="#1a1a1a" />
          </mesh>
        }
      >
        <DartboardTexture radius={boardRadius} />
      </Suspense>


      <group position={[-0.01, 0.08, 0]} scale={1.10}>
        {DARTBOARD_SEGMENTS.map((segment) => (
          <SegmentOverlay
            key={segment.id}
            segment={segment}
            boardRadius={boardRadius}
            isHovered={hoveredSegment === segment.id}
            onPointerEnter={handlePointerEnter}
            onPointerLeave={handlePointerLeave}
            onClick={handleClick}
            disabled={disabled}
          />
        ))}
      </group>

      {/* Miss background - detects clicks outside segments */}
      <mesh
        position={[0, 0, -0.02]}
        onPointerEnter={() => !disabled && setIsHoveringMiss(true)}
        onPointerLeave={() => setIsHoveringMiss(false)}
        onClick={(e) => {
          if (!disabled && onMiss) {
            // Only register as miss if no segment overlay was hit
            const hitSegment = e.intersections.some(
              (intersection) => intersection.object !== e.object
            );
            if (!hitSegment) {
              e.stopPropagation();
              onMiss();
            }
          }
        }}
      >
        <circleGeometry args={[boardRadius * 1.03, 64]} />
        <meshBasicMaterial
          color="#555"
          transparent
          opacity={isHoveringMiss && !disabled ? 0.15 : 0}
        />
      </mesh>

      {/* Tooltip rendered at center, above the board */}
      {hoveredSegmentData && (
        <HoverTooltip segment={hoveredSegmentData} boardRadius={boardRadius} />
      )}
      
      {/* Miss tooltip */}
      {isHoveringMiss && !hoveredSegmentData && !disabled && <MissTooltip />}

      {/* Render darts */}
      {darts && darts.length > 0 && (
        <group>
          {darts.map((dart) => (
            // Own boundary: a model still loading must not blank the whole board.
            <Suspense key={dart.id} fallback={null}>
              <AnimatedDart
                id={dart.id}
                targetPosition={dart.position}
                onAnimationComplete={onDartAnimationComplete}
                design={dartDesign}
              />
            </Suspense>
          ))}
        </group>
      )}

      {/* Orbit controls for viewing */}
      <OrbitControls
        enablePan={false}
        enableZoom={false}
        minDistance={4}
        maxDistance={7}
        enableRotate={false}
      />
    </>
  );
});

// Main exported component - memoized to prevent parent re-renders from affecting it
const InteractiveDartboard = memo(function InteractiveDartboard({
  onSegmentClick,
  onMiss,
  disabled = false,
  darts = [],
  onDartAnimationComplete,
  dartColor,
  dartMaterial,
  flightPicture,
}: DartboardProps) {
  const dartDesign = useMemo(
    () => dartDesignOf({ dartColor, dartMaterial, flightPicture }),
    [dartColor, dartMaterial, flightPicture]
  );

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        minHeight: "260px",
        borderRadius: "16px",
        overflow: "hidden",
        background: "transparent",
      }}
    >
      {/* Nothing moves on its own: render only on changes and while a dart flies. */}
      <Canvas
        frameloop="demand"
        camera={{ position: [0, 0, 5], fov: 45 }}
        style={{ 
          cursor: disabled ? "not-allowed" : "crosshair",
          background: "transparent",
        }}
        gl={{ alpha: true }}
      >
        <DartboardScene 
          onSegmentClick={onSegmentClick} 
          onMiss={onMiss} 
          disabled={disabled}
          darts={darts}
          onDartAnimationComplete={onDartAnimationComplete}
          dartDesign={dartDesign}
        />
      </Canvas>
    </div>
  );
});

export default InteractiveDartboard;
