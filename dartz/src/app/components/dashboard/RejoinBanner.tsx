"use client";

import React, { useCallback, useContext, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowPathIcon } from "@heroicons/react/24/solid";
import { ActiveLobby, getActiveLobby } from "@/app/services/gameServer/accessService";
import { leaveLobby } from "@/app/services/gameServer/lobbyService";
import { onReconnected } from "@/app/services/gameServer/signalRClient";
import { findGameMode } from "@/app/utils/constants";
import { getHubErrorMessage } from "@/app/utils/hubError";
import styles from "@/app/styles/lobby.module.scss";
import { UserContext } from "../userProvider/userProvider";

/** The server doesn't tell us when a game we are not connected to ends. */
const REFRESH_MS = 30_000;

/** Way back into a running game the user still has a seat in. */
export default function RejoinBanner() {
  const router = useRouter();
  const user = useContext(UserContext)?.user;
  const userId = user?.id;
  const [lobby, setLobby] = useState<ActiveLobby | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const latestRequest = useRef(0);

  /** Rejects when the server can't be reached; the banner then stays as it is. */
  const refresh = useCallback(async () => {
    const request = ++latestRequest.current;
    const active = await getActiveLobby();
    if (request === latestRequest.current) setLobby(active);
    return active;
  }, []);

  useEffect(() => {
    if (userId === undefined) return;
    const quietRefresh = () => { refresh().catch(() => {}); };
    const onVisible = () => { if (document.visibilityState === "visible") quietRefresh(); };
    quietRefresh();
    const unsubscribe = onReconnected(quietRefresh);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      unsubscribe();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [userId, refresh]);

  const lobbyId = lobby?.id;
  useEffect(() => {
    setConfirming(false);
    if (!lobbyId) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") refresh().catch(() => {});
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [lobbyId, refresh]);

  if (!lobby || userId === undefined) return null;

  const rejoin = async () => {
    setBusy(true);
    try {
      const active = await refresh();
      if (active?.id === lobby.id) router.push(`/lobby?id=${encodeURIComponent(lobby.id)}`);
      else toast("That game is already over.");
    } catch (error) {
      toast.error(getHubErrorMessage(error, "Could not reach the game server. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  const leave = async () => {
    setBusy(true);
    try {
      await leaveLobby(lobby.id, userId);
      setLobby(null);
      await refresh().catch(() => {}); // there may be another running game
    } catch (error) {
      toast.error(getHubErrorMessage(error, "Could not leave the game. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  const mode = findGameMode(lobby.gameModeKey)?.name ?? lobby.gameModeKey;

  return (
    <section
      aria-label="Game in progress"
      className="col-span-full flex flex-wrap items-center justify-between gap-4 p-5 rounded-[15px] border-2 border-[var(--primary)] bg-[var(--component-background)]"
    >
      <div className="min-w-0 flex-[1_1_220px]" role="status">
        <p className="m-0 text-lg font-semibold text-[rgb(var(--foreground-rgb))]">
          {confirming ? "Leave this game for good?" : "Your game is still running"}
        </p>
        <p className="m-0 text-sm text-[var(--font-color-muted)] [overflow-wrap:anywhere]">
          {confirming ? "You give up your seat and can't get it back." : `${mode} · ${lobby.playerNames.join(", ")}`}
        </p>
      </div>
      <div className={`${styles.buttonRow} flex-[1_1_260px] sm:max-w-sm`}>
        {confirming ? (
          <>
            <button type="button" autoFocus className={styles.actionButton} onClick={() => setConfirming(false)}>
              Cancel
            </button>
            <button
              type="button"
              className={styles.actionButton}
              style={{ color: "var(--danger)" }}
              disabled={busy}
              onClick={leave}
            >
              Leave for good
            </button>
          </>
        ) : (
          <>
            <button type="button" className={styles.actionButton} disabled={busy} onClick={() => setConfirming(true)}>
              Leave game
            </button>
            <button type="button" className={`${styles.actionButton} ${styles.primary}`} disabled={busy} onClick={rejoin}>
              <ArrowPathIcon aria-hidden="true" className="size-5" />
              Rejoin
            </button>
          </>
        )}
      </div>
    </section>
  );
}
