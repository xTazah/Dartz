"use client";

import React, { useContext, useEffect } from "react";
import { ChatBubbleLeftRightIcon } from "@heroicons/react/24/solid";
import { listenToLobbyChat } from "@/app/services/gameServer/chatService";
import { onReconnected } from "@/app/services/gameServer/signalRClient";
import {
  closeChat,
  enterLobbyChat,
  handleLobbyMessage,
  leaveLobbyChat,
  loadLobbyChat,
  openChat,
  setLobbyPeople,
  useChatStore,
} from "@/app/utils/chatStore";
import { Lobby } from "@/app/utils/types";
import { UserContext } from "../userProvider/userProvider";
import UnreadBadge from "./UnreadBadge";
import styles from "./chat.module.scss";

/** Keeps the chat of this lobby up to date and opens it. Mounted as long as the lobby is on screen. */
export default function LobbyChatButton({ lobby }: { lobby: Lobby }) {
  const meId = useContext(UserContext)?.user?.id;
  const open = useChatStore((s) => s.target?.kind === "lobby");
  const unread = useChatStore((s) => s.lobby?.unread ?? 0);
  const lobbyId = lobby.id;

  useEffect(() => {
    enterLobbyChat(lobbyId);
    void loadLobbyChat(lobbyId);
    const unsubscribe = [
      listenToLobbyChat((id, message) => handleLobbyMessage(id, message, meId)),
      // Deferred, so that the lobby page takes its seat back first.
      onReconnected(() => setTimeout(() => void loadLobbyChat(lobbyId), 0)),
    ];
    return () => {
      unsubscribe.forEach((stop) => stop());
      leaveLobbyChat();
    };
  }, [lobbyId, meId]);

  // Names and pictures of people who left are kept for their messages.
  useEffect(() => setLobbyPeople([...lobby.players, ...(lobby.spectators ?? [])]), [lobby]);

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
