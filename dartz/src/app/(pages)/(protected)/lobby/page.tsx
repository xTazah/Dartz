"use client";
import React, { useEffect, useState, useRef, useCallback, useMemo } from "react";
import LobbyHandler, { mapServerLobbyToLobby } from "@/app/handlers/lobbyHandler";
import * as gameServerLobby from "@/app/services/gameServer/lobbyService";
import { disconnectFromLobby } from "@/app/services/gameServer/lobbyService";
import WaitingLobby from "@/app/components/lobby/waitingLobby";
import dynamic from "next/dynamic";
import { useSearchParams, useRouter } from "next/navigation";
import { UserContext } from "@/app/components/userProvider/userProvider";
import { GameMode, GameStatus, Lobby, User } from "@/app/utils/types";
import { findGameMode, isX01Key, x01Key } from "@/app/utils/constants";
import { getPreferences } from "@/app/utils/preferencesStore";
import { getMatchFormat, toSetsAndLegs } from "@/app/gameLogic/matchFormat";
import LobbyCodeBadge from "@/app/components/lobby/waiting/LobbyCodeBadge";
import { toast } from "sonner";
import { getHubErrorMessage } from "@/app/utils/hubError";
import LobbyPasswordPrompt from "@/app/components/lobby/LobbyPasswordPrompt";
import { isPasswordRequired } from "@/app/services/gameServer/accessService";
import { onReconnected } from "@/app/services/gameServer/signalRClient";
import InviteDropZone from "@/app/components/DragDrop/inviteDropZone";
import { useInviteFromUrl } from "@/app/components/DragDrop/useInviteFromUrl";

// Only the waiting room is needed to show the lobby; the rest is split off.
const loadGame = () => import("@/app/components/lobby/game");
const loadWinnerScreen = () => import("@/app/components/lobby/winnerScreen");
const Game = dynamic(loadGame, {
  loading: () => <p className="text-center text-[var(--font-color-muted)]">Loading game…</p>,
});
const WinnerScreen = dynamic(loadWinnerScreen);
const EmoteLayer = dynamic(() => import("@/app/components/lobby/emotes/EmoteLayer"));
const LobbyChatButton = dynamic(() => import("@/app/components/chat/LobbyChatButton"));
const LobbyChatSession = dynamic(() => import("@/app/components/chat/LobbyChatSession"));

/** `?mode=x01` means "X01 with the user's preferred starting score". */
function resolveGameMode(paramMode: string | null): GameMode | undefined {
  if (!paramMode) return undefined;
  if (paramMode.toLowerCase() === "x01") return findGameMode(x01Key(getPreferences().defaultX01Start));
  return findGameMode(paramMode);
}

/** Lobby codes are case-insensitive on the server. */
const sameLobby = (a: string | null | undefined, b: string | null | undefined) =>
  !!a && !!b && a.toUpperCase() === b.toUpperCase();

export default function LobbyPage() {
  const searchParams = useSearchParams();
  const id = searchParams.get("id");
  const paramMode = searchParams.get("mode");
  // Memoised so a late preferences change can't re-run the create-lobby effect.
  const gameMode = useMemo(() => resolveGameMode(paramMode), [paramMode]);

  const router = useRouter();
  const { user, setInLobby } = React.useContext(UserContext)!;
  const userId = user?.id;
  const [lobby, setLobby] = useState<Lobby | null>(null);
  /** Lobby that is waiting for its password to be entered. */
  const [lockedLobbyId, setLockedLobbyId] = useState<string | null>(null);
  const lobbyRef = useRef<Lobby | null>(null);
  const userRef = useRef<User | null>(null);
  const unsubscribeRef = useRef<(() => void) | null>(null);

  // Fetch the game, the 3D board and its models while connecting and waiting,
  // so that starting the game doesn't wait for them.
  useEffect(() => {
    const preload = () => {
      void loadGame();
      void loadWinnerScreen();
      void import("@/app/components/dartboard/InteractiveDartboard");
    };
    if (typeof window.requestIdleCallback !== "function") {
      const timer = setTimeout(preload, 200);
      return () => clearTimeout(timer);
    }
    const handle = window.requestIdleCallback(preload, { timeout: 2000 });
    return () => window.cancelIdleCallback(handle);
  }, []);

  useEffect(() => { lobbyRef.current = lobby; }, [lobby]);
  useEffect(() => { userRef.current = user; }, [user]);
  useInviteFromUrl(lobby);

  /**
   * Canonical id of the lobby this page is in. Updates for any other lobby are
   * ignored, and navigating to a different lobby (quick play, accepting an
   * invite) on this same mounted page first disconnects from this one.
   */
  const activeLobbyIdRef = useRef<string | null>(null);

  // Handle incoming lobby updates from SignalR
  const handleLobbyUpdate = useCallback((serverLobby: any) => {
    if (!sameLobby(serverLobby?.id, activeLobbyIdRef.current)) return;
    setLobby(mapServerLobbyToLobby(serverLobby));
  }, []);

  const enterLobby = useCallback((joined: Lobby, requestedId: string) => {
    activeLobbyIdRef.current = joined.id || requestedId;
    setLockedLobbyId(null);
    setLobby(joined);
    setInLobby(true);
    // Codes are case-insensitive on the server; keep its canonical id in the URL.
    if (joined.id && joined.id !== requestedId) {
      history.replaceState(null, "", `/lobby?id=${joined.id}`);
    }
  }, [setInLobby]);

  const lobbyGone = useCallback(() => {
    toast.error("Lobby not found or no longer exists.");
    router.push("/");
  }, [router]);

  const submitPassword = async (password: string) => {
    if (!lockedLobbyId) return;
    const joined = await LobbyHandler.joinLobbyWithPassword(lockedLobbyId, user, password);
    if (!sameLobby(lockedLobbyId, activeLobbyIdRef.current)) {
      // Cancelled or moved on while joining: don't stay behind as connected.
      if (joined && user) disconnectFromLobby(joined.id, user.id).catch(() => {});
      return;
    }
    if (joined) enterLobby(joined, lockedLobbyId);
    else lobbyGone();
  };

  // The server only knows the old connection after a drop: take the seat back.
  useEffect(
    () =>
      onReconnected(() => {
        const current = lobbyRef.current;
        if (!current || !userRef.current || !sameLobby(current.id, activeLobbyIdRef.current)) return;
        LobbyHandler.joinLobby(current.id, userRef.current)
          .then((joined) => {
            if (!sameLobby(current.id, activeLobbyIdRef.current)) return;
            if (joined) setLobby(joined);
            else lobbyGone();
          })
          .catch((err) => console.error("Failed to rejoin after reconnect:", err));
      }),
    [lobbyGone]
  );

  useEffect(() => {
    let cancelled = false;

    // Our own replaceState to the canonical id (after create/join) re-runs
    // this effect: stay in the current lobby.
    if (id && sameLobby(id, activeLobbyIdRef.current)) return;

    const leaveCurrentLobby = () => {
      const previous = activeLobbyIdRef.current;
      const currentUser = userRef.current;
      unsubscribeRef.current?.();
      unsubscribeRef.current = null;
      activeLobbyIdRef.current = null;
      if (previous && currentUser) disconnectFromLobby(previous, currentUser.id).catch(() => {});
      setLobby(null);
      setLockedLobbyId(null);
    };

    const init = async () => {
      try {
        if (!id && gameMode) {
          leaveCurrentLobby();
          // Create new lobby
          const newLobbyId = await LobbyHandler.createLobby(userRef.current, gameMode);
          if (cancelled) return;

          activeLobbyIdRef.current = newLobbyId;
          unsubscribeRef.current = gameServerLobby.listenToLobby(handleLobbyUpdate);

          const joinedLobby = await LobbyHandler.joinLobby(newLobbyId, userRef.current);
          if (cancelled) return;
          if (joinedLobby) {
            activeLobbyIdRef.current = joinedLobby.id || newLobbyId;
            setLobby(joinedLobby);
          }

          // Apply the user's default match settings (results arrive via LobbyUpdated).
          // Done before replaceState: that changes the search params and re-runs this effect.
          const prefs = getPreferences();
          const { sets, legs } = toSetsAndLegs({
            type: prefs.defaultMatchFormat,
            sets: prefs.defaultSets,
            legs: prefs.defaultLegs,
          });
          const current = joinedLobby ? toSetsAndLegs(getMatchFormat(joinedLobby)) : null;
          // Sent together to save a round trip; the server handles them in order.
          await Promise.all([
            !current || current.sets !== sets || current.legs !== legs
              ? LobbyHandler.changeSetsAndLegs(newLobbyId, sets, legs)
              : null,
            isX01Key(gameMode.key) && (!joinedLobby || joinedLobby.outMode !== prefs.defaultOutMode)
              ? LobbyHandler.changeOutMode(newLobbyId, prefs.defaultOutMode)
              : null,
          ]);

          history.replaceState(null, "", `/lobby?id=${activeLobbyIdRef.current}`);
          setInLobby(true);
        } else if (id) {
          leaveCurrentLobby();
          // Join or reconnect to existing lobby
          activeLobbyIdRef.current = id;
          unsubscribeRef.current = gameServerLobby.listenToLobby(handleLobbyUpdate);

          const joinedLobby = await LobbyHandler.joinLobby(id, userRef.current);
          if (cancelled) return;

          if (joinedLobby) {
            enterLobby(joinedLobby, id);
          } else {
            lobbyGone();
          }
        }
      } catch (err) {
        if (id && isPasswordRequired(err)) {
          if (sameLobby(id, activeLobbyIdRef.current)) setLockedLobbyId(id);
          return;
        }
        console.error("Failed to join lobby:", err);
        if (!cancelled) {
          // e.g. "Lobby is full" from the server, or a network failure.
          toast.error(getHubErrorMessage(err, "Failed to connect to lobby."));
          router.push("/");
        }
      }
    };
    init();

    return () => { cancelled = true; };
  }, [id, paramMode, gameMode, userId, setInLobby, handleLobbyUpdate, router, enterLobby, lobbyGone]);

  useEffect(() => {
    return () => {
      setInLobby(false);
      const currentLobby = lobbyRef.current;
      const currentUser = userRef.current;

      if (currentLobby && currentUser) {
        // Mark as disconnected (not removed) so other players see the status
        // and the user can reconnect later
        disconnectFromLobby(currentLobby.id, currentUser.id);
      }
      activeLobbyIdRef.current = null;
      unsubscribeRef.current?.();
    };
  }, [setInLobby]);

  return (
    <>
      {/* The winner screen has a heading of its own. */}
      {lobby?.gameStatus !== GameStatus.Finished && (
        <div
          className={`flex items-center justify-between gap-3 mb-3 ${
            lobby?.gameStatus === GameStatus.Running ? "" : "max-w-[800px] mx-auto"
          }`}
        >
          <h1 className="text-xl font-bold">{lobby?.gameStatus === GameStatus.Running ? "Game" : "Lobby"}</h1>
          {lobby?.gameStatus === GameStatus.Running && <LobbyCodeBadge lobbyId={lobby.id} />}
        </div>
      )}

      {(() => {
        switch (lobby?.gameStatus) {
          case GameStatus.Waiting:
            return <WaitingLobby lobby={lobby} />;
          case GameStatus.Running:
            return (
              <InviteDropZone lobby={lobby}>
                <Game lobby={lobby} />
              </InviteDropZone>
            );
          case GameStatus.Finished:
            return <WinnerScreen lobby={lobby} />;
          default:
            if (lockedLobbyId) {
              return (
                <LobbyPasswordPrompt
                  key={lockedLobbyId}
                  lobbyId={lockedLobbyId}
                  onSubmit={submitPassword}
                  onCancel={() => router.push("/")}
                />
              );
            }
            return <p className="text-center text-[var(--font-color-muted)]">Connecting to lobby…</p>;
        }
      })()}

      {lobby && <EmoteLayer lobby={lobby} />}
      {lobby && <LobbyChatSession lobby={lobby} />}
      {lobby && <LobbyChatButton />}
    </>
  );
}
