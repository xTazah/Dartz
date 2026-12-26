"use client";

import React, { lazy, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowUturnLeftIcon } from "@heroicons/react/24/solid";
import { CameraIcon, CursorArrowRaysIcon, Squares2X2Icon } from "@heroicons/react/24/outline";

import { Lobby, Multiplier } from "@/app/utils/types";
import LobbyHandler from "@/app/handlers/lobbyHandler";
import {
  LegWonEvent,
  listenToDartPositions,
  listenToLegWon,
  listenToSkipVoteUpdate,
  listenToTurnSkipped,
} from "@/app/services/gameServer/lobbyService";
import { InputModePreference, usePreferences } from "@/app/utils/preferencesStore";
import { callTurnTotal, dartFeedback, playSound, speak, vibrate } from "@/app/utils/feedback";
import { getCheckoutPath, MAX_CHECKOUT } from "@/app/gameLogic/checkout";
import { bestOrder } from "@/app/gameLogic/dartOrder";
import { simulateX01Turn, throwTotal } from "@/app/gameLogic/x01";
import { formatTargetLabel, isSequenceMode, simulateSequenceThrow } from "@/app/gameLogic/sequenceLogic";
import { canThrowFor, controllerName, describeFormat, OUT_MODE_LABELS } from "@/app/gameLogic/matchFormat";
import type { DartCoordinates } from "@/app/utils/dartCoordinates";
import styles from "@/app/styles/game.module.scss";
import { UserContext } from "../userProvider/userProvider";
import type { DartInstance } from "../dartboard/InteractiveDartboard";

import { CameraDart, isTrusted } from "../camera/cameraDart";
import { useCameraStore } from "../camera/cameraStore";
import CameraHint from "../camera/CameraHint";

import { fromCameraDart, makeDart, MAX_DARTS, toCameraDart, toThrow, TurnDart } from "./game/turn";
import { useDartKeyboard } from "./game/useDartKeyboard";
import TurnPanel, { TurnPreview } from "./game/TurnPanel";
import NumberPad from "./game/NumberPad";
import Scoreboard from "./game/Scoreboard";
import SpectatorsBar from "./game/SpectatorsBar";
import LegWonOverlay from "./game/LegWonOverlay";

// Lazy load the dartboard to avoid SSR issues with Three.js
const InteractiveDartboard = lazy(() => import("../dartboard/InteractiveDartboard"));
// Most players never open these.
const CameraStage = lazy(() => import("../camera/CameraStage"));
const CameraGuide = lazy(() => import("../camera/guide/CameraGuide"));

interface SeenDart {
  score: number;
  multiplier: Multiplier;
  coordinates: DartCoordinates;
}

/** How long a partial-turn confirm stays armed for the second tap. */
const ARM_TIMEOUT_MS = 4000;

/** Leg/set standing of a player; a drop means an undo reversed a leg win. */
const standing = (l: Lobby, userId: number) => {
  const p = l.players.find((x) => x.user?.id === userId);
  return p ? p.sets * 1000 + p.legs : -1;
};

const Game = ({ lobby }: { lobby: Lobby }) => {
  const meId = useContext(UserContext)?.user?.id;
  const preferredInputMode = usePreferences((s) => s.inputMode);
  const showCheckoutHints = usePreferences((s) => s.showCheckoutHints);
  const setPreference = usePreferences((s) => s.setPreference);

  const cameraEnabled = usePreferences((s) => s.cameraEnabled);
  const cameraAutoConfirm = usePreferences((s) => s.cameraAutoConfirm);
  const hasCameraSetup = useCameraStore((s) => s.setup !== null);

  const [selectedInputMode, setInputMode] = useState<InputModePreference>(preferredInputMode);
  const cameraReady = cameraEnabled && hasCameraSetup;
  const inputMode = selectedInputMode === "camera" && !cameraReady ? "dartboard" : selectedInputMode;
  const [cameraGuide, setCameraGuide] = useState<"mode" | "align" | null>(null);
  /** The darts were pulled out, but the player has to look at the turn first. */
  const [pulled, setPulled] = useState<"early" | "unsure" | null>(null);
  const [darts, setDarts] = useState<TurnDart[]>([]);
  const [modifier, setModifier] = useState<Multiplier>(Multiplier.Single);
  const [spectatorDarts, setSpectatorDarts] = useState<SeenDart[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [armed, setArmed] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const [skipVotes, setSkipVotes] = useState({ votes: 0, needed: 0, hasVoted: false });
  const [legWon, setLegWon] = useState<LegWonEvent | null>(null);

  const players = lobby.players ?? [];
  const currentPlayer = players[lobby.currentPlayerIndex];
  const currentPlayerId = currentPlayer?.user?.id;
  // Re-derived from every lobby update: local players can be taken over by
  // their real account or removed mid-game.
  const isMyTurn = canThrowFor(currentPlayer, meId);
  const sequenceKey = isSequenceMode(lobby.gameMode.key) ? lobby.gameMode.key : null;
  const totalTurns = players.reduce((n, p) => n + (p.throws?.length ?? 0), 0);
  /** Changes whenever a turn is submitted, undone or skipped. */
  const turnKey = `${lobby.currentPlayerIndex}:${currentPlayerId}:${totalTurns}`;

  const dartsRef = useRef(darts);
  dartsRef.current = darts;
  const currentPlayerIdRef = useRef(currentPlayerId);
  currentPlayerIdRef.current = currentPlayerId;
  const syncedRef = useRef(false);

  // ---------- turn lifecycle ----------

  useEffect(() => {
    setDarts([]);
    setModifier(Multiplier.Single);
    setArmed(false);
    syncedRef.current = false;
    // A reconnecting spectator gets the darts already thrown this turn from the lobby.
    const live = lobby.customData?.currentTurnDarts;
    if (live && live.playerId === currentPlayerId && Array.isArray(live.darts)) {
      setSpectatorDarts(
        live.darts.map((d: any) => ({
          score: d.score ?? 0,
          multiplier: d.multiplier ?? Multiplier.Single,
          coordinates: { x: d.x, y: d.y, z: d.z },
        }))
      );
    } else {
      setSpectatorDarts([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turnKey]);

  useEffect(() => {
    setSkipVotes({ votes: 0, needed: 0, hasVoted: false });
  }, [currentPlayerId]);

  // "Your turn" chime when control passes to this device (or to another of its local players).
  const prevTurnOwner = useRef<string | null>(null);
  useEffect(() => {
    const owner = isMyTurn ? String(currentPlayerId) : null;
    if (prevTurnOwner.current !== undefined && owner && owner !== prevTurnOwner.current) {
      playSound("yourTurn");
      vibrate(30);
    }
    prevTurnOwner.current = owner;
  }, [isMyTurn, currentPlayerId]);

  // ---------- server events ----------

  useEffect(() => {
    const unsubVote = listenToSkipVoteUpdate((votes, needed) =>
      setSkipVotes((s) => ({ ...s, votes, needed }))
    );
    const unsubSkipped = listenToTurnSkipped(() => setSkipVotes({ votes: 0, needed: 0, hasVoted: false }));
    return () => {
      unsubVote();
      unsubSkipped();
    };
  }, []);

  // Live darts of whoever is throwing on another device.
  useEffect(() => {
    return listenToDartPositions((playerId: number, incoming: any[]) => {
      if (playerId !== currentPlayerIdRef.current) return;
      setSpectatorDarts(
        (incoming ?? []).map((d: any) => ({
          score: d.score ?? 0,
          multiplier: d.multiplier ?? Multiplier.Single,
          coordinates: { x: d.x, y: d.y, z: d.z },
        }))
      );
    });
  }, []);

  // Caller: announce each recorded turn (deferred so a leg win can replace it with "Game shot").
  const announceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seenTurns = useRef<Map<number, number> | null>(null);
  useEffect(() => {
    const previous = seenTurns.current;
    const next = new Map<number, number>();
    for (const p of players) if (p.user?.id != null) next.set(p.user.id, p.throws?.length ?? 0);
    seenTurns.current = next;
    if (!previous) return;

    for (const p of players) {
      const id = p.user?.id;
      if (id == null) continue;
      const before = previous.get(id) ?? 0;
      const now = next.get(id) ?? 0;
      if (now === before + 1 && !sequenceKey) {
        const last = p.throws[now - 1];
        if (announceTimer.current) clearTimeout(announceTimer.current);
        announceTimer.current = setTimeout(() => {
          callTurnTotal(throwTotal(last), !!last.isBust);
          if (last.isBust) playSound("bust");
        }, 300);
      } else if (now < before) {
        playSound("undo");
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lobby]);

  const lobbyRef = useRef(lobby);
  lobbyRef.current = lobby;
  const legWonStanding = useRef(0);
  useEffect(() => {
    if (legWon && standing(lobby, legWon.winnerUserId) < legWonStanding.current) setLegWon(null);
  }, [lobby, legWon]);

  useEffect(() => {
    const unsub = listenToLegWon((event) => {
      if (announceTimer.current) clearTimeout(announceTimer.current);
      // LegWon arrives after the LobbyUpdated that already counts the win.
      legWonStanding.current = standing(lobbyRef.current, event.winnerUserId);
      setLegWon(event);
      playSound("legWon");
      vibrate([40, 60, 40, 60, 120]);
      speak(`Game shot, and the ${event.setWon ? "set" : "leg"}, ${event.winnerUsername}`);
    });
    return () => {
      unsub();
      if (announceTimer.current) clearTimeout(announceTimer.current);
    };
  }, []);

  // ---------- dart entry ----------

  const addDart = useCallback((score: number, multiplier: Multiplier, coordinates?: DartCoordinates) => {
    if (dartsRef.current.length >= MAX_DARTS) return;
    const dart = makeDart(score, multiplier, coordinates);
    if (!dart) return;
    setDarts((prev) => (prev.length >= MAX_DARTS ? prev : [...prev, dart]));
    dartFeedback(dart.score, dart.multiplier);
  }, []);

  const removeDart = useCallback((index: number) => {
    setDarts((prev) => prev.filter((_, i) => i !== index));
  }, []);
  const removeLastDart = useCallback(() => setDarts((prev) => prev.slice(0, -1)), []);
  const clearDarts = useCallback(() => setDarts([]), []);

  const handleBoardClick = useCallback(
    (score: number, multiplier: Multiplier, coordinates: DartCoordinates) => addDart(score, multiplier, coordinates),
    [addDart]
  );
  const handleBoardMiss = useCallback(() => addDart(0, Multiplier.Single), [addDart]);
  const noop = useCallback(() => {}, []);

  // Sync dart positions so spectators see them live (both input modes).
  useEffect(() => {
    if (!isMyTurn || currentPlayerId == null) return;
    if (darts.length === 0 && !syncedRef.current) return;
    syncedRef.current = darts.length > 0;
    LobbyHandler.syncCurrentTurnDarts(
      lobby.id,
      currentPlayerId,
      darts.map((d) => ({ ...d.coordinates, score: d.score, multiplier: d.multiplier }))
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [darts]);

  // ---------- rules preview ----------

  const shownDarts: SeenDart[] = isMyTurn ? darts : spectatorDarts;

  const evaluation = useMemo(() => {
    if (!currentPlayer) return null;
    if (sequenceKey) {
      const sim = simulateSequenceThrow(sequenceKey, currentPlayer.score, shownDarts);
      let counted = shownDarts.length;
      if (sim.completed) {
        for (let i = 1; i <= shownDarts.length; i++) {
          if (simulateSequenceThrow(sequenceKey, currentPlayer.score, shownDarts.slice(0, i)).completed) {
            counted = i;
            break;
          }
        }
      }
      const preview: TurnPreview = sim.completed
        ? { caption: "Target", value: "Done", delta: "Finished!", state: "finish" }
        : {
            caption: "Target",
            value: formatTargetLabel(sequenceKey, sim.target),
            delta: sim.hits > 0 ? `+${sim.hits} hit${sim.hits > 1 ? "s" : ""}` : undefined,
            state: "normal",
          };
      return { preview, counted, decisive: sim.completed, checkout: "", total: sim.hits };
    }

    const start = currentPlayer.score;
    const r = simulateX01Turn(start, shownDarts, lobby.outMode);
    const preview: TurnPreview = r.bust
      ? { caption: "Remaining", value: "BUST", delta: `Back to ${start}`, state: "bust" }
      : r.finished
      ? { caption: "Remaining", value: "0", delta: "Game shot!", state: "finish" }
      : {
          caption: "Remaining",
          value: String(r.remaining),
          delta: shownDarts.length > 0 ? `−${r.scored}` : undefined,
          state: "normal",
        };
    const dartsLeft = MAX_DARTS - shownDarts.length;
    const checkout =
      showCheckoutHints && !r.bust && !r.finished && dartsLeft > 0
        ? getCheckoutPath(r.remaining, dartsLeft, lobby.outMode)
        : "";
    return {
      preview,
      counted: r.bust || r.finished ? r.dartsUsed : shownDarts.length,
      decisive: r.bust || r.finished,
      checkout,
      total: r.scored,
    };
  }, [currentPlayer, sequenceKey, shownDarts, lobby.outMode, showCheckoutHints]);

  // Bust feedback the moment the entered darts bust.
  const previewState = isMyTurn ? evaluation?.preview.state : undefined;
  useEffect(() => {
    if (previewState === "bust") {
      playSound("bust");
      vibrate([60, 40, 60]);
    }
  }, [previewState]);

  // ---------- confirm ----------

  const decisive = !!evaluation?.decisive;
  const canConfirmAtOnce = darts.length === MAX_DARTS || decisive;

  useEffect(() => {
    setArmed(false);
    setPulled(null);
  }, [darts]);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), ARM_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [armed]);

  const submit = useCallback(async () => {
    if (currentPlayerId == null || dartsRef.current.length === 0) return;
    setSubmitting(true);
    const ok = await LobbyHandler.handlePlayerScore(lobby.id, currentPlayerId, toThrow(dartsRef.current));
    setSubmitting(false);
    if (ok) {
      setDarts([]);
      setArmed(false);
    }
  }, [currentPlayerId, lobby.id]);

  /**
   * Confirming fewer than three darts on a turn that neither busts nor
   * finishes needs a second tap (the rest count as misses), so a stray tap
   * cannot throw away darts. Full, busting and finishing turns confirm at once.
   */
  const requestConfirm = useCallback(() => {
    if (!isMyTurn || submitting || dartsRef.current.length === 0) return;
    if (canConfirmAtOnce || armed) void submit();
    else setArmed(true);
  }, [isMyTurn, submitting, canConfirmAtOnce, armed, submit]);

  // ---------- camera ----------

  const cameraDarts = useMemo(() => darts.map(toCameraDart), [darts]);

  const addCameraDart = (seen: CameraDart) => {
    const dart = fromCameraDart(seen);
    if (!dart || submitting || dartsRef.current.length >= MAX_DARTS) return;
    setDarts((prev) => (prev.length >= MAX_DARTS ? prev : [...prev, dart]));
    dartFeedback(dart.score, dart.multiplier);
  };
  const replaceCameraDart = (index: number, seen: CameraDart) => {
    const dart = fromCameraDart(seen);
    if (dart) setDarts((prev) => prev.map((d, i) => (i === index ? { ...dart, id: d.id } : d)));
  };
  const setCameraDarts = (seen: CameraDart[]) => {
    if (!currentPlayer) return;
    const read = seen.map(fromCameraDart).filter((d): d is TurnDart => d !== null).slice(0, MAX_DARTS);
    setDarts(bestOrder(read, currentPlayer.score, lobby.gameMode.key, lobby.outMode));
  };

  /** Pulling the darts ends the turn. A dart the camera missed must not silently become a miss. */
  const handleBoardCleared = () => {
    if (!isMyTurn || submitting || dartsRef.current.length === 0) return;
    const ask = (why: "early" | "unsure") => {
      setPulled(why);
      playSound("attention");
      vibrate([40, 60, 40]);
    };
    if (!canConfirmAtOnce) ask("early");
    else if (!cameraAutoConfirm) return;
    else if (cameraDarts.every(isTrusted)) void submit();
    else ask("unsure");
  };

  const confirmLabel = (() => {
    const n = darts.length;
    if (n === 0) return "Enter your darts";
    if (evaluation?.preview.state === "finish") return sequenceKey ? "Finished — confirm" : "Game shot — confirm";
    if (evaluation?.preview.state === "bust") return "Confirm bust";
    if (n === MAX_DARTS) return sequenceKey ? "Confirm turn" : `Confirm ${evaluation?.total ?? 0}`;
    if (armed) return `Tap again — ${MAX_DARTS - n} dart${MAX_DARTS - n > 1 ? "s" : ""} as miss`;
    return `Confirm after ${n} dart${n > 1 ? "s" : ""}`;
  })();

  const keyboardBuffer = useDartKeyboard({
    enabled: isMyTurn && !submitting && !legWon && !cameraGuide,
    modifier,
    setModifier,
    addDart,
    removeLastDart,
    confirm: requestConfirm,
  });

  // ---------- input mode ----------

  const switchInputMode = (mode: InputModePreference) => {
    setInputMode(mode);
    setPreference("inputMode", mode);
  };

  const closeCameraGuide = () => {
    setCameraGuide(null);
    // The guide selects the camera once it is finished.
    setInputMode(usePreferences.getState().inputMode);
  };

  // ---------- undo ----------

  const lastTurnPlayer = players.find((p) => p.user?.id === lobby.lastTurnUserId);
  const canUndo =
    lobby.lastTurnUserId != null &&
    meId != null &&
    (meId === lobby.owner?.id || meId === lobby.lastTurnUserId || lastTurnPlayer?.controlledByUserId === meId);
  const undoTarget = lobby.lastTurnUserId === meId ? "your" : `${lastTurnPlayer?.user?.username ?? "the last"}'s`;

  const handleUndo = async () => {
    if (meId == null) return;
    setUndoing(true);
    const ok = await LobbyHandler.handleUndo(lobby.id, meId);
    setUndoing(false);
    if (ok) toast.info(`Undid ${undoTarget} last turn`, { duration: 2000 });
  };

  // ---------- skip vote ----------

  const amSeatedPlayer = players.some((p) => p.user?.id === meId && p.controlledByUserId == null);
  const handleVoteSkip = async () => {
    if (meId == null) return;
    if (await LobbyHandler.voteSkip(lobby.id, meId)) setSkipVotes((s) => ({ ...s, hasVoted: true }));
  };

  // ---------- board darts ----------

  const boardDarts: DartInstance[] = useMemo(
    () =>
      isMyTurn
        ? darts.map((d) => ({ id: d.id, position: d.coordinates }))
        : spectatorDarts.map((d, i) => ({ id: `spectator-${i}`, position: d.coordinates })),
    [isMyTurn, darts, spectatorDarts]
  );

  const dismissLegWon = useCallback(() => setLegWon(null), []);

  if (!currentPlayer || !evaluation) {
    return (
      <div className={styles.game}>
        <p>Waiting for game state…</p>
      </div>
    );
  }

  const currentName = currentPlayer.user?.username ?? "Player";
  const currentController = controllerName(lobby, currentPlayer);
  const showBoard = !isMyTurn || inputMode === "dartboard";
  const showCamera = inputMode === "camera";
  const turnTitle = isMyTurn
    ? currentPlayerId === meId
      ? "Your turn"
      : `Throwing for ${currentName}`
    : `${currentName}'s turn`;
  // Two trebles can bring the score down to one with a checkout during the turn.
  const hintPossible = !sequenceKey && showCheckoutHints && currentPlayer.score <= MAX_CHECKOUT + 2 * 60;

  return (
    <div className={styles.game}>
      <aside className={styles.sidebar}>
        <div className={styles.matchInfo}>
          <span>{lobby.gameMode.name}</span>
          {!sequenceKey && <span>{OUT_MODE_LABELS[lobby.outMode]}</span>}
          <span>{describeFormat(lobby)}</span>
        </div>

        <Scoreboard
          lobby={lobby}
          meId={meId}
          activePreview={shownDarts.length > 0 ? evaluation.preview : undefined}
          showCheckoutHints={showCheckoutHints}
          skip={{
            enabled: !isMyTurn && amSeatedPlayer,
            hasVoted: skipVotes.hasVoted,
            votes: skipVotes.votes,
            needed: skipVotes.needed,
            onVote: handleVoteSkip,
          }}
        />

        {canUndo && (
          <button type="button" className={styles.undoButton} onClick={handleUndo} disabled={undoing || submitting}>
            <ArrowUturnLeftIcon className="w-5 h-5" aria-hidden="true" />
            Undo {undoTarget} last turn
          </button>
        )}
      </aside>

      <section className={styles.main} aria-label="Turn input">
        {isMyTurn ? (
          <div className={styles.modeToggle} role="group" aria-label="Input method">
            <button
              type="button"
              className={`${styles.modeButton} ${inputMode === "dartboard" ? styles.modeButtonActive : ""}`}
              aria-pressed={inputMode === "dartboard"}
              onClick={() => switchInputMode("dartboard")}
            >
              <CursorArrowRaysIcon className="w-5 h-5" aria-hidden="true" />
              Board
            </button>
            <button
              type="button"
              className={`${styles.modeButton} ${inputMode === "manual" ? styles.modeButtonActive : ""}`}
              aria-pressed={inputMode === "manual"}
              onClick={() => switchInputMode("manual")}
            >
              <Squares2X2Icon className="w-5 h-5" aria-hidden="true" />
              Number pad
            </button>
            {cameraEnabled && (
              <button
                type="button"
                className={`${styles.modeButton} ${inputMode === "camera" ? styles.modeButtonActive : ""}`}
                aria-pressed={inputMode === "camera"}
                onClick={() => (cameraReady ? switchInputMode("camera") : setCameraGuide("mode"))}
              >
                <CameraIcon className="w-5 h-5" aria-hidden="true" />
                Camera
              </button>
            )}
          </div>
        ) : (
          <div className={styles.turnStatus} role="status">
            <span className={styles.turnStatusDot} aria-hidden="true" />
            <span>
              {currentName} is throwing
              {currentController ? ` on ${currentController}'s device` : ""}
            </span>
          </div>
        )}

        {isMyTurn && <CameraHint onSetup={() => setCameraGuide("mode")} />}

        {/* One play area for the active player and spectators, with the board
            always as its first child: the R3F Canvas keeps its WebGL context
            when the turn switches between players using the board (otherwise
            React unmounts one JSX branch and mounts another, destroying the
            context). */}
        <div className={`${styles.playArea} ${showBoard || showCamera ? styles.playAreaBoard : styles.playAreaPad}`}>
          {showBoard ? (
            <div className={styles.boardArea}>
              <Suspense fallback={<div className={styles.boardLoading}>Loading dartboard…</div>}>
                <InteractiveDartboard
                  dartColor={currentPlayer.user?.dartColor}
                  dartMaterial={currentPlayer.user?.dartMaterial}
                  flightPicture={currentPlayer.user?.flightPicture}
                  onSegmentClick={isMyTurn ? handleBoardClick : noop}
                  onMiss={isMyTurn ? handleBoardMiss : undefined}
                  disabled={!isMyTurn || darts.length >= MAX_DARTS || submitting}
                  darts={boardDarts}
                />
              </Suspense>
            </div>
          ) : null}

          {/* Stays mounted during the other players' turns, so a fixed camera
              does not have to start and find the board again every time. */}
          {showCamera && (
            <Suspense fallback={isMyTurn ? <div className={styles.boardLoading}>Loading camera…</div> : null}>
              <CameraStage
                darts={cameraDarts}
                active={isMyTurn}
                waiting={pulled !== null}
                paused={cameraGuide !== null}
                turnKey={turnKey}
                onAddDart={addCameraDart}
                onReplaceDart={replaceCameraDart}
                onSetDarts={setCameraDarts}
                onCleared={handleBoardCleared}
                onSetup={() => setCameraGuide("align")}
                onHelp={() => setCameraGuide("mode")}
              />
            </Suspense>
          )}

          <div className={styles.turnColumn}>
            <TurnPanel
              title={turnTitle}
              preview={evaluation.preview}
              darts={shownDarts}
              countedDarts={evaluation.counted}
              checkoutHint={evaluation.checkout || (hintPossible ? "" : undefined)}
              onRemoveDart={isMyTurn ? removeDart : undefined}
              onClear={isMyTurn ? clearDarts : undefined}
              confirm={
                isMyTurn
                  ? {
                      label: confirmLabel,
                      disabled: darts.length === 0,
                      armed,
                      onPress: requestConfirm,
                      busy: submitting,
                    }
                  : undefined
              }
            >
              {isMyTurn && pulled === "unsure" && (
                <p className={styles.pulledEarly} role="alert">
                  Not sure about dart {cameraDarts.findIndex((d) => !isTrusted(d)) + 1}. Check it, then confirm.
                </p>
              )}
              {isMyTurn && pulled === "early" && (
                <div className={styles.pulledEarly} role="alert">
                  <p>
                    Only {darts.length} of {MAX_DARTS} darts seen. Did the {darts.length === 1 ? "others" : "third"} miss?
                  </p>
                  <button type="button" className={styles.textButton} onClick={() => void submit()} disabled={submitting}>
                    Yes, count as miss
                  </button>
                </div>
              )}
              {isMyTurn && inputMode === "manual" && (
                <NumberPad
                  modifier={modifier}
                  setModifier={setModifier}
                  onDart={addDart}
                  onBackspace={removeLastDart}
                  full={darts.length >= MAX_DARTS || submitting}
                  canBackspace={darts.length > 0 && !submitting}
                  keyboardBuffer={keyboardBuffer}
                />
              )}
              {isMyTurn && inputMode !== "manual" && keyboardBuffer && (
                <p className={styles.numPadHint} aria-live="polite">
                  Typing: <strong>{keyboardBuffer}</strong>
                </p>
              )}
            </TurnPanel>
          </div>
        </div>
      </section>

      <SpectatorsBar spectators={lobby.spectators ?? []} />

      {cameraGuide && (
        <Suspense fallback={null}>
          <CameraGuide startAt={cameraGuide} onClose={closeCameraGuide} />
        </Suspense>
      )}

      {legWon && <LegWonOverlay event={legWon} lobby={lobby} meId={meId} onDismiss={dismissLegWon} />}
    </div>
  );
};

export default Game;
