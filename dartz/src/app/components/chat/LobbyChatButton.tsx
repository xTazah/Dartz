"use client";

import React from "react";
import { ChatBubbleLeftRightIcon } from "@heroicons/react/24/solid";
import { closeChat, openChat, useChatStore } from "@/app/utils/chatStore";
import UnreadBadge from "./UnreadBadge";
import styles from "./chat.module.scss";

/** Opens the chat of the current lobby, see LobbyChatSession. */
export default function LobbyChatButton() {
  const open = useChatStore((s) => s.target?.kind === "lobby");
  const unread = useChatStore((s) => s.lobby?.unread ?? 0);

  return (
    <button
      type="button"
      className={styles.lobbyButton}
      aria-label={unread > 0 ? `Lobby chat, ${unread} new` : "Lobby chat"}
      aria-expanded={open}
      onClick={() => (open ? closeChat() : openChat({ kind: "lobby" }))}
    >
      <ChatBubbleLeftRightIcon aria-hidden="true" />
      <UnreadBadge count={unread} />
    </button>
  );
}
