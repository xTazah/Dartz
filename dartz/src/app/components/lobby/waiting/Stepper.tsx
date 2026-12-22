"use client";

import React from "react";
import styles from "@/app/styles/lobby.module.scss";

interface StepperProps {
  /** Visible and accessible name, e.g. "Legs per set". */
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  disabled?: boolean;
}

export default function Stepper({ label, value, min, max, onChange, disabled }: StepperProps) {
  const id = React.useId();
  return (
    <div className={styles.settingGroup}>
      <span id={id} className={styles.settingLabel}>
        {label}
      </span>
      <div role="group" aria-labelledby={id} className={styles.stepper}>
        <button
          type="button"
          className={styles.stepperButton}
          aria-label={`Decrease ${label.toLowerCase()}`}
          disabled={disabled || value <= min}
          onClick={() => onChange(Math.max(min, value - 1))}
        >
          −
        </button>
        <output className={styles.stepperValue} aria-live="polite">
          {value}
        </output>
        <button
          type="button"
          className={styles.stepperButton}
          aria-label={`Increase ${label.toLowerCase()}`}
          disabled={disabled || value >= max}
          onClick={() => onChange(Math.min(max, value + 1))}
        >
          +
        </button>
      </div>
    </div>
  );
}
