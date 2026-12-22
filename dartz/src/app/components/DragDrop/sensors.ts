import type { MouseEvent, SyntheticEvent, TouchEvent } from "react";
import { MouseSensor, TouchSensor } from "@dnd-kit/core";

/**
 * True when a press must stay a normal press: it hit a nested control, or it
 * bubbled up from portalled content (a popover) that is not inside the
 * draggable in the DOM. Elements marked `data-drag-handle` do start drags.
 */
function startsOnControl(event: SyntheticEvent): boolean {
  const target = event.target as Element;
  const draggable = event.currentTarget as Element;
  if (!draggable.contains(target)) return true;
  const control = target.closest("button, a, input, textarea, select, [data-no-dnd]");
  return (
    !!control &&
    control !== draggable &&
    draggable.contains(control) &&
    !control.hasAttribute("data-drag-handle")
  );
}

export class CardMouseSensor extends MouseSensor {
  static activators = [
    {
      eventName: "onMouseDown" as const,
      handler: (event: MouseEvent) => event.button === 0 && !startsOnControl(event),
    },
  ];
}

export class CardTouchSensor extends TouchSensor {
  static activators = [
    {
      eventName: "onTouchStart" as const,
      handler: (event: TouchEvent) => event.nativeEvent.touches.length === 1 && !startsOnControl(event),
    },
  ];
}
