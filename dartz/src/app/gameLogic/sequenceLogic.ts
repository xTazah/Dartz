/**
 * Shared logic for the "sequence" game modes, where players work through a
 * series of targets instead of counting down points:
 *
 * - around-the-clock: targets 1-20 in order, then Bull. Any multiplier counts.
 * - double-training:  targets D1-D20 in order. Only doubles count.
 *
 * player.score holds the CURRENT TARGET (1..20, or 25 for Bull).
 * The server (GameModeLogic.cs) is authoritative; this module mirrors its
 * rules so the UI can preview target progression while entering darts.
 */

export const BULL = 25;

export type SequenceModeKey = "around-the-clock" | "double-training";

const RULES: Record<SequenceModeKey, { doublesOnly: boolean; endWithBull: boolean }> = {
  "around-the-clock": { doublesOnly: false, endWithBull: true },
  "double-training": { doublesOnly: true, endWithBull: false },
};

export function isSequenceMode(key: string): key is SequenceModeKey {
  return key === "around-the-clock" || key === "double-training";
}

export interface SequenceDart {
  score: number;
  multiplier: number;
}

export interface SequenceSimulation {
  /** Target after applying the darts (unchanged if completed). */
  target: number;
  /** Number of targets hit by these darts. */
  hits: number;
  /** True if the final target was hit, i.e. the leg is won. */
  completed: boolean;
}

/** Applies darts to a starting target using the mode's rules. */
export function simulateSequenceThrow(
  modeKey: SequenceModeKey,
  startTarget: number,
  darts: SequenceDart[]
): SequenceSimulation {
  const { doublesOnly, endWithBull } = RULES[modeKey];
  let target = startTarget;
  let hits = 0;
  let completed = false;

  for (const dart of darts) {
    if (completed) break;

    const hit = doublesOnly
      ? dart.score === target && dart.multiplier === 2
      : dart.score === target;
    if (!hit) continue;

    hits++;
    if (target === 20) {
      if (endWithBull) target = BULL;
      else completed = true;
    } else if (target === BULL) {
      completed = true;
    } else {
      target++;
    }
  }

  return { target, hits, completed };
}

/** Human-readable label for a target, e.g. "17", "D17" or "Bull". */
export function formatTargetLabel(modeKey: SequenceModeKey, target: number): string {
  if (target === BULL) return "Bull";
  return RULES[modeKey].doublesOnly ? `D${target}` : `${target}`;
}

/** 1-based position in the sequence and total number of targets. */
export function sequenceProgress(
  modeKey: SequenceModeKey,
  target: number
): { step: number; total: number } {
  const total = RULES[modeKey].endWithBull ? 21 : 20;
  const step = target === BULL ? 21 : Math.min(target, total);
  return { step, total };
}
