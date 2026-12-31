"use client";

import React, { useState } from "react";
import { FaceSmileIcon, TrashIcon } from "@heroicons/react/24/outline";
import { ChatRow, fitGif, hasReacted, isPending, PendingMessage, splitLinks } from "@/app/utils/chat";
import EmojiPicker from "./EmojiPicker";
import styles from "./chat.module.scss";

export interface ChatPerson {
  name: string;
  picture?: string | null;
}

interface MessageItemProps {
  row: ChatRow;
  meId: number | undefined;
  personOf: (userId: number) => ChatPerson | undefined;
  onReact: (emoji: string, active: boolean) => void;
  onDelete: () => void;
  onRetry: (message: PendingMessage) => void;
  onDiscard: (message: PendingMessage) => void;
}

const timeOf = (sentAt: string) =>
  new Date(sentAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

export default function MessageItem({
  row,
  meId,
  personOf,
  onReact,
  onDelete,
  onRetry,
  onDiscard,
}: MessageItemProps) {
  const { message, startsGroup } = row;
  const [confirming, setConfirming] = useState(false);
  const pending = isPending(message) ? message : undefined;
  const mine = message.senderId === meId;
  const sender = personOf(message.senderId);
  const name = sender?.name ?? message.senderName ?? "Unknown player";
  const nameOf = (id: number) => (id === meId ? "You" : personOf(id)?.name ?? "Someone");

  return (
    <div
      className={`${styles.message} ${mine ? styles.mine : ""} ${startsGroup ? styles.groupStart : ""} ${
        pending ? (pending.error ? styles.failed : styles.sending) : ""
      }`}
    >
      {!mine && (
        <span className={styles.avatar} aria-hidden="true">
          {startsGroup &&
            (sender?.picture ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={sender.picture} alt="" />
            ) : (
              <span>{name.charAt(0).toUpperCase()}</span>
            ))}
        </span>
      )}
      <div className={styles.body}>
        {startsGroup ? (
          <div className={styles.meta}>
            {!mine && <strong>{name}</strong>}
            <time dateTime={message.sentAt}>{timeOf(message.sentAt)}</time>
          </div>
        ) : (
          <span className="sr-only">
            {mine ? "You" : name}, {timeOf(message.sentAt)}
          </span>
        )}

        <div className={styles.bubbleRow}>
          <div className={`${styles.bubble} ${message.deleted ? styles.deleted : ""}`} title={timeOf(message.sentAt)}>
            {message.deleted && "Message deleted"}
            {message.text && (
              <p>
                {splitLinks(message.text).map((part, i) =>
                  part.href ? (
                    <a key={i} href={part.href} target="_blank" rel="noopener noreferrer">
                      {part.text}
                    </a>
                  ) : (
                    part.text
                  )
                )}
              </p>
            )}
            {message.gif && (
              // Width and height reserve the space, so the chat doesn't jump when the GIF arrives.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                className={styles.gif}
                src={message.gif.url}
                alt={message.gif.title || "GIF"}
                {...fitGif(message.gif)}
                loading="lazy"
                decoding="async"
              />
            )}
          </div>

          {!message.deleted && (
            <div className={styles.actions}>
              <EmojiPicker
                forReaction
                label="React"
                onPick={(emoji) => onReact(emoji, !hasReacted(message, emoji, meId))}
              >
                <button type="button" aria-label={`React to the message from ${mine ? "you" : name}`}>
                  <FaceSmileIcon aria-hidden="true" />
                </button>
              </EmojiPicker>
              {mine && (
                <button type="button" aria-label="Delete your message" onClick={() => setConfirming(true)}>
                  <TrashIcon aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </div>

        {pending && !pending.error && <span className="sr-only">Sending</span>}
        {pending?.error && (
          <div className={styles.confirm} role="group" aria-label="Message not sent">
            <span className={styles.danger}>{pending.error}</span>
            <button type="button" onClick={() => onRetry(pending)}>
              Try again
            </button>
            <button type="button" onClick={() => onDiscard(pending)}>
              Delete
            </button>
          </div>
        )}

        {confirming && !message.deleted && (
          <div className={styles.confirm} role="group" aria-label="Delete this message?">
            Delete for everyone?
            <button
              type="button"
              className={styles.danger}
              onClick={() => {
                setConfirming(false);
                onDelete();
              }}
              autoFocus
            >
              Delete
            </button>
            <button type="button" onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </div>
        )}

        {message.reactions.length > 0 && (
          <ul className={styles.reactions} aria-label="Reactions">
            {message.reactions.map(({ emoji, userIds }) => {
              const active = hasReacted(message, emoji, meId);
              const names = userIds.map(nameOf).join(", ");
              return (
                <li key={emoji}>
                  <button
                    type="button"
                    aria-pressed={active}
                    aria-label={`${emoji} ${userIds.length}: ${names}`}
                    title={names}
                    onClick={() => onReact(emoji, !active)}
                  >
                    <span>{emoji}</span> {userIds.length}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
