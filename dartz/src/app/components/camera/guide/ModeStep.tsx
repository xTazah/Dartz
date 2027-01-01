"use client";

import React, { useEffect, useState } from "react";
import {
  ComputerDesktopIcon,
  DevicePhoneMobileIcon,
  DeviceTabletIcon,
  PlusIcon,
  VideoCameraIcon,
} from "@heroicons/react/24/outline";
import styles from "@/app/styles/camera.module.scss";
import type { CameraMode } from "../cameraStore";

/** "other": a second device joins the lobby as the camera. */
export type CameraChoice = CameraMode | "other";

interface ModeStepProps {
  selected?: CameraChoice;
  /** Another device can be connected, which takes a lobby to join. */
  withOther: boolean;
  onPick: (choice: CameraChoice) => void;
}

/** The one question that decides everything else: how many devices, and where they are. */
export default function ModeStep({ selected, withOther, onPick }: ModeStepProps) {
  // The best way comes first: a phone is easily held up to the board, a computer is not.
  const [handy, setHandy] = useState(false);
  useEffect(() => setHandy(window.matchMedia("(pointer: coarse)").matches), []);

  const ThisDevice = handy ? DevicePhoneMobileIcon : ComputerDesktopIcon;
  const choices = [
    {
      value: "handheld" as const,
      devices: "Just this device",
      icons: <DevicePhoneMobileIcon className="w-8 h-8" aria-hidden="true" />,
      title: "Phone in my hand",
      text: "Throw all three, point your phone at the board and check what it read.",
      beta: true,
    },
    {
      value: "other" as const,
      devices: "Two devices",
      icons: (
        <>
          <VideoCameraIcon className="w-8 h-8" aria-hidden="true" />
          <PlusIcon className="w-4 h-4" aria-hidden="true" />
          {handy ? (
            <DeviceTabletIcon className="w-8 h-8" aria-hidden="true" />
          ) : (
            <ComputerDesktopIcon className="w-8 h-8" aria-hidden="true" />
          )}
        </>
      ),
      title: "Another phone on a stand",
      text: "It watches the board, you see the score and correct darts here. Hands-free.",
      beta: true,
    },
    {
      value: "mounted" as const,
      devices: "Just this device",
      icons: (
        <>
          <ThisDevice className="w-8 h-8" aria-hidden="true" />
          {!handy && <VideoCameraIcon className="w-8 h-8" aria-hidden="true" />}
        </>
      ),
      title: handy ? "This device on a stand" : "Camera of this computer",
      text: "It watches the board and shows the score. Hands-free, every dart is scored as it lands.",
      beta: false,
    },
  ].filter(({ value }) => value !== "other" || withOther);
  if (!handy) choices.push(choices.shift()!);

  return (
    <div className={styles.intro}>
      <h2>Let a camera keep score</h2>
      <p>It reads the darts off your real board. How do you want to use it?</p>
      <div className={styles.modeCards}>
        {choices.map(({ value, devices, icons, title, text, beta }) => (
          <button
            key={value}
            type="button"
            className={styles.modeCard}
            data-selected={selected === value}
            data-choice={value}
            onClick={() => onPick(value)}
          >
            <span className={styles.modeDevices}>{devices}</span>
            <span className={styles.modeIcons}>{icons}</span>
            <strong>
              {title}
              {beta && <span className={styles.beta}>Beta</span>}
            </strong>
            <span className={styles.modeText}>{text}</span>
          </button>
        ))}
      </div>
      <p className={styles.privacy}>
        {withOther
          ? "The video never leaves the device with the camera."
          : "The video never leaves this device. To use a second phone as the camera, open a lobby and tap Camera there."}
      </p>
    </div>
  );
}
