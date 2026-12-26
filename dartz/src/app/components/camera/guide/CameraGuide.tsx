"use client";

import React, { useCallback, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowLeftIcon, CheckIcon, DevicePhoneMobileIcon, VideoCameraIcon, XMarkIcon } from "@heroicons/react/24/outline";
import type { BoardView, Homography } from "@/app/vision/types";
import { usePreferences } from "@/app/utils/preferencesStore";
import { Switch } from "@/app/components/settings/controls";
import styles from "@/app/styles/camera.module.scss";
import { boardViewToDataUrl } from "../boardImage";
import { CameraMode, CameraSetup, useCameraStore } from "../cameraStore";
import { useCameraStream } from "../useCameraStream";
import { useVision } from "../useVision";
import AlignStep, { Alignment } from "./AlignStep";
import CheckStep from "./CheckStep";
import PlacementArt from "./PlacementArt";
import TestStep from "./TestStep";

const STEPS = ["mode", "place", "align", "check", "test", "done"] as const;
export type GuideStep = (typeof STEPS)[number];

const MODES = [
  {
    mode: "mounted" as const,
    Icon: VideoCameraIcon,
    title: "It stays in place",
    beta: false,
    text: "A webcam or phone on a stand. Every dart is scored as it lands, hands-free.",
  },
  {
    mode: "handheld" as const,
    Icon: DevicePhoneMobileIcon,
    title: "Phone in my hand",
    beta: true,
    text: "Throw all three, point your phone at the board and check what it read.",
  },
];

const PLACE_TIPS: Record<CameraMode, string[]> = {
  mounted: [
    "Put it to the side, above or below the line of throw. From straight ahead the flights hide the points.",
    "50 to 150 cm from the board, so that the board fills most of the picture.",
    "Fix it well, and light the board brightly and evenly from the front.",
  ],
  handheld: [
    "Throw all three darts and leave them in the board.",
    "Point the phone at the board from the side, so that the darts don't cover each other, and hold it still.",
    "Check the darts before you confirm. In dim light or with dark darts it can get one wrong.",
  ],
};

const DONE_TIPS: Record<CameraMode, string[]> = {
  mounted: ["Pick Camera above the board in any game.", "Tap Fix to move a dart that was read wrong. It asks when a dart was too close to call."],
  handheld: [
    "Pick Camera above the board in any game.",
    "Drag a dart that was read wrong, or tap to add one.",
    "A photo can't tell which dart came first, so they count in the order that is best for you.",
    "At a different board? Tap Other board first.",
  ],
};

interface CameraGuideProps {
  onClose: () => void;
  /** Skips the introduction, e.g. for another board. */
  startAt?: "mode" | "align";
}

/** Sets up camera scoring. Nothing is saved before the end, so it can be replayed and left at any time. */
export default function CameraGuide({ onClose, startAt = "mode" }: CameraGuideProps) {
  const saved = useCameraStore((s) => s.setup);
  const setSetup = useCameraStore((s) => s.setSetup);
  const autoConfirm = usePreferences((s) => s.cameraAutoConfirm);
  const setPreference = usePreferences((s) => s.setPreference);

  const [step, setStep] = useState<GuideStep>(startAt === "align" && saved ? "align" : "mode");
  const [mode, setMode] = useState<CameraMode>(saved?.mode ?? "mounted");
  const [device, setDevice] = useState({ id: saved?.deviceId, label: saved?.deviceLabel });
  const [alignment, setAlignment] = useState<Alignment | null>(null);
  const [draft, setDraft] = useState<CameraSetup | null>(null);

  const vision = useVision();
  const stream = useCameraStream({
    enabled: step === "align" || step === "check" || step === "test",
    deviceId: device.id,
    deviceLabel: device.label,
  });

  const onEmptyBoard = (view: BoardView) => {
    if (!alignment) return;
    setDraft({
      mode,
      deviceId: stream.activeDevice?.id || undefined,
      deviceLabel: stream.activeDevice?.label || undefined,
      homography: alignment.homography,
      aspect: alignment.frame.width / alignment.frame.height,
      emptyBoard: boardViewToDataUrl(view),
    });
    setStep("test");
  };

  const onMoved = useCallback(
    (homography: Homography, aspect: number) => setDraft((d) => d && { ...d, homography, aspect }),
    []
  );

  const finish = () => {
    if (!draft) return;
    setSetup(draft);
    setPreference("cameraEnabled", true);
    setPreference("inputMode", "camera");
    setStep("done");
  };

  const index = STEPS.indexOf(step);
  const back = () => setStep(step === "test" || step === "check" ? "align" : STEPS[index - 1]);

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.guideOverlay} />
        <Dialog.Content
          className={styles.guide}
          aria-describedby={undefined}
          onInteractOutside={(e) => e.preventDefault()}
          onOpenAutoFocus={(e) => {
            // The focus ring would make the first choice look selected.
            e.preventDefault();
            (e.currentTarget as HTMLElement).focus();
          }}
        >
          <header className={styles.guideHeader}>
            {index > 0 && step !== "done" ? (
              <button type="button" className={styles.iconButton} onClick={back} aria-label="Back">
                <ArrowLeftIcon className="w-5 h-5" aria-hidden="true" />
              </button>
            ) : (
              <span className={styles.iconButton} aria-hidden="true" />
            )}
            <div className={styles.progress} role="img" aria-label={`Step ${index + 1} of ${STEPS.length}`}>
              {STEPS.map((s, i) => (
                <span key={s} data-done={i <= index} />
              ))}
            </div>
            <Dialog.Close className={styles.iconButton} aria-label="Close the guide">
              <XMarkIcon className="w-5 h-5" aria-hidden="true" />
            </Dialog.Close>
          </header>
          <Dialog.Title className={styles.sr}>Camera scoring setup</Dialog.Title>

          <div className={styles.guideBody} key={step}>
            {step === "mode" && (
              <div className={styles.intro}>
                <h2>Let the camera keep score</h2>
                <p>Your camera reads the darts off your real board. Where is it going to be?</p>
                <div className={styles.modeCards}>
                  {MODES.map(({ mode: value, Icon, title, text, beta }) => (
                    <button
                      key={value}
                      type="button"
                      className={styles.modeCard}
                      data-selected={saved?.mode === value}
                      onClick={() => {
                        setMode(value);
                        setStep("place");
                      }}
                    >
                      <Icon className="w-8 h-8" aria-hidden="true" />
                      <strong>
                        {title}
                        {beta && <span className={styles.beta}>Beta</span>}
                      </strong>
                      <span>{text}</span>
                    </button>
                  ))}
                </div>
                <p className={styles.privacy}>The picture never leaves this device.</p>
              </div>
            )}

            {step === "place" && (
              <div className={styles.split}>
                <PlacementArt mode={mode} />
                <div className={styles.side}>
                  <h2>{mode === "mounted" ? "Find a good spot" : "How it works"}</h2>
                  <ul className={styles.bullets}>
                    {PLACE_TIPS[mode].map((tip) => (
                      <li key={tip}>{tip}</li>
                    ))}
                  </ul>
                  <div className={styles.actions}>
                    <button type="button" className={styles.primaryButton} onClick={() => setStep("align")}>
                      Turn on the camera
                    </button>
                  </div>
                </div>
              </div>
            )}

            {step === "align" && (
              <AlignStep
                stream={stream}
                vision={vision}
                onPickDevice={(id) => setDevice({ id, label: stream.devices.find((d) => d.id === id)?.label })}
                onAligned={(next) => {
                  setAlignment(next);
                  setStep("check");
                }}
              />
            )}

            {step === "check" && alignment && (
              <CheckStep
                alignment={alignment}
                vision={vision}
                onChange={setAlignment}
                onConfirm={onEmptyBoard}
                onRetake={() => setStep("align")}
              />
            )}

            {step === "test" && draft && (
              <TestStep
                draft={draft}
                stream={stream}
                vision={vision}
                onMoved={onMoved}
                onDone={finish}
                onRealign={() => setStep("align")}
              />
            )}

            {step === "done" && (
              <div className={styles.intro}>
                <span className={styles.doneMark}>
                  <CheckIcon className="w-10 h-10" aria-hidden="true" />
                </span>
                <h2>You&apos;re all set</h2>
                <ul className={styles.bullets}>
                  {DONE_TIPS[mode].map((tip) => (
                    <li key={tip}>{tip}</li>
                  ))}
                </ul>
                {mode === "mounted" && (
                  <div className={styles.option}>
                    <div>
                      <strong id="auto-confirm">Hands-free turns</strong>
                      <p id="auto-confirm-hint">Pulling your three darts out confirms the turn.</p>
                    </div>
                    <Switch
                      checked={autoConfirm}
                      onChange={(v) => setPreference("cameraAutoConfirm", v)}
                      labelledBy="auto-confirm"
                      describedBy="auto-confirm-hint"
                    />
                  </div>
                )}
                <div className={styles.actions}>
                  <button type="button" className={styles.primaryButton} onClick={onClose}>
                    Done
                  </button>
                </div>
                <p className={styles.privacy}>You can replay this guide in the settings.</p>
              </div>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
