"use client";

import React from "react";
import Link from "next/link";
import { LightbulbIcon, ThumbsUpIcon, TriangleAlertIcon, GraduationCapIcon } from "lucide-react";
import { coachQuery } from "@/app/services/backend/coachQueries";
import { useQuery } from "@/app/services/backend/useQuery";
import statistics from "@/app/styles/statistics.module.scss";
import styles from "@/app/styles/coach.module.scss";
import { CoachText, describeProgress, describeTip } from "./coachText";
import { CoachTips } from "./types";

const KINDS = {
  weakness: { Icon: TriangleAlertIcon, label: "Weakness" },
  strength: { Icon: ThumbsUpIcon, label: "Strength" },
  neutral: { Icon: LightbulbIcon, label: "Info" },
};

function Tip({ kind, text }: { kind: keyof typeof KINDS; text: CoachText }) {
  const { Icon, label } = KINDS[kind];
  return (
    <li className={styles.tip}>
      <Icon className={`${styles.icon} ${styles[kind]}`} aria-hidden />
      <div>
        <span className="sr-only">{label}: </span>
        <span className={styles.title}>{text.title}</span>
        {text.detail && <span className={styles.detail}>{text.detail}</span>}
      </div>
    </li>
  );
}

function Tips({ tips }: { tips: CoachTips }) {
  const { weaknesses, strength, progress, dartsAnalysed } = tips;
  const hasTips = weaknesses.length > 0 || strength !== null;
  return (
    <>
      <ul className={styles.list}>
        {weaknesses.map((tip, i) => <Tip key={i} kind="weakness" text={describeTip(tip)} />)}
        {strength && <Tip kind="strength" text={describeTip(strength)} />}
        {!hasTips && <Tip kind="neutral" text={describeProgress(progress)} />}
      </ul>
      {hasTips && (
        <p className={styles.note}>
          {weaknesses.length === 0 && "Nothing stands out as a weakness. "}
          From {dartsAnalysed} darts you threw in the last 12 months.
        </p>
      )}
      <Link href="/training" prefetch className={weaknesses.length > 0 ? styles.practise : styles.practiseQuiet}>
        {weaknesses.length > 0 ? "Practise" : "Practise with drills"}
      </Link>
    </>
  );
}

/** The signed-in player's own tips; hidden when they can't be loaded. */
export default function CoachCard({ userId }: { userId: number | undefined }) {
  const { data: tips, loading, error } = useQuery(userId ? coachQuery(userId) : null);
  if (error !== undefined) return null;

  return (
    <section className={statistics.fullWidthCard} aria-busy={loading}>
      <h2 className={statistics.cardLabel}>
        <GraduationCapIcon className="w-4 h-4" aria-hidden /> Your coach
      </h2>
      {tips ? <Tips tips={tips} /> : <div className={styles.loading} />}
    </section>
  );
}
