"use client";

import React, { useState } from "react";
import { AcademicCapIcon, PlayIcon } from "@heroicons/react/24/solid";
import { describeTip } from "@/app/components/coach/coachText";
import { CoachTips } from "@/app/components/coach/types";
import { BULL, DRILL_TARGETS, DrillKind, DrillSpec, TrainingResult } from "@/app/gameLogic/training";
import {
  drillHistories,
  drillName,
  drillSpec,
  Recommendation,
  recommendDrills,
} from "@/app/gameLogic/trainingPlan";
import ProgressList from "./progressList";
import styles from "@/app/styles/training.module.scss";

const KINDS: { key: DrillKind; label: string }[] = [
  { key: "double", label: "Double" },
  { key: "number", label: "Number" },
  { key: "scoring", label: "Scoring" },
  { key: "checkout", label: "Checkouts" },
];

const DESCRIPTIONS: Record<DrillKind, string> = {
  double: "30 darts at one double.",
  number: "30 darts at one number, any ring counts.",
  scoring: "10 turns on the 20.",
  checkout: "10 finishes, three darts each, double out.",
};

function reason({ drill, target, tip }: Recommendation): string {
  if (tip) return `${describeTip(tip).title}.`;
  if (drill === "scoring") return "Build up your scoring.";
  if (drill === "double") return `${target === BULL ? "The bull" : `D${target}`} is worth practising.`;
  return "Practise finishing a leg.";
}

function PickYourOwn({ tips, onStart }: { tips: CoachTips | undefined; onStart: (spec: DrillSpec) => void }) {
  const [drill, setDrill] = useState<DrillKind>("double");
  const [target, setTarget] = useState(16);
  const targets = DRILL_TARGETS[drill];
  // Scoring has one target and the bull only exists as a double.
  const chosen = targets.includes(target) ? target : targets[targets.length - 1] ?? null;

  return (
    <section className={styles.card} aria-labelledby="pick-title">
      <h2 id="pick-title" className={styles.cardLabel}>Pick your own</h2>
      <div className={styles.kinds} role="group" aria-label="Drill">
        {KINDS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            className={`${styles.kind} ${drill === key ? styles.kindActive : ""}`}
            aria-pressed={drill === key}
            onClick={() => setDrill(key)}
          >
            {label}
          </button>
        ))}
      </div>
      <p className={styles.caption}>{DESCRIPTIONS[drill]}</p>
      <div className={styles.pickRow}>
        {targets.length > 1 && (
          <label className={styles.targetLabel}>
            Target
            <select className={styles.select} value={chosen ?? ""} onChange={(e) => setTarget(Number(e.target.value))}>
              {targets.map((n) => (
                <option key={n} value={n}>
                  {n === BULL ? "Bull" : drill === "double" ? `D${n}` : n}
                </option>
              ))}
            </select>
          </label>
        )}
        <button type="button" className={styles.secondaryButton} onClick={() => onStart(drillSpec(drill, chosen, tips))}>
          Start drill
        </button>
      </div>
    </section>
  );
}

interface OverviewProps {
  tips: CoachTips | undefined;
  tipsLoading: boolean;
  results: TrainingResult[] | undefined;
  resultsFailed: boolean;
  onStart: (specs: DrillSpec[]) => void;
}

export default function Overview({ tips, tipsLoading, results, resultsFailed, onStart }: OverviewProps) {
  const recommended = recommendDrills(tips);

  return (
    <div className={styles.page}>
      <div>
        <h1 className={styles.title}>
          <AcademicCapIcon className="w-6 h-6" aria-hidden="true" /> Training
        </h1>
        <p className={styles.subtitle}>Throw at your board and tap what you hit.</p>
      </div>

      <section className={styles.card} aria-labelledby="today-title">
        <h2 id="today-title" className={styles.cardLabel}>Today&apos;s practice</h2>
        <ul className={styles.drills}>
          {recommended.map((r) => (
            <li key={`${r.drill}/${r.target}`} className={styles.drill}>
              <div>
                <span className={styles.drillName}>{drillName(r.drill, r.target)}</span>
                <span className={styles.caption}>{reason(r)}</span>
              </div>
              <button
                type="button"
                className={styles.iconButton}
                onClick={() => onStart([r])}
                aria-label={`Start ${drillName(r.drill, r.target)}`}
              >
                <PlayIcon className="w-4 h-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
        {tipsLoading && <p className={styles.caption} role="status">Asking your coach…</p>}
        <button type="button" className={styles.primaryButton} onClick={() => onStart(recommended)}>
          Start session
        </button>
      </section>

      <PickYourOwn tips={tips} onStart={(spec) => onStart([spec])} />

      <section className={styles.card} aria-labelledby="progress-title">
        <h2 id="progress-title" className={styles.cardLabel}>Your progress</h2>
        {results ? (
          results.length > 0 ? (
            <ProgressList histories={drillHistories(results)} />
          ) : (
            <p className={styles.caption}>Finish a drill and your results show up here.</p>
          )
        ) : resultsFailed ? (
          <p className={styles.caption}>Couldn&apos;t load your progress.</p>
        ) : (
          <div className={styles.loading} role="status" aria-label="Loading your progress" />
        )}
      </section>
    </div>
  );
}
