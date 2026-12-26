"use client";

import React, { useCallback, useContext, useEffect, useRef, useState } from "react";
import { UserContext } from "@/app/components/userProvider/userProvider";
import { saveTrainingResult, trainingResultsQuery } from "@/app/services/backend/trainingQueries";
import { useQuery } from "@/app/services/backend/useQuery";
import { NewTrainingResult } from "@/app/gameLogic/training";
import { formatValue, previousResult, resultValue } from "@/app/gameLogic/trainingPlan";
import styles from "@/app/styles/training.module.scss";

interface DrillResultProps {
  result: NewTrainingResult;
  nextLabel: string;
  onNext: () => void;
  onSaved: () => void;
  /** Leave without saving, offered when saving failed. */
  onDiscard: () => void;
}

/** Saves the finished drill once and compares it with the time before. */
export default function DrillResult({ result, nextLabel, onNext, onSaved, onDiscard }: DrillResultProps) {
  const userId = useContext(UserContext)?.user?.id;
  const { data: results } = useQuery(userId ? trainingResultsQuery(userId) : null);
  const [status, setStatus] = useState<"saving" | "saved" | "failed">("saving");
  const [savedId, setSavedId] = useState<number>();
  const busy = useRef(false);

  const save = useCallback(async () => {
    if (busy.current || !userId) return;
    busy.current = true;
    setStatus("saving");
    try {
      const saved = await saveTrainingResult(userId, result);
      setSavedId(saved.id);
      setStatus("saved");
      onSaved(); // `busy` stays set: a result is stored only once
    } catch {
      busy.current = false;
      setStatus("failed");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the drill is over, its result no longer changes
  }, [userId]);

  useEffect(() => {
    void save();
  }, [save]);

  const { drill, target, hits, attempts, points } = result;
  const value = resultValue(result);
  // The list is newest first, and leaving out the saved one keeps it the earlier time.
  const previous = results && previousResult(results, drill, target, savedId);
  const change = previous && formatValue(drill, resultValue(previous));

  return (
    <section className={`${styles.card} ${styles.result}`} aria-label="Result">
      <span className={styles.score}>{formatValue(drill, value)}</span>
      <span className={styles.caption}>
        {drill === "scoring" ? "points per turn" : drill === "checkout" ? "finished" : "hit rate"}
      </span>
      <p>
        {drill === "scoring"
          ? `${hits} of ${attempts} darts in the 20, ${points} points.`
          : `${hits} of ${attempts} ${drill === "checkout" ? "finishes" : "darts"} hit.`}
      </p>
      {results && (
        <p className={styles.compare}>
          {!previous
            ? "Your first time on this drill."
            : value > resultValue(previous)
            ? `Better than last time (${change}).`
            : value < resultValue(previous)
            ? `Last time you had ${change}.`
            : `Same as last time (${change}).`}
        </p>
      )}

      <p className={status === "failed" ? styles.error : styles.caption} role="status">
        {status === "saving" ? "Saving…" : status === "saved" ? "Saved" : "Couldn't save your result."}
      </p>

      {status === "failed" ? (
        <>
          <button type="button" className={styles.primaryButton} onClick={save}>
            Try again
          </button>
          <button type="button" className={styles.textButton} onClick={onDiscard}>
            Quit without saving
          </button>
        </>
      ) : (
        <button type="button" className={styles.primaryButton} onClick={onNext} disabled={status !== "saved"}>
          {nextLabel}
        </button>
      )}
    </section>
  );
}
