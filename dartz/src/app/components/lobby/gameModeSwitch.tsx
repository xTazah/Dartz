"use client";

import React from "react";
import { MODE_FAMILIES, findGameMode, modeFamilyOf, x01Key } from "@/app/utils/constants";
import type { ModeFamily } from "@/app/utils/constants";
import type { GameMode, GameModeKey } from "@/app/utils/types";
import { getPreferences } from "@/app/utils/preferencesStore";
import SegmentedControl, { SegmentOption } from "./waiting/SegmentedControl";

interface GameModeSwitchProps {
  selectedGameMode: GameMode;
  /** Called with the server key to switch to (X01 uses the default start score). */
  onSelect: (key: GameModeKey) => void;
  isOwner: boolean;
}

const OPTIONS: readonly SegmentOption<ModeFamily["id"]>[] = MODE_FAMILIES.map((family) => ({
  value: family.id,
  label: family.name,
  Icon: family.Icon,
}));

/** Selects the mode family: X01, Around the Clock or Double Training. */
export default function GameModeSwitch({ selectedGameMode, onSelect, isOwner }: GameModeSwitchProps) {
  const family = modeFamilyOf(selectedGameMode);

  return (
    <SegmentedControl
      label="Game mode"
      options={OPTIONS}
      value={family}
      disabled={!isOwner}
      onChange={(next) => {
        if (next === family) return;
        const key = next === "x01" ? x01Key(getPreferences().defaultX01Start) : (next as GameModeKey);
        if (findGameMode(key)) onSelect(key);
      }}
    />
  );
}
