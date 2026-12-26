import { CoachProgress, CoachTip } from "./types";

export interface CoachText {
  title: string;
  detail?: string;
}

const percent = (rate: number) => `${Math.round(rate * 100)}%`;
const darts = (count: number) => (count === 1 ? "dart" : "darts");

/** "twice as often as", never more than the counts show. */
function timesAsOften(more: number, less: number): string {
  const ratio = Math.floor((more / less) * 10) / 10;
  return ratio === 2 ? "twice as often as" : `${ratio} times as often as`;
}

export function describeTip(tip: CoachTip): CoachText {
  switch (tip.kind) {
    case "weakDouble":
    case "weakNumber":
    case "strongDouble": {
      const hit = `${tip.hits} of ${tip.attempts} hit (${percent(tip.hits / tip.attempts)}).`;
      if (tip.kind === "strongDouble") return { title: `D${tip.n} is a strong double`, detail: hit };

      const double = tip.kind === "weakDouble";
      return {
        title: double ? `D${tip.n} is a weak spot` : `The ${tip.n} is a weak spot`,
        detail: `${hit} Your other ${double ? "doubles" : "numbers"}: ${percent(tip.othersRate)}.`,
      };
    }
    case "drift": {
      const [more, less] = tip.side === "left" ? [5, 1] : [1, 5];
      const moreCount = tip.side === "left" ? tip.fives : tip.ones;
      const lessCount = tip.side === "left" ? tip.ones : tip.fives;
      return {
        title: `You drift ${tip.side} on 20`,
        detail: lessCount
          ? `You hit the ${more} ${timesAsOften(moreCount, lessCount)} the ${less} (${moreCount} vs ${lessCount}).`
          : `You hit the ${more} ${moreCount} times and never the ${less}.`,
      };
    }
    case "bustScore":
      return { title: `You often bust on ${tip.score}`, detail: `${tip.busts} of ${tip.turns} turns.` };
  }
}

/** Shown while there is no tip; `null` progress means no dart at a double yet. */
export function describeProgress(progress: CoachProgress | null): CoachText {
  if (!progress) {
    return {
      title: "No tips yet",
      detail: "Enter what you throw at your board. Doubles are analysed from X01 matches with double out and from Double Training.",
    };
  }

  const { double, attempts, otherAttempts, needed } = progress;
  const missing = needed - attempts;
  const missingOthers = needed - otherAttempts;
  if (missing > 0) {
    return {
      title: `${missing} more ${darts(missing)} at D${double} until the coach can judge your doubles`,
      detail: missingOthers > 0 ? `It also needs ${needed} darts at other doubles to compare with (${otherAttempts} so far).` : undefined,
    };
  }
  if (missingOthers > 0) {
    return { title: `${missingOthers} more ${darts(missingOthers)} at other doubles until the coach can judge D${double}` };
  }
  return { title: "Nothing stands out yet", detail: "Keep playing, the coach looks again after every match." };
}
