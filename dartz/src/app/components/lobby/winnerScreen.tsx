"use client";

import React, { useContext, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { TrophyIcon, ArrowLeftIcon, ArrowPathIcon, SignalSlashIcon, UserIcon } from "@heroicons/react/24/solid";
import { Lobby, Player } from "@/app/utils/types";
import LobbyHandler from "@/app/handlers/lobbyHandler";
import { calculate100Plus, calculateAverage, calculateHighestScore } from "@/app/handlers/statisticsHandler";
import { hasBots } from "@/app/gameLogic/bots";
import { describeFormat, getMatchFormat } from "@/app/gameLogic/matchFormat";
import { isSequenceMode } from "@/app/gameLogic/sequenceLogic";
import { playSound, speak } from "@/app/utils/feedback";
import styles from "@/app/styles/game.module.scss";
import { UserContext } from "../userProvider/userProvider";
import BotBadge from "./BotBadge";

/**
 * The match winner: the server's winnerUserId, otherwise whoever reached the
 * target sets / legs. Never guessed from usernames or a zero score (sequence
 * modes keep a target, not a score, in player.score).
 */
export function findMatchWinner(lobby: Lobby): Player | undefined {
  if (lobby.winnerUserId != null) {
    const byId = lobby.players.find((p) => p.user?.id === lobby.winnerUserId);
    if (byId) return byId;
  }
  const format = getMatchFormat(lobby);
  if (format.type === "sets") return lobby.players.find((p) => p.sets >= format.sets);
  return lobby.players.find((p) => p.legs >= format.legs);
}

export default function WinnerScreen({ lobby }: { lobby: Lobby }) {
  const router = useRouter();
  const meId = useContext(UserContext)?.user?.id;
  const winner = useMemo(() => findMatchWinner(lobby), [lobby]);
  const winnerId = winner?.user?.id;
  const isMeWinner = winnerId != null && winnerId === meId;
  const isOwner = meId != null && meId === lobby.owner?.id;
  const sequence = isSequenceMode(lobby.gameMode.key);
  const showSets = getMatchFormat(lobby).type === "sets";

  const winnerName = winner?.user?.username;
  useEffect(() => {
    playSound("legWon");
    if (winnerName) speak(`Game shot, and the match, ${winnerName}`);
  }, [winnerName]);

  return (
    <div className={styles.winner}>
      <header className={styles.winnerHeader}>
        <div className={styles.trophy} aria-hidden="true">
          <TrophyIcon className="w-14 h-14" />
        </div>
        <h1 className={styles.winnerTitle}>Game over</h1>
        <p className={styles.winnerName}>
          {winner ? (isMeWinner ? "You win the match!" : `${winnerName} wins the match!`) : "Match finished"}
        </p>
        <p className={styles.winnerMeta}>
          {lobby.gameMode.name} · {describeFormat(lobby)}
        </p>
        {hasBots(lobby) && <p className={styles.winnerMeta}>Bot match: not counted toward stats</p>}
      </header>

      <ul className={styles.winnerGrid}>
        {lobby.players.map((player) => {
          const isWinner = player.user?.id === winnerId;
          const isMe = player.user?.id === meId;
          const throws = player.throws ?? [];
          return (
            <li
              key={player.user?.id}
              className={`${styles.winnerCard} ${isWinner ? styles.winnerCardWinner : ""}`}
            >
              <div className={styles.badgeRow}>
                {isWinner && (
                  <span className={`${styles.badge} ${styles.badgeWinner}`}>
                    <TrophyIcon className="w-3 h-3" aria-hidden="true" /> Winner
                  </span>
                )}
                {isMe && (
                  <span className={`${styles.badge} ${styles.badgeYou}`}>
                    <UserIcon className="w-3 h-3" aria-hidden="true" /> You
                  </span>
                )}
                <BotBadge player={player} />
                {!player.connected && (
                  <span className={`${styles.badge} ${styles.badgeOffline}`}>
                    <SignalSlashIcon className="w-3 h-3" aria-hidden="true" /> Disconnected
                  </span>
                )}
              </div>
              <h2 className={styles.winnerCardName}>{player.user?.username}</h2>
              <dl className={styles.statGrid}>
                {showSets && (
                  <div>
                    <dt>Sets</dt>
                    <dd>{player.sets}</dd>
                  </div>
                )}
                <div>
                  <dt>Legs</dt>
                  <dd>{player.legs}</dd>
                </div>
                <div>
                  <dt>Turns</dt>
                  <dd>{throws.length}</dd>
                </div>
                {!sequence && throws.length > 0 && (
                  <>
                    <div>
                      <dt>Average</dt>
                      <dd>{calculateAverage(throws)}</dd>
                    </div>
                    <div>
                      <dt>100+</dt>
                      <dd>{calculate100Plus(throws)}</dd>
                    </div>
                    <div>
                      <dt>Best turn</dt>
                      <dd>{calculateHighestScore(throws)}</dd>
                    </div>
                  </>
                )}
              </dl>
            </li>
          );
        })}
      </ul>

      <div className={styles.winnerActions}>
        <button type="button" className={styles.secondaryButton} onClick={() => router.push("/")}>
          <ArrowLeftIcon className="w-5 h-5" aria-hidden="true" />
          Leave
        </button>
        {isOwner ? (
          <button type="button" className={styles.primaryButton} onClick={() => LobbyHandler.startGame(lobby.id)}>
            <ArrowPathIcon className="w-5 h-5" aria-hidden="true" />
            Play again
          </button>
        ) : (
          <p className={styles.winnerMeta}>Waiting for the host to start a rematch…</p>
        )}
      </div>
    </div>
  );
}
