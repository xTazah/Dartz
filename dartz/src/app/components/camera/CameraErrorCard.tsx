import React from "react";
import { VideoCameraSlashIcon } from "@heroicons/react/24/outline";
import styles from "@/app/styles/camera.module.scss";
import type { CameraError } from "./useCameraStream";

const TEXT: Record<CameraError, { title: string; help: string }> = {
  denied: {
    title: "Camera access is blocked",
    help: "Allow the camera for this site: tap the icon next to the address, or for the installed app look in your phone's settings under Apps → Dartz (iPhone: Settings → Safari → Camera). Then try again.",
  },
  missing: { title: "No camera found", help: "Connect a camera, or open Dartz on your phone instead." },
  busy: { title: "The camera is busy", help: "Another app or tab is using it, or it was unplugged. Close the other one and try again." },
  unsupported: { title: "This browser can't use the camera", help: "Open Dartz over https in a current version of Chrome, Edge, Safari or Firefox." },
  failed: { title: "The camera didn't start", help: "Try again, or reconnect the camera." },
};

interface CameraErrorCardProps {
  error: CameraError;
  onRetry: () => void;
  children?: React.ReactNode;
}

export default function CameraErrorCard({ error, onRetry, children }: CameraErrorCardProps) {
  const { title, help } = TEXT[error];
  return (
    <div className={styles.errorCard} role="alert">
      <VideoCameraSlashIcon className="w-10 h-10" aria-hidden="true" />
      <h4>{title}</h4>
      <p>{help}</p>
      <div className={styles.actions}>
        {error !== "unsupported" && (
          <button type="button" className={styles.primaryButton} onClick={onRetry}>
            Try again
          </button>
        )}
        {children}
      </div>
    </div>
  );
}
