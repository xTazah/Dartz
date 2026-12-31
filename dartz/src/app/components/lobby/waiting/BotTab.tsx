"use client";

import React, { useState } from "react";
import { CpuChipIcon, PlusIcon } from "@heroicons/react/24/solid";
import { BOT_DIFFICULTIES } from "@/app/gameLogic/bots";
import { MAX_LOBBY_PLAYERS } from "@/app/utils/constants";
import { addBot } from "@/app/services/gameServer/botService";
import type { BotDifficulty, Lobby } from "@/app/utils/types";
import styles from "@/app/styles/lobby.module.scss";
import BotNote from "./BotNote";
import FullNote, { isFull } from "./FullNote";

/** Each tap on a difficulty adds one bot (owner only). */
export default function BotTab({ lobby }: { lobby: Lobby }) {
  const [pending, setPending] = useState(0);
  const full = isFull(lobby);

  const add = async (difficulty: BotDifficulty) => {
    if (lobby.players.length + pending >= MAX_LOBBY_PLAYERS) return;
    setPending((n) => n + 1);
    await addBot(lobby.id, difficulty); // the new player arrives via LobbyUpdated
    setPending((n) => n - 1);
  };

  return (
    <>
      <p className={styles.tabIntro}>Computer opponents. Each tap adds one.</p>
      {full && <FullNote>To make room, remove a bot or a local player.</FullNote>}
      <ul className={styles.botLevels}>
        {BOT_DIFFICULTIES.map(({ value, label, average }) => {
          const count = lobby.players.filter((p) => p.botDifficulty === value).length;
          return (
            <li key={value}>
              <button type="button" className={styles.botLevel} disabled={full} onClick={() => add(value)}>
                <CpuChipIcon aria-hidden="true" className="size-6 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className={styles.friendName}>
                    <span className="sr-only">Add bot: </span>
                    {label}
                  </span>
                  <span className={styles.hint}>{average[0].toUpperCase() + average.slice(1)} points per turn</span>
                </span>
                {count > 0 && <span className={styles.botCount}>{count} in lobby</span>}
                <PlusIcon aria-hidden="true" className="size-5 shrink-0" />
              </button>
            </li>
          );
        })}
      </ul>
      <BotNote />
    </>
  );
}
