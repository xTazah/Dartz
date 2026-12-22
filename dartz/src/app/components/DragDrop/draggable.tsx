import React, { useCallback } from "react";
import { useDraggable } from "@dnd-kit/core";
import { DraggableProps } from "@/app/utils/types";

const Draggable: React.FC<DraggableProps> = ({ id, data, children, className }) => {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({
    id,
    data,
    attributes: { roleDescription: "draggable" },
  });

  // Registering the wrapper as activator makes the keyboard sensor ignore keys
  // pressed on controls inside it (or in their popovers).
  const ref = useCallback(
    (node: HTMLElement | null) => {
      setNodeRef(node);
      setActivatorNodeRef(node);
    },
    [setNodeRef, setActivatorNodeRef]
  );

  return (
    <div
      ref={ref}
      {...listeners}
      {...attributes}
      aria-label={data.label}
      // The DragOverlay is what follows the pointer; the source only fades.
      className={[
        "cursor-grab select-none touch-manipulation rounded-md [-webkit-touch-callout:none]",
        isDragging && "opacity-40",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </div>
  );
};

export default Draggable;
