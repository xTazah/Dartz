"use client";

import React, { useEffect, useState } from "react";
import { Multiplier } from "@/app/utils/types";
import { usePreferences } from "@/app/utils/preferencesStore";
import { getCheckoutPath } from "@/app/gameLogic/checkout";
import { simulateX01Turn } from "@/app/gameLogic/x01";
import {
  CheckoutOutcome,
  DARTS_PER_TURN,
  DRILL_DARTS,
  DrillState,
  replayCheckout,
} from "@/app/gameLogic/training";
import { dartLabel } from "@/app/components/lobby/game/turn";
import NumberPad from "@/app/components/lobby/game/NumberPad";
import DartSlot from "@/app/components/lobby/game/DartSlot";
import { useDartKeyboard } from "@/app/components/lobby/game/useDartKeyboard";
import styles from "@/app/styles/training.module.scss";

interface EntryProps {
  state: DrillState;
  onDart: (score: number, multiplier: number) => void;
  onUndo: () => void;
}

/** "Hit" / "Miss" for the double and number drills. */
export function HitMissEntry({ state, onDart }: EntryProps) {
  const multiplier = state.drill === "double" ? Multiplier.Double : Multiplier.Single;
  return (
    <div className={styles.hitMiss} role="group" aria-label="Did the dart hit?">
      <button type="button" className={`${styles.bigButton} ${styles.hit}`} onClick={() => onDart(state.target!, multiplier)}>
        Hit
      </button>
      <button type="button" className={styles.bigButton} onClick={() => onDart(0, Multiplier.Single)}>
        Miss
      </button>
    </div>
  );
}

const SCORING_BUTTONS = [
  { label: "20", score: 20, multiplier: Multiplier.Single },
  { label: "D20", score: 20, multiplier: Multiplier.Double },
  { label: "T20", score: 20, multiplier: Multiplier.Tripple },
  { label: "Other", score: 0, multiplier: Multiplier.Single },
];

export function ScoringEntry({ state, onDart }: EntryProps) {
  // The turn being thrown; after its third dart the next one starts empty.
  const inTurn = state.darts.length % DARTS_PER_TURN;
  const turn = state.darts.slice(state.darts.length - inTurn);
  return (
    <>
      <p className={styles.turnLine}>
        Turn {Math.min(Math.floor(state.darts.length / DARTS_PER_TURN) + 1, DRILL_DARTS / DARTS_PER_TURN)} of{" "}
        {DRILL_DARTS / DARTS_PER_TURN}:{" "}
        <strong>
          {turn.length === 0
            ? "–"
            : turn.map((d) => (d.score === 0 ? "Other" : dartLabel(d.score, d.multiplier))).join(" · ")}
        </strong>
      </p>
      <div className={styles.scoring} role="group" aria-label="What did the dart hit?">
        {SCORING_BUTTONS.map(({ label, score, multiplier }) => (
          <button
            key={label}
            type="button"
            className={`${styles.bigButton} ${score ? styles.hit : ""}`}
            onClick={() => onDart(score, multiplier)}
          >
            {label}
          </button>
        ))}
      </div>
    </>
  );
}

const OUTCOMES: Record<CheckoutOutcome, string> = {
  finished: "checked out",
  bust: "bust",
  missed: "not finished",
};

export function CheckoutEntry({ state, onDart, onUndo, keyboard }: EntryProps & { keyboard: boolean }) {
  const showHints = usePreferences((s) => s.showCheckoutHints);
  const [modifier, setModifier] = useState<Multiplier>(Multiplier.Single);
  const { outcomes, current } = replayCheckout(state.scores, state.darts);
  const index = Math.min(outcomes.length, state.scores.length - 1);
  const { remaining } = simulateX01Turn(state.scores[index], current, "double");
  const hint = showHints ? getCheckoutPath(remaining, DARTS_PER_TURN - current.length, "double") : "";

  // A new score starts without a leftover "Double" or "Treble".
  useEffect(() => setModifier(Multiplier.Single), [outcomes.length]);

  const buffer = useDartKeyboard({
    enabled: keyboard,
    modifier,
    setModifier,
    addDart: onDart,
    removeLastDart: onUndo,
    confirm: () => {}, // every dart counts as soon as it is entered
  });

  const previous = outcomes.length - 1;
  return (
    <>
      <p className={styles.previous} role="status">
        {previous >= 0 ? (
          <span className={styles[outcomes[previous]]}>
            {state.scores[previous]}: {OUTCOMES[outcomes[previous]]}
          </span>
        ) : (
          "Finish on a double, three darts at most."
        )}
      </p>
      <div className={styles.scoreCard} aria-live="polite">
        <span className={styles.caption}>To finish</span>
        <span className={styles.score}>{remaining}</span>
        <span className={styles.hint}>{hint || "\u00a0"}</span>
      </div>
      <div className={styles.slots}>
        {Array.from({ length: DARTS_PER_TURN }, (_, i) => (
          <DartSlot key={i} index={i} dart={current[i]} isNext={i === current.length} />
        ))}
      </div>
      <NumberPad
        modifier={modifier}
        setModifier={setModifier}
        onDart={onDart}
        onBackspace={onUndo}
        full={false}
        canBackspace={state.darts.length > 0}
        keyboardBuffer={buffer}
        keyboardHelp="Keyboard: numbers, D / T, B = bull, 0 = miss, Backspace = undo"
      />
    </>
  );
}
