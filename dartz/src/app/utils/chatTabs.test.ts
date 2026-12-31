import { describe, expect, it } from "vitest";
import {
  addBackgroundTab,
  ChatTabs,
  ChatTarget,
  closeLobbyTab,
  closeTab,
  NO_TABS,
  openTab,
  parseTabs,
  serializeTabs,
} from "./chatTabs";

const friend = (friendId: number): ChatTarget => ({ kind: "friend", friendId });
const lobby: ChatTarget = { kind: "lobby" };
const tabs = (target: ChatTarget, ...friendTabs: number[]): ChatTabs => ({ target, friendTabs, minimized: false });

describe("openTab", () => {
  it("keeps the order in which chats were opened", () => {
    const opened = [5, 2, 9, 2].reduce((t, id) => openTab(t, friend(id)), NO_TABS);
    expect(opened).toEqual(tabs(friend(2), 5, 2, 9));
  });

  it("brings back a minimized chat", () => {
    expect(openTab({ ...tabs(friend(5), 5), minimized: true }, lobby)).toEqual(tabs(lobby, 5));
  });
});

describe("addBackgroundTab", () => {
  it("doesn't change the selected tab, nor open a closed chat", () => {
    expect(addBackgroundTab(tabs(friend(5), 5), 2)).toEqual(tabs(friend(5), 5, 2));
    expect(addBackgroundTab(tabs(friend(5), 5), 5)).toEqual(tabs(friend(5), 5));
    expect(addBackgroundTab(NO_TABS, 2)).toBe(NO_TABS);
  });
});

describe("closeTab", () => {
  it("selects the neighbour of the selected tab", () => {
    expect(closeTab(tabs(friend(2), 1, 2, 3), 2, false)).toEqual(tabs(friend(3), 1, 3));
    expect(closeTab(tabs(friend(3), 1, 2, 3), 3, true)).toEqual(tabs(friend(2), 1, 2));
  });

  it("keeps the selected tab when another one closes", () => {
    expect(closeTab(tabs(friend(1), 1, 2), 2, false)).toEqual(tabs(friend(1), 1));
  });

  it("falls back to the lobby, or closes the chat", () => {
    expect(closeTab(tabs(friend(1), 1), 1, true)).toEqual(tabs(lobby));
    expect(closeTab(tabs(friend(1), 1), 1, false)).toEqual(NO_TABS);
  });
});

describe("closeLobbyTab", () => {
  it("moves on to the first friend, or closes the chat", () => {
    expect(closeLobbyTab(tabs(lobby, 4, 5))).toEqual(tabs(friend(4), 4, 5));
    expect(closeLobbyTab(tabs(lobby))).toEqual(NO_TABS);
    expect(closeLobbyTab(tabs(friend(5), 4, 5))).toEqual(tabs(friend(5), 4, 5));
  });
});

describe("parseTabs", () => {
  it("restores the tabs of the same user only", () => {
    const before = { ...tabs(friend(5), 4, 5), minimized: true };
    expect(parseTabs(serializeTabs(1, before), 1)).toEqual(before);
    expect(parseTabs(serializeTabs(1, before), 2)).toEqual(NO_TABS);
  });

  it("minimizes the chat if the lobby was selected", () => {
    expect(parseTabs(serializeTabs(1, tabs(lobby, 4)), 1)).toEqual({ ...tabs(friend(4), 4), minimized: true });
    expect(parseTabs(serializeTabs(1, tabs(lobby)), 1)).toEqual(NO_TABS);
  });

  it("survives broken data", () => {
    for (const stored of [null, "", "{", "[]", '{"userId":1}', '{"userId":1,"target":{"kind":"friend"},"friendTabs":[1]}']) {
      expect(parseTabs(stored, 1)).toEqual(NO_TABS);
    }
  });
});
