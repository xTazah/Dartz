"use client";

import { useEffect, useRef, useState } from "react";
import { Multiplier } from "@/app/utils/types";

interface Options {
  enabled: boolean;
  modifier: Multiplier;
  setModifier: (m: Multiplier) => void;
  addDart: (score: number, multiplier: Multiplier) => void;
  removeLastDart: () => void;
  confirm: () => void;
}

/** How long a lone "1" or "2" waits for a second digit before it counts as 1 / 2. */
const DIGIT_WAIT_MS = 800;

/**
 * Desktop keyboard entry:
 *   digits    segment (3-9 enter at once; 1/2 wait for a second digit, 25 = bull)
 *   0 / M     miss          B      bull (25, or Bull with D)
 *   D / T / S double / treble / single for the next dart
 *   Enter     finish a pending number, otherwise confirm the turn
 *   Backspace clear pending input, else remove the last dart     Esc  clear pending input
 * Returns the pending input for display ("D1", "T", ...).
 */
export function useDartKeyboard({ enabled, modifier, setModifier, addDart, removeLastDart, confirm }: Options): string {
  const [buffer, setBuffer] = useState("");
  const latest = useRef({ modifier, setModifier, addDart, removeLastDart, confirm, buffer });
  latest.current = { modifier, setModifier, addDart, removeLastDart, confirm, buffer };
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!enabled) {
      setBuffer("");
      return;
    }

    const clearTimer = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    };

    const commit = (n: number) => {
      clearTimer();
      const { modifier: m, addDart: add, setModifier: setM } = latest.current;
      setBuffer("");
      latest.current.buffer = "";
      if (n === 25 && m === Multiplier.Tripple) return; // no treble bull
      add(n, n === 0 ? Multiplier.Single : m);
      setM(Multiplier.Single);
    };

    const pushDigit = (digit: string) => {
      const buf = latest.current.buffer + digit;
      const n = Number(buf);
      if (buf.length === 1) {
        if (n === 0) return commit(0);
        if (n >= 3) return commit(n);
        setBuffer(buf);
        latest.current.buffer = buf;
        clearTimer();
        timer.current = setTimeout(() => commit(n), DIGIT_WAIT_MS);
        return;
      }
      if ((n >= 10 && n <= 20) || n === 25) return commit(n);
      // Not a segment (e.g. "24" = S2 then S4): the first digit was its own dart,
      // the second starts the next one.
      commit(Number(buf[0]));
      pushDigit(digit);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;

      const key = e.key.toLowerCase();
      const { buffer: buf, modifier: m, setModifier: setM } = latest.current;

      if (/^[0-9]$/.test(key)) {
        e.preventDefault();
        pushDigit(key);
      } else if (key === "d" || key === "t" || key === "s") {
        e.preventDefault();
        const next = key === "d" ? Multiplier.Double : key === "t" ? Multiplier.Tripple : Multiplier.Single;
        setM(m === next ? Multiplier.Single : next);
      } else if (key === "b") {
        e.preventDefault();
        commit(25);
      } else if (key === "m" || key === "x") {
        e.preventDefault();
        commit(0);
      } else if (key === "enter") {
        // Let a focused button handle its own Enter.
        if (target?.tagName === "BUTTON") return;
        e.preventDefault();
        if (buf) commit(Number(buf));
        else latest.current.confirm();
      } else if (key === "backspace") {
        e.preventDefault();
        if (buf) {
          clearTimer();
          setBuffer("");
        } else if (m !== Multiplier.Single) {
          setM(Multiplier.Single);
        } else {
          latest.current.removeLastDart();
        }
      } else if (key === "escape") {
        clearTimer();
        setBuffer("");
        setM(Multiplier.Single);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      clearTimer();
    };
  }, [enabled]);

  const prefix = modifier === Multiplier.Double ? "D" : modifier === Multiplier.Tripple ? "T" : "";
  return buffer || prefix ? `${prefix}${buffer}` : "";
}
