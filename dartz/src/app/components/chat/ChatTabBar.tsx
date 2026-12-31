"use client";

import React, { useEffect, useRef } from "react";
import { ChatBubbleLeftRightIcon, XMarkIcon } from "@heroicons/react/24/solid";
import { closeFriendTab, openChat, useChatStore } from "@/app/utils/chatStore";
import { ChatTarget, isSameChat } from "@/app/utils/chatTabs";
import { useFriendsStore } from "@/app/utils/globalStore";
import UnreadBadge from "./UnreadBadge";
import styles from "./chat.module.scss";

export const CHAT_TAB_PANEL_ID = "chat-tab-panel";
export const chatTabId = (chat: ChatTarget) =>
  chat.kind === "lobby" ? "chat-tab-lobby" : `chat-tab-${chat.friendId}`;

/**
 * The lobby first, then friends in the order their chats were opened. The arrow keys only
 * move the focus: selecting a tab marks its messages as read and moves on to the text field.
 */
export default function ChatTabBar({ target }: { target: ChatTarget }) {
  const lobbyUnread = useChatStore((s) => s.lobby?.unread);
  const friendTabs = useChatStore((s) => s.friendTabs);
  const unread = useChatStore((s) => s.unread);
  const friends = useFriendsStore((s) => s.friends);
  const bar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const selected = bar.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    selected?.parentElement?.scrollIntoView({ block: "nearest", inline: "nearest" });
    // The focused tab was closed.
    if (document.activeElement === document.body) selected?.focus({ preventScroll: true });
  }, [target, friendTabs, unread, lobbyUnread]); // new badges push the tabs aside

  const moveFocus = (e: React.KeyboardEvent) => {
    const tabs = Array.from(bar.current!.querySelectorAll<HTMLElement>('[role="tab"]'));
    const at = tabs.indexOf(document.activeElement as HTMLElement);
    const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (to === undefined || at < 0) return;
    e.preventDefault();
    tabs[(to + tabs.length) % tabs.length].focus();
  };

  const tabProps = (chat: ChatTarget) => {
    const selected = isSameChat(chat, target);
    return {
      type: "button" as const,
      role: "tab",
      id: chatTabId(chat),
      className: styles.tabButton,
      "aria-selected": selected,
      "aria-controls": selected ? CHAT_TAB_PANEL_ID : undefined,
      tabIndex: selected ? 0 : -1,
      onClick: () => openChat(chat),
    };
  };

  return (
    <div
      ref={bar}
      role="tablist"
      aria-label="Chats"
      className={styles.tabs}
      onKeyDown={moveFocus}
      // A mouse wheel only scrolls vertically.
      onWheel={(e) => {
        if (e.deltaX === 0) e.currentTarget.scrollLeft += e.deltaY;
      }}
    >
      {lobbyUnread !== undefined && (
        <div className={styles.tab} role="presentation">
          <button {...tabProps({ kind: "lobby" })}>
            <ChatBubbleLeftRightIcon aria-hidden="true" />
            <span>Lobby</span>
            <TabUnread count={lobbyUnread} />
          </button>
        </div>
      )}
      {friendTabs.map((friendId) => {
        const friend = friends?.find((f) => f.user!.id === friendId);
        if (!friend) return null;
        const name = friend.user!.username;
        const props = tabProps({ kind: "friend", friendId });
        return (
          <div key={friendId} className={styles.tab} role="presentation">
            <button
              {...props}
              title={name}
              aria-keyshortcuts="Delete"
              onKeyDown={(e) => {
                if (e.key === "Delete") closeFriendTab(friendId);
              }}
            >
              <span className={`${styles.presence} ${friend.online ? styles.online : ""}`} aria-hidden="true" />
              <span>{name}</span>
              <span className="sr-only">, {friend.online ? "online" : "offline"}</span>
              <TabUnread count={unread[friendId] ?? 0} />
            </button>
            <button
              type="button"
              className={styles.tabClose}
              aria-label={`Close the chat with ${name}`}
              tabIndex={props.tabIndex}
              onClick={() => closeFriendTab(friendId)}
            >
              <XMarkIcon aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

function TabUnread({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <>
      <span className="sr-only">, {count} new</span>
      <UnreadBadge count={count} />
    </>
  );
}
