"use client";

import React from "react";
import LobbyHandler from "@/app/handlers/lobbyHandler";
import { MODE_FAMILIES, OUT_MODES, X01_STARTS, modeFamilyOf, x01Key } from "@/app/utils/constants";
import type { Lobby, OutMode } from "@/app/utils/types";
import styles from "@/app/styles/lobby.module.scss";
import GameModeSwitch from "../gameModeSwitch";
import SegmentedControl, { SegmentOption } from "./SegmentedControl";

const START_OPTIONS: readonly SegmentOption<number>[] = X01_STARTS.map((n) => ({
  value: n,
  label: String(n),
}));

const OUT_OPTIONS: readonly SegmentOption<OutMode>[] = OUT_MODES.map((o) => ({
  value: o.key,
  label: o.label.replace(/ out$/i, ""),
}));

interface ModeSettingsProps {
  lobby: Lobby;
  isOwner: boolean;
}

/** Mode family selector plus, for X01, the starting score and out rule. */
export default function ModeSettings({ lobby, isOwner }: ModeSettingsProps) {
  const mode = lobby.gameMode;
  const family = MODE_FAMILIES.find((f) => f.id === modeFamilyOf(mode));
  const isX01 = mode.kind === "x01";
  const outDescription = OUT_MODES.find((o) => o.key === lobby.outMode)?.description;

  return (
    <>
      <div className={styles.settingGroup}>
        <span className={styles.settingLabel}>Game mode</span>
        <GameModeSwitch
          selectedGameMode={mode}
          isOwner={isOwner}
          onSelect={(key) => LobbyHandler.changeGameMode(lobby.id, key)}
        />
        {family && <p className={styles.hint}>{family.description}</p>}
      </div>

      {isX01 && (
        <>
          <div className={styles.settingGroup}>
            <span className={styles.settingLabel}>Starting score</span>
            <SegmentedControl
              label="Starting score"
              options={START_OPTIONS}
              value={mode.startScore ?? 501}
              disabled={!isOwner}
              onChange={(n) => LobbyHandler.changeGameMode(lobby.id, x01Key(n))}
            />
          </div>
          <div className={styles.settingGroup}>
            <span className={styles.settingLabel}>Finish</span>
            <SegmentedControl
              label="Out mode"
              options={OUT_OPTIONS}
              value={lobby.outMode}
              disabled={!isOwner}
              onChange={(outMode) => LobbyHandler.changeOutMode(lobby.id, outMode)}
            />
            {outDescription && <p className={styles.hint}>{outDescription}</p>}
          </div>
        </>
      )}
    </>
  );
}
