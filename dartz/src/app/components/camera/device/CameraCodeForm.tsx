"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { VideoCameraIcon } from "@heroicons/react/24/outline";
import { parseLobbyCode } from "@/app/utils/lobbyCode";
import stage from "@/app/styles/camera.module.scss";
import styles from "@/app/styles/cameraDevice.module.scss";

interface CameraCodeFormProps {
  signedIn: boolean;
  /** Why the last code didn't work. */
  error?: string;
  initialCode?: string;
}

/** For phones that can't scan the QR code. */
export default function CameraCodeForm({ signedIn, error, initialCode = "" }: CameraCodeFormProps) {
  const router = useRouter();
  const [code, setCode] = useState(initialCode);
  const [message, setMessage] = useState(error);

  const open = (e: React.FormEvent) => {
    e.preventDefault();
    if (!code) return setMessage("Enter the code of the lobby first.");
    if (code === initialCode) return window.location.reload(); // the same page again
    router.push(`/camera?id=${encodeURIComponent(code)}`);
  };

  return (
    <div className={styles.screen}>
      <form className={styles.message} onSubmit={open} noValidate>
        <VideoCameraIcon className="w-10 h-10 text-[var(--primary)]" aria-hidden="true" />
        <h1>Use this phone as the camera</h1>
        <p>Scan the QR code on the device you play on, or type the lobby code. You don&apos;t have to sign in.</p>
        <input
          type="text"
          className={`dz-input ${styles.codeInput}`}
          value={code}
          onChange={(e) => {
            setCode(parseLobbyCode(e.target.value));
            setMessage(undefined);
          }}
          placeholder="Lobby code"
          aria-label="Lobby code"
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          aria-invalid={!!message}
          aria-describedby={message ? "camera-code-message" : undefined}
        />
        {message && (
          <p id="camera-code-message" role="alert" className={styles.error}>
            {message}
          </p>
        )}
        <button type="submit" className={stage.primaryButton}>
          Use as camera
        </button>
        <Link href={signedIn ? "/" : "/login"} className={styles.quietLink}>
          {signedIn ? "Back to Dartz" : "I want to play instead"}
        </Link>
      </form>
    </div>
  );
}
