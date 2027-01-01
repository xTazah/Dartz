"use client";
import React, { useContext, useEffect, useMemo, useState } from "react";
import WaitingLobby from "@/app/components/lobby/waitingLobby";
import dynamic from "next/dynamic";
import { useSearchParams, useRouter } from "next/navigation";
import { ArrowRightOnRectangleIcon } from "@heroicons/react/24/solid";
import { UserContext } from "@/app/components/userProvider/userProvider";
import { GameMode, GameStatus } from "@/app/utils/types";
import { findGameMode, x01Key } from "@/app/utils/constants";
import { getPreferences } from "@/app/utils/preferencesStore";
import {
  createLobby,
  disconnectLobby,
  enterLobby,
  leaveLobbyForGood,
  sameLobby,
  submitLobbyPassword,
  useLobbySession,
} from "@/app/utils/lobbySessionStore";
import LobbyCodeBadge from "@/app/components/lobby/waiting/LobbyCodeBadge";
import OtherDeviceBanner from "@/app/components/lobby/session/OtherDeviceBanner";
import LobbyPasswordPrompt from "@/app/components/lobby/LobbyPasswordPrompt";
import SwitchLobbyPrompt from "@/app/components/lobby/session/SwitchLobbyPrompt";
import { hasSeat } from "@/app/components/lobby/session/liveStatus";
import { useLeaveLobby } from "@/app/components/lobby/session/useLeaveLobby";
import InviteDropZone from "@/app/components/DragDrop/inviteDropZone";
import { useInviteFromUrl } from "@/app/components/DragDrop/useInviteFromUrl";
import styles from "@/app/styles/lobby.module.scss";

// Only the waiting room is needed to show the lobby; the rest is split off.
const loadGame = () => import("@/app/components/lobby/game");
const loadWinnerScreen = () => import("@/app/components/lobby/winnerScreen");
const Game = dynamic(loadGame, {
  loading: () => <p className="text-center text-[var(--font-color-muted)]">Loading game…</p>,
});
const WinnerScreen = dynamic(loadWinnerScreen);
const EmoteLayer = dynamic(() => import("@/app/components/lobby/emotes/EmoteLayer"));

/** `?mode=x01` means "X01 with the user's preferred starting score". */
function resolveGameMode(paramMode: string | null): GameMode | undefined {
  if (!paramMode) return undefined;
  if (paramMode.toLowerCase() === "x01") return findGameMode(x01Key(getPreferences().defaultX01Start));
  return findGameMode(paramMode);
}

/**
 * `/lobby?id=<code>` joins that lobby, `/lobby?mode=<mode>` creates one. The page is
 * only a view: the user stays in the lobby when leaving it (see lobbySessionStore).
 */
export default function LobbyPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const id = searchParams.get("id");
  const userId = useContext(UserContext)?.user?.id;
  const { status, lobby } = useLobbySession();

  // One lobby at a time, but never give up a running game without asking.
  const busy = status === "joined" && lobby?.gameStatus === GameStatus.Running && hasSeat(lobby, userId);
  if (busy && (id ? !sameLobby(id, lobby.id) : searchParams.has("mode"))) {
    return (
      <SwitchLobbyPrompt
        lobby={lobby}
        joinId={id}
        onStay={() => router.replace(`/lobby?id=${lobby.id}`)}
        onLeave={() => void leaveLobbyForGood(lobby.id, userId!)}
      />
    );
  }
  return <LobbyView />;
}

function LobbyView() {
  const searchParams = useSearchParams();
  const id = searchParams.get("id");
  const paramMode = searchParams.get("mode");
  // Memoised so a late preferences change can't re-run the create-lobby effect.
  const gameMode = useMemo(() => resolveGameMode(paramMode), [paramMode]);

  const router = useRouter();
  const { user } = useContext(UserContext)!;
  const userId = user?.id;
  const session = useLobbySession();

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

  // Left, or could not enter.
  useEffect(
    () =>
      useLobbySession.subscribe((now, before) => {
        if (now.status === "closed" && before.status !== "closed") router.push("/");
      }),
    [router]
  );

  /** What the URL asked for when it was last acted on; until then the session may be an older lobby. */
  const [handled, setHandled] = useState<string | null>(null);
  const request = id ?? gameMode?.key ?? null;
  useEffect(() => {
    if (id) void enterLobby(id, user);
    else if (gameMode) void createLobby(gameMode, user);
    else if (useLobbySession.getState().status !== "joined") router.replace("/");
    setHandled(request);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a changed profile is no reason to enter again
  }, [id, gameMode, userId]);

  // Show the server's id of the lobby in the URL, whatever led here. Runs after the
  // effect above, which has already let go of an older lobby.
  const { status, lobbyId } = session;
  useEffect(() => {
    const now = useLobbySession.getState();
    if (now.status === "joined" && now.lobbyId !== id) {
      history.replaceState(null, "", `/lobby?id=${now.lobbyId}`);
    }
  }, [status, lobbyId, id]);

  const isRequested = id ? sameLobby(id, lobbyId) : handled === request;
  const lobby = isRequested ? session.lobby : null;
  useInviteFromUrl(lobby);

  const running = lobby?.gameStatus === GameStatus.Running;
  const { requestLeave, confirmModal } = useLeaveLobby(
    lobby?.id,
    lobby && { state: "running", seated: hasSeat(lobby, userId) }
  );

  // On the way to the dashboard.
  if (handled !== null && status === "closed") return null;

  return (
    <>
      {/* The winner screen has a heading of its own. */}
      {lobby?.gameStatus !== GameStatus.Finished && (
        <div className={`flex items-center justify-between gap-3 mb-3 ${running ? "" : "max-w-[800px] mx-auto"}`}>
          <h1 className="text-xl font-bold">{running ? "Game" : "Lobby"}</h1>
          {running && (
            <div className="flex min-w-0 items-center gap-2">
              <LobbyCodeBadge lobbyId={lobby.id} />
              <button
                type="button"
                className="flex items-center gap-2 min-h-[44px] px-3 rounded-xl text-sm font-semibold text-[var(--danger)] hover:bg-[var(--component-background-hover)] transition-colors"
                onClick={requestLeave}
              >
                <ArrowRightOnRectangleIcon aria-hidden="true" className="size-5" />
                Leave
              </button>
            </div>
          )}
        </div>
      )}

      {lobby && session.onOtherDevice && <OtherDeviceBanner lobbyId={lobby.id} />}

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
            if (isRequested && status === "locked" && lobbyId) {
              return (
                <LobbyPasswordPrompt
                  key={lobbyId}
                  lobbyId={lobbyId}
                  onSubmit={submitLobbyPassword}
                  onCancel={disconnectLobby}
                />
              );
            }
            return <p className="text-center text-[var(--font-color-muted)]">Connecting to lobby…</p>;
        }
      })()}

      {lobby && <EmoteLayer lobby={lobby} />}
      {confirmModal}
    </>
  );
}
