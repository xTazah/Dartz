import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import styles from "../../styles/dashboard.module.scss";
import dropStyles from "../../styles/dropzone.module.scss";
import type { ModeFamily } from "@/app/utils/constants";
import { DragDataType } from "@/app/utils/types";
import { useDropTarget } from "../DragDrop/dropzone";

/** Creates a lobby on click, or with an invite when a friend is dropped on it. */
export default function ModeTile({ family }: { family: ModeFamily }) {
  const router = useRouter();
  const href = `/lobby?mode=${family.id}`;
  const { setNodeRef, accepting, isOver, dragged } = useDropTarget({
    dropzoneId: `mode-${family.id}`,
    allowedDataTypes: [DragDataType.FRIEND],
    label: `${family.name} lobby`,
    onDrop: ({ active }) =>
      router.push(`/lobby?mode=${family.id}&invite=${active.data.current!.customData.id}`),
  });

  useEffect(() => router.prefetch(href), [router, href]);

  return (
    <button
      ref={setNodeRef}
      type="button"
      aria-label={`Create ${family.name} lobby`}
      title={family.description}
      className={`${styles.tile} ${styles.modes} relative flex justify-center items-center flex-col`}
      onClick={() => router.push(href)}
    >
      <family.Icon aria-hidden="true" className="modeIcons" color="#6F7172" />
      <span className="text-center text-sm lg:text-md">{family.name}</span>
      {accepting && (
        <span className={`${dropStyles.dropzone} ${isOver ? dropStyles.over : ""}`} aria-hidden="true">
          <span className={dropStyles.hint}>{isOver ? `Invite ${dragged!.label}` : "Drop to invite"}</span>
        </span>
      )}
    </button>
  );
}
