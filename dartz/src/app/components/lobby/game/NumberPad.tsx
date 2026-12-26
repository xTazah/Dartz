"use client";

import React from "react";
import { BackspaceIcon } from "@heroicons/react/24/outline";
import { Multiplier } from "@/app/utils/types";
import styles from "@/app/styles/game.module.scss";

interface NumberPadProps {
  modifier: Multiplier;
  setModifier: (m: Multiplier) => void;
  onDart: (score: number, multiplier: Multiplier) => void;
  onBackspace: () => void;
  /** All three darts entered (or submitting). */
  full: boolean;
  canBackspace: boolean;
  /** Pending keyboard input, shown as a hint. */
  keyboardBuffer?: string;
  /** Explains the keys on desktop. */
  keyboardHelp?: string;
}

const SEGMENTS = Array.from({ length: 20 }, (_, i) => i + 1);

/**
 * Fast manual entry: tap D or T (applies to the next dart only), then a
 * segment. Every tap fills the next dart.
 */
export default function NumberPad({
  modifier,
  setModifier,
  onDart,
  onBackspace,
  full,
  canBackspace,
  keyboardBuffer,
  keyboardHelp = "Keyboard: numbers, D / T, B = bull, 0 = miss, Enter = confirm",
}: NumberPadProps) {
  const tap = (score: number) => {
    onDart(score, score === 0 ? Multiplier.Single : modifier);
    setModifier(Multiplier.Single);
  };
  const toggle = (m: Multiplier) => setModifier(modifier === m ? Multiplier.Single : m);
  const prefix = modifier === Multiplier.Double ? "D" : modifier === Multiplier.Tripple ? "T" : "";

  return (
    <div className={styles.numPad} role="group" aria-label="Score entry">
      <div className={styles.numPadGrid}>
        {SEGMENTS.map((n) => (
          <button
            key={n}
            type="button"
            className={styles.numKey}
            onClick={() => tap(n)}
            disabled={full}
            aria-label={modifier === Multiplier.Double ? `Double ${n}` : modifier === Multiplier.Tripple ? `Treble ${n}` : String(n)}
          >
            {prefix && <span className={styles.numKeyPrefix} aria-hidden="true">{prefix}</span>}
            {n}
          </button>
        ))}

        <button
          type="button"
          className={`${styles.numKey} ${styles.numKeyMod} ${modifier === Multiplier.Double ? styles.numKeyModActive : ""}`}
          onClick={() => toggle(Multiplier.Double)}
          disabled={full}
          aria-pressed={modifier === Multiplier.Double}
          title="Double the next dart (keyboard: D)"
        >
          Double
        </button>
        <button
          type="button"
          className={`${styles.numKey} ${styles.numKeyMod} ${modifier === Multiplier.Tripple ? styles.numKeyModActive : ""}`}
          onClick={() => toggle(Multiplier.Tripple)}
          disabled={full}
          aria-pressed={modifier === Multiplier.Tripple}
          title="Treble the next dart (keyboard: T)"
        >
          Treble
        </button>
        <button
          type="button"
          className={`${styles.numKey} ${styles.numKeyBull}`}
          onClick={() => tap(25)}
          disabled={full || modifier === Multiplier.Tripple}
          aria-label={modifier === Multiplier.Double ? "Bullseye (double bull)" : "Outer bull, 25"}
          title="Keyboard: B"
        >
          {modifier === Multiplier.Double ? "Bull" : "25"}
        </button>
        <button
          type="button"
          className={`${styles.numKey} ${styles.numKeyMiss}`}
          onClick={() => tap(0)}
          disabled={full}
          title="Keyboard: 0 or M"
        >
          Miss
        </button>
        <button
          type="button"
          className={`${styles.numKey} ${styles.numKeyBack}`}
          onClick={onBackspace}
          disabled={!canBackspace}
          aria-label="Remove last dart"
          title="Keyboard: Backspace"
        >
          <BackspaceIcon className="w-6 h-6" aria-hidden="true" />
        </button>
      </div>
      <p className={styles.numPadHint} aria-live="polite">
        {keyboardBuffer ? (
          <>
            Typing: <strong>{keyboardBuffer}</strong>
          </>
        ) : modifier !== Multiplier.Single ? (
          <>Next dart: {modifier === Multiplier.Double ? "double" : "treble"}</>
        ) : (
          <span className={styles.desktopOnly}>{keyboardHelp}</span>
        )}
      </p>
    </div>
  );
}
