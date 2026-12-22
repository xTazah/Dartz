"use client";

import React, { useEffect, useRef } from "react";
import LobbyHandler from "@/app/handlers/lobbyHandler";
import { getMatchFormat, toSetsAndLegs } from "@/app/gameLogic/matchFormat";
import type { MatchFormat, MatchFormatType } from "@/app/gameLogic/matchFormat";
import { getPreferences } from "@/app/utils/preferencesStore";
import type { Lobby } from "@/app/utils/types";
import styles from "@/app/styles/lobby.module.scss";
import SegmentedControl, { SegmentOption } from "./SegmentedControl";
import Stepper from "./Stepper";

const FORMAT_OPTIONS: readonly SegmentOption<MatchFormatType>[] = [
  { value: "single", label: "Single leg" },
  { value: "legs", label: "Legs" },
  { value: "sets", label: "Sets" },
];

const LEGS_MIN = 2;
const LEGS_MAX = 11;
const SETS_MIN = 1;
const SETS_MAX = 9;
const LEGS_PER_SET_MIN = 1;
const LEGS_PER_SET_MAX = 9;

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

interface MatchFormatSettingsProps {
  lobby: Lobby;
  isOwner: boolean;
}

/** Single leg / first-to-N legs / sets with steppers; every change is sent at once. */
export default function MatchFormatSettings({ lobby, isOwner }: MatchFormatSettingsProps) {
  const format = getMatchFormat(lobby);

  // Rapid taps would otherwise all start from the same (not yet updated) lobby value.
  const pending = useRef<MatchFormat | null>(null);
  useEffect(() => {
    pending.current = null;
  }, [lobby.sets, lobby.legs]);

  // Remembers the last values so toggling between formats doesn't lose them.
  const remembered = useRef({ legs: 0, sets: 0, legsPerSet: 0 });
  if (format.type === "legs") remembered.current.legs = format.legs;
  if (format.type === "sets") {
    remembered.current.sets = format.sets;
    remembered.current.legsPerSet = format.legs;
  }

  const send = async (next: MatchFormat) => {
    pending.current = next;
    const { sets, legs } = toSetsAndLegs(next);
    const ok = await LobbyHandler.changeSetsAndLegs(lobby.id, sets, legs);
    if (!ok) pending.current = null;
  };

  const base = (): MatchFormat => pending.current ?? format;

  const changeType = (type: MatchFormatType) => {
    const prefs = getPreferences();
    if (type === "single") return send({ type, sets: 0, legs: 1 });
    if (type === "legs") {
      const legs = remembered.current.legs || prefs.defaultLegs;
      return send({ type, sets: 0, legs: clamp(legs, LEGS_MIN, LEGS_MAX) });
    }
    return send({
      type,
      sets: clamp(remembered.current.sets || prefs.defaultSets, SETS_MIN, SETS_MAX),
      legs: clamp(remembered.current.legsPerSet || prefs.defaultLegs, LEGS_PER_SET_MIN, LEGS_PER_SET_MAX),
    });
  };

  return (
    <>
      <div className={styles.settingGroup}>
        <span className={styles.settingLabel}>Match format</span>
        <SegmentedControl
          label="Match format"
          options={FORMAT_OPTIONS}
          value={format.type}
          disabled={!isOwner}
          onChange={changeType}
        />
      </div>

      {format.type === "legs" && (
        <Stepper
          label="First to (legs)"
          value={format.legs}
          min={LEGS_MIN}
          max={LEGS_MAX}
          disabled={!isOwner}
          onChange={(legs) => send({ ...base(), type: "legs", sets: 0, legs })}
        />
      )}

      {format.type === "sets" && (
        <div className={styles.settingRow}>
          <Stepper
            label="First to (sets)"
            value={format.sets}
            min={SETS_MIN}
            max={SETS_MAX}
            disabled={!isOwner}
            onChange={(sets) => send({ ...base(), type: "sets", sets })}
          />
          <Stepper
            label="Legs per set"
            value={format.legs}
            min={LEGS_PER_SET_MIN}
            max={LEGS_PER_SET_MAX}
            disabled={!isOwner}
            onChange={(legs) => send({ ...base(), type: "sets", legs })}
          />
        </div>
      )}
    </>
  );
}
