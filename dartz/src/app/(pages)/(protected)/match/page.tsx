"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { matchDetailQuery } from "@/app/services/backend/queries";
import { useQuery } from "@/app/services/backend/useQuery";
import {
  MatchDetailLeg,
  MatchDetailTurn,
  MatchDetailDart,
} from "@/app/utils/types";
import { countOf } from "@/app/utils/plural";
import styles from "@/app/styles/matchDetail.module.scss";
import {
  ArrowLeftIcon,
  ChevronDownIcon,
  ExclamationTriangleIcon,
  TrophyIcon,
} from "@heroicons/react/24/solid";

const GAME_MODE_LABELS: Record<string, string> = {
  "501": "501",
  "around-the-clock": "Around the Clock",
  "double-training": "Double Training",
  "checkout-training": "Checkout Training",
};

// Sequence modes track target progression instead of a points countdown
const SEQUENCE_MODES = new Set(["around-the-clock", "double-training"]);

function formatSequenceScore(gameModeKey: string, value: number): string {
  if (value === 0) return "✓"; // sequence completed (leg won)
  if (value === 25) return "Bull";
  return gameModeKey === "double-training" ? `D${value}` : `${value}`;
}

function formatDart(dart: MatchDetailDart): { label: string; style: string } {
  if (dart.baseScore === 0)
    return { label: "MISS", style: styles.dartChipMiss };
  const prefix =
    dart.multiplier === 3 ? "T" : dart.multiplier === 2 ? "D" : "";
  const chipStyle =
    dart.multiplier === 3
      ? styles.dartChipTriple
      : dart.multiplier === 2
      ? styles.dartChipDouble
      : "";
  return { label: `${prefix}${dart.baseScore}`, style: chipStyle };
}

export default function MatchDetailPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const matchId = searchParams.get("id");

  const { data: match, loading: matchLoading } = useQuery(
    matchId ? matchDetailQuery(parseInt(matchId)) : null
  );
  const loading = !!matchId && matchLoading;

  // null = untouched: only the first leg is open
  const [toggledLegs, setToggledLegs] = useState<Set<number> | null>(null);
  useEffect(() => setToggledLegs(null), [matchId]);
  const expandedLegs =
    toggledLegs ?? new Set(match?.matchLegs?.slice(0, 1).map((leg) => leg.legNumber));

  const toggleLeg = (legNumber: number) => {
    const next = new Set(expandedLegs);
    if (!next.delete(legNumber)) next.add(legNumber);
    setToggledLegs(next);
  };

  if (loading) {
    return (
      <div className={styles.matchDetailContainer}>
        <div className={styles.matchHeader}>
          <div className={styles.matchHeaderTop}>
            <button type="button" className={styles.backButton} onClick={() => router.back()} aria-label="Back">
              <ArrowLeftIcon className="w-4 h-4" aria-hidden="true" />
            </button>
            <h1 className={styles.matchTitle}>Loading match...</h1>
          </div>
        </div>
        {[1, 2, 3].map((i) => (
          <div key={i} className={styles.skeleton} />
        ))}
      </div>
    );
  }

  if (!match) {
    return (
      <div className={styles.matchDetailContainer}>
        <div className={styles.matchHeader}>
          <div className={styles.matchHeaderTop}>
            <button type="button" className={styles.backButton} onClick={() => router.back()} aria-label="Back">
              <ArrowLeftIcon className="w-4 h-4" aria-hidden="true" />
            </button>
            <h1 className={styles.matchTitle}>Match not found</h1>
          </div>
        </div>
        <div className={styles.errorState}>
          <ExclamationTriangleIcon className="w-12 h-12 opacity-30" aria-hidden="true" />
          <p>This match could not be loaded.</p>
          <Link href="/statistics" className={styles.errorLink}>
            Go to your matches
          </Link>
        </div>
      </div>
    );
  }

  const date = new Date(match.finishedAt);
  const formattedDate = date.toLocaleDateString("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const modeLabel =
    GAME_MODE_LABELS[match.gameModeKey] ?? match.gameModeKey;
  const isSequenceMode = SEQUENCE_MODES.has(match.gameModeKey);

  return (
    <div className={styles.matchDetailContainer}>
      {/* Header */}
      <div className={styles.matchHeader}>
        <div className={styles.matchHeaderTop}>
          <button type="button" className={styles.backButton} onClick={() => router.back()} aria-label="Back">
            <ArrowLeftIcon className="w-4 h-4" aria-hidden="true" />
          </button>
          <h1 className={styles.matchTitle}>Match Detail</h1>
        </div>
        <p className={styles.matchSubtitle}>
          <span className={styles.modeBadge}>{modeLabel}</span>
          {formattedDate}
          {" · "}
          {match.sets > 1
            ? `First to ${match.sets} sets`
            : match.legs > 1
            ? `First to ${match.legs} legs`
            : "Single leg"}
        </p>
      </div>

      {/* Player Summary */}
      <div className={styles.playerSummary}>
        {match.players.map((player) => {
          const isWinner = player.playerId === match.winnerPlayerId;
          return (
            <div
              key={player.playerId}
              className={`${styles.playerCard} ${
                isWinner ? styles.playerCardWinner : ""
              }`}
            >
              <div
                className={`${styles.playerInitial} ${
                  isWinner ? styles.playerInitialWinner : ""
                }`}
              >
                {player.initial}
              </div>
              <div className={styles.playerInfo}>
                <div className={styles.playerName} title={player.username}>{player.username}</div>
                <div className={styles.playerScore}>
                  {match.sets > 1
                    ? `${countOf(player.finalSets, "set")}, ${countOf(player.finalLegs, "leg")}`
                    : countOf(player.finalLegs, "leg")}
                </div>
              </div>
              {isWinner && (
                <TrophyIcon className={`w-5 h-5 ${styles.winnerBadge}`} />
              )}
            </div>
          );
        })}
      </div>

      {/* Legs */}
      <div className={styles.legsSection}>
        {match.matchLegs.map((leg: MatchDetailLeg) => {
          const isExpanded = expandedLegs.has(leg.legNumber);
          const legWinnerPlayer = match.players.find(
            (p) => p.playerId === leg.winnerPlayerId
          );

          return (
            <div key={leg.legNumber} className={styles.legCard}>
              <button
                type="button"
                className={styles.legHeader}
                aria-expanded={isExpanded}
                onClick={() => toggleLeg(leg.legNumber)}
              >
                <div className={styles.legTitle}>
                  Leg {leg.legNumber}
                  {legWinnerPlayer && (
                    <span className={styles.legWinner}>
                      Won by {legWinnerPlayer.username}
                    </span>
                  )}
                </div>
                <ChevronDownIcon
                  className={`${styles.chevron} ${
                    isExpanded ? styles.chevronOpen : ""
                  }`}
                />
              </button>

              {isExpanded && (
                <div className={styles.turnsTable}>
                  {/* Header row */}
                  <div className={`${styles.turnRow} ${styles.turnRowHeader}`}>
                    <div></div>
                    <div>Player</div>
                    <div style={{ textAlign: "center" }}>
                      {isSequenceMode ? "Hits" : "Pts"}
                    </div>
                    <div style={{ textAlign: "center" }}>
                      {isSequenceMode ? "Target" : "Score"}
                    </div>
                    <div>Darts</div>
                  </div>

                  {/* Turn rows */}
                  {leg.turns.map((turn: MatchDetailTurn, idx: number) => (
                    <div
                      key={idx}
                      className={`${styles.turnRow} ${
                        turn.isBust ? styles.turnRowBust : ""
                      }`}
                    >
                      <div className={styles.turnInitial}>
                        {match.players.find(
                          (p) => p.playerId === turn.playerId
                        )?.initial ?? "?"}
                      </div>
                      <div className={styles.turnPlayer} title={turn.username}>{turn.username}</div>
                      <div className={styles.turnPoints}>
                        {turn.totalPoints}
                        {turn.isBust && (
                          <span className={styles.bustTag}>BUST</span>
                        )}
                      </div>
                      <div className={styles.turnScore}>
                        {isSequenceMode
                          ? `${formatSequenceScore(match.gameModeKey, turn.scoreBefore)} → ${formatSequenceScore(match.gameModeKey, turn.scoreAfter)}`
                          : `${turn.scoreBefore} → ${turn.scoreAfter}`}
                      </div>
                      <div className={styles.turnDarts}>
                        {turn.darts.map((dart, di) => {
                          const { label, style } = formatDart(dart);
                          return (
                            <span
                              key={di}
                              className={`${styles.dartChip} ${style}`}
                            >
                              {label}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
