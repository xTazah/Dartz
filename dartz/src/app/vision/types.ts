/**
 * Contract between the camera UI and the vision engine. The engine runs in a
 * Web Worker, entirely on the device: no frame ever leaves the browser.
 */

/**
 * Position on the board: centre 0/0, x to the right, y UP, the 20 straight up.
 * Radius 1 is the outer edge of the double ring (170 mm on a real board).
 */
export interface BoardPoint {
  x: number;
  y: number;
}

/** Position in a camera frame, both axes divided by the frame WIDTH; y points down. */
export interface ImagePoint {
  x: number;
  y: number;
}

/** Row-major 3x3 matrix that maps a BoardPoint to an ImagePoint. */
export type Homography = [number, number, number, number, number, number, number, number, number];

/** RGBA pixels, structurally an ImageData. */
export interface Frame {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/**
 * The board seen straight from the front, computed from a camera frame. Square;
 * covers -VIEW_EXTENT..VIEW_EXTENT on both axes, the 20 at the top.
 */
export interface BoardView {
  data: Uint8ClampedArray;
  size: number;
}

export interface BoardQuality {
  /** Diameter of the board in the frame, relative to the shorter side of the frame. */
  size: number;
  /** Angle between the line of sight and a straight-on view, in degrees. 0 = frontal. */
  viewAngle: number;
  /** The whole double ring is inside the frame. */
  inFrame: boolean;
  /** 0 = blurred, 1 = crisp. */
  sharpness: number;
  /** Mean brightness of the board, 0..1. */
  brightness: number;
  /** Share of the board that is blown out, 0..1. */
  glare: number;
}

export interface BoardDetection {
  homography: Homography;
  /** How well the rings and segments fit, 0..1. From BOARD_LOCK_CONFIDENCE on it can be used. */
  confidence: number;
  quality: BoardQuality;
}

export interface Hit {
  /** 0 = miss, 1-20, 25 = bull. */
  score: number;
  multiplier: 1 | 2 | 3;
}

export interface DetectedDart extends Hit {
  /** Where the tip is in the board. */
  position: BoardPoint;
  /** How sure the engine is about the segment, 0..1. */
  confidence: number;
  /** Neighbouring segments the dart may be in instead, most likely first. Empty when it is clear. */
  alternatives: Hit[];
}

/**
 * settling  waiting for a still picture to compare with
 * ready     watching for the next dart
 * motion    something moves in front of the board
 * blocked   something has been in front of the board for a while
 * lost      the board is no longer where it was calibrated
 */
export type TrackerPhase = "settling" | "ready" | "motion" | "blocked" | "lost";

export type TrackerEvent =
  | { type: "dart"; dart: DetectedDart }
  /** All darts have been pulled out of the board. */
  | { type: "cleared" }
  /** The camera or board was nudged and the engine followed it. */
  | { type: "moved"; homography: Homography };

export interface TrackerUpdate {
  phase: TrackerPhase;
  events: TrackerEvent[];
  /** Darts the tracker believes are in the board right now. */
  dartsInBoard: number;
  /** Straight view of the board; only with a "dart" event. */
  view?: BoardView;
}

export interface VisionClient {
  /**
   * Finds the board anywhere in the frame. `previous` speeds it up and keeps the
   * orientation when the board is still about there (phone held in hand).
   * Without it the segment nearest to straight up is taken for the 20.
   */
  detectBoard(frame: Frame, previous?: Homography): Promise<BoardDetection | null>;
  /** Fine-tunes a roughly placed homography (dragged handles) to the rings. Never makes it worse. */
  refineBoard(frame: Frame, homography: Homography): Promise<BoardDetection>;
  /** The straight view of the board, e.g. as the picture of the empty board. */
  rectify(frame: Frame, homography: Homography): Promise<BoardView>;
  /** Reads all darts in one picture by comparing it with the empty board; lighting and viewpoint may differ. */
  readDarts(frame: Frame, homography: Homography, empty: BoardView): Promise<{ darts: DetectedDart[]; view: BoardView }>;
  /** Starts live tracking (mounted camera). `empty` tells darts already in the board from the board itself. */
  startTracking(homography: Homography, empty: BoardView | null): Promise<void>;
  /** Next frame of the live picture, about 10 per second. */
  track(frame: Frame, timeMs: number): Promise<TrackerUpdate>;
  stopTracking(): Promise<void>;
  dispose(): void;
}
