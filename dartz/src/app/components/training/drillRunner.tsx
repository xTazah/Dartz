"use client";

import React, { useEffect, useReducer, useState } from "react";
import dynamic from "next/dynamic";
import { ArrowUturnLeftIcon, XMarkIcon } from "@heroicons/react/24/solid";
import { dartFeedback, playSound, vibrate } from "@/app/utils/feedback";
import { LeaveWarning, useLeaveWarning } from "@/app/utils/leaveWarningStore";
import {
  createDrill,
  drillReducer,
  DrillSpec,
  isComplete,
  replayCheckout,
  resultOf,
} from "@/app/gameLogic/training";
import { drillName } from "@/app/gameLogic/trainingPlan";
import { CheckoutEntry, HitMissEntry, ScoringEntry } from "./drillEntry";
import DrillResult from "./drillResult";
import styles from "@/app/styles/training.module.scss";

const LeaveGameModal = dynamic(() => import("../modals/LeaveGameModal"), { ssr: false });

const LEAVE_WARNING: LeaveWarning = {
  title: "Leave this drill?",
  message: "A drill is only saved once it is finished.",
  confirmLabel: "Leave page",
};

const QUIT_WARNING: LeaveWarning = {
  title: "Quit this drill?",
  message: "A drill is only saved once it is finished.",
  confirmLabel: "Quit",
};

interface DrillRunnerProps {
  spec: DrillSpec;
  /** "Drill 2 of 3" in a session. */
  step?: string;
  nextLabel: string;
  onNext: () => void;
  onQuit: () => void;
}

export default function DrillRunner({ spec, step, nextLabel, onNext, onQuit }: DrillRunnerProps) {
  const [state, dispatch] = useReducer(drillReducer, spec, (s) => createDrill(s));
  const [confirmingQuit, setConfirmingQuit] = useState(false);
  // Set once the result is on the server: from then on nothing can get lost.
  const [saved, setSaved] = useState(false);
  useLeaveWarning(saved ? null : LEAVE_WARNING);

  const complete = isComplete(state);
  const result = resultOf(state);
  const attempts = state.drill === "checkout" ? replayCheckout(state.scores, state.darts).outcomes.length : 0;

  const addDart = (score: number, multiplier: number) => {
    const next = drillReducer(state, { type: "dart", score, multiplier });
    if (next === state) return;
    dispatch({ type: "dart", score, multiplier });

    const outcomes = next.drill === "checkout" ? replayCheckout(next.scores, next.darts).outcomes : [];
    const outcome = outcomes.length > attempts ? outcomes[attempts] : null;
    if (isComplete(next) || outcome === "finished") {
      playSound("legWon");
      vibrate([40, 60, 40]);
    } else if (outcome === "bust") {
      playSound("bust");
      vibrate([60, 40, 60]);
    } else {
      dartFeedback(score, multiplier);
    }
  };

  const undo = () => {
    if (state.darts.length === 0) return;
    dispatch({ type: "undo" });
    playSound("undo");
  };

  const quit = () => (state.darts.length > 0 && !saved ? setConfirmingQuit(true) : onQuit());

  // Braces matter: some browsers return a promise, which is not a cleanup function.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [complete]);

  const Entry = state.drill === "scoring" ? ScoringEntry : HitMissEntry;

  return (
    <div className={styles.page}>
      <div className={styles.drillHeader}>
        <div>
          {step && <p className={styles.subtitle}>{step}</p>}
          <h1 className={styles.title}>{drillName(state.drill, state.target)}</h1>
        </div>
        {!complete && (
          <button type="button" className={styles.textButton} onClick={quit}>
            <XMarkIcon className="w-4 h-4" aria-hidden="true" />
            Quit
          </button>
        )}
      </div>

      {complete ? (
        <DrillResult result={result} nextLabel={nextLabel} onNext={onNext} onSaved={() => setSaved(true)} onDiscard={quit} />
      ) : (
        <section className={`${styles.card} ${state.drill === "checkout" ? styles.checkout : ""}`} aria-label="Drill">
          <div className={styles.counters} aria-live="polite">
            <span>
              {state.drill === "checkout"
                ? `Finish ${attempts + 1} of ${result.attempts}`
                : `Dart ${state.darts.length + 1} of ${result.attempts}`}
            </span>
            <span>
              {state.drill === "scoring" ? `${result.points} points` : `${result.hits} ${result.hits === 1 ? "hit" : "hits"}`}
            </span>
          </div>
          <progress
            className={styles.bar}
            value={state.drill === "checkout" ? attempts : state.darts.length}
            max={result.attempts}
            aria-label="Progress"
          />

          {state.drill === "checkout" ? (
            <CheckoutEntry state={state} onDart={addDart} onUndo={undo} keyboard={!confirmingQuit} />
          ) : (
            <>
              <Entry state={state} onDart={addDart} onUndo={undo} />
              <button type="button" className={styles.textButton} onClick={undo} disabled={state.darts.length === 0}>
                <ArrowUturnLeftIcon className="w-4 h-4" aria-hidden="true" />
                Undo last dart
              </button>
            </>
          )}
        </section>
      )}

      {state.darts.length > 0 && (
        <LeaveGameModal
          isOpen={confirmingQuit}
          onClose={() => setConfirmingQuit(false)}
          onConfirm={onQuit}
          warning={QUIT_WARNING}
        />
      )}
    </div>
  );
}
