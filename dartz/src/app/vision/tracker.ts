import { VIEW_EXTENT } from "./board";
import { commonDifference, difference, relight, wholeView, type Difference, type Region } from "./compare";
import { detectBoard, drift, followBoard, placementDistance } from "./detectBoard";
import { alongDart, gatherEvidence, type Evidence, type Streak } from "./findDarts";
import { locateDarts, type LocatedDart } from "./locateDarts";
import { commonChange, compareSnapshots, GRID, MotionGrid, snapshotOfView, type Snapshot } from "./motionGrid";
import { cameraPose, type CameraPose } from "./pose";
import { rectify } from "./rectify";
import { scoreTip } from "./scoreTip";
import type { BoardView, Frame, Homography, TrackerEvent, TrackerPhase, TrackerUpdate } from "./types";

/** Fewer changed cells than this are noise as well. */
const FEW_CELLS = 5;
/** Consecutive frames without movement before the picture is looked at. */
const STILL_FRAMES = 2;
/** And for how long: in dim light a camera may deliver the same picture twice while a dart still wobbles. */
const STILL_MS = 250;
/** Share of the board that a hand covers, but a dart does not. */
const HAND = 0.07;
/** Movement for longer than this means that somebody stands in the way. */
const BLOCKED_MS = 1500;
/** Something new that is not a dart becomes part of the picture after this time. */
const ACCEPT_MS = 1200;
/** Smallest move of the board that is followed, in frame widths, and the smallest that is reported. */
const SHIFT = 0.0006;
const REPORTED_SHIFT = 0.004;
const RETRY_MS = 1000;
const LOOK_AGAIN_MS = 350;
/** Tolerance in pixels for comparing pictures of a camera that has not moved. */
const REACH = 1;

/** Follows the live picture of a mounted camera. */
export class Tracker {
  private grid: MotionGrid | null = null;
  private pose: CameraPose | null = null;
  private previous: Snapshot | null = null;
  /** The last picture in which everything was accounted for. */
  private known: { snapshot: Snapshot; view: BoardView } | null = null;
  /** Whether the picture of the empty board is from where the camera is now. */
  private sameCamera = false;
  private emptySnapshot: Snapshot | null = null;
  private darts: LocatedDart[] = [];
  private still = 0;
  private movingSince: number | null = null;
  private stillSince = 0;
  private handSeen = false;
  private lost = false;
  private lastTry = -Infinity;
  /** Last look that could not explain what is new. */
  private lastLook = -Infinity;

  constructor(
    private homography: Homography,
    private empty: BoardView | null
  ) {}

  track(frame: Frame, timeMs: number): TrackerUpdate {
    const events: TrackerEvent[] = [];
    if (this.lost) {
      if (timeMs - this.lastTry >= RETRY_MS) this.searchBoard(frame, timeMs, events);
      return this.update(this.lost ? "lost" : "settling", events);
    }
    if (!this.grid?.fits(frame)) this.place(frame);
    const now = this.grid!.snapshot(frame);
    const movement = this.previous && compareSnapshots(now, this.previous);
    this.previous = now;
    if (!movement || movement.count > FEW_CELLS) {
      this.still = 0;
      this.movingSince ??= timeMs;
      this.stillSince = timeMs;
      this.lastLook = -Infinity;
      if (!this.known) return this.update("settling", events);
      if (compareSnapshots(now, this.known.snapshot).share > HAND) this.handSeen = true;
      return this.update(timeMs - this.movingSince > BLOCKED_MS ? "blocked" : "motion", events);
    }
    this.still++;
    if (this.still < STILL_FRAMES || timeMs - this.stillSince < STILL_MS) return this.update(this.known ? "motion" : "settling", events);

    if (!this.known) {
      this.begin(frame, now);
      return this.update("ready", events);
    }
    const change = compareSnapshots(now, this.known.snapshot);
    if (change.count <= FEW_CELLS) {
      this.movingSince = null;
      return this.update("ready", events);
    }
    // Several darts that were pulled at once change as much as a hand does.
    if (commonChange(change, compareSnapshots(now, this.emptySnapshot!)).share > HAND) {
      this.handSeen = true;
      if (timeMs - this.stillSince > ACCEPT_MS && timeMs - this.lastTry >= RETRY_MS) this.searchBoard(frame, timeMs, events);
      return this.update(this.lost ? "lost" : "blocked", events);
    }
    if (timeMs - this.lastLook < LOOK_AGAIN_MS) return this.update("ready", events);
    // A dart that lands, or somebody at the camera, may shift the picture a little.
    const board = drift(frame, this.homography) > SHIFT ? followBoard(frame, this.homography) : null;
    const moved = board !== null && this.follow(frame, board.homography, events);
    const view = this.look(frame, moved ? null : now, timeMs, events);
    return this.update("ready", events, view);
  }

  /** Adjusts to a new place of the board; false when it is where it was. */
  private follow(frame: Frame, homography: Homography, events: TrackerEvent[]): boolean {
    const distance = placementDistance(homography, this.homography);
    if (distance < SHIFT) return false;
    if (distance > REPORTED_SHIFT) events.push({ type: "moved", homography });
    this.homography = homography;
    this.sameCamera = false;
    this.place(frame);
    return true;
  }

  private update(phase: TrackerPhase, events: TrackerEvent[], view?: BoardView): TrackerUpdate {
    const result: TrackerUpdate = { phase, events, dartsInBoard: this.darts.length };
    // A copy: the worker gives it away, but the next dart is compared with this picture.
    if (view && events.some((e) => e.type === "dart")) result.view = { ...view, data: view.data.slice() };
    return result;
  }

  private place(frame: Frame): void {
    this.grid = new MotionGrid(this.homography, frame);
    this.pose = cameraPose(this.homography, frame.height / frame.width);
    this.previous = null;
  }

  private takeAsEmpty(view: BoardView, snapshot: Snapshot): void {
    this.empty = view;
    this.emptySnapshot = snapshot;
    this.sameCamera = true;
  }

  /** First still picture: whatever is in the board already was not thrown now. */
  private begin(frame: Frame, snapshot: Snapshot): void {
    const view = rectify(frame, this.homography);
    if (this.empty) {
      const reference = relight(this.empty, view);
      this.darts = this.locate(view, reference, difference(view, reference, 2));
      if (!this.darts.length) this.takeAsEmpty(view, snapshot);
      else this.emptySnapshot = snapshotOfView(this.empty);
    } else this.takeAsEmpty(view, snapshot);
    this.known = { snapshot, view };
    this.movingSince = null;
    this.handSeen = false;
  }

  /**
   * Something small is different from before: a dart was thrown, moved or pulled.
   * Without a snapshot the board has moved and only the empty board is left to compare with.
   */
  private look(frame: Frame, now: Snapshot | null, timeMs: number, events: TrackerEvent[]): BoardView {
    const snapshot = now ?? this.grid!.snapshot(frame);
    const view = rectify(frame, this.homography);
    const region = now ? regionOf(compareSnapshots(now, this.known!.snapshot).cells, view.size) : wholeView(view.size);
    const empty = relight(this.empty!, view, region);
    const fromEmpty = difference(view, empty, this.sameCamera ? REACH : 2, region);
    // What a pulled dart uncovers is new as well, but it is as in the empty board.
    const fresh = now ? commonDifference(difference(view, relight(this.known!.view, view, region), REACH, region), fromEmpty) : fromEmpty;

    const evidence = gatherEvidence(fromEmpty);
    const hadDarts = this.darts.length > 0;
    this.darts = this.darts.filter((d) => isThere(evidence, region, d.streak, this.pose!));
    const added = this.locate(view, empty, fresh).filter(
      (d, i, all) =>
        // Two darts hardly ever land between two looks; a faint second one is a rest of the first.
        (i === 0 || (d.streak.score > 0.8 && d.streak.gain > all[0].streak.gain * 0.6)) &&
        !this.darts.some((o) => Math.hypot(o.tip.x - d.tip.x, o.tip.y - d.tip.y) < (now ? 0.02 : 0.05))
    );
    for (const dart of added) {
      this.darts.push(dart);
      events.push({ type: "dart", dart: scoreTip(dart, this.pose!) });
    }
    if (added.length) this.handSeen = false;
    else if (!this.darts.length && this.handSeen) {
      if (hadDarts) events.push({ type: "cleared" });
      this.handSeen = false;
      this.takeAsEmpty(view, snapshot);
    } else if (now && timeMs - this.stillSince < ACCEPT_MS) {
      this.lastLook = timeMs;
      return view;
    }
    this.known = { snapshot, view };
    this.movingSince = null;
    return view;
  }

  private locate(view: BoardView, reference: BoardView, changes: Difference): LocatedDart[] {
    return locateDarts({ view, reference, changes, pose: this.pose!, sameCamera: this.sameCamera }, 3);
  }

  /** The picture is still but not as it was: the camera may have been moved. */
  private searchBoard(frame: Frame, timeMs: number, events: TrackerEvent[]): void {
    this.lastTry = timeMs;
    const found = detectBoard(frame, this.homography);
    if (!found || found.confidence < 0.7) {
      this.lost = true;
      return;
    }
    const wasLost = this.lost;
    this.lost = false;
    if (this.follow(frame, found.homography, events) || wasLost) this.look(frame, null, timeMs, events);
  }
}

/** The part of the view that has changed, with some room around it. */
function regionOf(cells: Uint8Array, size: number): Region {
  let [left, top, right, bottom] = [GRID, GRID, 0, 0];
  for (let i = 0; i < cells.length; i++) {
    // Single cells are noise.
    if (!cells[i] || !(cells[i - 1] || cells[i + 1] || cells[i - GRID] || cells[i + GRID])) continue;
    const x = i % GRID;
    const y = (i - x) / GRID;
    left = Math.min(left, x);
    right = Math.max(right, x + 1);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y + 1);
  }
  const cell = size / GRID;
  const room = 5;
  return {
    left: Math.floor(Math.max(0, left - room) * cell),
    top: Math.floor(Math.max(0, top - room) * cell),
    right: Math.ceil(Math.min(GRID, right + room) * cell),
    bottom: Math.ceil(Math.min(GRID, bottom + room) * cell),
  };
}

/** Whether most of a dart can still be seen. */
function isThere({ size, value }: Evidence, region: Region, streak: Streak, pose: CameraPose): boolean {
  const scale = size / (2 * VIEW_EXTENT);
  let [seen, all] = [0, 0];
  for (let s = 0.17; s < 0.8; s += 0.03) {
    const p = alongDart(streak, s, pose);
    const [x, y] = [Math.floor(p.x * scale + size / 2), Math.floor(size / 2 - p.y * scale)];
    if (x < 1 || y < 1 || x >= size - 1 || y >= size - 1) continue;
    all++;
    // Nothing has changed there. The region is in pixels of the full view.
    if (x * 2 <= region.left + 1 || y * 2 <= region.top + 1 || x * 2 >= region.right - 3 || y * 2 >= region.bottom - 3) {
      seen++;
      continue;
    }
    const i = y * size + x;
    if (Math.max(value[i], value[i - 1], value[i + 1], value[i - size], value[i + size]) > 0.3) seen++;
  }
  return seen > all * 0.45;
}
