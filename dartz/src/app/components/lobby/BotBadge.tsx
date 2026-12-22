import React from "react";
import { CpuChipIcon } from "@heroicons/react/24/solid";
import { botLabel, isBot } from "@/app/gameLogic/bots";
import type { Player } from "@/app/utils/types";
import styles from "@/app/styles/bots.module.scss";

/** "Bot · Hard"; renders nothing for humans. */
export default function BotBadge({ player }: { player: Player }) {
  if (!isBot(player)) return null;
  return (
    <span className={styles.botBadge}>
      <CpuChipIcon aria-hidden="true" className="size-3" />
      {botLabel(player)}
    </span>
  );
}
