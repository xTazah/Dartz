"use client";

import React, { useContext, useState } from "react";
import dynamic from "next/dynamic";
import type { LeaveWarning } from "@/app/utils/leaveWarningStore";
import { disconnectLobby, leaveLobbyForGood } from "@/app/utils/lobbySessionStore";
import { UserContext } from "../../userProvider/userProvider";
import type { LiveStatus } from "./liveStatus";

const LeaveGameModal = dynamic(() => import("../../modals/LeaveGameModal"), { ssr: false });

const LEAVE_GAME: LeaveWarning = {
  title: "Leave this game for good?",
  message: "You give up your seat and can't get it back.",
  hint: "Just want to look something up? The game stays open while you visit other pages.",
  confirmLabel: "Leave for good",
};

const LEAVE_LOBBY: LeaveWarning = {
  title: "Leave this lobby?",
  message: "You can come back with the lobby code as long as somebody is still in it.",
  confirmLabel: "Leave lobby",
};

/** Really leaving a lobby or game. Asks first if there is something to lose. */
export function useLeaveLobby(lobbyId: string | undefined, status: Pick<LiveStatus, "state" | "seated"> | null) {
  const userId = useContext(UserContext)?.user?.id;
  const [isOpen, setIsOpen] = useState(false);
  // Kept while the modal fades out.
  const [warning, setWarning] = useState<LeaveWarning | null>(null);

  const leave = () => {
    setIsOpen(false);
    if (lobbyId && userId !== undefined) void leaveLobbyForGood(lobbyId, userId);
  };

  const requestLeave = () => {
    if (status?.state === "finished") return disconnectLobby();
    if (!status?.seated) return leave();
    setWarning(status.state === "waiting" ? LEAVE_LOBBY : LEAVE_GAME);
    setIsOpen(true);
  };

  const confirmModal = warning && (
    <LeaveGameModal isOpen={isOpen} onClose={() => setIsOpen(false)} onConfirm={leave} warning={warning} />
  );

  return { requestLeave, confirmModal };
}
