"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { mapServerLobbyToLobby } from "@/app/handlers/lobbyHandler";
import { isPasswordRequired } from "@/app/services/gameServer/accessService";
import {
  answerCameraRequest,
  joinAsCamera,
  listenToCamera,
  leaveAsCamera,
  listenToLobbyClosed,
  reportCameraEvent,
  reportCameraStatus,
  sendCameraPicture,
} from "@/app/services/gameServer/cameraService";
import { listenToDartPositions, listenToLobby } from "@/app/services/gameServer/lobbyService";
import { isConnected, onReconnected } from "@/app/services/gameServer/signalRClient";
import { getHubErrorMessage } from "@/app/utils/hubError";
import { disconnectLobby, forgetLobby, sameLobby, useLobbySession } from "@/app/utils/lobbySessionStore";
import { CameraStatus, GameStatus, Lobby, User } from "@/app/utils/types";
import { cameraFor } from "@/app/gameLogic/cameras";
import { turnKeyOf } from "@/app/components/lobby/game/turn";
import { cameraIdOf } from "./cameraId";
import { Outbox, Report } from "./outbox";

export type DeviceSession =
  | { status: "connecting" | "locked"; lobby: null }
  | { status: "joined"; lobby: Lobby }
  | { status: "closed"; lobby: null; reason: string };

const CONNECTING: DeviceSession = { status: "connecting", lobby: null };

/** The turn this camera has to read, or null. */
export function turnToRead(lobby: Lobby | null, cameraId: string): string | null {
  if (lobby?.gameStatus !== GameStatus.Running) return null;
  return cameraFor(lobby, lobby.players[lobby.currentPlayerIndex])?.id === cameraId ? turnKeyOf(lobby) : null;
}

/**
 * This device in a lobby as its camera: without a seat, and known to the server by
 * its connection. So it may use the same account as the device that is played on.
 */
export function useCameraSession(lobbyId: string, user: NonNullable<User>, playerKey: string | null) {
  const [cameraId] = useState(() => cameraIdOf(user.id));
  const [session, setSession] = useState<DeviceSession>(CONNECTING);
  /** Labels of the turn as the device that is played on shows them, corrections included. */
  const [darts, setDarts] = useState<{ score: number; multiplier: number }[]>([]);
  /** Players who would like to use this camera. */
  const [requests, setRequests] = useState<number[]>([]);
  /** Counts how often the lobby was entered: afterwards the server has to hear everything again. */
  const [joins, setJoins] = useState(0);
  const attempt = useRef(0);
  const joined = useRef(false);

  const showLobby = useCallback((serverLobby: any) => {
    const lobby = mapServerLobbyToLobby(serverLobby);
    setSession({ status: "joined", lobby });
    setDarts(lobby.customData?.currentTurnDarts?.darts ?? []);
    setRequests(lobby.cameras?.find((c) => c.id === cameraId)?.requests ?? []);
  }, [cameraId]);

  const close = useCallback((reason: string) => {
    attempt.current++;
    joined.current = false;
    setSession({ status: "closed", lobby: null, reason });
  }, []);

  /** Rejects only when a password was given, so that its form can show why. */
  const join = useCallback(
    async (password: string | null = null) => {
      const mine = ++attempt.current;
      try {
        const lobby = await joinAsCamera(lobbyId, cameraId, password, playerKey);
        if (mine !== attempt.current) return;
        if (!lobby) return close("This lobby doesn't exist any more.");
        joined.current = true;
        showLobby(lobby);
        setJoins((n) => n + 1);
      } catch (error) {
        if (mine !== attempt.current) return;
        if (password !== null) throw error;
        if (isPasswordRequired(error)) setSession({ status: "locked", lobby: null });
        else if (!joined.current) close(getHubErrorMessage(error, "Could not connect to the lobby."));
      }
    },
    [lobbyId, cameraId, playerKey, close, showLobby]
  );

  useEffect(() => {
    // Nobody plays on the camera. In the same lobby the server settles what becomes of the seat.
    const { status, lobbyId: playedIn } = useLobbySession.getState();
    if (sameLobby(playedIn, lobbyId)) forgetLobby();
    else if (status !== "idle" && status !== "closed") disconnectLobby();
    void join();

    const unsubscribe = [
      listenToLobby((lobby) => {
        if (!joined.current || !sameLobby(lobby?.id, lobbyId)) return;
        if (lobby.cameras?.some((c: { id: string }) => c.id === cameraId)) showLobby(lobby);
        else close("This camera was removed from the lobby.");
      }),
      listenToCamera((camera) => {
        if (joined.current && camera.id === cameraId) setRequests(camera.requests ?? []);
      }),
      listenToDartPositions((_, live) => joined.current && setDarts(live ?? [])),
      listenToLobbyClosed((id) => sameLobby(id, lobbyId) && close("Everybody has left the lobby.")),
      onReconnected(() => void join()),
    ];
    const attempts = attempt;
    return () => {
      attempts.current++;
      unsubscribe.forEach((stop) => stop());
      // Even before the answer to joining: the server handles both in this order. Without a
      // connection (logged out) it already knows.
      if (!joined.current || isConnected()) leaveAsCamera(lobbyId, cameraId).catch(() => {});
      joined.current = false;
    };
  }, [lobbyId, cameraId, join, close, showLobby]);

  // ---------- reports ----------

  const turn = turnToRead(session.lobby, cameraId);
  const [outbox] = useState(() => new Outbox((event) => reportCameraEvent(lobbyId, cameraId, event)));
  useEffect(() => outbox.keepOnly(turn), [outbox, turn]);
  useEffect(() => void outbox.flush(), [outbox, joins]);

  const report = useCallback((event: Omit<Report, "id">) => outbox.add(event), [outbox]);
  const reportStatus = useCallback(
    (status: CameraStatus, dartsInBoard: number) =>
      void reportCameraStatus(lobbyId, cameraId, status, dartsInBoard).catch(() => {}),
    [lobbyId, cameraId]
  );
  const sendPicture = useCallback(
    (picture: string) => void sendCameraPicture(lobbyId, cameraId, picture).catch(() => {}),
    [lobbyId, cameraId]
  );

  const answer = useCallback(
    (userId: number, allow: boolean) => void answerCameraRequest(lobbyId, cameraId, userId, allow).catch(() => {}),
    [lobbyId, cameraId]
  );

  return { cameraId, session, darts, requests, answer, joins, turn, join, report, reportStatus, sendPicture };
}
