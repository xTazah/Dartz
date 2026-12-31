"use client";

import React, { useContext, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowPathIcon, TrophyIcon, UserGroupIcon, XMarkIcon } from "@heroicons/react/24/solid";
import { useLobbySession } from "@/app/utils/lobbySessionStore";
import { GameStatus } from "@/app/utils/types";
import InviteDropZone from "../../DragDrop/inviteDropZone";
import { useGuardedNavigation } from "../../navigation/useGuardedNavigation";
import { UserContext } from "../../userProvider/userProvider";
import { describeLobby, describeRejoinable, LiveStatus, scoreLine } from "./liveStatus";
import { useLeaveLobby } from "./useLeaveLobby";
import styles from "./liveGame.module.scss";

const LINK_LABEL: Record<LiveStatus["state"], string> = {
  waiting: "Back to the lobby",
  running: "Back to the game",
  finished: "See the result",
  rejoin: "Rejoin your game",
};

const LEAVE_LABEL: Record<LiveStatus["state"], string> = {
  waiting: "Leave lobby",
  running: "Leave game",
  finished: "Close the finished game",
  rejoin: "Leave game",
};

const STATE_ICON = { waiting: UserGroupIcon, finished: TrophyIcon, rejoin: ArrowPathIcon };

/** The lobby to get back to, while the user is anywhere but on the lobby page. */
function useLive() {
  const meId = useContext(UserContext)?.user?.id;
  const elsewhere = usePathname() !== "/lobby";
  const { status, lobby, rejoinable } = useLobbySession();

  return useMemo(() => {
    if (!elsewhere) return null;
    if (status === "joined" && lobby) return { id: lobby.id, lobby, live: describeLobby(lobby, meId) };
    if ((status === "idle" || status === "closed") && rejoinable) {
      return { id: rejoinable.id, lobby: null, live: describeRejoinable(rejoinable) };
    }
    return null;
  }, [elsewhere, status, lobby, rejoinable, meId]);
}

interface LiveGameProps {
  /** bar: above the phone navigation. card: in the sidebar. mini: in the collapsed sidebar. */
  variant: "bar" | "card" | "mini";
}

/** Shows the lobby or game going on in the background; one tap leads back. */
export default function LiveGame({ variant }: LiveGameProps) {
  const current = useLive();
  const { linkProps, leaveModal } = useGuardedNavigation();
  const { requestLeave, confirmModal } = useLeaveLobby(current?.id, current?.live ?? null);

  // Phones: floating elements and the end of the page keep clear of the bar.
  const barRef = useRef<HTMLDivElement>(null);
  const shown = current !== null;
  useEffect(() => {
    const bar = barRef.current;
    if (variant !== "bar" || !bar) return;
    const root = document.documentElement.style;
    // Also reports the bar being hidden on wide screens, as 0.
    const observer = new ResizeObserver(() => root.setProperty("--live-bar-height", `${bar.offsetHeight}px`));
    observer.observe(bar);
    return () => {
      observer.disconnect();
      root.setProperty("--live-bar-height", "0px");
    };
  }, [variant, shown]);

  if (!current) return null;
  const { id, lobby, live } = current;
  const { state, headline, detail, scores, myTurn } = live;
  const Icon = state === "running" ? null : STATE_ICON[state];
  const label = [`${LINK_LABEL[state]}: ${headline}`, scoreLine(live), detail].filter(Boolean).join(", ");

  const content = (
    <section
      aria-label="Current game"
      className={`${styles.live} ${styles[variant]} ${myTurn ? styles.myTurn : ""} ${
        state === "rejoin" ? styles.rejoin : ""
      }`}
    >
      <Link
        {...linkProps(`/lobby?id=${encodeURIComponent(id)}`)}
        className={styles.main}
        aria-label={label}
        title={variant === "mini" ? `${headline} – ${LINK_LABEL[state].toLowerCase()}` : undefined}
      >
        {Icon ? <Icon className={styles.icon} aria-hidden="true" /> : <span className={styles.dot} aria-hidden="true" />}
        {variant === "mini" ? (
          <span className={styles.miniValue}>{scores[0]?.value ?? (lobby && state === "waiting" ? lobby.players.length : "")}</span>
        ) : (
          <>
            <span className={styles.text}>
              <span className={styles.headline}>{headline}</span>
              <span className={styles.detail}>{detail}</span>
            </span>
            {scores.length > 0 && (
              <span className={styles.scores}>
                {scores.map((score, i) => (
                  <span key={i} className={`${styles.score} ${score.throwing ? styles.throwing : ""}`}>
                    <span className={styles.scoreName}>{score.name}</span>
                    <span className={styles.scoreValue}>{score.value}</span>
                  </span>
                ))}
              </span>
            )}
            {(scores.length === 0 || variant === "card") && (
              <span className={styles.action}>
                {state === "rejoin" ? "Rejoin" : state === "finished" ? "Result" : myTurn ? "Throw" : "Open"}
              </span>
            )}
          </>
        )}
      </Link>
      {variant !== "mini" && (
        <button type="button" className={styles.leave} aria-label={LEAVE_LABEL[state]} title={LEAVE_LABEL[state]} onClick={requestLeave}>
          <XMarkIcon className="size-5" aria-hidden="true" />
        </button>
      )}
    </section>
  );

  return (
    <div ref={barRef} className={styles[`${variant}Wrapper`]}>
      {lobby && lobby.gameStatus !== GameStatus.Finished ? (
        <InviteDropZone lobby={lobby} id={`live-${variant}-invite`}>
          {content}
        </InviteDropZone>
      ) : (
        content
      )}
      {confirmModal}
      {leaveModal}
    </div>
  );
}
