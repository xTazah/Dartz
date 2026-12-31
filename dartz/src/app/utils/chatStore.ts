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
import {
  ChatDraft,
  ChatMessage,
  claimPending,
  createPending,
  mergeMessages,
  PendingChange,
  PendingMessage,
  placePending,
  previewOf,
  Thread,
  withNewestPage,
} from "./chat";
import {
  addBackgroundTab,
  ChatTabs,
  ChatTarget,
  closeLobbyTab,
  closeTab,
  isSameChat,
  NO_TABS,
  openTab,
  parseTabs,
  serializeTabs,
} from "./chatTabs";
import { useFriendsStore } from "./globalStore";
import { getHubErrorMessage } from "./hubError";
import { getPreferences } from "./preferencesStore";
import { ConnectedPlayer } from "./types";

interface LobbyThread {
  id: string;
  messages: ChatMessage[];
  unread: number;
}

interface ChatState extends ChatTabs {
  /** Loaded conversations by friend id. */
  threads: Record<number, Thread | undefined>;
  /** Unread direct messages by friend id. */
  unread: Record<number, number | undefined>;
  lobby: LobbyThread | null;
  /** Everyone seen in the current lobby, by user id. */
  lobbyPeople: Record<number, { name: string; picture?: string | null } | undefined>;
  /** Messages that are on their way or could not be sent, by chat key. */
  pending: Record<string, PendingMessage[] | undefined>;
  /** Reactions and deletions on their way, by chat key. */
  changes: Record<string, PendingChange[] | undefined>;
}

const EMPTY: ChatState = {
  ...NO_TABS,
  threads: {},
  unread: {},
  lobby: null,
  lobbyPeople: {},
  pending: {},
  changes: {},
};

export const useChatStore = create<ChatState>(() => EMPTY);
const { getState: get, setState: set } = useChatStore;

const chatService = new ChatService();

/** Identifies a chat, for what is kept per chat. */
export const friendKey = (friendId: number) => `friend-${friendId}`;
export const lobbyKey = (lobbyId: string) => `lobby-${lobbyId}`;

/** Unsent text by chat key, so closing the panel to throw a dart doesn't lose it. */
export const drafts = new Map<string, string>();

/** Newest message a friend's notification was shown for. */
const notified = new Map<number, number>();

/** Per browser tab. Holds who has a chat tab, never any messages. */
const TABS_STORAGE_KEY = "dartz-chat-tabs";
let tabsOwner: number | undefined;

function storeTabs(value: string | null) {
  try {
    if (value === null) sessionStorage.removeItem(TABS_STORAGE_KEY);
    else sessionStorage.setItem(TABS_STORAGE_KEY, value);
  } catch {
    // Storage is blocked: the tabs are gone after a reload.
  }
}

/** Brings back the tabs this user had before the page was reloaded, and remembers them from now on. */
export function restoreTabs(userId: number) {
  if (tabsOwner === userId) return;
  tabsOwner = userId;
  try {
    set(parseTabs(sessionStorage.getItem(TABS_STORAGE_KEY), userId));
  } catch {
    // Storage is blocked.
  }
}

useChatStore.subscribe((state, previous) => {
  if (tabsOwner === undefined) return;
  const { target, friendTabs, minimized } = state;
  if (target === previous.target && friendTabs === previous.friendTabs && minimized === previous.minimized) return;
  storeTabs(serializeTabs(tabsOwner, state));
});

// Chats belong to the signed-in user, so they go when the user changes.
queryCache.onClear(() => {
  if (tabsOwner !== undefined) storeTabs(null);
  tabsOwner = undefined;
  set(EMPTY);
  drafts.clear();
  notified.clear();
});

export const selectTotalUnread = (s: ChatState): number =>
  Object.values(s.unread).reduce<number>((sum, n) => sum + (n ?? 0), 0);

/** Selects the tab of this chat, and opens it first if needed. */
export function openChat(target: ChatTarget) {
  set((s) => openTab(s, target));
  // Pop-ups from before have done their job, and cover messages on phones.
  popUps.forEach((id) => toast.dismiss(id));
  popUps.clear();
}
/** Closes the whole panel with all tabs. Unsent text is kept. */
export const closeChat = () => set(NO_TABS);
export const minimizeChat = () => set({ minimized: true });
export function restoreChat() {
  const { target } = get();
  if (target) openChat(target);
}
export const closeFriendTab = (friendId: number) => set((s) => closeTab(s, friendId, s.lobby !== null));

/** Whether this chat is on screen, so that nothing has to point at it. */
const isReading = (chat: ChatTarget): boolean => {
  const { target, minimized } = get();
  return document.visibilityState === "visible" && !minimized && isSameChat(target, chat);
};

/** Pop-ups on screen by chat: a newer message replaces the older one. */
const popUps = new Map<string, string>();

function notify(sender: string, message: ChatMessage, target: ChatTarget) {
  if (!getPreferences().chatNotifications) return;
  const chat = target.kind === "lobby" ? "lobby" : friendKey(target.friendId);
  const id = popUps.get(chat) ?? `chat-${chat}-${message.id}`;
  popUps.set(chat, id);
  // One that is fading out already would take the new message with it.
  const closed = () => void popUps.delete(chat);
  toast(sender, {
    id,
    onAutoClose: closed,
    onDismiss: closed,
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

/** For messages that arrive on their own: own ones among them may still be pending here. */
function claimFrom(s: ChatState, key: string, known: ChatMessage[], messages: ChatMessage[]) {
  const { pending, incoming } = claimPending(s.pending[key] ?? [], known, messages);
  return { incoming, pending: { ...s.pending, [key]: pending } };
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
  set((s) => {
    const known = s.threads[friendId];
    const { incoming, pending } = claimFrom(s, friendKey(friendId), known?.messages ?? [], data.messages);
    return {
      pending,
      threads: { ...s.threads, [friendId]: withNewestPage(known, { ...data, messages: incoming }) },
    };
  });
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

  const target: ChatTarget = { kind: "friend", friendId };
  if (isNew && isReading(target)) {
    void markRead(friendId, message.id);
    return;
  }
  void loadUnread();
  if (!isNew || message.deleted || message.id <= (notified.get(friendId) ?? 0)) return;
  notified.set(friendId, message.id);
  const friend = useFriendsStore.getState().friends?.find((f) => f.user!.id === friendId)?.user;
  if (!friend) return;
  set((s) => addBackgroundTab(s, friendId));
  notify(friend.username, message, target);
}

// ==================== SENDING AND CHANGING ====================
// Everything shows at once and goes to the server in the background, one after the other
// for each chat: that keeps quick messages in order.

/** Everything the chat panel needs to do, whichever chat it shows. */
export interface ChatActions {
  send: (draft: ChatDraft) => void;
  /** Sends a failed message again. */
  retry: (message: PendingMessage) => void;
  /** Drops a failed message. */
  discard: (message: PendingMessage) => void;
  react: (messageId: number, emoji: string, active: boolean) => void;
  remove: (messageId: number) => void;
}

/** How one kind of chat talks to its server. */
interface ChatApi {
  target: ChatTarget;
  /** Changed messages are returned by the REST API; the game server sends them as events. */
  send: (draft: ChatDraft) => Promise<ChatMessage | void>;
  react: (messageId: number, emoji: string, active: boolean) => Promise<ChatMessage | void>;
  remove: (messageId: number) => Promise<ChatMessage | void>;
  put: (message: ChatMessage) => void;
  errorMessage: (error: unknown, fallback: string) => string;
}

const queues = new Map<string, Promise<void>>();
/** Local ids count down from -1. */
let lastLocalId = 0;

function enqueue(key: string, job: () => Promise<void>) {
  queues.set(key, (queues.get(key) ?? Promise.resolve()).then(job));
}

function setPending(key: string, change: (pending: PendingMessage[]) => PendingMessage[]) {
  set((s) => ({ pending: { ...s.pending, [key]: change(s.pending[key] ?? []) } }));
}

function setChanges(key: string, change: (changes: PendingChange[]) => PendingChange[]) {
  set((s) => ({ changes: { ...s.changes, [key]: change(s.changes[key] ?? []) } }));
}

function createActions(key: string, meId: number, api: ChatApi): ChatActions {
  const forget = (id: number) => setPending(key, (pending) => pending.filter((m) => m.id !== id));
  /** False once an event confirmed the message, or the chat is gone. */
  const isWaiting = (id: number) => !!get().pending[key]?.some((m) => m.id === id);

  const deliver = (message: PendingMessage) => {
    setPending(key, (pending) => placePending(pending, message));
    enqueue(key, async () => {
      if (!isWaiting(message.id)) return;
      try {
        const sent = await api.send(message);
        if (sent) api.put({ ...sent, localId: message.id });
        forget(message.id);
      } catch (error) {
        console.error(error);
        if (!isWaiting(message.id)) return;
        const reason = api.errorMessage(error, "");
        const failed = { ...message, error: reason ? `Not sent: ${reason}` : "Not sent" };
        setPending(key, (pending) => placePending(pending, failed));
        if (isReading(api.target)) return; // it says so itself
        toast.error("A message was not sent", {
          description: previewOf(message).slice(0, 120),
          action: { label: "Open", onClick: () => openChat(api.target) },
        });
      }
    });
  };

  const change = (entry: PendingChange, request: () => Promise<ChatMessage | void>, fallback: string) => {
    setChanges(key, (changes) => [...changes, entry]);
    enqueue(key, async () => {
      try {
        const changed = await request();
        if (changed) api.put(changed);
      } catch (error) {
        console.error(error);
        toast.error(api.errorMessage(error, fallback));
      }
      setChanges(key, (changes) => changes.filter((c) => c !== entry));
    });
  };

  return {
    send: (draft) => {
      const { threads, lobby } = get();
      const messages = api.target.kind === "friend" ? threads[api.target.friendId]?.messages : lobby?.messages;
      deliver(createPending(--lastLocalId, meId, draft, messages?.[messages.length - 1]));
    },
    retry: (message) => deliver({ ...message, sentAt: new Date().toISOString(), error: undefined }),
    discard: (message) => forget(message.id),
    react: (messageId, emoji, active) =>
      change(
        { messageId, kind: "react", emoji, active },
        () => api.react(messageId, emoji, active),
        "Could not react."
      ),
    remove: (messageId) =>
      change(
        { messageId, kind: "delete" },
        () => api.remove(messageId),
        "Could not delete the message."
      ),
  };
}

export function friendChatActions(friendId: number, meId: number): ChatActions {
  /** Direct messages live in the REST API, so the friend has to be told about them. */
  const passOn = async (request: Promise<{ data: ChatMessage }>, isNew: boolean): Promise<ChatMessage> => {
    const { data } = await request;
    void signalDirectMessage(friendId, data.id, isNew);
    return data;
  };
  return createActions(friendKey(friendId), meId, {
    target: { kind: "friend", friendId },
    send: ({ text, gif }) => passOn(chatService.send(friendId, { text, gif }), true),
    react: (id, emoji, active) =>
      passOn(chatService.react(id, emoji, active) as Promise<{ data: ChatMessage }>, false),
    remove: (id) => passOn(chatService.remove(id) as Promise<{ data: ChatMessage }>, false),
    put: (message) => putMessages(friendId, [message]),
    errorMessage: getApiErrorMessage,
  });
}

export const lobbyChatActions = (lobbyId: string, meId: number): ChatActions =>
  createActions(lobbyKey(lobbyId), meId, {
    target: { kind: "lobby" },
    send: (draft) => sendLobbyMessage(lobbyId, draft),
    react: (id, emoji, active) => reactToLobbyMessage(lobbyId, id, emoji, active),
    remove: (id) => deleteLobbyMessage(lobbyId, id),
    put: () => {},
    errorMessage: getHubErrorMessage,
  });

// ==================== LOBBY CHAT ====================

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
  set((s) => {
    const key = s.lobby ? lobbyKey(s.lobby.id) : "";
    return {
      ...closeLobbyTab(s),
      lobby: null,
      pending: { ...s.pending, [key]: undefined },
      changes: { ...s.changes, [key]: undefined },
    };
  });
}

/** What was said before joining, or while the connection was gone. */
export async function loadLobbyChat(lobbyId: string): Promise<void> {
  try {
    const messages = await getLobbyChat(lobbyId);
    set((s) => {
      if (s.lobby?.id !== lobbyId) return s;
      const { incoming, pending } = claimFrom(s, lobbyKey(lobbyId), s.lobby.messages, messages);
      return { pending, lobby: { ...s.lobby, messages: mergeMessages(s.lobby.messages, incoming) } };
    });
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
  const missed = isNew && message.senderId !== meId && !isReading({ kind: "lobby" });
  set((s) => {
    const { incoming, pending } = claimFrom(s, lobbyKey(lobbyId), lobby.messages, [message]);
    return {
      pending,
      lobby: {
        ...lobby,
        messages: mergeMessages(lobby.messages, incoming),
        unread: lobby.unread + (missed ? 1 : 0),
      },
    };
  });
  if (missed) notify(message.senderName ?? "Lobby", message, { kind: "lobby" });
}
