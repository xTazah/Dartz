"use client";

import React, { useRef, useState } from "react";
import { useDndMonitor } from "@dnd-kit/core";
import { SortableContext, arrayMove, rectSortingStrategy, useSortable } from "@dnd-kit/sortable";
import { Bars3Icon, ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/solid";
import { reorderPlayers } from "@/app/services/gameServer/orderingService";
import { withHubToast } from "@/app/utils/hubError";
import { DragDataType, Lobby, Player } from "@/app/utils/types";
import styles from "@/app/styles/lobby.module.scss";
import PlayerCard from "./PlayerCard";

type CardProps = Omit<React.ComponentProps<typeof PlayerCard>, "itemProps" | "children">;

const itemId = (userId: number) => `player-${userId}`;

const orderButton =
  "flex size-9 items-center justify-center rounded-md hover:bg-[var(--component-background)] disabled:opacity-30 disabled:hover:bg-transparent";

interface SortableCardProps extends CardProps {
  index: number;
  count: number;
  onMove: (from: number, to: number) => void;
}

function SortableCard({ index, count, onMove, ...card }: SortableCardProps) {
  const userId = card.player.user!.id;
  const name = card.player.user!.username;
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({
      id: itemId(userId),
      data: {
        type: DragDataType.PLAYER,
        accepts: [DragDataType.PLAYER],
        label: name,
        picture: card.player.user!.profilePicture,
        userId,
      },
    });

  return (
    <PlayerCard
      {...card}
      itemProps={{
        ...listeners,
        ref: setNodeRef,
        style: {
          transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
          transition,
        },
        className: `cursor-grab select-none touch-manipulation ${isDragging ? "opacity-40" : ""}`,
      }}
    >
      <div className="flex items-center gap-1 mt-auto">
        <button
          type="button"
          className={orderButton}
          aria-label={`Move ${name} earlier`}
          disabled={index === 0}
          onClick={() => onMove(index, index - 1)}
        >
          <ChevronLeftIcon aria-hidden="true" className="size-4" />
        </button>
        <button
          type="button"
          {...attributes}
          ref={setActivatorNodeRef}
          data-drag-handle
          className={`${orderButton} cursor-grab`}
          aria-label={`Drag to reorder ${name}, position ${index + 1} of ${count}`}
        >
          <Bars3Icon aria-hidden="true" className="size-4" />
        </button>
        <button
          type="button"
          className={orderButton}
          aria-label={`Move ${name} later`}
          disabled={index === count - 1}
          onClick={() => onMove(index, index + 1)}
        >
          <ChevronRightIcon aria-hidden="true" className="size-4" />
        </button>
      </div>
    </PlayerCard>
  );
}

interface SortablePlayerGridProps {
  lobby: Lobby;
  players: Player[];
  currentUserId: number | undefined;
  connectedOf: (player: Player) => boolean;
  onRemove: (player: Player) => void;
  /** Extra grid cell after the players. */
  children: React.ReactNode;
}

/** The waiting lobby's players in throwing order; the host can rearrange them. */
export default function SortablePlayerGrid({
  lobby,
  players,
  currentUserId,
  connectedOf,
  onRemove,
  children,
}: SortablePlayerGridProps) {
  // Order shown while the server has not confirmed yet; dropping it rolls back.
  const [pending, setPending] = useState<number[] | null>(null);
  const request = useRef(0);

  const byId = new Map(players.map((p) => [p.user!.id, p]));
  const shown =
    pending && pending.length === players.length && pending.every((id) => byId.has(id))
      ? pending.map((id) => byId.get(id)!)
      : players;
  const ids = shown.map((p) => p.user!.id);
  const canReorder = currentUserId === lobby.owner?.id && players.length > 1;

  const move = async (from: number, to: number) => {
    if (from < 0 || to < 0 || from === to) return;
    const next = arrayMove(ids, from, to);
    const current = ++request.current;
    setPending(next);
    // The LobbyUpdated broadcast arrives before the call resolves.
    await withHubToast(() => reorderPlayers(lobby.id, next), "Could not change the order.");
    if (current === request.current) setPending(null);
  };

  useDndMonitor({
    onDragEnd({ active, over }) {
      if (!canReorder || !over || active.data.current?.type !== DragDataType.PLAYER) return;
      void move(ids.indexOf(active.data.current.userId), ids.indexOf(over.data.current?.userId));
    },
  });

  return (
    <SortableContext items={ids.map(itemId)} strategy={rectSortingStrategy}>
      <ul className={styles.playerGrid}>
        {shown.map((player, index) => {
          const card = { lobby, player, currentUserId, connected: connectedOf(player), onRemove };
          return canReorder ? (
            <SortableCard key={player.user!.id} {...card} index={index} count={shown.length} onMove={move} />
          ) : (
            <PlayerCard key={player.user!.id} {...card} />
          );
        })}
        {children}
      </ul>
    </SortableContext>
  );
}
