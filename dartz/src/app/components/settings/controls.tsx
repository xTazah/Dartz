"use client";

import React, { useId, useRef } from "react";
import { MinusIcon, PlusIcon } from "@heroicons/react/24/solid";
import styles from "@/app/styles/settings.module.scss";

/* ---------- Scope tag: tells the user where a setting is stored ---------- */

export type SettingScope = "device" | "account";

export function ScopeTag({ scope }: { scope: SettingScope }) {
  return scope === "device" ? (
    <span className={`${styles.scopeTag} ${styles.scopeDevice}`}>
      This device · applies instantly
    </span>
  ) : (
    <span className={`${styles.scopeTag} ${styles.scopeAccount}`}>
      Account · needs Save
    </span>
  );
}

/* ---------- Row: label + hint + control ---------- */

interface SettingRowProps {
  label: string;
  hint?: React.ReactNode;
  scope?: SettingScope;
  /** Stack the control below the label instead of beside it. */
  stacked?: boolean;
  /** Receives the ids to wire up aria-labelledby / aria-describedby. */
  children: (ids: { labelId: string; hintId: string }) => React.ReactNode;
}

export function SettingRow({ label, hint, scope, stacked, children }: SettingRowProps) {
  const uid = useId();
  const labelId = `${uid}-label`;
  const hintId = `${uid}-hint`;
  return (
    <div className={`${styles.settingRow} ${stacked ? styles.stacked : ""}`}>
      <div className={styles.settingInfo}>
        <div className={styles.settingLabelLine}>
          <h4 className={styles.settingLabel} id={labelId}>
            {label}
          </h4>
          {scope && <ScopeTag scope={scope} />}
        </div>
        {hint && (
          <p className={styles.settingHint} id={hintId}>
            {hint}
          </p>
        )}
      </div>
      <div className={styles.settingControl}>{children({ labelId, hintId })}</div>
    </div>
  );
}

/* ---------- Switch ---------- */

interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  labelledBy: string;
  describedBy?: string;
  disabled?: boolean;
}

export function Switch({ checked, onChange, labelledBy, describedBy, disabled }: SwitchProps) {
  return (
    <span className={styles.switchWrap}>
      <span className={styles.switchState} aria-hidden="true">
        {checked ? "On" : "Off"}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        disabled={disabled}
        className={`${styles.toggleSwitch} ${checked ? styles.active : ""}`}
        onClick={() => onChange(!checked)}
      >
        <span className={styles.toggleKnob} />
      </button>
    </span>
  );
}

/* ---------- Segmented control (radio group) ---------- */

export interface SegmentOption<T extends string | number> {
  value: T;
  label: string;
}

interface SegmentedProps<T extends string | number> {
  value: T;
  options: SegmentOption<T>[];
  onChange: (value: T) => void;
  labelledBy: string;
  describedBy?: string;
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  labelledBy,
  describedBy,
}: SegmentedProps<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const move = (from: number, delta: number) => {
    const next = (from + delta + options.length) % options.length;
    onChange(options[next].value);
    refs.current[next]?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent, index: number) => {
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      move(index, 1);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      move(index, -1);
    }
  };

  return (
    <div
      role="radiogroup"
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      className={styles.segmented}
    >
      {options.map((opt, i) => {
        const selected = opt.value === value;
        return (
          <button
            key={String(opt.value)}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            className={`${styles.segment} ${selected ? styles.segmentActive : ""}`}
            onClick={() => onChange(opt.value)}
            onKeyDown={(e) => onKeyDown(e, i)}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- Stepper ---------- */

interface StepperProps {
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  label: string;
}

export function Stepper({ value, min, max, onChange, label }: StepperProps) {
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  return (
    <div className={styles.stepper} role="group" aria-label={label}>
      <button
        type="button"
        className={styles.stepperButton}
        aria-label={`Decrease ${label}`}
        disabled={value <= min}
        onClick={() => onChange(clamp(value - 1))}
      >
        <MinusIcon className="size-4" aria-hidden="true" />
      </button>
      <input
        type="number"
        inputMode="numeric"
        className={styles.stepperInput}
        aria-label={label}
        min={min}
        max={max}
        value={value}
        onChange={(e) => {
          const n = parseInt(e.target.value, 10);
          if (!Number.isNaN(n)) onChange(clamp(n));
        }}
      />
      <button
        type="button"
        className={styles.stepperButton}
        aria-label={`Increase ${label}`}
        disabled={value >= max}
        onClick={() => onChange(clamp(value + 1))}
      >
        <PlusIcon className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}
