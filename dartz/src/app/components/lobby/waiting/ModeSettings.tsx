"use client";

import React from "react";
import LobbyHandler from "@/app/handlers/lobbyHandler";
import { MODE_FAMILIES, OUT_MODES, X01_STARTS, modeFamilyOf, x01Key } from "@/app/utils/constants";
import type { CheckoutDifficulty, Lobby, OutMode } from "@/app/utils/types";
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

const CHECKOUT_DIFFICULTIES: readonly SegmentOption<CheckoutDifficulty>[] = [
  { value: "easy", label: "Easy · 1 dart" },
  { value: "medium", label: "Medium · 2 darts" },
  { value: "hard", label: "Hard · 3 darts" },
];

const CHECKOUT_RESET_OPTIONS: readonly SegmentOption<string>[] = [
  { value: "reset", label: "Reset after 3 darts" },
  { value: "continue", label: "Keep score and continue" },
];

const CHECKOUT_SETUP_OPTIONS: readonly SegmentOption<string>[] = [
  { value: "same", label: "Same for everyone" },
  { value: "different", label: "Different per player" },
];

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

      {mode.key === "checkout-training" && (
        <>
          <div className={styles.settingGroup}>
            <span className={styles.settingLabel}>Difficulty</span>
            <SegmentedControl
              label="Checkout difficulty"
              options={CHECKOUT_DIFFICULTIES}
              value={lobby.checkoutDifficulty}
              disabled={!isOwner}
              onChange={(difficulty) => LobbyHandler.changeCheckoutDifficulty(lobby.id, difficulty)}
            />
            <p className={styles.hint}>Scores are random and finishable in up to the selected number of darts.</p>
          </div>
          <div className={styles.settingGroup}>
            <span className={styles.settingLabel}>After 3 darts without a finish</span>
            <SegmentedControl
              label="After three darts without a finish"
              options={CHECKOUT_RESET_OPTIONS}
              value={lobby.checkoutResetAfterThreeDarts ? "reset" : "continue"}
              disabled={!isOwner}
              onChange={(value) => LobbyHandler.changeCheckoutResetAfterThreeDarts(lobby.id, value === "reset")}
            />
          </div>
          <div className={styles.settingGroup}>
            <span className={styles.settingLabel}>Checkout setup</span>
            <SegmentedControl
              label="Checkout setup"
              options={CHECKOUT_SETUP_OPTIONS}
              value={lobby.checkoutSameSetupForAll ? "same" : "different"}
              disabled={!isOwner}
              onChange={(value) => LobbyHandler.changeCheckoutSameSetupForAll(lobby.id, value === "same")}
            />
            <p className={styles.hint}>Each new leg gets a fresh random setup.</p>
          </div>
        </>
      )}
    </>
  );
}
