"use client";

import React, { useId, useMemo, useRef, useState } from "react";
import { segmentsQuery, SegmentMode, SegmentPeriod } from "@/app/services/backend/queries";
import { useQuery } from "@/app/services/backend/useQuery";
import { BOARD_NUMBERS, BOARD_SHAPES, BoardShape } from "@/app/utils/boardGeometry";
import {
  BoardPosition,
  describeSegment,
  formatShare,
  heatLevel,
  HeatmapSummary,
  moveOnBoard,
  positionKey,
  segmentLabel,
  summarizeSegments,
} from "@/app/utils/heatmap";
import { SegmentCount } from "@/app/utils/types";
import { Segmented } from "../settings/controls";
import statisticsStyles from "@/app/styles/statistics.module.scss";
import styles from "@/app/styles/heatmap.module.scss";

const PERIODS: { value: SegmentPeriod; label: string }[] = [
  { value: "all", label: "All time" },
  { value: "90", label: "Last 90 days" },
  { value: "30", label: "Last 30 days" },
];

const MODES: { value: SegmentMode; label: string }[] = [
  { value: "all", label: "All" },
  { value: "x01", label: "X01" },
  { value: "around-the-clock", label: "Around the Clock" },
  { value: "double-training", label: "Double Training" },
];

const VIEW = 122;
const percentOfView = (n: number) => `${((n + VIEW) / (2 * VIEW)) * 100}%`;

export default function BoardHeatmapView({ playerId }: { playerId: number }) {
  const [period, setPeriod] = useState<SegmentPeriod>("all");
  const [mode, setMode] = useState<SegmentMode>("all");
  const { data, loading, error } = useQuery(segmentsQuery(playerId, period, mode));

  // The previous selection stays on screen while the new one loads.
  const [previous, setPrevious] = useState<SegmentCount[]>();
  if (data && data !== previous) setPrevious(data);
  const rows = error ? undefined : data ?? previous;
  const summary = useMemo(() => (rows ? summarizeSegments(rows) : undefined), [rows]);

  const id = useId();

  return (
    <div className={styles.heatmap}>
      <div className={styles.filters}>
        <span id={`${id}period`} className="sr-only">Period</span>
        <Segmented<SegmentPeriod> value={period} options={PERIODS} onChange={setPeriod} labelledBy={`${id}period`} />
        <span id={`${id}mode`} className="sr-only">Game mode</span>
        <Segmented<SegmentMode> value={mode} options={MODES} onChange={setMode} labelledBy={`${id}mode`} />
      </div>

      {error ? (
        <p className={styles.message} role="alert">Couldn&apos;t load your darts. Please try again later.</p>
      ) : !summary ? (
        <div className={statisticsStyles.skeleton} style={{ height: 260 }} />
      ) : (
        <div className={`${styles.content} ${loading ? styles.updating : ""}`} aria-busy={loading}>
          <Board summary={summary} />
          {summary.total === 0 ? (
            <p className={styles.message} role="status">
              {period === "all" && mode === "all"
                ? "No darts yet. Play a match to see where they land."
                : "No darts for this selection."}
            </p>
          ) : (
            <Details summary={summary} />
          )}
        </div>
      )}
    </div>
  );
}

const heatFill = (level: number) =>
  level > 0 ? `color-mix(in oklab, var(--heat-high) ${(level * 100).toFixed(1)}%, var(--heat-low))` : "var(--heat-empty)";

function Board({ summary }: { summary: HeatmapSummary }) {
  const [activeKey, setActiveKey] = useState<string | null>(null);
  // The one segment reachable with Tab; arrow keys move it.
  const [position, setPosition] = useState<BoardPosition>({ ring: "triple", index: 0 });
  const elements = useRef(new Map<string, SVGGElement>());
  const tabKey = positionKey(position);

  const active = activeKey === null ? undefined : BOARD_SHAPES.get(activeKey);
  const describe = (shape: BoardShape) =>
    describeSegment(segmentLabel(shape.score, shape.multiplier), summary.counts.get(shape.key) ?? 0, summary.total);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") return setActiveKey(null);
    const next = moveOnBoard(position, event.key);
    if (!next) return;
    event.preventDefault();
    setPosition(next);
    elements.current.get(positionKey(next))?.focus();
  };

  const select = (shape: BoardShape) => {
    setActiveKey(shape.key);
    setPosition((current) => {
      if (shape.score === 25) return { ...current, ring: shape.multiplier === 2 ? "dbull" : "bull" };
      return {
        ring: shape.multiplier === 3 ? "triple" : shape.multiplier === 2 ? "double" : "single",
        index: BOARD_NUMBERS.findIndex((n) => n.number === shape.score),
      };
    });
  };

  return (
    <div className={styles.boardWrapper}>
      <svg
        className={styles.board}
        viewBox={`${-VIEW} ${-VIEW} ${2 * VIEW} ${2 * VIEW}`}
        role="group"
        aria-label="Dartboard heatmap. Use the arrow keys to move between segments."
        onKeyDown={onKeyDown}
        onClick={() => setActiveKey(null)}
        onPointerLeave={(e) => e.pointerType === "mouse" && setActiveKey(null)}
      >
        {Array.from(BOARD_SHAPES.values(), (shape) => (
          <g
            key={shape.key}
            ref={(el) => {
              if (el) elements.current.set(shape.key, el);
              else elements.current.delete(shape.key);
            }}
            className={styles.segment}
            data-segment={shape.key}
            style={{ fill: heatFill(heatLevel(summary.counts.get(shape.key) ?? 0, summary.max)) }}
            role="img"
            aria-label={describe(shape)}
            tabIndex={shape.key === tabKey ? 0 : -1}
            onPointerEnter={(e) => e.pointerType === "mouse" && select(shape)}
            onFocus={() => select(shape)}
            onBlur={() => setActiveKey(null)}
            onClick={(e) => {
              e.stopPropagation();
              select(shape);
            }}
          >
            {shape.paths.map((d) => <path key={d} d={d} fillRule="evenodd" />)}
          </g>
        ))}
        <g className={styles.numbers} aria-hidden="true">
          {BOARD_NUMBERS.map(({ number, x, y }) => (
            <text key={number} x={x} y={y} textAnchor="middle" dominantBaseline="central">{number}</text>
          ))}
        </g>
        {active && (
          <g className={styles.highlight} aria-hidden="true">
            {active.paths.map((d) => <path key={d} d={d} />)}
          </g>
        )}
      </svg>
      {active && (
        <div
          className={styles.tooltip}
          aria-hidden="true"
          style={{
            left: percentOfView(active.anchor.x),
            top: percentOfView(active.anchor.y),
            // Slides from left- to right-aligned across the board, so it never sticks out.
            transform: `translate(-${percentOfView(active.anchor.x)}, calc(-100% - 10px))`,
          }}
        >
          {describe(active)}
        </div>
      )}
    </div>
  );
}

function Details({ summary }: { summary: HeatmapSummary }) {
  const top = summary.ranked.slice(0, 5);
  return (
    <div className={styles.details}>
      <dl className={styles.totals}>
        <div>
          <dt>Darts</dt>
          <dd>{summary.total}</dd>
        </div>
        <div>
          <dt>Missed</dt>
          <dd>{formatShare(summary.misses, summary.total)}</dd>
        </div>
      </dl>

      {top.length > 0 && (
        <>
          <h3 className={styles.heading}>Most hit</h3>
          <ol className={styles.top}>
            {top.map((s) => (
              <li key={s.key}>
                <span className={styles.topLabel}>{s.label}</span>
                <span className={styles.track} aria-hidden="true">
                  <span className={styles.bar} style={{ width: `${(s.count / summary.max) * 100}%` }} />
                </span>
                <span className={styles.topValue}>
                  {s.count} <span>{formatShare(s.count, summary.total)}</span>
                </span>
              </li>
            ))}
          </ol>
        </>
      )}

      <div className={styles.legend} aria-hidden="true">
        <span className={styles.emptySwatch} /> None
        <span className={styles.legendGap}>Few</span>
        <span className={styles.scale} />
        Many
      </div>

      {/* The board as text. In a wrapper, because a table ignores the height of sr-only. */}
      <div className="sr-only">
        <table>
          <caption>Darts per segment, most hit first</caption>
          <thead>
            <tr><th>Segment</th><th>Darts</th><th>Share</th></tr>
          </thead>
          <tbody>
            {summary.ranked.map((s) => (
              <tr key={s.key}>
                <th scope="row">{s.label}</th>
                <td>{s.count}</td>
                <td>{formatShare(s.count, summary.total)}</td>
              </tr>
            ))}
            <tr>
              <th scope="row">Missed</th>
              <td>{summary.misses}</td>
              <td>{formatShare(summary.misses, summary.total)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
