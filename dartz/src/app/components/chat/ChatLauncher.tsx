"use client";

import React, { forwardRef } from "react";
import { ChatBubbleLeftRightIcon } from "@heroicons/react/24/solid";
import { openChat, restoreChat, useChatStore } from "@/app/utils/chatStore";
import { useFriendsStore } from "@/app/utils/globalStore";
import UnreadBadge from "./UnreadBadge";
import styles from "./chat.module.scss";

/** Stands in for the closed panel: brings back a minimized chat, or opens the one of the lobby. */
const ChatLauncher = forwardRef<HTMLButtonElement>(function ChatLauncher(_, ref) {
  const minimized = useChatStore((s) => s.minimized);
  const unread = useChatStore((s) => {
    const inLobby = s.lobby?.unread ?? 0;
    return s.minimized ? s.friendTabs.reduce((sum, id) => sum + (s.unread[id] ?? 0), inLobby) : inLobby;
  });
  const friendId = useChatStore((s) =>
    s.minimized && s.target?.kind === "friend" ? s.target.friendId : undefined
  );
  const name = useFriendsStore((s) => s.friends?.find((f) => f.user!.id === friendId)?.user?.username);
  const label = name === undefined ? "Lobby chat" : `Chat with ${name}`;

  return (
    <button
      ref={ref}
      type="button"
      className={styles.launcher}
      aria-label={unread > 0 ? `${label}, ${unread} new` : label}
      aria-expanded={false}
      onClick={() => (minimized ? restoreChat() : openChat({ kind: "lobby" }))}
    >
      <ChatBubbleLeftRightIcon aria-hidden="true" />
      {minimized && <span>{name ?? "Lobby"}</span>}
      <UnreadBadge count={unread} />
    </button>
  );
});

export default ChatLauncher;
