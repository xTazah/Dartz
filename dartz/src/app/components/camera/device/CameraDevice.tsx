"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowPathIcon, VideoCameraIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { listNames, playersOf, whoseDarts } from "@/app/gameLogic/cameras";
import { formatTargetLabel, isSequenceMode } from "@/app/gameLogic/sequenceLogic";
import type { BoardView } from "@/app/vision/types";
import { CameraStatus, GameStatus, Lobby, User } from "@/app/utils/types";
import { dartLabel, MAX_DARTS } from "@/app/components/lobby/game/turn";
import LobbyPasswordPrompt from "@/app/components/lobby/LobbyPasswordPrompt";
import stage from "@/app/styles/camera.module.scss";
import styles from "@/app/styles/cameraDevice.module.scss";
import { boardViewFromDataUrl, boardViewToSend } from "../boardImage";
import { boardStatus } from "../boardStatus";
import { CameraSetup, useCameraStore } from "../cameraStore";
import CameraErrorCard from "../CameraErrorCard";
import CameraViewport from "../CameraViewport";
import CameraGuide from "../guide/CameraGuide";
import StatusPill, { StatusTone } from "../StatusPill";
import { useCameraStream } from "../useCameraStream";
import { LivePhase, useLiveTracker } from "../useLiveTracker";
import { useVision } from "../useVision";
import { useCameraSession } from "./useCameraSession";

const FLASH_MS = 1800;

const REPORTED: Record<LivePhase, CameraStatus> = {
  searching: "starting",
  settling: "starting",
  ready: "ready",
  motion: "ready",
  blocked: "blocked",
  lost: "lost",
};

interface CameraDeviceProps {
  lobbyId: string;
  /** From the QR code of the player this camera is for. */
  playerKey: string | null;
  user: NonNullable<User>;
}

/** The whole screen of a device that watches the board for the players of a lobby. */
export default function CameraDevice({ lobbyId, playerKey, user }: CameraDeviceProps) {
  const router = useRouter();
  const device = useCameraSession(lobbyId, user, playerKey);
  const { session, join } = device;

  const standSetup = useCameraStore((s) => s.standSetup);
  const ownSetup = useCameraStore((s) => s.setup);
  const setStandSetup = useCameraStore((s) => s.setStandSetup);
  // It finds the board again by itself, so a setup for playing on this device will do.
  const setup = standSetup ?? (ownSetup?.mode === "mounted" ? ownSetup : null);
  const [guide, setGuide] = useState<"mode" | "align" | null>(setup ? null : "mode");

  const stop = () => router.push("/");

  // Somebody else in the lobby asks for this camera, and would get to see pictures of the board.
  const asking = session.lobby?.players.find((p) => p.user && device.requests.includes(p.user.id))?.user;

  return (
    <div className={styles.screen}>
      <header className={styles.bar}>
        <VideoCameraIcon className="w-6 h-6" aria-hidden="true" />
        <h1>
          Camera <span>{lobbyId.toUpperCase()}</span>
        </h1>
        <button type="button" className={stage.smallButton} onClick={stop}>
          <XMarkIcon className="w-4 h-4" aria-hidden="true" />
          Stop
        </button>
      </header>

      {session.status === "connecting" && <p className={styles.message}>Connecting to the lobby…</p>}
      {session.status === "locked" && (
        <LobbyPasswordPrompt lobbyId={lobbyId.toUpperCase()} onSubmit={join} onCancel={stop} />
      )}
      {session.status === "closed" && (
        <div className={styles.message} role="alert">
          <h2>The camera is off</h2>
          <p>{session.reason}</p>
          <div className={stage.actions}>
            <button type="button" className={stage.primaryButton} onClick={stop}>
              Back to Dartz
            </button>
            <button type="button" className={stage.quietButton} onClick={() => void join()}>
              Connect again
            </button>
          </div>
        </div>
      )}

      {asking && !guide && (
        <div className={stage.hint} role="alert">
          <p>
            <strong>{asking.username}</strong> would like to use this camera and will see pictures of the board.
          </p>
          <button
            type="button"
            className={stage.smallButton}
            data-primary
            onClick={() => device.answer(asking.id, true)}
          >
            Allow
          </button>
          <button type="button" className={stage.smallButton} onClick={() => device.answer(asking.id, false)}>
            No
          </button>
        </div>
      )}

      {session.status === "joined" &&
        (setup ? (
          <Watching
            {...device}
            lobby={session.lobby}
            setup={setup}
            paused={guide !== null}
            onSetup={() => setGuide("align")}
          />
        ) : (
          <div className={styles.message}>
            <h2>One more step</h2>
            <p>Show this device where the board is. It takes less than a minute.</p>
            <button type="button" className={stage.primaryButton} onClick={() => setGuide("mode")}>
              Set up the camera
            </button>
          </div>
        ))}

      {session.status === "joined" && guide && (
        <CameraGuide startAt={guide} onSave={setStandSetup} onClose={() => setGuide(null)} />
      )}
    </div>
  );
}

interface WatchingProps extends Omit<ReturnType<typeof useCameraSession>, "session" | "join" | "requests" | "answer"> {
  lobby: Lobby;
  setup: CameraSetup;
  paused: boolean;
  onSetup: () => void;
}

function Watching({
  lobby,
  setup,
  paused,
  onSetup,
  cameraId,
  darts,
  joins,
  turn,
  report,
  reportStatus,
  sendPicture,
}: WatchingProps) {
  const setStandSetup = useCameraStore((s) => s.setStandSetup);
  const [flash, setFlash] = useState<{ id: number; label: string } | null>(null);
  const hidden = useHidden();

  const vision = useVision();
  const stream = useCameraStream({ enabled: !paused, deviceId: setup.deviceId, deviceLabel: setup.deviceLabel });

  /** What the players correct darts on. Once the darts are out it is the empty board again. */
  const emptyPicture = useRef<string | null>(null);
  /** Of the darts in the board, to be sent again after a lost connection. */
  const dartPicture = useRef<string | null>(null);
  const showPicture = (view: BoardView) => {
    dartPicture.current = boardViewToSend(view);
    if (dartPicture.current) sendPicture(dartPicture.current);
  };

  const { phase, homography, dartsInBoard } = useLiveTracker({
    stream,
    vision,
    enabled: !paused,
    homography: setup.homography,
    aspect: setup.aspect,
    emptyBoard: setup.emptyBoard,
    onDart: (dart, view) => {
      if (!turn) return;
      const { position, alternatives, ...rest } = dart;
      // The server takes up to four; only the first two are ever shown.
      report({ turn, type: "dart", ...position, ...rest, alternatives: alternatives.slice(0, 4) });
      setFlash({ id: Date.now(), label: dartLabel(dart.score, dart.multiplier) });
      if (view) showPicture(view);
    },
    onCleared: () => {
      if (turn) report({ turn, type: "cleared", x: 0, y: 0, score: 0, multiplier: 1, confidence: 1, alternatives: [] });
      dartPicture.current = null;
      if (emptyPicture.current) sendPicture(emptyPicture.current);
    },
    onMoved: (h, aspect) => setStandSetup({ ...setup, homography: h, aspect }),
  });

  useEffect(() => {
    let stale = false;
    void boardViewFromDataUrl(setup.emptyBoard).then((view) => {
      if (stale) return;
      emptyPicture.current = boardViewToSend(view);
      const picture = dartPicture.current ?? emptyPicture.current;
      if (picture) sendPicture(picture);
    });
    return () => {
      stale = true;
    };
  }, [setup.emptyBoard, sendPicture, joins]);

  const reported: CameraStatus = paused || hidden ? "paused" : stream.error ? "lost" : REPORTED[phase];
  useEffect(() => reportStatus(reported, dartsInBoard), [reported, dartsInBoard, reportStatus, joins]);

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), FLASH_MS);
    return () => clearTimeout(t);
  }, [flash]);

  const [tone, text]: [StatusTone, string] =
    !turn && REPORTED[phase] === "ready" ? ["good", "Sees the board"] : boardStatus(phase, darts.length, dartsInBoard, true);

  return (
    <div className={styles.watching}>
      <div className={styles.view}>
        {stream.error ? (
          <CameraErrorCard error={stream.error} onRetry={stream.retry} />
        ) : (
          <CameraViewport stream={stream} homography={homography} zoom locked={phase !== "lost"}>
            {flash && (
              <span key={flash.id} className={stage.flash} aria-hidden="true">
                {flash.label}
              </span>
            )}
          </CameraViewport>
        )}
      </div>

      <section className={styles.panel} aria-label="What the camera is doing">
        <Headline lobby={lobby} cameraId={cameraId} reading={turn !== null} />
        {turn && (
          <ol className={styles.darts} aria-label="Darts of this turn">
            {Array.from({ length: MAX_DARTS }, (_, i) => (
              <li key={i} data-thrown={!!darts[i]}>
                {darts[i] ? dartLabel(darts[i].score, darts[i].multiplier) : i + 1}
              </li>
            ))}
          </ol>
        )}
        {!stream.error && (
          <div className={styles.status}>
            <StatusPill tone={tone}>{text}</StatusPill>
            <button type="button" className={stage.smallButton} onClick={onSetup}>
              <ArrowPathIcon className="w-4 h-4" aria-hidden="true" />
              Align again
            </button>
          </div>
        )}
        <p className={styles.footnote}>Keep this page open, and plug the device in for a long evening.</p>
      </section>
    </div>
  );
}

/** Readable from the line of throw. */
function Headline({ lobby, cameraId, reading }: { lobby: Lobby; cameraId: string; reading: boolean }) {
  const users = playersOf(lobby, cameraId);
  const names = listNames(users);
  const current = lobby.players[lobby.currentPlayerIndex];
  const currentName = current?.user?.username ?? "Somebody";

  const [title, detail] =
    users.length === 0
      ? ["Connected", `Now open lobby ${lobby.id} on the device you play on. Tap Camera there and choose this one.`]
      : lobby.gameStatus === GameStatus.Waiting
      ? ["Ready", `This camera reads ${whoseDarts(users)}. Start the game on your other device.`]
      : lobby.gameStatus === GameStatus.Finished
      ? ["Game over", "The camera stays ready for the next one."]
      : reading
      ? [
          currentName,
          isSequenceMode(lobby.gameMode.key)
            ? `Target ${formatTargetLabel(lobby.gameMode.key, current.score)}`
            : `${current.score} left`,
        ]
      : [`${currentName} is throwing`, `Not at this board. It waits for ${names}.`];

  return (
    <div role="status">
      <h2>{title}</h2>
      <p className={reading ? styles.score : undefined}>{detail}</p>
    </div>
  );
}

/** Phones stop the camera while another app is in front. */
function useHidden(): boolean {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const update = () => setHidden(document.visibilityState === "hidden");
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  return hidden;
}
