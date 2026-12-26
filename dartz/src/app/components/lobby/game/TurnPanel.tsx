"use client";

import React from "react";
import { ArrowUturnLeftIcon } from "@heroicons/react/24/solid";
import styles from "@/app/styles/game.module.scss";
import DartSlot from "./DartSlot";
import { MAX_DARTS } from "./turn";

export type PreviewState = "normal" | "bust" | "finish";

export interface TurnPreview {
  /** Big number/label: remaining score, "BUST", target "D7", "Done". */
  value: string;
  /** Caption above the value ("Remaining", "Target"). */
  caption: string;
  /** Small line under the value ("-60", "+2 hits"). */
  delta?: string;
  state: PreviewState;
}

interface TurnPanelProps {
  title: React.ReactNode;
  preview: TurnPreview;
  darts: { score: number; multiplier: number }[];
  /** Darts from this index on do not count (after checkout/bust). */
  countedDarts: number;
  /** Empty while there is none, so that the line keeps its place; undefined for no line at all. */
  checkoutHint?: string;
  onRemoveDart?: (index: number) => void;
  onClear?: () => void;
  /** Absent for spectators. */
  confirm?: {
    label: string;
    disabled: boolean;
    armed: boolean;
    onPress: () => void;
    busy: boolean;
  };
  children?: React.ReactNode;
}

export default function TurnPanel({
  title,
  preview,
  darts,
  countedDarts,
  checkoutHint,
  onRemoveDart,
  onClear,
  confirm,
  children,
}: TurnPanelProps) {
  const editable = !!onRemoveDart;

  return (
    <section className={styles.turnPanel} aria-label="Current turn">
      <div className={styles.turnHeader}>
        <h3 className={styles.turnTitle}>{title}</h3>
        {editable && darts.length > 0 && onClear && (
          <button type="button" className={styles.textButton} onClick={onClear} disabled={confirm?.busy}>
            <ArrowUturnLeftIcon className="w-4 h-4" aria-hidden="true" />
            Clear
          </button>
        )}
      </div>

      <div className={`${styles.preview} ${styles[`preview_${preview.state}`]}`} aria-live="polite">
        <span className={styles.previewCaption}>{preview.caption}</span>
        <span className={styles.previewValue}>{preview.value}</span>
        <span className={styles.previewDelta}>{preview.delta ?? "\u00a0"}</span>
      </div>

      {checkoutHint !== undefined && (
        <p className={styles.checkoutHint}>
          {checkoutHint ? (
            <>
              <span className={styles.checkoutHintLabel}>Checkout</span> {checkoutHint}
            </>
          ) : (
            "\u00a0"
          )}
        </p>
      )}

      <div className={styles.dartSlots}>
        {Array.from({ length: MAX_DARTS }, (_, i) => (
          <DartSlot
            key={i}
            index={i}
            dart={darts[i]}
            isNext={editable && i === darts.length}
            ignored={i < darts.length && i >= countedDarts}
            onRemove={onRemoveDart}
            disabled={confirm?.busy}
          />
        ))}
      </div>

      {children}

      {confirm && (
        <button
          type="button"
          className={`${styles.confirmButton} ${confirm.armed ? styles.confirmArmed : ""} ${
            preview.state === "finish" ? styles.confirmFinish : preview.state === "bust" ? styles.confirmBust : ""
          }`}
          onClick={confirm.onPress}
          disabled={confirm.disabled || confirm.busy}
        >
          {confirm.busy ? "Submitting…" : confirm.label}
        </button>
      )}
    </section>
  );
}
