"use client";

import React, { useContext, useEffect, useMemo, useRef } from "react";
import { XMarkIcon } from "@heroicons/react/24/solid";
import { ChatTarget, closeChat, lobbyChatActions, markLobbyRead, useChatStore } from "@/app/utils/chatStore";
import { useFriendsStore } from "@/app/utils/globalStore";
import { UserContext } from "../userProvider/userProvider";
import ChatThread from "./ChatThread";
import FriendChat from "./FriendChat";
import { ChatPerson } from "./MessageItem";
import { usePageVisible } from "./usePageVisible";
import styles from "./chat.module.scss";

/** The open chat: a window at the bottom right, or the whole screen on phones. */
export default function ChatPanel({ target }: { target: ChatTarget }) {
  const me = useContext(UserContext)?.user;
  const friends = useFriendsStore((s) => s.friends);
  const inLobby = useChatStore((s) => s.lobby !== null);
  const friend =
    target.kind === "friend" ? friends?.find((f) => f.user!.id === target.friendId) : undefined;

  // The friend was removed, or the lobby left.
  const gone = target.kind === "friend" ? friends !== null && !friend : !inLobby;
  useEffect(() => {
    if (gone) closeChat();
  }, [gone]);

  // Emote bubbles make room for the panel, and focus goes back to the button that opened it.
  const opener = useRef<Element | null>(null);
  useEffect(() => {
    opener.current = document.activeElement;
    document.documentElement.dataset.chatOpen = "";
    return () => {
      delete document.documentElement.dataset.chatOpen;
      if (opener.current instanceof HTMLElement && opener.current.isConnected) opener.current.focus();
    };
  }, []);

  if (!me || gone || (target.kind === "friend" && !friend)) return null;

  const title = friend ? friend.user!.username : "Lobby chat";
  return (
    <section
      className={styles.panel}
      aria-label={friend ? `Chat with ${title}` : title}
      // Keys typed here must not reach the dart shortcuts on window.
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") closeChat();
      }}
    >
      <header className={styles.header}>
        <h2>{title}</h2>
        {friend && <span className={styles.presence}>{friend.online ? "Online" : "Offline"}</span>}
        <button type="button" className={styles.iconButton} onClick={closeChat} aria-label="Close chat">
          <XMarkIcon aria-hidden="true" />
        </button>
      </header>
      {friend ? <FriendChat key={friend.user!.id} me={me} friend={friend.user!} /> : <LobbyThread meId={me.id} />}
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
  const actions = useMemo(() => lobbyChatActions(lobbyId ?? ""), [lobbyId]);
  if (!lobby) return null;

  return (
    <ChatThread
      chatKey={`lobby-${lobby.id}`}
      messages={lobby.messages}
      meId={meId}
      personOf={(id): ChatPerson | undefined => people[id]}
      actions={actions}
      placeholder="Message everyone"
      empty="No messages yet. Everyone in this lobby can read along, spectators too."
    />
  );
}
