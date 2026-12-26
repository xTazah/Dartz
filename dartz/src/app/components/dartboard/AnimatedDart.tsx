import React, { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import DartModel from "./DartModel";
import { DartCoordinates } from "@/app/utils/dartCoordinates";
import { DartDesign } from "@/app/utils/dartDesign";

interface AnimatedDartProps {
  id: string;
  targetPosition: DartCoordinates;
  onAnimationComplete?: (id: string) => void;
  design: DartDesign;
}

// Physics constants (scaled for visual effect)
const GRAVITY = 10; // Gravity acceleration in units/s²
const FLIGHT_TIME = 0.2; // Flight duration in seconds (200ms)
/** Darts hang in the board with their flights a little lower than the tip. */
const HANG_ANGLE = 0.265;

/**
 * Calculates initial velocities needed to hit target under gravity
 */
function calculateInitialVelocities(
  start: [number, number, number],
  target: DartCoordinates,
  time: number,
  gravity: number
) {
  // X and Z travel linearly (no air resistance)
  const vx0 = (target.x - start[0]) / time;
  const vz0 = (target.z - start[2]) / time;
  
  // Y follows projectile motion: y = y0 + vy0*t - 0.5*g*t²
  // Solve for vy0: vy0 = (yTarget - yStart + 0.5*g*t²) / t
  const vy0 = (target.y - start[1] + 0.5 * gravity * time * time) / time;
  
  return { vx0, vy0, vz0 };
}

/**
 * Renders a dart with realistic projectile motion physics.
 * The dart follows kinematic equations with gravity affecting Y,
 * and rotation dynamically follows the velocity vector tangent.
 */
export default function AnimatedDart({
  id,
  targetPosition,
  onAnimationComplete,
  design,
}: AnimatedDartProps) {
  
  // Start position: in front of the board, offset based on target
  const startPosition = useMemo((): [number, number, number] => [
    targetPosition.x * 0.2,  
    targetPosition.y * 0.2 + 0.3,
    3.5, 
  ], [targetPosition.x, targetPosition.y]);

  // Pre-calculate initial velocities for the trajectory
  const initialVelocities = useMemo(() => {
    return calculateInitialVelocities(
      startPosition,
      targetPosition,
      FLIGHT_TIME,
      GRAVITY
    );
  }, [startPosition, targetPosition]);

  const groupRef = useRef<THREE.Group>(null);
  const startedAt = useRef<number | null>(null);
  /** Flight whose end position has been applied; null while in the air. */
  const settled = useRef<object | null>(null);
  const completed = useRef(false);
  const invalidate = useThree((state) => state.invalidate);

  // The board only renders on demand: request the first frame of a (new) flight.
  useLayoutEffect(() => invalidate(), [initialVelocities, invalidate]);

  /** Places the dart `t` seconds into its flight. */
  const applyFlight = (group: THREE.Group, t: number) => {
    const { vx0, vy0, vz0 } = initialVelocities;

    // X and Z: linear motion (no gravity)
    // Y: projectile motion with gravity, y = y0 + vy0*t - 0.5*g*t²
    group.position.set(
      startPosition[0] + vx0 * t,
      startPosition[1] + vy0 * t - 0.5 * GRAVITY * t * t,
      startPosition[2] + vz0 * t
    );

    // Rotation follows the velocity vector (tangent to the trajectory).
    // Pitch: positive vy = pointing up, negative vy = pointing down
    const vy = vy0 - GRAVITY * t;
    const pitch = Math.atan2(vy, Math.sqrt(vx0 * vx0 + vz0 * vz0));
    // Yaw: horizontal aiming direction based on start and end position
    const yaw = -Math.atan2(vx0, -vz0);
    group.rotation.set(pitch, yaw, 0);
  };

  // Keep asking for frames until the dart has landed.
  useFrame(() => {
    const group = groupRef.current;
    if (!group || settled.current === initialVelocities) return;
    if (startedAt.current === null) startedAt.current = performance.now();
    const t = Math.min((performance.now() - startedAt.current) / 1000, FLIGHT_TIME);
    applyFlight(group, t);
    if (t < FLIGHT_TIME) {
      invalidate();
    } else {
      settled.current = initialVelocities;
      if (!completed.current) {
        completed.current = true;
        onAnimationComplete?.(id);
      }
    }
  });

  // Random roll angle so dart fins aren't always oriented the same
  const randomRoll = useMemo(() => Math.random() * Math.PI * 2, []);

  return (
    <group ref={groupRef} position={startPosition}>
      <group rotation={[HANG_ANGLE, 0, randomRoll]}>
        <DartModel design={design} />
      </group>
    </group>
  );
}
