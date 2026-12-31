import { describe, expect, it } from "vitest";
import {
  applyChanges,
  ChatMessage,
  claimPending,
  cleanText,
  createPending,
  dayLabel,
  fitGif,
  hasReacted,
  mergeMessages,
  PendingMessage,
  placePending,
  splitLinks,
  toRows,
  withNewestPage,
} from "./chat";

const message = (id: number, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id,
  senderId: 1,
  text: `${id}`,
  gif: null,
  sentAt: new Date(2026, 11, 26, 12, id).toISOString(),
  deleted: false,
  reactions: [],
  ...extra,
});
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => message(from + i));
const ids = (messages: ChatMessage[]) => messages.map((m) => m.id);

describe("mergeMessages", () => {
  it("keeps the order and replaces changed messages", () => {
    const merged = mergeMessages([message(1), message(3)], [message(2), message(3, { text: "edited" })]);
    expect(ids(merged)).toEqual([1, 2, 3]);
    expect(merged[2].text).toBe("edited");
  });

  it("remembers which pending message a message was", () => {
    const [merged] = mergeMessages([message(1, { localId: -4 })], [message(1, { text: "edited" })]);
    expect(merged).toMatchObject({ text: "edited", localId: -4 });
  });
});

const pending = (id: number, text: string, extra: Partial<PendingMessage> = {}): PendingMessage => ({
  ...createPending(id, 1, { text, gif: null }, undefined),
  ...extra,
});

describe("createPending", () => {
  it("is never dated before the message it follows", () => {
    const now = new Date(2026, 11, 26, 12, 0);
    const draft = { text: "hi", gif: null };
    expect(createPending(-1, 1, draft, message(5), now).sentAt).toBe(message(5).sentAt);
    expect(createPending(-1, 1, draft, undefined, now).sentAt).toBe(now.toISOString());
  });
});

describe("placePending", () => {
  it("keeps the order of messages on their way and failed ones below them", () => {
    let list = placePending([], pending(-1, "a"));
    list = placePending(list, pending(-2, "b"));
    list = placePending(list, pending(-1, "a", { error: "Not sent" }));
    expect(ids(list)).toEqual([-2, -1]);
    list = placePending(list, pending(-3, "c"));
    expect(ids(list)).toEqual([-2, -3, -1]);
    list = placePending(list, pending(-1, "a")); // sent again
    expect(ids(list)).toEqual([-2, -3, -1]);
    expect(list[2].error).toBeUndefined();
  });
});

describe("claimPending", () => {
  const sending = [pending(-1, "ok"), pending(-2, "ok")];

  it("takes over the first pending message only", () => {
    const result = claimPending(sending, range(1, 3), [message(4, { text: "ok" })]);
    expect(ids(result.pending)).toEqual([-2]);
    expect(result.incoming[0]).toMatchObject({ id: 4, localId: -1 });
  });

  it("ignores old messages, those of others and other texts", () => {
    for (const incoming of [
      message(3, { text: "ok" }),
      message(4, { text: "ok", senderId: 2 }),
      message(4, { text: "okay" }),
    ]) {
      expect(claimPending(sending, range(1, 3), [incoming])).toEqual({ pending: sending, incoming: [incoming] });
    }
  });

  it("leaves failed messages alone", () => {
    const failed = [pending(-1, "ok", { error: "Not sent" })];
    expect(claimPending(failed, [], [message(1, { text: "ok" })]).pending).toBe(failed);
  });
});

describe("applyChanges", () => {
  it("shows reactions and deletions before the server knows", () => {
    const messages = [message(1, { reactions: [{ emoji: "🎯", userIds: [2] }] }), message(2)];
    const [first, second] = applyChanges(
      messages,
      [
        { messageId: 1, kind: "react", emoji: "🎯", active: true },
        { messageId: 1, kind: "react", emoji: "🔥", active: true },
        { messageId: 1, kind: "react", emoji: "🔥", active: false },
        { messageId: 2, kind: "delete" },
      ],
      1
    );
    expect(first.reactions).toEqual([{ emoji: "🎯", userIds: [2, 1] }]);
    expect(second).toMatchObject({ deleted: true, text: null });
  });

  it("changes nothing that has already arrived", () => {
    const known = message(1, { reactions: [{ emoji: "🎯", userIds: [1] }] });
    expect(applyChanges([known], [{ messageId: 1, kind: "react", emoji: "🎯", active: true }], 1)[0]).toBe(known);
  });
});

describe("cleanText", () => {
  it("trims and drops control characters but keeps line breaks", () => {
    expect(cleanText("  a\r\nb\u0007\t ")).toBe("a\nb");
    expect(cleanText(" \n ")).toBe("");
  });
});

describe("withNewestPage", () => {
  it("takes the page when nothing is known", () => {
    const page = { messages: range(5, 8), hasMore: true };
    expect(withNewestPage(undefined, page)).toBe(page);
    expect(withNewestPage({ messages: [], hasMore: false }, page)).toBe(page);
  });

  it("keeps older messages that were already loaded", () => {
    const thread = withNewestPage({ messages: range(1, 6), hasMore: false }, { messages: range(5, 8), hasMore: true });
    expect(ids(thread.messages)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(thread.hasMore).toBe(false);
  });

  it("starts over when messages in between are missing", () => {
    const thread = withNewestPage({ messages: range(1, 3), hasMore: false }, { messages: range(6, 8), hasMore: true });
    expect(ids(thread.messages)).toEqual([6, 7, 8]);
    expect(thread.hasMore).toBe(true);
  });

  it("knows the start of the chat when the page reaches it", () => {
    const thread = withNewestPage({ messages: range(3, 3), hasMore: true }, { messages: range(1, 4), hasMore: false });
    expect(ids(thread.messages)).toEqual([1, 2, 3, 4]);
    expect(thread.hasMore).toBe(false);
  });
});

describe("toRows", () => {
  it("groups quick messages of one sender and separates days", () => {
    const at = (day: number, hour: number, minute: number) => new Date(2026, 11, day, hour, minute).toISOString();
    const rows = toRows([
      message(1, { sentAt: at(25, 23, 58) }),
      message(2, { sentAt: at(25, 23, 59) }),
      message(3, { sentAt: at(26, 0, 0) }),
      message(4, { sentAt: at(26, 0, 1), senderId: 2 }),
      message(5, { sentAt: at(26, 0, 30), senderId: 2 }),
    ]);
    expect(rows.map((r) => r.startsDay)).toEqual([true, false, true, false, false]);
    expect(rows.map((r) => r.startsGroup)).toEqual([true, false, true, true, true]);
  });
});

describe("dayLabel", () => {
  it("names today and yesterday, also across a month", () => {
    const now = new Date(2027, 0, 1, 9);
    expect(dayLabel(new Date(2027, 0, 1, 1).toISOString(), now)).toBe("Today");
    expect(dayLabel(new Date(2026, 11, 31, 23).toISOString(), now)).toBe("Yesterday");
    expect(dayLabel(new Date(2026, 11, 30).toISOString(), now)).toContain("2026");
  });
});

describe("splitLinks", () => {
  it("finds addresses and leaves the punctuation in the text", () => {
    expect(splitLinks("see https://dartz.example/lobby?id=AB, ok?")).toEqual([
      { text: "see " },
      { text: "https://dartz.example/lobby?id=AB", href: "https://dartz.example/lobby?id=AB" },
      { text: ", ok?" },
    ]);
  });

  it("never links anything but http and https", () => {
    for (const text of ["javascript:alert(1)", "data:text/html,x", "no link", "https://"]) {
      expect(splitLinks(text)).toEqual([{ text }]);
    }
  });
});

describe("fitGif", () => {
  it("shrinks large GIFs in proportion and leaves small ones", () => {
    const fit = (width: number, height: number) => fitGif({ url: "", width, height });
    expect(fit(480, 270)).toEqual({ width: 240, height: 135 });
    expect(fit(200, 800)).toEqual({ width: 60, height: 240 });
    expect(fit(120, 90)).toEqual({ width: 120, height: 90 });
  });
});

describe("hasReacted", () => {
  it("looks at the emoji and the user", () => {
    const m = message(1, { reactions: [{ emoji: "🎯", userIds: [2] }] });
    expect(hasReacted(m, "🎯", 2)).toBe(true);
    expect(hasReacted(m, "🎯", 1)).toBe(false);
    expect(hasReacted(m, "🔥", 2)).toBe(false);
    expect(hasReacted(m, "🎯", undefined)).toBe(false);
  });
});
