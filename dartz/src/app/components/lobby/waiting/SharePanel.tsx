"use client";

import React from "react";
import { DocumentDuplicateIcon, LinkIcon, ShareIcon } from "@heroicons/react/24/outline";
import styles from "@/app/styles/lobby.module.scss";
import { copyText, lobbyLink } from "./clipboard";

/** Prominent lobby code with copy-code, copy-link and (where supported) native share. */
export default function SharePanel({ lobbyId }: { lobbyId: string }) {
  const [canShare, setCanShare] = React.useState(false);
  React.useEffect(() => {
    setCanShare(typeof navigator !== "undefined" && typeof navigator.share === "function");
  }, []);

  const share = async () => {
    try {
      await navigator.share({ title: "Join my Dartz lobby", text: `Join my Dartz lobby: ${lobbyId}`, url: lobbyLink(lobbyId) });
    } catch {
      // dismissed by the user
    }
  };

  return (
    <section className={`${styles.section} ${styles.share}`} aria-label="Share lobby">
      <span className={styles.codeLabel}>Lobby code</span>
      <span className={styles.code}>{lobbyId}</span>
      <div className={styles.shareActions}>
        <button type="button" className={styles.shareButton} onClick={() => copyText(lobbyId, "Lobby code copied")}>
          <DocumentDuplicateIcon aria-hidden="true" className="size-5" />
          Copy code
        </button>
        <button
          type="button"
          className={styles.shareButton}
          onClick={() => copyText(lobbyLink(lobbyId), "Invite link copied")}
        >
          <LinkIcon aria-hidden="true" className="size-5" />
          Copy link
        </button>
        {canShare && (
          <button type="button" className={styles.shareButton} onClick={share}>
            <ShareIcon aria-hidden="true" className="size-5" />
            Share
          </button>
        )}
      </div>
    </section>
  );
}
