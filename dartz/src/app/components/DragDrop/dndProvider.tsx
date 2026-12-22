"use client";

import React, { useState } from "react";
import {
  Announcements,
  CollisionDetection,
  DndContext,
  DragOverlay,
  KeyboardCode,
  KeyboardCoordinateGetter,
  KeyboardSensor,
  closestCenter,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { snapCenterToCursor } from "@dnd-kit/modifiers";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { UserIcon } from "@heroicons/react/24/solid";
import { DragDataType, DragPayload } from "@/app/utils/types";
import { CardMouseSensor, CardTouchSensor } from "./sensors";

/** Only droppables that accept the dragged type take part in a drag. */
const collisionDetection: CollisionDetection = (args) => {
  const type = args.active.data.current?.type;
  const droppableContainers = args.droppableContainers.filter((c) =>
    c.data.current?.accepts?.includes(type)
  );
  const filtered = { ...args, droppableContainers };
  if (type === DragDataType.PLAYER) return closestCenter(filtered);
  // Keyboard drags have no pointer. rectIntersection (not closestCenter) so
  // that nothing is targeted until the item has actually been moved onto a zone.
  return args.pointerCoordinates ? pointerWithin(filtered) : rectIntersection(filtered);
};

/** Arrow keys sort players, or jump between the drop zones accepting a friend. */
const keyboardCoordinates: KeyboardCoordinateGetter = (event, args) => {
  const { active, over, collisionRect, droppableRects, droppableContainers } = args.context;
  const type = active?.data.current?.type;
  if (type === DragDataType.PLAYER) return sortableKeyboardCoordinates(event, args);

  const forward = event.code === KeyboardCode.Right || event.code === KeyboardCode.Down;
  const backward = event.code === KeyboardCode.Left || event.code === KeyboardCode.Up;
  if (!collisionRect || (!forward && !backward)) return;
  event.preventDefault();

  const zones = droppableContainers
    .getEnabled()
    .filter((c) => c.data.current?.accepts?.includes(type))
    .flatMap((c) => {
      const rect = droppableRects.get(c.id);
      return rect ? [{ id: c.id, rect }] : [];
    })
    .sort((a, b) => a.rect.top - b.rect.top || a.rect.left - b.rect.left);
  if (zones.length === 0) return;

  const current = zones.findIndex((z) => z.id === over?.id);
  const next = forward ? current + 1 : current < 0 ? zones.length - 1 : current - 1;
  const { rect } = zones[(next + zones.length) % zones.length];
  return {
    x: rect.left + (rect.width - collisionRect.width) / 2,
    y: rect.top + (rect.height - collisionRect.height) / 2,
  };
};

const nameOf = (item: { data: { current?: Record<string, any> } } | null) =>
  item?.data.current?.label ?? "the drop area";

const announcements: Announcements = {
  onDragStart: ({ active }) => `Picked up ${nameOf(active)}.`,
  onDragOver: ({ active, over }) =>
    over ? `${nameOf(active)} is over ${nameOf(over)}.` : `${nameOf(active)} is not over a drop area.`,
  onDragEnd: ({ active, over }) =>
    over ? `${nameOf(active)} was dropped on ${nameOf(over)}.` : `${nameOf(active)} was dropped.`,
  onDragCancel: ({ active }) => `Dragging ${nameOf(active)} was cancelled.`,
};

interface DndProviderProps {
  children: React.ReactNode;
  /** A friend is being dragged by mouse or finger (lets the mobile panel get out of the way). */
  onFriendPointerDrag?: () => void;
}

export default function DndProvider({ children, onFriendPointerDrag }: DndProviderProps) {
  const [dragged, setDragged] = useState<DragPayload | null>(null);
  const sensors = useSensors(
    useSensor(CardMouseSensor, { activationConstraint: { distance: 6 } }),
    // A long press starts a drag, so swiping still scrolls.
    useSensor(CardTouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: keyboardCoordinates })
  );

  return (
    <DndContext
      id="dartz-dnd"
      sensors={sensors}
      collisionDetection={collisionDetection}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable:
            "Press space or enter to pick up, use the arrow keys to move, press space or enter to drop, or escape to cancel.",
        },
      }}
      onDragStart={({ active, activatorEvent }) => {
        const payload = active.data.current as DragPayload;
        setDragged(payload);
        if (payload.type === DragDataType.FRIEND && !(activatorEvent instanceof KeyboardEvent)) {
          onFriendPointerDrag?.();
        }
      }}
      onDragEnd={() => setDragged(null)}
      onDragCancel={() => setDragged(null)}
    >
      {children}
      <DragOverlay
        dropAnimation={null}
        zIndex={1000}
        modifiers={[snapCenterToCursor]}
        className="flex items-center justify-center"
      >
        {dragged && (
          <div className="flex w-max max-w-[16rem] items-center gap-2 rounded-full border border-[var(--primary)] bg-[var(--component-background)] px-3 py-2 text-sm font-semibold text-[rgb(var(--foreground-rgb))] shadow-xl cursor-grabbing">
            {dragged.picture ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={dragged.picture} alt="" className="size-7 rounded-full object-cover" />
            ) : (
              <UserIcon className="size-5" aria-hidden="true" />
            )}
            <span className="truncate">{dragged.label}</span>
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}
