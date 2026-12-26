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
  incoming.forEach((m) => byId.set(m.id, m));
  return Array.from(byId.values()).sort((a, b) => a.id - b.id);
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
