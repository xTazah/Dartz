"use client";

import React from "react";
import { SignalSlashIcon, UserIcon, DevicePhoneMobileIcon, FlagIcon } from "@heroicons/react/24/solid";
import { Lobby, Player } from "@/app/utils/types";
import styles from "@/app/styles/game.module.scss";
import { getCheckoutPath } from "@/app/gameLogic/checkout";
import { formatTargetLabel, isSequenceMode, sequenceProgress } from "@/app/gameLogic/sequenceLogic";
import { isBot } from "@/app/gameLogic/bots";
import { controllerName, getMatchFormat } from "@/app/gameLogic/matchFormat";
import { currentLegNumber, getPlayerLiveStats } from "@/app/gameLogic/playerStats";
import SkipPlayerPopover from "../../modals/SkipPlayerModal";
import BotBadge from "../BotBadge";

interface ScoreboardProps {
  lobby: Lobby;
  meId: number | undefined;
  /** Live value for the active player while darts are being entered. */
  activePreview?: { value: string; state: "normal" | "bust" | "finish" };
  showCheckoutHints: boolean;
  skip: {
    /** Show the vote-to-skip popover on the disconnected active player. */
    enabled: boolean;
    hasVoted: boolean;
    votes: number;
    needed: number;
    onVote: () => void;
  };
}

export default function Scoreboard({ lobby, meId, activePreview, showCheckoutHints, skip }: ScoreboardProps) {
  const legNumber = currentLegNumber(lobby);
  const format = getMatchFormat(lobby);

  return (
    <ol className={styles.scoreboard} aria-label="Scoreboard">
      {lobby.players.map((player, index) => {
        const isActive = index === lobby.currentPlayerIndex;
        const card = (
          <PlayerCard
            lobby={lobby}
            player={player}
            isActive={isActive}
            isLegStarter={index === lobby.legStarterIndex}
            meId={meId}
            preview={isActive ? activePreview : undefined}
            showCheckoutHints={showCheckoutHints}
            showSets={format.type === "sets"}
            legNumber={legNumber}
          />
        );

        return (
          <li key={player.user?.id ?? index} className={styles.scoreboardItem}>
            {isActive && !player.connected && !isBot(player) && skip.enabled ? (
              <SkipPlayerPopover
                isOpen
                onVoteSkip={skip.onVote}
                playerName={player.user?.username ?? "Player"}
                hasVoted={skip.hasVoted}
                currentVotes={skip.votes}
                votesNeeded={skip.needed}
              >
                <div>{card}</div>
              </SkipPlayerPopover>
            ) : (
              card
            )}
          </li>
        );
      })}
    </ol>
  );
}

interface PlayerCardProps {
  lobby: Lobby;
  player: Player;
  isActive: boolean;
  isLegStarter: boolean;
  meId: number | undefined;
  preview?: { value: string; state: "normal" | "bust" | "finish" };
  showCheckoutHints: boolean;
  showSets: boolean;
  legNumber: number | null;
}

function PlayerCard({
  lobby,
  player,
  isActive,
  isLegStarter,
  meId,
  preview,
  showCheckoutHints,
  showSets,
  legNumber,
}: PlayerCardProps) {
  const key = lobby.gameMode.key;
  const sequence = isSequenceMode(key) ? key : null;
  const outMode = key === "checkout-training" ? "double" : lobby.outMode;
  const stats = getPlayerLiveStats(lobby, player, legNumber);
  const isMe = player.user?.id === meId;
  const controller = controllerName(lobby, player);
  const controlledByMe = player.controlledByUserId != null && player.controlledByUserId === meId;

  let value: string;
  let caption: string;
  if (sequence) {
    const { step, total } = sequenceProgress(sequence, player.score);
    const target = formatTargetLabel(sequence, player.score);
    value = preview?.value ?? target;
    // The step belongs to the saved target, not to one reached with the darts being entered.
    caption = value === target ? `Target ${step}/${total}` : "Target";
  } else {
    value = preview?.value ?? String(player.score);
    caption = "Remaining";
  }

  const checkout =
    !sequence && showCheckoutHints && !preview ? getCheckoutPath(player.score, 3, outMode) : "";

  return (
    <article
      className={`${styles.playerCard} ${isActive ? styles.playerCardActive : ""} ${!player.connected ? styles.playerCardOffline : ""}`}
      aria-current={isActive ? "true" : undefined}
      style={player.user?.dartColor ? ({ "--dart-color": player.user.dartColor } as React.CSSProperties) : undefined}
    >
      <header className={styles.playerCardHeader}>
        <span className={styles.playerCardName}>{player.user?.username ?? "Player"}</span>
        {isActive && <span className={`${styles.badge} ${styles.badgeActive}`}>Throwing</span>}
      </header>

      <div className={styles.badgeRow}>
        {isMe && (
          <span className={`${styles.badge} ${styles.badgeYou}`}>
            <UserIcon className="w-3 h-3" aria-hidden="true" /> You
          </span>
        )}
        {player.controlledByUserId != null && (
          <span className={`${styles.badge} ${styles.badgeLocal}`} title="Local player: darts are entered on another player's device">
            <DevicePhoneMobileIcon className="w-3 h-3" aria-hidden="true" />
            Local · {controlledByMe ? "your device" : `${controller ?? "host"}'s device`}
          </span>
        )}
        <BotBadge player={player} />
        {isLegStarter && (
          <span className={styles.badge} title="Threw first this leg">
            <FlagIcon className="w-3 h-3" aria-hidden="true" /> Started leg
          </span>
        )}
        {!player.connected && (
          <span className={`${styles.badge} ${styles.badgeOffline}`}>
            <SignalSlashIcon className="w-3 h-3" aria-hidden="true" /> Disconnected
          </span>
        )}
      </div>

      <div className={styles.playerScoreBlock}>
        <span className={styles.playerScoreCaption}>{caption}</span>
        <span
          className={`${styles.playerScore} ${preview?.state === "bust" ? styles.scoreBust : ""} ${
            preview?.state === "finish" ? styles.scoreFinish : ""
          }`}
        >
          {value}
        </span>
      </div>

      {checkout && (
        <p className={styles.cardCheckout}>
          <span className="sr-only">Checkout: </span>
          {checkout}
        </p>
      )}

      <dl className={styles.statGrid}>
        <div>
          <dt>Legs</dt>
          <dd>{player.legs}</dd>
        </div>
        {showSets && (
          <div>
            <dt>Sets</dt>
            <dd>{player.sets}</dd>
          </div>
        )}
        <div>
          <dt>{sequence ? "Hit %" : "Avg"}</dt>
          <dd>{sequence ? (stats.hitRate ?? "–") : (stats.average ?? "–")}</dd>
        </div>
        <div>
          <dt>Last</dt>
          <dd>{stats.lastTurn ?? "–"}</dd>
        </div>
        <div>
          <dt>Darts</dt>
          <dd>{stats.dartsThisLeg}</dd>
        </div>
      </dl>
    </article>
  );
}
