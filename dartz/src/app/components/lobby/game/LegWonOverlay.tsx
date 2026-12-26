"use client";

import React, { useEffect } from "react";
import { TrophyIcon } from "@heroicons/react/24/solid";
import { Lobby } from "@/app/utils/types";
import type { LegWonEvent } from "@/app/services/gameServer/lobbyService";
import { getMatchFormat } from "@/app/gameLogic/matchFormat";
import { countOf } from "@/app/utils/plural";
import styles from "@/app/styles/game.module.scss";

const AUTO_DISMISS_MS = 4000;

interface LegWonOverlayProps {
  event: LegWonEvent;
  /** Lobby after the leg (already updated: LegWon arrives after LobbyUpdated). */
  lobby: Lobby;
  meId: number | undefined;
  onDismiss: () => void;
}

/** Brief celebration between legs; dismisses itself, or on tap / Escape. */
export default function LegWonOverlay({ event, lobby, meId, onDismiss }: LegWonOverlayProps) {
  useEffect(() => {
    const timer = setTimeout(onDismiss, AUTO_DISMISS_MS);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onDismiss();
    window.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
    };
  }, [onDismiss]);

  const showSets = getMatchFormat(lobby).type === "sets";
  const starter = lobby.players[lobby.legStarterIndex] ?? lobby.players[lobby.currentPlayerIndex];
  const isMe = event.winnerUserId === meId;
  const starterIsMe = starter?.user?.id === meId;

  return (
    <div className={styles.legOverlay} role="status" aria-live="assertive" onClick={onDismiss}>
      <div className={styles.legOverlayCard}>
        <div className={styles.legOverlayTrophy} aria-hidden="true">
          <TrophyIcon className="w-10 h-10" />
        </div>
        <h2 className={styles.legOverlayTitle}>
          {isMe ? "You win" : `${event.winnerUsername} wins`} the {event.setWon ? "set" : "leg"}!
        </h2>
        {event.checkoutScore != null && (
          <p className={styles.legOverlayCheckout}>
            Checkout <strong>{event.checkoutScore}</strong>
          </p>
        )}

        <ul className={styles.legOverlayStandings} aria-label="Standings">
          {lobby.players.map((p) => (
            <li key={p.user?.id} className={p.user?.id === event.winnerUserId ? styles.legOverlayWinner : ""}>
              <span>{p.user?.username}</span>
              <span>
                {showSets && <>{countOf(p.sets, "set")} · </>}
                {countOf(p.legs, "leg")}
              </span>
            </li>
          ))}
        </ul>

        {starter && (
          <p className={styles.legOverlayNext}>
            {starterIsMe ? "You throw" : `${starter.user?.username} throws`} first in the next leg
          </p>
        )}
        <button type="button" className={styles.textButton} onClick={onDismiss}>
          Continue
        </button>
      </div>
    </div>
  );
}
