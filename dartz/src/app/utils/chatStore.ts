import { create } from "zustand";
import { toast } from "sonner";
import ChatService from "../services/backend/chatService";
import { queryCache } from "../services/backend/queryCache";
import { getApiErrorMessage } from "../services/backend/playerService";
import {
  deleteLobbyMessage,
  getLobbyChat,
  reactToLobbyMessage,
  sendLobbyMessage,
  signalConversationRead,
  signalDirectMessage,
} from "../services/gameServer/chatService";
import { ChatDraft, ChatMessage, mergeMessages, previewOf, Thread, withNewestPage } from "./chat";
import { useFriendsStore } from "./globalStore";
import { withHubToast } from "./hubError";
import { getPreferences } from "./preferencesStore";
import { ConnectedPlayer } from "./types";

/** The chat on screen: with a friend, or the one of the current lobby. */
export type ChatTarget = { kind: "friend"; friendId: number } | { kind: "lobby" };

interface LobbyThread {
  id: string;
  messages: ChatMessage[];
  unread: number;
}

interface ChatState {
  target: ChatTarget | null;
  /** Loaded conversations by friend id. */
  threads: Record<number, Thread | undefined>;
  /** Unread direct messages by friend id. */
  unread: Record<number, number | undefined>;
  lobby: LobbyThread | null;
  /** Everyone seen in the current lobby, by user id. */
  lobbyPeople: Record<number, { name: string; picture?: string | null } | undefined>;
}

const EMPTY: ChatState = { target: null, threads: {}, unread: {}, lobby: null, lobbyPeople: {} };

export const useChatStore = create<ChatState>(() => EMPTY);
const { getState: get, setState: set } = useChatStore;

const chatService = new ChatService();

/** Unsent text by chat, so closing the panel to throw a dart doesn't lose it. */
export const drafts = new Map<string, string>();

/** Newest message a friend's notification was shown for. */
const notified = new Map<number, number>();

// Chats belong to the signed-in user, so they go when the user changes.
queryCache.onClear(() => {
  set(EMPTY);
  drafts.clear();
  notified.clear();
});

export const selectTotalUnread = (s: ChatState): number =>
  Object.values(s.unread).reduce<number>((sum, n) => sum + (n ?? 0), 0);

export const openChat = (target: ChatTarget) => set({ target });
export const closeChat = () => set({ target: null });

const pageVisible = () => document.visibilityState === "visible";

export const isReadingFriend = (friendId: number): boolean => {
  const { target } = get();
  return pageVisible() && target?.kind === "friend" && target.friendId === friendId;
};
const isReadingLobby = () => pageVisible() && get().target?.kind === "lobby";

function notify(id: string, sender: string, message: ChatMessage, target: ChatTarget) {
  if (!getPreferences().chatNotifications) return;
  // One per chat: a newer message replaces the older one.
  toast(sender, {
    id,
    description: previewOf(message).slice(0, 120),
    action: { label: "Open", onClick: () => openChat(target) },
  });
}

// ==================== DIRECT MESSAGES ====================

function putMessages(friendId: number, messages: ChatMessage[]) {
  set((s) => {
    const thread = s.threads[friendId];
    if (!thread) return s; // not opened yet; it is loaded then
    return {
      threads: { ...s.threads, [friendId]: { ...thread, messages: mergeMessages(thread.messages, messages) } },
    };
  });
}

let latestUnreadRequest = 0;

export async function loadUnread(): Promise<void> {
  const request = ++latestUnreadRequest;
  try {
    const { data } = await chatService.getUnread();
    if (request !== latestUnreadRequest) return;
    set({
      unread: Object.fromEntries((data as { friendId: number; count: number }[]).map((u) => [u.friendId, u.count])),
    });
  } catch {
    // Only the badges are missing; logged by the service.
  }
}

/** Loads the newest messages; rejects if that fails. */
export async function loadThread(friendId: number): Promise<void> {
  const { data } = await chatService.getMessages(friendId);
  set((s) => ({ threads: { ...s.threads, [friendId]: withNewestPage(s.threads[friendId], data) } }));
}

export async function loadOlder(friendId: number): Promise<void> {
  const oldest = get().threads[friendId]?.messages[0];
  if (!oldest) return;
  try {
    const page: Thread = (await chatService.getMessages(friendId, oldest.id)).data;
    set((s) => {
      const thread = s.threads[friendId];
      if (!thread) return s;
      return {
        threads: {
          ...s.threads,
          [friendId]: { messages: mergeMessages(thread.messages, page.messages), hasMore: page.hasMore },
        },
      };
    });
  } catch (error) {
    toast.error(getApiErrorMessage(error, "Could not load older messages."));
  }
}

export async function markRead(friendId: number, upToId: number): Promise<void> {
  latestUnreadRequest++; // a running request would bring the badge back
  set((s) => ({ unread: { ...s.unread, [friendId]: 0 } }));
  try {
    await chatService.markRead(friendId, upToId);
    void signalConversationRead(friendId);
  } catch {
    // Stays unread on the server and is counted again next time.
  }
}

export function handleConversationRead(friendId: number) {
  set((s) => ({ unread: { ...s.unread, [friendId]: 0 } }));
}

/** The game server says that a message was sent or changed, here or by the friend. */
export async function handleDirectMessage(friendId: number, messageId: number, isNew: boolean): Promise<void> {
  let message: ChatMessage;
  try {
    message = (await chatService.getMessage(messageId)).data;
  } catch {
    return; // not a message of ours
  }
  putMessages(friendId, [message]);
  if (message.senderId !== friendId) return;

  if (isNew && isReadingFriend(friendId)) {
    void markRead(friendId, message.id);
    return;
  }
  void loadUnread();
  if (!isNew || message.deleted || message.id <= (notified.get(friendId) ?? 0)) return;
  notified.set(friendId, message.id);
  const friend = useFriendsStore.getState().friends?.find((f) => f.user!.id === friendId)?.user;
  if (friend) notify(`chat-${friendId}`, friend.username, message, { kind: "friend", friendId });
}

/** Runs a change of a direct message and passes it on. Returns whether it worked. */
async function changeDirectMessage(
  friendId: number,
  isNew: boolean,
  request: () => Promise<{ data: ChatMessage }>,
  fallback: string
): Promise<boolean> {
  try {
    const { data } = await request();
    putMessages(friendId, [data]);
    void signalDirectMessage(friendId, data.id, isNew);
    return true;
  } catch (error) {
    toast.error(getApiErrorMessage(error, fallback));
    return false;
  }
}

/** Everything the chat panel needs to do, whichever chat it shows. */
export interface ChatActions {
  send: (draft: ChatDraft) => Promise<boolean>;
  react: (messageId: number, emoji: string, active: boolean) => Promise<boolean>;
  remove: (messageId: number) => Promise<boolean>;
}

export const friendChatActions = (friendId: number): ChatActions => ({
  send: (draft) =>
    changeDirectMessage(friendId, true, () => chatService.send(friendId, draft), "Could not send the message."),
  react: (id, emoji, active) =>
    changeDirectMessage(friendId, false, () => chatService.react(id, emoji, active), "Could not react."),
  remove: (id) => changeDirectMessage(friendId, false, () => chatService.remove(id), "Could not delete the message."),
});

// ==================== LOBBY CHAT ====================

const succeeded = (call: () => Promise<void>, fallback: string) =>
  withHubToast(() => call().then(() => true), fallback).then((ok) => ok === true);

/** The changes come back as events, like those of everyone else. */
export const lobbyChatActions = (lobbyId: string): ChatActions => ({
  send: (draft) => succeeded(() => sendLobbyMessage(lobbyId, draft), "Could not send the message."),
  react: (id, emoji, active) =>
    succeeded(() => reactToLobbyMessage(lobbyId, id, emoji, active), "Could not react."),
  remove: (id) => succeeded(() => deleteLobbyMessage(lobbyId, id), "Could not delete the message."),
});

export function enterLobbyChat(lobbyId: string) {
  set({ lobby: { id: lobbyId, messages: [], unread: 0 }, lobbyPeople: {} });
}

export function setLobbyPeople(people: ConnectedPlayer[]) {
  set((s) => ({
    lobbyPeople: {
      ...s.lobbyPeople,
      ...Object.fromEntries(
        people.map(({ user }) => [user!.id, { name: user!.username, picture: user!.profilePicture }])
      ),
    },
  }));
}

export function leaveLobbyChat() {
  set((s) => ({ lobby: null, target: s.target?.kind === "lobby" ? null : s.target }));
}

/** What was said before joining, or while the connection was gone. */
export async function loadLobbyChat(lobbyId: string): Promise<void> {
  try {
    const messages = await getLobbyChat(lobbyId);
    set((s) =>
      s.lobby?.id === lobbyId
        ? { lobby: { ...s.lobby, messages: mergeMessages(s.lobby.messages, messages) } }
        : s
    );
  } catch (error) {
    console.warn("Could not load the lobby chat", error);
  }
}

export function markLobbyRead() {
  set((s) => (s.lobby?.unread ? { lobby: { ...s.lobby, unread: 0 } } : s));
}

export function handleLobbyMessage(lobbyId: string, message: ChatMessage, meId: number | undefined) {
  const { lobby } = get();
  if (!lobby || lobby.id !== lobbyId) return;
  const isNew = message.id > (lobby.messages[lobby.messages.length - 1]?.id ?? 0);
  const missed = isNew && message.senderId !== meId && !isReadingLobby();
  set({
    lobby: {
      ...lobby,
      messages: mergeMessages(lobby.messages, [message]),
      unread: lobby.unread + (missed ? 1 : 0),
    },
  });
  if (missed) notify("chat-lobby", message.senderName ?? "Lobby", message, { kind: "lobby" });
}
