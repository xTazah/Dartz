"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import { ChevronRightIcon } from "@heroicons/react/24/solid";
import styles from "../../styles/dashboard.module.scss";
import dropStyles from "../../styles/dropzone.module.scss";
import type { ModeFamily } from "@/app/utils/constants";
import { DragDataType } from "@/app/utils/types";
import { useDropTarget } from "../DragDrop/dropzone";
import BoardArt from "./boardArt";

interface ModeTileProps {
  family: ModeFamily;
  /** The one big tile of the page. */
  main?: boolean;
}

/** Creates a lobby on click, or with an invite when a friend is dropped on it. */
export default function ModeTile({ family, main = false }: ModeTileProps) {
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
      className={`${styles.card} ${styles.mode} ${main ? styles.main : ""}`}
      onClick={() => router.push(href)}
    >
      {main ? (
        <BoardArt className={styles.board} />
      ) : (
        <span className={styles.modeIcon}>
          <family.Icon aria-hidden="true" />
        </span>
      )}
      <span className={styles.modeText}>
        <span className={styles.modeName}>{family.name}</span>
        <span className={styles.modeDescription}>{family.description}</span>
      </span>
      {main ? (
        <span className={styles.playButton}>
          <family.Icon aria-hidden="true" />
          Play
        </span>
      ) : (
        <ChevronRightIcon aria-hidden="true" className={styles.chevron} />
      )}
      {accepting && (
        <span
          className={`${dropStyles.dropzone} ${isOver ? dropStyles.over : ""} ${main ? "" : styles.dropHintOnEdge}`}
          aria-hidden="true"
        >
          <span className={dropStyles.hint}>{isOver ? `Invite ${dragged!.label}` : "Drop to invite"}</span>
        </span>
      )}
    </button>
  );
}
