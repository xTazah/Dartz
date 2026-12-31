/** A chat that can be on screen: with a friend, or the one of the current lobby. */
export type ChatTarget = { kind: "friend"; friendId: number } | { kind: "lobby" };

export interface ChatTabs {
  /** The selected tab; null while the chat is closed. */
  target: ChatTarget | null;
  /** Friends with a tab, in the order they were opened. The lobby's tab is always there while in a lobby. */
  friendTabs: number[];
  /** Only a button is left, which brings the selected tab back. */
  minimized: boolean;
}

export const NO_TABS: ChatTabs = { target: null, friendTabs: [], minimized: false };

export const isSameChat = (a: ChatTarget | null, b: ChatTarget | null): boolean =>
  a?.kind === "friend" ? b?.kind === "friend" && a.friendId === b.friendId : a?.kind === b?.kind;

export function openTab({ friendTabs }: ChatTabs, target: ChatTarget): ChatTabs {
  const isNew = target.kind === "friend" && !friendTabs.includes(target.friendId);
  return { target, friendTabs: isNew ? [...friendTabs, target.friendId] : friendTabs, minimized: false };
}

/** A tab for someone who wrote, without leaving the selected one. Nothing opens while the chat is closed. */
export function addBackgroundTab(tabs: ChatTabs, friendId: number): ChatTabs {
  if (!tabs.target || tabs.friendTabs.includes(friendId)) return tabs;
  return { ...tabs, friendTabs: [...tabs.friendTabs, friendId] };
}

/** Closing the selected tab selects the next one, or the one before it at the end. */
export function closeTab(tabs: ChatTabs, friendId: number, inLobby: boolean): ChatTabs {
  const index = tabs.friendTabs.indexOf(friendId);
  if (index < 0) return tabs;
  const friendTabs = tabs.friendTabs.filter((id) => id !== friendId);
  if (!isSameChat(tabs.target, { kind: "friend", friendId })) return { ...tabs, friendTabs };

  const neighbour = friendTabs[index] ?? friendTabs[index - 1];
  if (neighbour !== undefined) return { ...tabs, friendTabs, target: { kind: "friend", friendId: neighbour } };
  return inLobby ? { ...tabs, friendTabs, target: { kind: "lobby" } } : NO_TABS;
}

/** The lobby was left, and its tab goes with it. */
export function closeLobbyTab(tabs: ChatTabs): ChatTabs {
  if (tabs.target?.kind !== "lobby") return tabs;
  const [friendId] = tabs.friendTabs;
  return friendId === undefined ? NO_TABS : { ...tabs, target: { kind: "friend", friendId } };
}

// ==================== RELOADING THE PAGE ====================

export const serializeTabs = (userId: number, { target, friendTabs, minimized }: ChatTabs): string =>
  JSON.stringify({ userId, target, friendTabs, minimized });

/** The tabs of this user before the reload. The lobby has to be joined again, so its tab can't be selected. */
export function parseTabs(stored: string | null, userId: number): ChatTabs {
  try {
    const { userId: owner, target, friendTabs, minimized } = JSON.parse(stored ?? "null") ?? {};
    if (owner !== userId || !target || !Array.isArray(friendTabs) || !friendTabs.every(Number.isInteger)) {
      return NO_TABS;
    }
    const tabs: ChatTabs = { target, friendTabs, minimized: minimized === true };
    if (target.kind === "lobby") return { ...closeLobbyTab(tabs), minimized: friendTabs.length > 0 };
    return friendTabs.includes(target.friendId) ? tabs : NO_TABS;
  } catch {
    return NO_TABS;
  }
}
