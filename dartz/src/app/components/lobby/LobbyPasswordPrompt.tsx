"use client";

import React, { useEffect, useRef, useState } from "react";
import { LockClosedIcon } from "@heroicons/react/24/solid";
import { MAX_LOBBY_PASSWORD_LENGTH } from "@/app/services/gameServer/accessService";
import { onLobbyInviteReceived } from "@/app/services/gameServer/userService";
import { getHubErrorMessage } from "@/app/utils/hubError";
import styles from "@/app/styles/lobby.module.scss";

interface LobbyPasswordPromptProps {
  lobbyId: string;
  /** Tries to join; rejects with the server's error when the password is wrong. */
  onSubmit: (password: string) => Promise<void>;
  onCancel: () => void;
}

/** Shown instead of the lobby while its password is still needed. */
export default function LobbyPasswordPrompt({ lobbyId, onSubmit, onCancel }: LobbyPasswordPromptProps) {
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const submitRef = useRef(onSubmit);
  useEffect(() => { submitRef.current = onSubmit; }, [onSubmit]);

  // An invite opens the lobby without a password, so stop asking once one arrives.
  useEffect(
    () =>
      onLobbyInviteReceived((invite: any) => {
        if (invite?.lobbyId?.toUpperCase() === lobbyId.toUpperCase()) submitRef.current("").catch(() => {});
      }),
    [lobbyId]
  );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!password) {
      setError("Enter the password.");
      inputRef.current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit(password);
    } catch (err) {
      setError(getHubErrorMessage(err, "Could not join the lobby. Please try again."));
      inputRef.current?.select();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.container}>
      <section className={styles.section} aria-labelledby="lobby-password-title">
        <form className={`${styles.popoverStack} max-w-sm mx-auto`} onSubmit={submit} noValidate>
          <LockClosedIcon aria-hidden="true" className="size-8 mx-auto text-[var(--primary)]" />
          <h2 id="lobby-password-title" className={`${styles.popoverTitle} text-center`}>
            This lobby needs a password
          </h2>
          <p className={`${styles.popoverText} text-center`}>Ask the host of lobby {lobbyId} for it.</p>
          <div className={styles.field}>
            <label className={styles.fieldLabel} htmlFor="lobby-password">
              Password
            </label>
            <input
              ref={inputRef}
              id="lobby-password"
              type={show ? "text" : "password"}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              autoFocus
              maxLength={MAX_LOBBY_PASSWORD_LENGTH}
              className="dz-input min-h-[44px]"
              value={password}
              aria-invalid={!!error}
              aria-describedby={error ? "lobby-password-error" : undefined}
              onChange={(e) => {
                setPassword(e.target.value);
                setError(null);
              }}
            />
            {error && (
              <p id="lobby-password-error" role="alert" className="m-0 text-sm text-[var(--danger)]">
                {error}
              </p>
            )}
          </div>
          <label className="flex items-center gap-2 min-h-[40px] text-sm cursor-pointer">
            <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />
            Show password
          </label>
          <div className={styles.buttonRow}>
            <button type="button" className={styles.actionButton} onClick={onCancel}>
              Cancel
            </button>
            <button type="submit" className={`${styles.actionButton} ${styles.primary}`} disabled={busy}>
              {busy ? "Joining…" : "Join lobby"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
