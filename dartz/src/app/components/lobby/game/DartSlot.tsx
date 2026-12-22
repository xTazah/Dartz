"use client";

import React from "react";
import { XMarkIcon } from "@heroicons/react/24/solid";
import styles from "@/app/styles/game.module.scss";
import { dartLabel, dartSpokenLabel } from "./turn";

interface DartSlotProps {
  index: number;
  dart?: { score: number; multiplier: number };
  /** Highlight as the slot the next dart goes into. */
  isNext?: boolean;
  /** Dart ignored by the rules (after a checkout or a bust). */
  ignored?: boolean;
  onRemove?: (index: number) => void;
  disabled?: boolean;
}

/** One of the three dart slots of a turn, shared by every input mode and the spectator view. */
export default function DartSlot({ index, dart, isNext, ignored, onRemove, disabled }: DartSlotProps) {
  if (!dart) {
    return (
      <div className={`${styles.dartSlot} ${styles.dartSlotEmpty} ${isNext ? styles.dartSlotNext : ""}`}>
        <span className={styles.dartSlotIndex}>Dart {index + 1}</span>
        <span className={styles.dartSlotLabel} aria-hidden="true">
          –
        </span>
        {isNext && <span className="sr-only">next</span>}
      </div>
    );
  }

  const kind = dart.score === 0 ? "miss" : dart.multiplier === 3 ? "treble" : dart.multiplier === 2 ? "double" : "single";

  return (
    <div className={`${styles.dartSlot} ${styles[`dart_${kind}`]} ${ignored ? styles.dartSlotIgnored : ""}`}>
      <span className={styles.dartSlotIndex}>Dart {index + 1}</span>
      <span className={styles.dartSlotLabel} aria-label={dartSpokenLabel(dart.score, dart.multiplier)}>
        {dartLabel(dart.score, dart.multiplier)}
      </span>
      <span className={styles.dartSlotPoints}>{ignored ? "not counted" : dart.score * dart.multiplier}</span>
      {onRemove && (
        <button
          type="button"
          className={styles.dartSlotRemove}
          onClick={() => onRemove(index)}
          disabled={disabled}
          aria-label={`Remove dart ${index + 1} (${dartSpokenLabel(dart.score, dart.multiplier)})`}
        >
          <XMarkIcon className="w-4 h-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
