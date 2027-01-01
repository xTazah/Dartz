import { describe, expect, it, vi } from "vitest";
import { Outbox, Report } from "./outbox";

const dart = (score: number, turn = "a") => ({ turn, type: "dart", score }) as Report;
const settled = () => new Promise((r) => setTimeout(r, 0));

describe("Outbox", () => {
  it("sends in order, also what comes in while sending", async () => {
    const sent: number[] = [];
    const box = new Outbox(async (e) => {
      await Promise.resolve();
      sent.push(e.score);
    });
    [1, 2, 3].forEach((n) => box.add(dart(n)));
    await settled();
    expect(sent).toEqual([1, 2, 3]);
  });

  it("keeps what could not be sent for the next flush", async () => {
    const send = vi.fn<(e: Report) => Promise<void>>().mockRejectedValueOnce(new Error("offline")).mockResolvedValue();
    const box = new Outbox(send);
    box.add(dart(1));
    await settled();
    box.add(dart(2));
    await settled();
    expect(send.mock.calls.map(([e]) => e.score)).toEqual([1, 1, 2]);
  });

  it("drops darts of a turn that is over", async () => {
    const send = vi.fn<(e: Report) => Promise<void>>().mockRejectedValueOnce(new Error("offline")).mockResolvedValue();
    const box = new Outbox(send);
    box.add(dart(1, "a"));
    await settled();
    box.keepOnly("b");
    box.add(dart(2, "b"));
    await settled();
    expect(send.mock.calls.map(([e]) => e.score)).toEqual([1, 2]);
  });
});
