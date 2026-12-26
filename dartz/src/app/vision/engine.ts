import { detectBoard, refineBoard } from "./detectBoard";
import type { Args, Method, Result } from "./messages";
import { readDarts } from "./readDarts";
import { rectify } from "./rectify";
import { Tracker } from "./tracker";

export type Engine = { [M in Method]: (...args: Args<M>) => Result<M> };

/** Everything a VisionClient can do, computed on the spot. */
export function createEngine(): Engine {
  let tracker: Tracker | null = null;
  return {
    detectBoard,
    refineBoard,
    rectify,
    readDarts,
    startTracking: (homography, empty) => {
      tracker = new Tracker(homography, empty);
    },
    track: (frame, timeMs) => {
      if (!tracker) throw new Error("Tracking has not been started");
      return tracker.track(frame, timeMs);
    },
    stopTracking: () => {
      tracker = null;
    },
  };
}

/** Calls a method that is only known at run time. */
export function run(engine: Engine, method: Method, args: unknown[]): Result<Method> {
  return (engine[method] as (...args: unknown[]) => Result<Method>)(...args);
}
