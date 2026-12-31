"use client";

import React, { useMemo, useRef, useState } from "react";
import { applyChanges, ChatMessage, dayLabel, toRows } from "@/app/utils/chat";
import { ChatActions, useChatStore } from "@/app/utils/chatStore";
import Composer from "./Composer";
import MessageItem, { ChatPerson } from "./MessageItem";
import styles from "./chat.module.scss";

/** Distance to the oldest message at which more are loaded. */
const LOAD_OLDER_PX = 120;

interface ChatThreadProps {
  chatKey: string;
  messages: ChatMessage[];
  meId: number;
  personOf: (userId: number) => ChatPerson | undefined;
  actions: ChatActions;
  placeholder: string;
  /** Shown while there are no messages. */
  empty: React.ReactNode;
  /** Set if there are older messages. */
  onLoadOlder?: () => Promise<void>;
}

export default function ChatThread({
  chatKey,
  messages,
  meId,
  personOf,
  actions,
  placeholder,
  empty,
  onLoadOlder,
}: ChatThreadProps) {
  const pending = useChatStore((s) => s.pending[chatKey]);
  const changes = useChatStore((s) => s.changes[chatKey]);
  const rows = useMemo(
    () => toRows([...applyChanges(messages, changes ?? [], meId), ...(pending ?? [])]),
    [messages, changes, pending, meId]
  );
  const scroller = useRef<HTMLDivElement>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const loadingRef = useRef(false);

  const loadOlder = async () => {
    if (!onLoadOlder || loadingRef.current) return;
    loadingRef.current = true;
    setLoadingOlder(true);
    await onLoadOlder();
    loadingRef.current = false;
    setLoadingOlder(false);
  };

  const send: ChatActions["send"] = (draft) => {
    actions.send(draft);
    scroller.current?.scrollTo({ top: 0 }); // the bottom, see .messages
  };

  /** The button that was used is gone afterwards; keep the focus inside the chat. */
  const keepFocus = () => scroller.current?.focus({ preventScroll: true });

  return (
    <>
      <div
        ref={scroller}
        className={styles.messages}
        // Scrollable areas have to be reachable by keyboard.
        tabIndex={0}
        role="log"
        aria-label="Messages"
        onScroll={(e) => {
          const { scrollHeight, clientHeight, scrollTop } = e.currentTarget;
          if (scrollHeight - clientHeight + scrollTop < LOAD_OLDER_PX) void loadOlder();
        }}
      >
        <div>
          {onLoadOlder && (
            <button type="button" className={styles.textButton} onClick={loadOlder} disabled={loadingOlder}>
              {loadingOlder ? "Loading…" : "Show older messages"}
            </button>
          )}
          {rows.length === 0 && <div className={styles.empty}>{empty}</div>}
          {rows.map((row) => (
            <React.Fragment key={row.message.localId ?? row.message.id}>
              {row.startsDay && <div className={styles.day}>{dayLabel(row.message.sentAt)}</div>}
              <MessageItem
                row={row}
                meId={meId}
                personOf={personOf}
                onReact={(emoji, active) => actions.react(row.message.id, emoji, active)}
                onDelete={() => {
                  actions.remove(row.message.id);
                  keepFocus();
                }}
                onRetry={(message) => {
                  actions.retry(message);
                  keepFocus();
                }}
                onDiscard={(message) => {
                  actions.discard(message);
                  keepFocus();
                }}
              />
            </React.Fragment>
          ))}
        </div>
      </div>
      <Composer key={chatKey} chatKey={chatKey} placeholder={placeholder} onSend={send} />
    </>
  );
}
