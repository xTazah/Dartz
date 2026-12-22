"use client";

import React, { useRef } from "react";
import { CheckIcon } from "@heroicons/react/24/solid";
import styles from "@/app/styles/lobby.module.scss";
import { cn } from "@/lib/utils";

export interface SegmentOption<T extends string | number> {
  value: T;
  label: string;
  Icon?: React.ComponentType<React.SVGProps<SVGSVGElement>>;
}

interface SegmentedControlProps<T extends string | number> {
  /** Accessible name of the whole group. */
  label: string;
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
}

/**
 * Radiogroup built from buttons. The selected option is marked by fill and a
 * check mark (not by colour alone); arrow keys move the selection.
 */
export default function SegmentedControl<T extends string | number>({
  label,
  options,
  value,
  onChange,
  disabled,
}: SegmentedControlProps<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const selectedIndex = options.findIndex((o) => o.value === value);

  const onKeyDown = (event: React.KeyboardEvent, index: number) => {
    if (disabled) return;
    let next = index;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (index + 1) % options.length;
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (index - 1 + options.length) % options.length;
    else return;
    event.preventDefault();
    refs.current[next]?.focus();
    onChange(options[next].value);
  };

  return (
    <div role="radiogroup" aria-label={label} aria-disabled={disabled || undefined} className={styles.segmented}>
      {options.map((option, index) => {
        const selected = index === selectedIndex;
        return (
          <button
            key={String(option.value)}
            ref={(el) => {
              refs.current[index] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected || (selectedIndex < 0 && index === 0) ? 0 : -1}
            disabled={disabled}
            className={cn(styles.segment, selected && styles.selected)}
            onClick={() => !selected && onChange(option.value)}
            onKeyDown={(e) => onKeyDown(e, index)}
          >
            {option.Icon && <option.Icon aria-hidden="true" className={styles.segmentIcon} />}
            <span className={styles.segmentLabel}>{option.label}</span>
            {selected && <CheckIcon aria-hidden="true" className={styles.segmentCheck} />}
          </button>
        );
      })}
    </div>
  );
}
