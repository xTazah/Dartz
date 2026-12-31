"use client";

import { useContext, useEffect } from "react";
import { listenToLobbyChat } from "@/app/services/gameServer/chatService";
import { onReconnected } from "@/app/services/gameServer/signalRClient";
import {
  enterLobbyChat,
  handleLobbyMessage,
  leaveLobbyChat,
  loadLobbyChat,
  setLobbyPeople,
} from "@/app/utils/chatStore";
import { Lobby } from "@/app/utils/types";
import { UserContext } from "../userProvider/userProvider";

/** Keeps the chat of this lobby up to date. Mounted as long as the user is in the lobby; shows nothing. */
export default function LobbyChatSession({ lobby }: { lobby: Lobby }) {
  const meId = useContext(UserContext)?.user?.id;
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

  return null;
}
