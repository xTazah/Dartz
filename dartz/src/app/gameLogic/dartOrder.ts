import type { GameModeKey, OutMode } from "@/app/utils/types";
import { isSequenceMode, simulateSequenceThrow } from "./sequenceLogic";
import { simulateX01Turn } from "./x01";

interface Dart {
  score: number;
  multiplier: number;
}

const permutations = <T,>(items: T[]): T[][] =>
  items.length < 2
    ? [items]
    : items.flatMap((item, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]));

/**
 * A photo of the board does not show which dart was thrown first, but a
 * checkout or a sequence depends on it. Takes the order that is best for the
 * player, and leaves the darts as they are when it makes no difference.
 */
export function bestOrder<T extends Dart>(darts: T[], score: number, mode: GameModeKey, outMode: OutMode): T[] {
  const rank = (order: T[]): number => {
    if (isSequenceMode(mode)) {
      const { completed, hits } = simulateSequenceThrow(mode, score, order);
      return completed ? Infinity : hits;
    }
    const { finished, bust } = simulateX01Turn(score, order, outMode);
    return finished ? 2 : bust ? 0 : 1;
  };
  return permutations(darts).reduce((best, order) => (rank(order) > rank(best) ? order : best));
}
