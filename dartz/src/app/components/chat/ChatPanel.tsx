"use client";

import React, { useContext, useEffect, useMemo } from "react";
import { MinusIcon, XMarkIcon } from "@heroicons/react/24/solid";
import {
  closeChat,
  lobbyChatActions,
  lobbyKey,
  markLobbyRead,
  minimizeChat,
  useChatStore,
} from "@/app/utils/chatStore";
import { ChatTarget } from "@/app/utils/chatTabs";
import { useFriendsStore } from "@/app/utils/globalStore";
import { UserContext } from "../userProvider/userProvider";
import ChatTabBar, { CHAT_TAB_PANEL_ID, chatTabId } from "./ChatTabBar";
import ChatThread from "./ChatThread";
import FriendChat from "./FriendChat";
import { ChatPerson } from "./MessageItem";
import { usePageVisible } from "./usePageVisible";
import styles from "./chat.module.scss";

/** The open chats: a window at the bottom right, or the whole screen on phones. */
export default function ChatPanel({ target }: { target: ChatTarget }) {
  const me = useContext(UserContext)?.user;
  const friend = useFriendsStore((s) =>
    target.kind === "friend" ? s.friends?.find((f) => f.user!.id === target.friendId)?.user : undefined
  );

  // Emote bubbles make room for the panel.
  useEffect(() => {
    document.documentElement.dataset.chatOpen = "";
    return () => {
      delete document.documentElement.dataset.chatOpen;
    };
  }, []);

  if (!me) return null;

  return (
    <section
      className={styles.panel}
      aria-label="Chat"
      // Keys typed here must not reach the dart shortcuts on window.
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape" && !e.nativeEvent.isComposing) minimizeChat();
      }}
    >
      <header className={styles.header}>
        <ChatTabBar target={target} />
        <button type="button" className={styles.iconButton} onClick={minimizeChat} aria-label="Minimize chat">
          <MinusIcon aria-hidden="true" />
        </button>
        <button type="button" className={styles.iconButton} onClick={closeChat} aria-label="Close chat">
          <XMarkIcon aria-hidden="true" />
        </button>
      </header>
      <div id={CHAT_TAB_PANEL_ID} role="tabpanel" aria-labelledby={chatTabId(target)} className={styles.tabPanel}>
        {target.kind === "lobby" && <LobbyThread meId={me.id} />}
        {friend && <FriendChat key={friend.id} me={me} friend={friend} />}
      </div>
    </section>
  );
}

function LobbyThread({ meId }: { meId: number }) {
  const lobby = useChatStore((s) => s.lobby);
  const people = useChatStore((s) => s.lobbyPeople);
  const visible = usePageVisible();

  useEffect(() => {
    if (visible && lobby?.unread) markLobbyRead();
  }, [visible, lobby?.unread]);

  const lobbyId = lobby?.id;
  const actions = useMemo(() => lobbyChatActions(lobbyId ?? "", meId), [lobbyId, meId]);
  if (!lobby) return null;

  return (
    <ChatThread
      chatKey={lobbyKey(lobby.id)}
      messages={lobby.messages}
      meId={meId}
      personOf={(id): ChatPerson | undefined => people[id]}
      actions={actions}
      placeholder="Message everyone"
      empty="No messages yet. Everyone in this lobby can read along, spectators too."
    />
  );
}
