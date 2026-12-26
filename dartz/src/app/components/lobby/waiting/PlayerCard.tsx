"use client";

import React from "react";
import { StarIcon, UserIcon, XMarkIcon } from "@heroicons/react/24/solid";
import { controllerName, isLocalPlayer } from "@/app/gameLogic/matchFormat";
import { isBot } from "@/app/gameLogic/bots";
import type { Lobby, Player } from "@/app/utils/types";
import styles from "@/app/styles/lobby.module.scss";
import { cn } from "@/lib/utils";
import BotBadge from "../BotBadge";

interface PlayerCardProps {
  lobby: Lobby;
  player: Player;
  currentUserId: number | undefined;
  /** Whether the player is connected; local players follow their controller. */
  connected: boolean;
  onRemove: (player: Player) => void;
  /** Extra attributes for the card element (used for reordering). */
  itemProps?: React.ComponentPropsWithRef<"li">;
  children?: React.ReactNode;
}

/** The dart colour as background, with a dark initial on light colours. */
function avatarColors(dartColor: string): React.CSSProperties {
  const color = dartColor.slice(0, 7); // it can come with alpha digits
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  const light = 0.299 * r + 0.587 * g + 0.114 * b > 186;
  return {
    background: `linear-gradient(135deg, ${color}, ${color}dd)`,
    ...(light && { color: "#1a1a1a", textShadow: "none" }),
  };
}

export default function PlayerCard({ lobby, player, currentUserId, connected, onRemove, itemProps, children }: PlayerCardProps) {
  const name = player.user?.username || "Unknown";
  const isCurrentUser = !isLocalPlayer(player) && player.user?.id === currentUserId;
  const isOwnerCard = !isLocalPlayer(player) && player.user?.id === lobby.owner?.id;
  const isLocal = isLocalPlayer(player);

  const controller = isLocal
    ? player.controlledByUserId === currentUserId
      ? "your"
      : `${controllerName(lobby, player) ?? "another user"}'s`
    : null;

  const canRemove =
    (isBot(player) && currentUserId === lobby.owner?.id) ||
    (isLocal && (currentUserId === lobby.owner?.id || currentUserId === player.controlledByUserId));

  return (
    <li {...itemProps} className={cn(styles.playerCard, isCurrentUser && styles.currentUser, itemProps?.className)}>
      <div className={styles.badges}>
        {isCurrentUser && (
          <span className={cn(styles.badge, styles.badgeYou)}>
            <UserIcon aria-hidden="true" className="size-3" />
            You
          </span>
        )}
        {isOwnerCard && (
          <span className={cn(styles.badge, styles.badgeOwner)}>
            <StarIcon aria-hidden="true" className="size-3" />
            Owner
          </span>
        )}
        {isLocal && <span className={cn(styles.badge, styles.badgeLocal)}>Local · on {controller} device</span>}
        <BotBadge player={player} />
      </div>
      <div
        className={styles.avatar}
        style={player.user?.dartColor ? avatarColors(player.user.dartColor) : undefined}
      >
        {player.user?.profilePicture ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={player.user.profilePicture} alt="" className={styles.avatarImage} />
        ) : (
          <>{player.user?.initial || player.user?.username?.charAt(0) || "?"}</>
        )}
      </div>
      <h4 className={styles.playerName}>{name}</h4>
      <div className={styles.status}>
        <span className={cn(styles.statusDot, !connected && styles.offline)} aria-hidden="true" />
        <span>{connected ? "Ready" : "Connecting..."}</span>
      </div>
      {canRemove && (
        <button
          type="button"
          className={styles.removeButton}
          aria-label={`Remove ${name} from the lobby`}
          onClick={() => onRemove(player)}
        >
          <XMarkIcon aria-hidden="true" className="size-4" />
          Remove
        </button>
      )}
      {children}
    </li>
  );
}
