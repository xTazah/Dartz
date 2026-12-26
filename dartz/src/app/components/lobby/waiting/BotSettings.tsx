"use client";

import React, { useState } from "react";
import { CpuChipIcon, InformationCircleIcon } from "@heroicons/react/24/solid";
import { BOT_DIFFICULTIES, hasBots } from "@/app/gameLogic/bots";
import { MAX_LOBBY_PLAYERS } from "@/app/utils/constants";
import { addBot } from "@/app/services/gameServer/botService";
import type { BotDifficulty, Lobby } from "@/app/utils/types";
import lobbyStyles from "@/app/styles/lobby.module.scss";
import styles from "@/app/styles/bots.module.scss";
import SegmentedControl from "./SegmentedControl";

/** Adds bots to a waiting lobby (owner only) and explains that bot matches are unranked (everyone). */
export default function BotSettings({ lobby, isOwner }: { lobby: Lobby; isOwner: boolean }) {
  const [difficulty, setDifficulty] = useState<BotDifficulty>("medium");
  const [busy, setBusy] = useState(false);

  const add = async () => {
    if (busy) return;
    setBusy(true);
    await addBot(lobby.id, difficulty); // the new player arrives via LobbyUpdated
    setBusy(false);
  };

  const full = lobby.players.length >= MAX_LOBBY_PLAYERS;
  const withBots = hasBots(lobby);
  if (!isOwner && !withBots) return null;

  const average = BOT_DIFFICULTIES.find((d) => d.value === difficulty)?.average;

  return (
    <div className={styles.bots}>
      {isOwner && (
        <>
          <div className={styles.controls}>
            <div className={styles.picker}>
              <SegmentedControl
                label="Bot difficulty"
                options={BOT_DIFFICULTIES}
                value={difficulty}
                onChange={setDifficulty}
              />
            </div>
            <button type="button" className={styles.addButton} onClick={add} aria-disabled={busy} disabled={full}>
              <CpuChipIcon aria-hidden="true" className="size-5" />
              Add bot
            </button>
          </div>
          <p className={lobbyStyles.hint} aria-live="polite">
            {full ? "The lobby is full." : `Scores ${average} points per turn on average.`}
          </p>
        </>
      )}
      {withBots && (
        <p className={styles.note}>
          <InformationCircleIcon aria-hidden="true" className="size-4 shrink-0" />
          Matches with bots don&apos;t count toward stats or match history.
        </p>
      )}
    </div>
  );
}
