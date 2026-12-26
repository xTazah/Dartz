"use client";

import { getPreferences } from "./preferencesStore";

/**
 * Game feedback: short synthesized sound effects (Web Audio, no asset files),
 * a spoken caller (speechSynthesis) and vibration. Each channel is gated by its
 * preference and silently does nothing when the browser lacks the API.
 */

export type SoundEffect = "single" | "double" | "treble" | "miss" | "bust" | "legWon" | "yourTurn" | "undo" | "attention";

let audioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor: typeof AudioContext | undefined =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    audioContext ??= new Ctor();
    if (audioContext.state === "suspended") void audioContext.resume();
    return audioContext;
  } catch {
    return null;
  }
}

interface Tone {
  freq: number;
  /** Start offset in seconds. */
  at: number;
  duration: number;
  type?: OscillatorType;
  gain?: number;
  /** Optional frequency to glide to. */
  to?: number;
}

const EFFECTS: Record<SoundEffect, Tone[]> = {
  single: [{ freq: 660, at: 0, duration: 0.06, type: "triangle" }],
  double: [
    { freq: 660, at: 0, duration: 0.05, type: "triangle" },
    { freq: 880, at: 0.06, duration: 0.07, type: "triangle" },
  ],
  treble: [
    { freq: 660, at: 0, duration: 0.05, type: "triangle" },
    { freq: 880, at: 0.06, duration: 0.05, type: "triangle" },
    { freq: 1100, at: 0.12, duration: 0.08, type: "triangle" },
  ],
  miss: [{ freq: 220, at: 0, duration: 0.09, type: "sine", to: 160, gain: 0.12 }],
  bust: [
    { freq: 300, at: 0, duration: 0.14, type: "sawtooth", gain: 0.08, to: 200 },
    { freq: 200, at: 0.15, duration: 0.22, type: "sawtooth", gain: 0.08, to: 110 },
  ],
  legWon: [
    { freq: 523, at: 0, duration: 0.12, type: "triangle" },
    { freq: 659, at: 0.12, duration: 0.12, type: "triangle" },
    { freq: 784, at: 0.24, duration: 0.12, type: "triangle" },
    { freq: 1047, at: 0.36, duration: 0.3, type: "triangle" },
  ],
  yourTurn: [
    { freq: 784, at: 0, duration: 0.08, type: "sine" },
    { freq: 1047, at: 0.1, duration: 0.12, type: "sine" },
  ],
  // Heard from the oche: the camera needs an answer.
  attention: [
    { freq: 520, at: 0, duration: 0.12, type: "triangle", gain: 0.25 },
    { freq: 390, at: 0.16, duration: 0.18, type: "triangle", gain: 0.25 },
  ],
  undo: [{ freq: 500, at: 0, duration: 0.08, type: "sine", to: 350 }],
};

export function playSound(effect: SoundEffect): void {
  if (!getPreferences().soundEnabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    for (const tone of EFFECTS[effect]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = tone.type ?? "sine";
      osc.frequency.setValueAtTime(tone.freq, now + tone.at);
      if (tone.to) osc.frequency.exponentialRampToValueAtTime(tone.to, now + tone.at + tone.duration);
      const peak = tone.gain ?? 0.15;
      gain.gain.setValueAtTime(0.0001, now + tone.at);
      gain.gain.exponentialRampToValueAtTime(peak, now + tone.at + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + tone.at + tone.duration);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + tone.at);
      osc.stop(now + tone.at + tone.duration + 0.02);
    }
  } catch {
    // Audio is a nicety; never let it break the game.
  }
}

export function vibrate(pattern: number | number[]): void {
  if (!getPreferences().hapticsEnabled) return;
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // ignore
  }
}

/** Speaks `text` with the caller voice, interrupting anything still being said. */
export function speak(text: string): void {
  if (!getPreferences().callerEnabled) return;
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-GB";
    utterance.rate = 1.05;
    window.speechSynthesis.speak(utterance);
  } catch {
    // ignore
  }
}

/** Caller text for a turn total, e.g. "One hundred and eighty!" or "No score". */
export function callTurnTotal(total: number, bust: boolean): void {
  if (bust) return speak("Bust");
  if (total === 0) return speak("No score");
  speak(total === 180 ? "One hundred and eighty!" : String(total));
}

/** Feedback for a single dart being entered. */
export function dartFeedback(score: number, multiplier: number): void {
  if (score === 0) {
    playSound("miss");
    vibrate(8);
  } else if (multiplier === 3) {
    playSound("treble");
    vibrate([12, 30, 12]);
  } else if (multiplier === 2) {
    playSound("double");
    vibrate([10, 25, 10]);
  } else {
    playSound("single");
    vibrate(10);
  }
}
