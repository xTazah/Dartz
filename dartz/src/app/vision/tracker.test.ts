import { describe, expect, it } from "vitest";
import { hitAt } from "./board";
import { rectify } from "./rectify";
import { cameraAt, drawBoard, type Picture } from "./syntheticBoard";
import { Tracker } from "./tracker";
import type { TrackerEvent } from "./types";

const camera = cameraAt(35, 60);
const first = { tip: { x: 0.03, y: 0.6 } };
const second = { tip: { x: 0.4, y: -0.55 } };

/** A tracker with its clock and a memory of what it has reported. */
function setUp(empty = rectify(drawBoard({ camera }), camera.homography)) {
  const tracker = new Tracker(camera.homography, empty);
  let frame = 0;
  /** The worker hands the picture over with the result, after which the tracker can no longer read it. */
  const track = (picture: ReturnType<typeof drawBoard>, at: number) => {
    const result = tracker.track(picture, at * 100);
    if (result.view) structuredClone(result.view.data, { transfer: [result.view.data.buffer] });
    return result;
  };
  return (picture: Picture, frames = 5) => {
    const events: TrackerEvent[] = [];
    // A few pictures with noise of their own are enough to look like a live camera.
    const live = [0, 1].map((k) => drawBoard({ camera, seed: 7 + k, ...picture }));
    let last = track(live[0], frame);
    events.push(...last.events);
    for (let i = 1; i < frames; i++) {
      last = track(live[i % 2], frame + i);
      events.push(...last.events);
    }
    frame += frames;
    return { events, phase: last.phase, dartsInBoard: last.dartsInBoard };
  };
}

describe("Tracker", () => {
  it("reports every dart once and the takeout after the hand has left", () => {
    const show = setUp();
    expect(show({})).toEqual({ events: [], phase: "ready", dartsInBoard: 0 });

    const one = show({ darts: [first] });
    expect(one.events).toHaveLength(1);
    expect(one.events[0]).toMatchObject({ type: "dart", dart: hitAt(first.tip) });
    expect(show({ darts: [first] }).events).toEqual([]);

    const two = show({ darts: [first, second] });
    expect(two.events).toHaveLength(1);
    expect(two.events[0]).toMatchObject({ type: "dart", dart: hitAt(second.tip) });
    expect(two.dartsInBoard).toBe(2);

    expect(show({ darts: [first, second], coveredTo: 0.6 }).events).toEqual([]);
    expect(show({})).toEqual({ events: [{ type: "cleared" }], phase: "ready", dartsInBoard: 0 });
  });

  it("tells pulling one dart from pulling all", () => {
    const show = setUp();
    show({});
    show({ darts: [first] });
    show({ darts: [first, second] });
    show({ darts: [first, second], coveredTo: 0.6 });
    expect(show({ darts: [first] })).toEqual({ events: [], phase: "ready", dartsInBoard: 1 });
  });

  it("counts darts that were there from the start without reporting them", () => {
    const show = setUp();
    expect(show({ darts: [first] })).toEqual({ events: [], phase: "ready", dartsInBoard: 1 });
    show({ darts: [first], coveredTo: 0.6 });
    expect(show({}).events).toEqual([{ type: "cleared" }]);
  });

  it("ignores lights going on and off", () => {
    const show = setUp();
    show({});
    expect(show({ light: [0.6, 0.55, 0.45] }, 20).events).toEqual([]);
    expect(show({ light: [0.6, 0.55, 0.45], darts: [first] }).events).toHaveLength(1);
    expect(show({ darts: [first] }, 20).events).toEqual([]);
  });

  it("follows the camera when it is nudged, and finds the board again after losing it", () => {
    const show = setUp();
    show({});
    const nudged = cameraAt(36, 61, { roll: 1, aim: { x: 0.06, y: 0.03 } });
    const moved = show({ camera: nudged }, 25);
    expect(moved.events.map((e) => e.type)).toEqual(["moved"]);
    expect(show({ camera: nudged, darts: [first] }).events[0]).toMatchObject({ type: "dart", dart: hitAt(first.tip) });

    expect(show({ camera: cameraAt(20, 0, { aim: { x: 8, y: 0 } }) }, 30)).toMatchObject({ events: [], phase: "lost" });
    expect(show({ camera: nudged, darts: [first] }, 25)).toMatchObject({ phase: "ready", dartsInBoard: 1 });
  });
});
