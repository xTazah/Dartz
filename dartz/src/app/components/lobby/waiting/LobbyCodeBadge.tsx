"use client";

import React from "react";
import { DocumentDuplicateIcon } from "@heroicons/react/24/outline";
import styles from "@/app/styles/lobby.module.scss";
import { copyText } from "./clipboard";

/** Compact lobby code with a copy button, shown while a game is running. */
export default function LobbyCodeBadge({ lobbyId }: { lobbyId: string }) {
  return (
    <span className={styles.codeChip}>
      Code <span className={styles.codeChipValue}>{lobbyId}</span>
      <button
        type="button"
        className={styles.iconButton}
        aria-label="Copy lobby code"
        title="Copy lobby code"
        onClick={() => copyText(lobbyId, "Lobby code copied")}
      >
        <DocumentDuplicateIcon aria-hidden="true" className="size-5" />
      </button>
    </span>
  );
}
