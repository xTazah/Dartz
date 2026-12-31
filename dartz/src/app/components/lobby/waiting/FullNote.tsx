import React from "react";
import { MAX_LOBBY_PLAYERS } from "@/app/utils/constants";
import type { Lobby } from "@/app/utils/types";
import styles from "@/app/styles/lobby.module.scss";

export const isFull = (lobby: Lobby) => lobby.players.length >= MAX_LOBBY_PLAYERS;

/** Says that the lobby is full, and what that means for the choice at hand. */
export default function FullNote({ children }: { children?: React.ReactNode }) {
  return (
    <p className={styles.fullNote}>
      All {MAX_LOBBY_PLAYERS} places are taken. {children}
    </p>
  );
}
