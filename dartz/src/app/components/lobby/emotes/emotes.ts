import type { TargetAndTransition } from "framer-motion";

export interface Emote {
  id: string;
  emoji: string;
  phrase: string;
  /** Looping motion of the emoji; skipped when the user prefers reduced motion. */
  animate: TargetAndTransition;
}

const loop = (duration: number) => ({ duration, repeat: Infinity, ease: "easeInOut" as const });

// The ids must match AllowedEmotes in api/Dartz.GameServer/Hubs/GameHub.Emotes.cs.
export const EMOTES: readonly Emote[] = [
  { id: "bullseye", emoji: "🎯", phrase: "Bullseye!", animate: { scale: [1, 1.35, 0.9, 1], transition: loop(0.8) } },
  { id: "oneEighty", emoji: "🔥", phrase: "180!", animate: { scale: [1, 1.3, 1.1, 1.35, 1], rotate: [0, -8, 8, -8, 0], transition: loop(0.7) } },
  { id: "niceDarts", emoji: "👏", phrase: "Nice darts!", animate: { rotate: [-12, 12, -12], scale: [1, 1.15, 1], transition: loop(0.45) } },
  { id: "goodLuck", emoji: "🍀", phrase: "Good luck!", animate: { rotate: [0, 360], transition: loop(1.6) } },
  { id: "soClose", emoji: "🤏", phrase: "So close!", animate: { x: [-4, 4, -4], transition: loop(0.5) } },
  { id: "oops", emoji: "🙈", phrase: "Oops", animate: { y: [0, 5, 0], rotate: [0, -10, 0], transition: loop(0.9) } },
  { id: "unreal", emoji: "🤯", phrase: "Unreal!", animate: { scale: [1, 1.45, 1], transition: loop(0.9) } },
  { id: "haha", emoji: "😂", phrase: "Ha ha!", animate: { y: [0, -6, 0], rotate: [-10, 10, -10], transition: loop(0.5) } },
  { id: "noooo", emoji: "😭", phrase: "Noooo!", animate: { y: [0, 3, -3, 0], x: [-2, 2, -2], transition: loop(0.4) } },
  { id: "comeOn", emoji: "😤", phrase: "Come on!", animate: { y: [0, -8, 0], scale: [1, 1.2, 1], transition: loop(0.6) } },
  { id: "anyDay", emoji: "😴", phrase: "Any day now…", animate: { rotate: [0, 18, 0], y: [0, 3, 0], transition: loop(1.8) } },
  { id: "goodGame", emoji: "🤝", phrase: "Good game!", animate: { rotate: [0, -15, 12, -8, 0], transition: loop(1.1) } },
];

export const findEmote = (id: string): Emote | undefined => EMOTES.find((e) => e.id === id);
