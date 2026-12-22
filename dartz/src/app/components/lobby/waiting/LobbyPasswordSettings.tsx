"use client";

import React, { useState } from "react";
import { LockClosedIcon } from "@heroicons/react/24/solid";
import { MAX_LOBBY_PASSWORD_LENGTH, setLobbyPassword } from "@/app/services/gameServer/accessService";
import { withHubToast } from "@/app/utils/hubError";
import type { Lobby } from "@/app/utils/types";
import styles from "@/app/styles/lobby.module.scss";

/** Owner: set, change or remove the lobby password. Others: a lock indicator. */
export default function LobbyPasswordSettings({ lobby, isOwner }: { lobby: Lobby; isOwner: boolean }) {
  const [editing, setEditing] = useState(false);
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const locked = lobby.hasPassword === true;

  const lockedNote = (
    <p className={styles.readOnlyNote} style={{ margin: 0 }} role="status">
      <LockClosedIcon aria-hidden="true" className="size-4 shrink-0" />
      Password protected
    </p>
  );

  if (!isOwner) return locked ? lockedNote : null;

  const close = () => {
    setEditing(false);
    setPassword("");
    setShow(false);
  };

  const apply = async (value: string | null) => {
    if (busy) return;
    setBusy(true);
    const ok = await withHubToast(
      () => setLobbyPassword(lobby.id, value).then(() => true),
      "Could not change the password."
    );
    setBusy(false);
    if (ok) close();
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (password.trim()) apply(password);
  };

  return (
    <div className={styles.settingGroup}>
      <span className={styles.settingLabel}>Password</span>
      {locked && lockedNote}
      {editing ? (
        <form className={styles.popoverStack} onSubmit={submit}>
          <input
            type={show ? "text" : "password"}
            aria-label="New lobby password"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus
            maxLength={MAX_LOBBY_PASSWORD_LENGTH}
            className="dz-input min-h-[44px]"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && close()}
          />
          <label className="flex items-center gap-2 min-h-[40px] text-sm cursor-pointer">
            <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />
            Show password
          </label>
          <div className={styles.buttonRow}>
            <button type="button" className={styles.actionButton} onClick={close}>
              Cancel
            </button>
            <button
              type="submit"
              className={`${styles.actionButton} ${styles.primary}`}
              disabled={!password.trim() || busy}
            >
              Save password
            </button>
          </div>
        </form>
      ) : (
        <div className={styles.buttonRow}>
          <button type="button" className={styles.actionButton} onClick={() => setEditing(true)}>
            {locked ? "Change password" : "Set a password"}
          </button>
          {locked && (
            <button type="button" className={styles.actionButton} disabled={busy} onClick={() => apply(null)}>
              Remove password
            </button>
          )}
        </div>
      )}
      <p className={styles.hint}>Invited friends can join without the password.</p>
    </div>
  );
}
