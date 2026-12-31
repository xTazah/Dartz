import React from "react";

/** Radii of the scoring rings on a 100 wide board, as on a real one. */
const DOUBLE = 46;
const TREBLE = 29;
const RING_WIDTH = 4;

/** A ring of 20 segments, every other one drawn. */
const Ring = ({ r, offset = 0, width = RING_WIDTH }: { r: number; offset?: number; width?: number }) => {
  const segment = (2 * Math.PI * r) / 20;
  return (
    <circle
      r={r}
      fill="none"
      stroke="currentColor"
      strokeWidth={width}
      strokeDasharray={`${segment} ${segment}`}
      transform={`rotate(${-9 + offset * 18})`}
    />
  );
};

/** Decorative dartboard in the current text colour. */
export default function BoardArt({ className }: { className?: string }) {
  return (
    <svg viewBox="-50 -50 100 100" aria-hidden="true" className={className}>
      <g opacity={0.35}>
        <Ring r={37.5} width={12} offset={1} />
        <Ring r={17} width={20} offset={1} />
      </g>
      <Ring r={DOUBLE} />
      <Ring r={TREBLE} />
      <circle r={5.5} fill="none" stroke="currentColor" strokeWidth={2.5} />
      <circle r={2} fill="currentColor" />
    </svg>
  );
}
