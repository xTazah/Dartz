"use client";

import React, { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowPathIcon, VideoCameraIcon } from "@heroicons/react/24/solid";
import LobbyHandler from "@/app/handlers/lobbyHandler";
import { becomeCamera } from "@/app/components/camera/device/becomeCamera";
import { parseLobbyCode } from "@/app/utils/lobbyCode";
import styles from "../../styles/dashboard.module.scss";

const MESSAGE_ID = "join-message";

/** Native inputs and buttons only: taps and form submits have to work on every phone. */
export default function JoinForm() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [opening, startOpening] = useTransition();
  const [canPaste, setCanPaste] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const busy = checking || opening;

  // Some browsers don't let pages read the clipboard, and none do without HTTPS.
  useEffect(() => setCanPaste(typeof navigator.clipboard?.readText === "function"), []);

  const changeCode = (raw: string) => {
    setCode(parseLobbyCode(raw));
    setMessage(null);
  };

  const refuse = (reason: string) => {
    setMessage(reason);
    inputRef.current?.focus();
  };

  const paste = async () => {
    let text: string;
    try {
      text = await navigator.clipboard.readText();
    } catch {
      refuse("Pasting was blocked. Please type the code.");
      return;
    }
    if (parseLobbyCode(text) === "") {
      refuse("There is no code to paste. Copy it first.");
      return;
    }
    changeCode(text);
    // Not the field: that would open the keyboard on phones, right over this button.
    submitRef.current?.focus();
  };

  /** As a player (or spectator), or only as the camera of somebody who plays on another device. */
  const open = async (page: "lobby" | "camera") => {
    if (busy) return;
    if (code === "") {
      refuse("Enter the code of the lobby first.");
      return;
    }
    setMessage(null);
    setChecking(true);
    try {
      if (await LobbyHandler.getLobbyExists(code)) {
        startOpening(() =>
          page === "camera" ? becomeCamera(code, router.push) : router.push(`/lobby?id=${encodeURIComponent(code)}`)
        );
      } else {
        refuse(`There is no lobby with the code ${code}.`);
      }
    } catch {
      setMessage("Could not reach the game server. Please try again.");
    } finally {
      setChecking(false);
    }
  };

  return (
    <form
      className={`${styles.card} ${styles.join}`}
      onSubmit={(e) => {
        e.preventDefault();
        void open("lobby");
      }}
      noValidate
    >
      <div>
        <h2 className={styles.joinTitle}>
          <label htmlFor="lobby-code">Join with a code</label>
        </h2>
        <p className={styles.joinHint}>Did a friend send you one?</p>
      </div>
      <div className={styles.joinRow}>
        <div className={styles.codeField}>
          <input
            ref={inputRef}
            id="lobby-code"
            type="text"
            value={code}
            onChange={(e) => changeCode(e.target.value)}
            placeholder="Lobby code"
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            aria-invalid={message !== null}
            aria-describedby={message ? MESSAGE_ID : undefined}
          />
          {canPaste && code === "" && (
            <button type="button" className={styles.paste} onClick={paste}>
              Paste
            </button>
          )}
        </div>
        <button
          ref={submitRef}
          type="submit"
          className={`${styles.joinButton} ${code !== "" ? styles.ready : ""}`}
          disabled={busy}
          aria-busy={busy}
        >
          {busy && <ArrowPathIcon aria-hidden="true" className="size-5 animate-spin" />}
          {busy ? "Joining…" : "Join"}
        </button>
      </div>
      <p id={MESSAGE_ID} role="alert" className={styles.joinMessage}>
        {message}
      </p>
      <p className={styles.asCamera}>
        Phone on a stand?
        <button type="button" onClick={() => void open("camera")} disabled={busy}>
          <VideoCameraIcon aria-hidden="true" className="size-5" />
          Use as camera
        </button>
      </p>
    </form>
  );
}
