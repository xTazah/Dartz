import React from "react";
import { useDndContext, useDndMonitor, useDroppable } from "@dnd-kit/core";
import { DragPayload, DropZoneProps } from "@/app/utils/types";
import styles from "@/app/styles/dropzone.module.scss";

/** A droppable that only reacts to the data types it accepts. */
export function useDropTarget({ dropzoneId, allowedDataTypes, label, onDrop }: DropZoneProps) {
  const { active } = useDndContext();
  const dragged = active?.data.current as DragPayload | undefined;
  const accepting = !!dragged && allowedDataTypes.includes(dragged.type);
  const { setNodeRef, isOver } = useDroppable({
    id: dropzoneId,
    data: { accepts: allowedDataTypes, label },
    disabled: !!dragged && !accepting,
  });

  useDndMonitor({
    onDragEnd(event) {
      const type = (event.active.data.current as DragPayload | undefined)?.type;
      if (event.over?.id === dropzoneId && type && allowedDataTypes.includes(type)) onDrop(event);
    },
  });

  return {
    setNodeRef,
    accepting,
    isOver: accepting && isOver,
    dragged: accepting ? dragged : undefined,
  };
}

interface DropZoneComponentProps extends DropZoneProps {
  /** Text shown while an accepted item is dragged, given its name. */
  hint: (draggedLabel: string) => string;
  className?: string;
  children: React.ReactNode;
}

const DropZone = ({ hint, className, children, ...target }: DropZoneComponentProps) => {
  const { setNodeRef, accepting, isOver, dragged } = useDropTarget(target);

  return (
    <div ref={setNodeRef} className={["relative min-w-0", className].filter(Boolean).join(" ")}>
      {children}
      {accepting && (
        <div className={`${styles.dropzone} ${isOver ? styles.over : ""}`} aria-hidden="true">
          <span className={styles.hint}>{hint(dragged!.label)}</span>
        </div>
      )}
    </div>
  );
};

export default DropZone;
