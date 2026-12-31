export interface ChatGif {
  url: string;
  title?: string | null;
  width: number;
  height: number;
}

export interface ChatReaction {
  emoji: string;
  userIds: number[];
}

/** A direct message (REST API) or a lobby message (game server); both have this shape. */
export interface ChatMessage {
  /** Counts up within a chat, so it is also the order. */
  id: number;
  senderId: number;
  /** Only lobby messages: the sender may have left since. */
  senderName?: string;
  text: string | null;
  gif: ChatGif | null;
  sentAt: string;
  /** Only a placeholder is left. */
  deleted: boolean;
  reactions: ChatReaction[];
  /** Id it had as a pending message, if it was sent from here. It stays the same row that way. */
  localId?: number;
}

/** A message of the user the server has not confirmed yet. Belongs below all others. */
export interface PendingMessage extends ChatMessage {
  /** Why it could not be sent; it is on its way without. */
  error?: string;
}

/** What a user can send: text, a GIF or both. */
export interface ChatDraft {
  text: string | null;
  gif: ChatGif | null;
}

/** Same limit as ChatRules on the servers. */
export const MAX_MESSAGE_LENGTH = 1000;

/** Messages of one sender this close together share one name and picture. */
const GROUP_GAP_MS = 5 * 60_000;

/** Adds new messages and replaces known ones, oldest first. */
export function mergeMessages(known: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const byId = new Map(known.map((m) => [m.id, m]));
  incoming.forEach((m) => {
    const localId = m.localId ?? byId.get(m.id)?.localId;
    byId.set(m.id, localId === undefined ? m : { ...m, localId });
  });
  return Array.from(byId.values()).sort((a, b) => a.id - b.id);
}

/** Ids of the server are positive, so negative ones never clash with them. */
export const isPending = (message: ChatMessage): message is PendingMessage => message.id < 0;

/** Same rules as ChatRules.CleanText on the servers. */
export const cleanText = (text: string): string =>
  text.replace(/\r\n/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, "").trim();

export function createPending(
  localId: number,
  senderId: number,
  { text, gif }: ChatDraft,
  previous: ChatMessage | undefined,
  now = new Date()
): PendingMessage {
  // A clock running behind must not put it before the message it follows.
  const sentAt = previous && Date.parse(previous.sentAt) > now.getTime() ? previous.sentAt : now.toISOString();
  return { id: localId, senderId, text, gif, sentAt, deleted: false, reactions: [] };
}

/** Adds or updates a pending message. Those on their way keep their order, failed ones stay at the bottom. */
export function placePending(pending: PendingMessage[], message: PendingMessage): PendingMessage[] {
  const others = pending.filter((m) => m.id !== message.id);
  if (message.error) return [...others, message];
  const sending = others.filter((m) => !m.error);
  return [...sending, message, ...others.filter((m) => m.error)];
}

/**
 * A sent message can come back as an event or with a reload before the call that sent it
 * returns. Messages are sent one after the other, so it can only be the first pending one.
 */
export function claimPending(
  pending: PendingMessage[],
  known: ChatMessage[],
  incoming: ChatMessage[]
): { pending: PendingMessage[]; incoming: ChatMessage[] } {
  const newestKnown = known[known.length - 1]?.id ?? 0;
  const [first] = pending;
  if (!first || first.error) return { pending, incoming };
  const match = incoming.find(
    (m) =>
      m.id > newestKnown && m.senderId === first.senderId && m.text === first.text && m.gif?.url === first.gif?.url
  );
  if (!match) return { pending, incoming };
  return {
    pending: pending.slice(1),
    incoming: incoming.map((m) => (m === match ? { ...m, localId: first.id } : m)),
  };
}

/** A reaction or deletion by the user that is still on its way to the server. */
export type PendingChange = { messageId: number } & (
  | { kind: "react"; emoji: string; active: boolean }
  | { kind: "delete" }
);

function applyChange(message: ChatMessage, change: PendingChange, userId: number): ChatMessage {
  if (change.kind === "delete") return { ...message, text: null, gif: null, deleted: true, reactions: [] };
  const { emoji, active } = change;
  if (message.deleted || hasReacted(message, emoji, userId) === active) return message;
  const known = message.reactions.some((r) => r.emoji === emoji);
  const reactions = known ? message.reactions : [...message.reactions, { emoji, userIds: [] }];
  return {
    ...message,
    reactions: reactions
      .map((r) => {
        if (r.emoji !== emoji) return r;
        return { emoji, userIds: active ? [...r.userIds, userId] : r.userIds.filter((id) => id !== userId) };
      })
      .filter((r) => r.userIds.length > 0),
  };
}

/** The messages as they will be once all changes went through. */
export function applyChanges(messages: ChatMessage[], changes: PendingChange[], userId: number): ChatMessage[] {
  if (changes.length === 0) return messages;
  return messages.map((message) =>
    changes.filter((c) => c.messageId === message.id).reduce((m, c) => applyChange(m, c, userId), message)
  );
}

export interface Thread {
  messages: ChatMessage[];
  /** Older messages can be loaded. */
  hasMore: boolean;
}

/**
 * Updates a thread with the newest page. If that doesn't reach back to the known
 * messages, some in between are missing, and the older ones have to be loaded again.
 */
export function withNewestPage(known: Thread | undefined, page: Thread): Thread {
  const newestKnown = known?.messages[known.messages.length - 1]?.id;
  const oldestInPage = page.messages[0]?.id;
  if (!known || newestKnown === undefined || oldestInPage === undefined) return page;
  if (page.hasMore && oldestInPage > newestKnown) return page;
  const reachesFurtherBack = known.messages[0].id < oldestInPage;
  return {
    messages: mergeMessages(known.messages, page.messages),
    hasMore: reachesFurtherBack ? known.hasMore : page.hasMore,
  };
}

export function hasReacted(message: ChatMessage, emoji: string, userId: number | undefined): boolean {
  return userId !== undefined && !!message.reactions.find((r) => r.emoji === emoji)?.userIds.includes(userId);
}

const sameDay = (a: string, b: string) => new Date(a).toDateString() === new Date(b).toDateString();

export interface ChatRow {
  message: ChatMessage;
  /** First message of its day. */
  startsDay: boolean;
  /** First message of a run by the same sender. */
  startsGroup: boolean;
}

export function toRows(messages: ChatMessage[]): ChatRow[] {
  return messages.map((message, i) => {
    const previous = messages[i - 1];
    const startsDay = !previous || !sameDay(previous.sentAt, message.sentAt);
    return {
      message,
      startsDay,
      startsGroup:
        startsDay ||
        previous.senderId !== message.senderId ||
        Date.parse(message.sentAt) - Date.parse(previous.sentAt) > GROUP_GAP_MS,
    };
  });
}

export function dayLabel(sentAt: string, now = new Date()): string {
  const date = new Date(sentAt);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === now.toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}

export interface TextPart {
  text: string;
  /** Set if this part is a web address. */
  href?: string;
}

/** Splits a text so that web addresses can be shown as links. */
export function splitLinks(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let end = 0;
  const pattern = /https?:\/\/[^\s<>"]+/gi;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    // Punctuation after an address belongs to the sentence.
    const url = match[0].replace(/[.,;:!?)\]}'*]+$/, "");
    let href: string;
    try {
      href = new URL(url).href;
    } catch {
      continue;
    }
    if (match.index > end) parts.push({ text: text.slice(end, match.index) });
    parts.push({ text: url, href });
    end = match.index + url.length;
  }
  if (end < text.length) parts.push({ text: text.slice(end) });
  return parts;
}

/** Longest side of a GIF in the chat, in pixels. */
const MAX_GIF_SIDE = 240;

/** Size a GIF is shown at, never larger than it is. */
export function fitGif({ width, height }: ChatGif): { width: number; height: number } {
  const scale = Math.min(1, MAX_GIF_SIDE / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** One line for a notification. */
export const previewOf = (message: ChatMessage): string => message.text ?? (message.gif ? "Sent a GIF" : "");
