"use client";

import React from "react";
import { ExclamationTriangleIcon } from "@heroicons/react/24/solid";
import styles from "@/app/styles/lobby.module.scss";
import { Lobby } from "@/app/utils/types";

interface SwitchLobbyPromptProps {
  /** The running game the user would leave. */
  lobby: Lobby;
  /** Code of the lobby to join; none for a new one. */
  joinId: string | null;
  onStay: () => void;
  onLeave: () => void;
}

/** Shown instead of another lobby while the user still plays in a running game. */
export default function SwitchLobbyPrompt({ lobby, joinId, onStay, onLeave }: SwitchLobbyPromptProps) {
  const alone = lobby.players.filter((p) => p.botDifficulty == null).length < 2;

  return (
    <div className={styles.container}>
      <section className={styles.section} aria-labelledby="switch-lobby-title">
        <div className={`${styles.popoverStack} max-w-md mx-auto text-center`}>
          <ExclamationTriangleIcon aria-hidden="true" className="size-8 mx-auto text-[var(--warning)]" />
          <h2 id="switch-lobby-title" className={styles.popoverTitle}>
            Your {lobby.gameMode.name} game is still running
          </h2>
          <p className={styles.popoverText}>
            {joinId ? `Joining lobby ${joinId}` : "Creating a new lobby"} means leaving it for good.
            {alone ? "" : " The others play on without you."}
          </p>
          <div className={styles.buttonRow}>
            <button type="button" className={styles.actionButton} style={{ color: "var(--danger)" }} onClick={onLeave}>
              {joinId ? "Leave and join" : "Leave and create"}
            </button>
            <button type="button" autoFocus className={`${styles.actionButton} ${styles.primary}`} onClick={onStay}>
              Back to the game
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
