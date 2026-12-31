"use client";

import React, { useEffect, useRef, useState } from "react";
import { CheckIcon, DocumentDuplicateIcon, LinkIcon, ShareIcon } from "@heroicons/react/24/outline";
import styles from "@/app/styles/lobby.module.scss";
import { copyText, lobbyLink } from "./clipboard";

type Copied = "code" | "link" | null;

/** The lobby code, large enough to read it out, with ways to pass it on. */
export default function LobbyShare({ lobbyId }: { lobbyId: string }) {
  const [copied, setCopied] = useState<Copied>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);

  // The share sheet of phones and tablets includes copying; elsewhere a plain link is quicker.
  const [canShare, setCanShare] = useState(false);
  useEffect(() => {
    setCanShare(typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches);
  }, []);

  const copy = async (what: "code" | "link") => {
    if (!(await copyText(what === "code" ? lobbyId : lobbyLink(lobbyId)))) return;
    setCopied(what);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(null), 2000);
  };

  const share = async () => {
    try {
      await navigator.share({ title: "Join my Dartz lobby", text: `Join my Dartz lobby: ${lobbyId}`, url: lobbyLink(lobbyId) });
    } catch {
      // dismissed by the user
    }
  };

  const half = Math.ceil(lobbyId.length / 2);
  const LinkButtonIcon = canShare ? ShareIcon : copied === "link" ? CheckIcon : LinkIcon;

  return (
    <div className={styles.share}>
      <div className="min-w-0">
        <span className={styles.codeLabel}>Lobby code</span>
        {/* Two groups are easier to read out; the gap is only visual, so copying gives the plain code. */}
        <span className={styles.code}>
          <span>{lobbyId.slice(0, half)}</span>
          <span>{lobbyId.slice(half)}</span>
        </span>
      </div>
      <div className={styles.shareActions}>
        <button type="button" className={styles.shareButton} onClick={() => copy("code")}>
          {copied === "code" ? <CheckIcon aria-hidden="true" /> : <DocumentDuplicateIcon aria-hidden="true" />}
          {copied === "code" ? "Copied" : "Copy code"}
        </button>
        <button type="button" className={styles.shareButton} onClick={canShare ? share : () => copy("link")}>
          <LinkButtonIcon aria-hidden="true" />
          {canShare ? "Share link" : copied === "link" ? "Copied" : "Copy link"}
        </button>
      </div>
      <span className="sr-only" role="status">
        {copied && (copied === "code" ? "Lobby code copied" : "Invite link copied")}
      </span>
    </div>
  );
}
