/** Answer of GET training/tips. */
export interface CoachTips {
  dartsAnalysed: number;
  weaknesses: CoachTip[];
  strength: CoachTip | null;
  /** Only set while there is no tip at all. */
  progress: CoachProgress | null;
}

export type CoachTip =
  | {
      kind: "weakDouble" | "weakNumber" | "strongDouble";
      n: number;
      hits: number;
      attempts: number;
      /** Hit rate (0 to 1) at all other doubles or numbers. */
      othersRate: number;
    }
  | { kind: "drift"; side: "left" | "right"; fives: number; ones: number }
  | { kind: "bustScore"; score: number; busts: number; turns: number };

export interface CoachProgress {
  double: number;
  attempts: number;
  /** Attempts at all other doubles. */
  otherAttempts: number;
  needed: number;
}
