"use client";

import React, { useContext, useState } from "react";
import { toast } from "sonner";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import PlayerService, { getApiErrorMessage } from "@/app/services/backend/playerService";
import { UserContext } from "@/app/components/userProvider/userProvider";
import styles from "@/app/styles/settings.module.scss";

const MIN_LENGTH = 8;
const MAX_LENGTH = 128;

export default function ChangePasswordForm() {
  const userContext = useContext(UserContext);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const validate = (): string | null => {
    if (!current) return "Enter your current password.";
    if (next.length < MIN_LENGTH) return `The new password must be at least ${MIN_LENGTH} characters.`;
    if (next.length > MAX_LENGTH) return `The new password must be at most ${MAX_LENGTH} characters.`;
    if (next === current) return "The new password must be different from the current one.";
    if (next !== confirm) return "The new passwords do not match.";
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setDone(false);
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const response = await new PlayerService().changePassword(current, next);
      // The server revokes older tokens and returns a fresh one; keep it so the
      // game-server connection can re-authenticate after a reconnect.
      const token = (response.data as unknown as { token?: string } | undefined)?.token;
      if (token) userContext?.setUser((u) => (u ? { ...u, token } : u));
      setCurrent("");
      setNext("");
      setConfirm("");
      setDone(true);
      toast.success("Password changed");
    } catch (err) {
      setError(
        getApiErrorMessage(err, "Could not change the password. Please try again.")
      );
    } finally {
      setBusy(false);
    }
  };

  const type = showPasswords ? "text" : "password";
  const clear = () => {
    setError(null);
    setDone(false);
  };

  return (
    <form className={styles.passwordForm} onSubmit={handleSubmit} noValidate>
      <div className={styles.field}>
        <label htmlFor="pw-current" className={styles.fieldLabel}>
          Current password
        </label>
        <input
          id="pw-current"
          type={type}
          autoComplete="current-password"
          className="dz-input"
          value={current}
          onChange={(e) => {
            setCurrent(e.target.value);
            clear();
          }}
        />
      </div>
      <div className={styles.field}>
        <label htmlFor="pw-new" className={styles.fieldLabel}>
          New password
        </label>
        <input
          id="pw-new"
          type={type}
          autoComplete="new-password"
          aria-describedby="pw-new-hint"
          className="dz-input"
          value={next}
          onChange={(e) => {
            setNext(e.target.value);
            clear();
          }}
        />
        <span id="pw-new-hint" className={styles.settingHint}>
          At least {MIN_LENGTH} characters.
        </span>
      </div>
      <div className={styles.field}>
        <label htmlFor="pw-confirm" className={styles.fieldLabel}>
          Confirm new password
        </label>
        <input
          id="pw-confirm"
          type={type}
          autoComplete="new-password"
          className="dz-input"
          value={confirm}
          onChange={(e) => {
            setConfirm(e.target.value);
            clear();
          }}
        />
      </div>

      <label className={styles.checkboxLabel}>
        <input
          type="checkbox"
          checked={showPasswords}
          onChange={(e) => setShowPasswords(e.target.checked)}
        />
        Show passwords
      </label>

      <div aria-live="polite">
        {error && (
          <p role="alert" className={styles.formError}>
            {error}
          </p>
        )}
        {done && (
          <p className={styles.formSuccess}>
            <CheckCircleIcon className="size-5" aria-hidden="true" />
            Your password has been changed.
          </p>
        )}
      </div>

      <button type="submit" className={styles.secondaryButton} disabled={busy}>
        {busy ? "Changing…" : "Change password"}
      </button>
    </form>
  );
}
