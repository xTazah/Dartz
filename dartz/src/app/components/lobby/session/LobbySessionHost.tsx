"use client";

import React, { useContext, useEffect, useRef } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import { listenToDartPositions, listenToLobby } from "@/app/services/gameServer/lobbyService";
import { listenToCamera, listenToSeatOnOtherDevice } from "@/app/services/gameServer/cameraService";
import { isConnected, onReconnected } from "@/app/services/gameServer/signalRClient";
import { useCurrentLobbyStore } from "@/app/utils/currentLobbyStore";
import { playSound, vibrate } from "@/app/utils/feedback";
import {
  handleCameraUpdate,
  handleDartPositions,
  handleLobbyUpdate,
  handleSeatOnOtherDevice,
  refreshRejoinable,
  rejoinLobby,
  resetLobbySession,
  useLobbySession,
} from "@/app/utils/lobbySessionStore";
import { onReturn } from "@/app/utils/onReturn";
import { GameStatus, Lobby } from "@/app/utils/types";
import { ownSeat } from "@/app/gameLogic/cameras";
import { inviteTargetOf } from "../../DragDrop/inviteFriend";
import { useGuardedNavigation } from "../../navigation/useGuardedNavigation";
import { UserContext } from "../../userProvider/userProvider";
import { describeLobby, hasSeat, myThrower, scoreLine } from "./liveStatus";

const LobbyChatSession = dynamic(() => import("../../chat/LobbyChatSession"), { ssr: false });

/** The server doesn't tell us when a game we are not connected to ends. */
const REJOINABLE_REFRESH_MS = 30_000;
/** One for everything about the game, so that they never pile up. */
const TOAST_ID = "live-game";

const quietRefresh = () => {
  refreshRejoinable().catch(() => {});
};

/**
 * Keeps the user in their lobby on every page (see lobbySessionStore), until they
 * leave it, log out or close the tab. Shows nothing but toasts about the game
 * while the user is on another page.
 */
export default function LobbySessionHost() {
  const { user, setInLobby } = useContext(UserContext)!;
  const status = useLobbySession((s) => s.status);
  const lobby = useLobbySession((s) => s.lobby);
  const offersRejoin = useLobbySession((s) => s.rejoinable !== null);

  const userRef = useRef(user);
  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    const unsubscribe = [
      listenToLobby(handleLobbyUpdate),
      listenToDartPositions(handleDartPositions),
      listenToCamera(handleCameraUpdate),
      listenToSeatOnOtherDevice(handleSeatOnOtherDevice),
    ];
    return () => {
      unsubscribe.forEach((stop) => stop());
      resetLobbySession(isConnected());
      setInLobby(false);
      useCurrentLobbyStore.setState({ target: null });
      toast.dismiss(TOAST_ID);
    };
  }, [setInLobby]);

  // ---------- connection ----------

  const outside = status === "idle" || status === "closed";
  useEffect(() => {
    if (outside) quietRefresh();
    const takeSeatBack = () => {
      if (outside) quietRefresh();
      else void rejoinLobby(userRef.current);
    };
    // UserProvider sees to the connection itself when the user returns to the tab.
    const unsubscribe = [onReconnected(takeSeatBack), ...(outside ? [onReturn(quietRefresh)] : [])];
    return () => unsubscribe.forEach((stop) => stop());
  }, [outside]);

  useEffect(() => {
    if (!outside || !offersRejoin) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") quietRefresh();
    }, REJOINABLE_REFRESH_MS);
    return () => clearInterval(timer);
  }, [outside, offersRejoin]);

  // Another device of this account had the seat last and is gone, but this one is still here.
  const lostSeat = status === "joined" && lobby !== null && ownSeat(lobby, user?.id)?.connected === false;
  useEffect(() => {
    if (lostSeat && isConnected()) void rejoinLobby(userRef.current);
  }, [lostSeat]);

  // The settings can be changed without leaving the lobby now.
  const dartDesign = `${user?.dartMaterial}:${user?.flightPicture}`;
  const sentDesign = useRef(dartDesign);
  useEffect(() => {
    if (sentDesign.current === dartDesign) return;
    sentDesign.current = dartDesign;
    void rejoinLobby(userRef.current);
  }, [dartDesign]);

  // ---------- for the rest of the app ----------

  const meId = user?.id;
  const playing = lobby?.gameStatus === GameStatus.Running && hasSeat(lobby, meId);
  useEffect(() => setInLobby(playing), [playing, setInLobby]);

  useEffect(() => {
    const open = status === "joined" && lobby && lobby.gameStatus !== GameStatus.Finished;
    useCurrentLobbyStore.setState({ target: open ? inviteTargetOf(lobby) : null });
  }, [status, lobby]);

  const leaveModal = useGameToasts(status === "joined" ? lobby : null, meId);

  return (
    <>
      {lobby && <LobbyChatSession lobby={lobby} />}
      {leaveModal}
    </>
  );
}

/** Chime when it is this device's turn; toasts about the game while it isn't on screen. */
function useGameToasts(lobby: Lobby | null, meId: number | undefined): React.ReactNode {
  const { navigateRef, leaveModal } = useGuardedNavigation();
  const onLobbyPage = usePathname() === "/lobby";

  useEffect(() => {
    if (onLobbyPage) toast.dismiss(TOAST_ID);
  }, [onLobbyPage]);

  const previous = useRef<{ id: string; gameStatus: GameStatus; thrower: number | undefined } | null>(null);
  useEffect(() => {
    const before = previous.current;
    const thrower = lobby ? myThrower(lobby, meId)?.user?.id : undefined;
    previous.current = lobby && { id: lobby.id, gameStatus: lobby.gameStatus, thrower };
    if (!lobby) {
      toast.dismiss(TOAST_ID);
      return;
    }

    const isNewTurn = thrower !== undefined && thrower !== before?.thrower;
    if (isNewTurn) {
      playSound("yourTurn");
      vibrate(30);
    }
    if (onLobbyPage || before?.id !== lobby.id) return;

    const show = (title: string, description: string, action: string) =>
      toast(title, {
        id: TOAST_ID,
        description,
        duration: 6000,
        action: { label: action, onClick: () => navigateRef.current(`/lobby?id=${encodeURIComponent(lobby.id)}`) },
      });

    const live = describeLobby(lobby, meId);
    const changed = lobby.gameStatus !== before.gameStatus;
    if (changed && live.state === "running") {
      show("The game has started", isNewTurn ? `${live.headline} · ${live.detail}` : live.detail, "Go to game");
    } else if (changed && live.state === "finished") {
      show(live.headline, live.detail, "See result");
    } else if (isNewTurn) {
      show(live.headline, scoreLine(live), "Throw");
    } else if (before.thrower !== undefined && thrower === undefined) {
      toast.dismiss(TOAST_ID); // skipped, or thrown on another device
    }
  }, [lobby, meId, onLobbyPage, navigateRef]);

  return leaveModal;
}
