import React from "react";
import { MODE_FAMILIES } from "@/app/utils/constants";
import styles from "../../styles/dashboard.module.scss";
import JoinForm from "./joinForm";
import ModeTile from "./modeTile";
import StatsLink from "./statsLink";

const [MAIN_MODE, ...OTHER_MODES] = MODE_FAMILIES;

export default function Dashboard() {
  return (
    <div className={styles.dashboard}>
      <header>
        <h1 className={styles.headline}>Ready to throw?</h1>
        <p className={styles.subline}>Pick a game or join your friends.</p>
      </header>
      <div className={styles.start}>
        <ModeTile family={MAIN_MODE} main />
        <JoinForm />
      </div>
      <div className={styles.modes}>
        {OTHER_MODES.map((family) => (
          <ModeTile key={family.id} family={family} />
        ))}
      </div>
      <StatsLink />
    </div>
  );
}
