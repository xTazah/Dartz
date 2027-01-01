"use client";

import React, { useContext, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { CheckIcon, LinkIcon } from "@heroicons/react/24/outline";
import { cameraFor, cameraName, ownSeat, playersOf, playersOnDevice, whoseDarts } from "@/app/gameLogic/cameras";
import { attachCamera, getCameraKey } from "@/app/services/gameServer/cameraService";
import type { Lobby, LobbyCamera } from "@/app/utils/types";
import { cameraLink, copyText } from "@/app/components/lobby/waiting/clipboard";
import { UserContext } from "@/app/components/userProvider/userProvider";
import styles from "@/app/styles/camera.module.scss";
import { cameraStatus } from "../boardStatus";
import { becomeCamera } from "../device/becomeCamera";
import StatusPill from "../StatusPill";
import HandsFreeOption from "./HandsFreeOption";

interface ConnectStepProps {
  lobby: Lobby;
  onDone: () => void;
}

/** Connects another device as the camera of this one, and shows how it is doing afterwards. */
export default function ConnectStep({ lobby, onDone }: ConnectStepProps) {
  const meId = useContext(UserContext)?.user?.id;
  const [busy, setBusy] = useState(false);
  const camera = cameraFor(lobby, ownSeat(lobby, meId));

  const [key, setKey] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let stale = false;
    getCameraKey(lobby.id)
      .then((k) => !stale && setKey(k))
      .catch(() => !stale && setKey(null)); // without it the camera has to be picked here
    return () => {
      stale = true;
    };
  }, [lobby.id]);
  const link = cameraLink(lobby.id, key ?? null);

  const attach = async (id: string | null) => {
    setBusy(true);
    await attachCamera(lobby.id, id); // the change arrives via LobbyUpdated
    setBusy(false);
  };

  if (camera) return <Connected lobby={lobby} camera={camera} busy={busy} onStop={() => attach(null)} onDone={onDone} />;

  const others = (lobby.cameras ?? []).filter((c) => c.connected);
  return (
    <div className={styles.connect}>
      <h2>Scan this with the other phone</h2>
      <div className={styles.connectBody}>
        <div className={styles.qr}>
          {key !== undefined && (
            <QRCodeSVG value={link} size={200} marginSize={2} title={`Join lobby ${lobby.id} as the camera`} />
          )}
        </div>
        <div className={styles.side}>
          <ol className={styles.numbered}>
            <li>Scan the code with the phone that will be the camera. It doesn&apos;t need an account.</li>
            <li>Put it on a stand beside the board and follow the steps on it.</li>
            <li>Play on here. It reads {whoseDarts(playersOnDevice(lobby, meId), meId)}.</li>
          </ol>
          <p className={styles.privacy}>
            Can&apos;t scan? Open <strong>{window.location.host}/camera</strong> there and type the code{" "}
            <strong>{lobby.id}</strong>.
          </p>
          <CopyLink link={link} />
        </div>
      </div>

      {others.length > 0 && (
        <ul className={styles.cameraList} aria-label="Cameras in this lobby">
          {others.map((other) => (
            <li key={other.id}>
              <span>
                <strong>{cameraName(other, meId)}</strong>
                <span>{usedBy(lobby, other, meId)}</span>
              </span>
              {meId !== undefined && other.requests?.includes(meId) ? (
                <StatusPill tone="busy">Tap Allow on it</StatusPill>
              ) : (
                <button type="button" className={styles.smallButton} disabled={busy} onClick={() => attach(other.id)}>
                  Use it
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <ThisOneInstead lobbyId={lobby.id} />
    </div>
  );
}

const usedBy = (lobby: Lobby, camera: LobbyCamera, meId: number | undefined): string => {
  const players = playersOf(lobby, camera.id);
  return players.length > 0 ? `Reads ${whoseDarts(players, meId)}` : "Connected, not used yet";
};

function Connected({
  lobby,
  camera,
  busy,
  onStop,
  onDone,
}: {
  lobby: Lobby;
  camera: LobbyCamera;
  busy: boolean;
  onStop: () => void;
  onDone: () => void;
}) {
  const meId = useContext(UserContext)?.user?.id;
  const [tone, status] = cameraStatus(camera);
  const ready = tone === "good";
  return (
    <div className={styles.intro}>
      <span className={styles.doneMark} data-waiting={!ready || undefined}>
        <CheckIcon className="w-10 h-10" aria-hidden="true" />
      </span>
      <h2>
        {cameraName(camera, meId, "Your camera")} is {camera.connected ? "connected" : "offline"}
      </h2>
      <StatusPill tone={tone}>{status}</StatusPill>
      <p>
        {camera.connected
          ? camera.status === "starting"
            ? "Follow the steps on the other device. Then it reads "
            : "It reads "
          : "Open the camera page on it again. It reads "}
        {whoseDarts(playersOf(lobby, camera.id), meId)}, and you check and correct them here.
      </p>
      <HandsFreeOption />
      <div className={styles.actions}>
        <button type="button" className={styles.primaryButton} onClick={onDone}>
          Done
        </button>
        <button type="button" className={styles.quietButton} onClick={onStop} disabled={busy}>
          Stop using it
        </button>
      </div>
      <p className={styles.privacy}>
        Only pictures of the board are sent to this device. The video stays on the other one.
      </p>
    </div>
  );
}

function CopyLink({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async () => {
    if (!(await copyText(link))) return;
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  };
  const Icon = copied ? CheckIcon : LinkIcon;
  return (
    <div>
      <button type="button" className={styles.smallButton} onClick={copy}>
        <Icon className="w-4 h-4" aria-hidden="true" />
        {copied ? "Copied" : "Copy link"}
      </button>
    </div>
  );
}

/** For whoever opened this on the phone that goes on the stand. */
function ThisOneInstead({ lobbyId }: { lobbyId: string }) {
  const router = useRouter();
  return (
    <p className={styles.insteadRow}>
      Is this the phone for the stand?
      <button
        type="button"
        className={styles.smallButton}
        onClick={() => becomeCamera(lobbyId, router.push)}
      >
        Make this one the camera
      </button>
    </p>
  );
}
