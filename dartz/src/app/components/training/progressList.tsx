"use client";

import React from "react";
import { DrillHistory, drillName, formatValue } from "@/app/gameLogic/trainingPlan";
import styles from "@/app/styles/training.module.scss";

const WIDTH = 160;
const HEIGHT = 40;
const PAD = 6;

/** Results over time, on a scale from zero so small changes don't look large. */
function Sparkline({ history }: { history: DrillHistory }) {
  const { drill, values, first, last } = history;
  const max = Math.max(...values) || 1;
  const x = (i: number) =>
    values.length === 1 ? WIDTH / 2 : PAD + (i * (WIDTH - 2 * PAD)) / (values.length - 1);
  const y = (value: number) => HEIGHT - PAD - (value / max) * (HEIGHT - 2 * PAD);
  const slot = (WIDTH - 2 * PAD) / Math.max(values.length - 1, 1);

  return (
    <svg
      className={styles.sparkline}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label={`Results over time, from ${formatValue(drill, first)} to ${formatValue(drill, last)}`}
    >
      <line className={styles.baseline} x1={PAD} x2={WIDTH - PAD} y1={y(0)} y2={y(0)} />
      <polyline className={styles.line} points={values.map((v, i) => `${x(i)},${y(v)}`).join(" ")} />
      <circle className={styles.dot} cx={x(values.length - 1)} cy={y(last)} r={4} />
      {values.map((v, i) => (
        <rect key={i} x={x(i) - slot / 2} y={0} width={slot} height={HEIGHT} fill="transparent">
          <title>{`Session ${i + 1}: ${formatValue(drill, v)}`}</title>
        </rect>
      ))}
    </svg>
  );
}

export default function ProgressList({ histories }: { histories: DrillHistory[] }) {
  return (
    <ul className={styles.progressList}>
      {histories.map((history) => {
        const { drill, target, sessions, first, last, best, trend } = history;
        const show = (value: number) => formatValue(drill, value);
        return (
          <li key={`${drill}/${target}`} className={styles.progressItem}>
            <div className={styles.progressText}>
              <span className={styles.drillName}>{drillName(drill, target)}</span>
              <span className={styles.caption}>
                {sessions} {sessions === 1 ? "session" : "sessions"}
                {drill === "scoring" && " · points per turn"}
              </span>
              <span className={styles.facts}>
                {trend ? (
                  <>
                    First 3 → latest 3:{" "}
                    <strong>
                      {show(trend.from)} → {show(trend.to)}
                    </strong>
                  </>
                ) : (
                  <>First {show(first)}</>
                )}
                {" · "}Last {show(last)} · Best {show(best)}
              </span>
            </div>
            <Sparkline history={history} />
          </li>
        );
      })}
    </ul>
  );
}
