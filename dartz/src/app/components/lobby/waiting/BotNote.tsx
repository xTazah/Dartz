import React from "react";
import { InformationCircleIcon } from "@heroicons/react/24/solid";
import styles from "@/app/styles/bots.module.scss";

export default function BotNote() {
  return (
    <p className={styles.note}>
      <InformationCircleIcon aria-hidden="true" className="size-4 shrink-0" />
      Matches with bots don&apos;t count toward stats or match history.
    </p>
  );
}
