"use client";

import React, { useContext, useEffect, useMemo, useState } from "react";
import { UserContext } from "@/app/components/userProvider/userProvider";
import DartColorPicker from "@/app/components/settings/DartColorPicker";
import CameraSettings from "@/app/components/settings/CameraSettings";
import ChangePasswordForm from "@/app/components/settings/ChangePasswordForm";
import {
  SettingRow,
  Switch,
  Segmented,
  Stepper,
} from "@/app/components/settings/controls";
import PlayerService, { getApiErrorMessage } from "@/app/services/backend/playerService";
import {
  usePreferences,
  ThemePreference,
  InputModePreference,
  MatchFormatType,
  OutMode,
  X01Start,
} from "@/app/utils/preferencesStore";
import { dartDesignOf, sameDartDesign, toDartFields } from "@/app/utils/dartDesign";
import styles from "@/app/styles/settings.module.scss";
import { toast } from "sonner";
import { Cog6ToothIcon, CheckCircleIcon } from "@heroicons/react/24/solid";

export default function SettingsPage() {
  const context = useContext(UserContext);
  const user = context?.user;

  /* ---------- Per-device preferences (apply instantly) ---------- */
  const prefs = usePreferences();
  const { setPreference, resetPreferences } = prefs;
  const [confirmReset, setConfirmReset] = useState(false);
  const [canVibrate, setCanVibrate] = useState(true);

  useEffect(() => {
    setCanVibrate(typeof navigator !== "undefined" && "vibrate" in navigator);
  }, []);

  /* ---------- Account settings (explicit save) ---------- */
  const [dart, setDart] = useState(() => dartDesignOf(user));
  const [allowNoAuth, setAllowNoAuth] = useState(user?.allowNoAuth ?? false);
  const [originalDart, setOriginalDart] = useState(dart);
  const [originalAllowNoAuth, setOriginalAllowNoAuth] = useState(user?.allowNoAuth ?? false);
  const [isSaving, setIsSaving] = useState(false);
  const [showSaved, setShowSaved] = useState(false);

  const hasChanges = !sameDartDesign(dart, originalDart) || allowNoAuth !== originalAllowNoAuth;

  // Re-seed only when the saved values change, not on every change to the user
  // object (e.g. a refreshed token), which would discard unsaved edits.
  const userId = user?.id;
  const { dartColor, dartMaterial, flightPicture } = user ?? {};
  const savedDart = useMemo(
    () => dartDesignOf({ dartColor, dartMaterial, flightPicture }),
    [dartColor, dartMaterial, flightPicture]
  );
  const savedAllowNoAuth = user?.allowNoAuth ?? false;
  useEffect(() => {
    if (userId === undefined) return;
    setDart(savedDart);
    setAllowNoAuth(savedAllowNoAuth);
    setOriginalDart(savedDart);
    setOriginalAllowNoAuth(savedAllowNoAuth);
  }, [userId, savedDart, savedAllowNoAuth]);

  // Browser warning for unsaved changes
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasChanges) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasChanges]);

  // Hide the "saved" confirmation after a few seconds.
  useEffect(() => {
    if (!showSaved) return;
    const t = setTimeout(() => setShowSaved(false), 3000);
    return () => clearTimeout(t);
  }, [showSaved]);

  const handleDiscard = () => {
    setDart(originalDart);
    setAllowNoAuth(originalAllowNoAuth);
  };

  const handleSave = async () => {
    if (!user?.id) return;
    setIsSaving(true);
    try {
      await new PlayerService().updateAllSettings(user.id, dart, allowNoAuth);
      context?.setUser({ ...user, ...toDartFields(dart), allowNoAuth });
      setOriginalDart(dart);
      setOriginalAllowNoAuth(allowNoAuth);
      setShowSaved(true);
    } catch (error) {
      toast.error(getApiErrorMessage(error, "Failed to save settings"));
      console.error(error);
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = () => {
    resetPreferences();
    setConfirmReset(false);
    toast.success("Device preferences reset to defaults");
  };

  const legsLabel =
    prefs.defaultMatchFormat === "sets" ? "legs per set" : "legs to win";

  return (
    <div className={styles.settingsContainer}>
      <div className={styles.settingsHeader}>
        <h1 className={styles.settingsTitle}>
          <Cog6ToothIcon className="w-6 h-6" aria-hidden="true" />
          Settings
        </h1>
        <p className={styles.settingsSubtitle}>Customize your Dartz experience</p>
      </div>

      <div className={styles.legend} role="note">
        <span>
          Settings tagged <strong>This device</strong> are stored in this browser and
          apply immediately.
        </span>
        <span>
          Settings tagged <strong>Account</strong> follow you to other devices and only
          change once you press <strong>Save changes</strong>.
        </span>
      </div>

      {/* Appearance */}
      <section className={styles.settingsSection} aria-labelledby="sec-appearance">
        <h2 className={styles.sectionTitle} id="sec-appearance">Appearance</h2>
        <p className={styles.sectionDescription}>
          Choose how Dartz looks and what your darts look like.
        </p>

        <SettingRow
          label="Theme"
          scope="device"
          hint="System follows your device's light or dark mode."
        >
          {({ labelId, hintId }) => (
            <Segmented<ThemePreference>
              labelledBy={labelId}
              describedBy={hintId}
              value={prefs.theme}
              onChange={(v) => setPreference("theme", v)}
              options={[
                { value: "system", label: "System" },
                { value: "light", label: "Light" },
                { value: "dark", label: "Dark" },
              ]}
            />
          )}
        </SettingRow>

        <SettingRow
          stacked
          label="Your darts"
          scope="account"
          hint="Everyone in a lobby sees them when you throw."
        >
          {() => (
            <DartColorPicker design={dart} onChange={(d) => {
              setDart(d);
              setShowSaved(false);
            }} />
          )}
        </SettingRow>
      </section>

      {/* Gameplay */}
      <section className={styles.settingsSection} aria-labelledby="sec-gameplay">
        <h2 className={styles.sectionTitle} id="sec-gameplay">Gameplay</h2>
        <p className={styles.sectionDescription}>
          Defaults used when you start a game or create a lobby. You can still change
          them per game.
        </p>

        <SettingRow label="Input mode" scope="device" hint="How you enter scores when a game opens.">
          {({ labelId, hintId }) => (
            <Segmented<InputModePreference>
              labelledBy={labelId}
              describedBy={hintId}
              value={prefs.inputMode}
              onChange={(v) => setPreference("inputMode", v)}
              options={[
                { value: "dartboard", label: "Dartboard" },
                { value: "manual", label: "Manual" },
                ...(prefs.cameraEnabled ? [{ value: "camera" as const, label: "Camera" }] : []),
              ]}
            />
          )}
        </SettingRow>

        <SettingRow
          label="Checkout hints"
          scope="device"
          hint="Suggest a finish when your remaining score can be checked out."
        >
          {({ labelId, hintId }) => (
            <Switch
              checked={prefs.showCheckoutHints}
              onChange={(v) => setPreference("showCheckoutHints", v)}
              labelledBy={labelId}
              describedBy={hintId}
            />
          )}
        </SettingRow>

        <SettingRow label="Default X01 start" scope="device">
          {({ labelId }) => (
            <Segmented<X01Start>
              labelledBy={labelId}
              value={prefs.defaultX01Start}
              onChange={(v) => setPreference("defaultX01Start", v)}
              options={[
                { value: 301, label: "301" },
                { value: 501, label: "501" },
                { value: 701, label: "701" },
              ]}
            />
          )}
        </SettingRow>

        <SettingRow label="Default out mode" scope="device" hint="How a leg must be finished.">
          {({ labelId, hintId }) => (
            <Segmented<OutMode>
              labelledBy={labelId}
              describedBy={hintId}
              value={prefs.defaultOutMode}
              onChange={(v) => setPreference("defaultOutMode", v)}
              options={[
                { value: "double", label: "Double out" },
                { value: "straight", label: "Straight out" },
                { value: "master", label: "Master out" },
              ]}
            />
          )}
        </SettingRow>

        <SettingRow label="Default match format" scope="device">
          {({ labelId }) => (
            <>
              <Segmented<MatchFormatType>
                labelledBy={labelId}
                value={prefs.defaultMatchFormat}
                onChange={(v) => setPreference("defaultMatchFormat", v)}
                options={[
                  { value: "single", label: "Single leg" },
                  { value: "legs", label: "First to N legs" },
                  { value: "sets", label: "Sets" },
                ]}
              />
              {prefs.defaultMatchFormat !== "single" && (
                <div className={styles.stepperRow}>
                  {prefs.defaultMatchFormat === "sets" && (
                    <span className={styles.stepperRow}>
                      First to
                      <Stepper
                        label="sets to win"
                        min={1}
                        max={9}
                        value={prefs.defaultSets}
                        onChange={(v) => setPreference("defaultSets", v)}
                      />
                      sets,
                    </span>
                  )}
                  <span className={styles.stepperRow}>
                    {prefs.defaultMatchFormat === "legs" ? "First to" : "each"}
                    <Stepper
                      label={legsLabel}
                      min={1}
                      max={15}
                      value={prefs.defaultLegs}
                      onChange={(v) => setPreference("defaultLegs", v)}
                    />
                    {prefs.defaultMatchFormat === "legs" ? "legs" : "legs to win a set"}
                  </span>
                </div>
              )}
            </>
          )}
        </SettingRow>
      </section>

      <CameraSettings />

      {/* Sound & feedback */}
      <section className={styles.settingsSection} aria-labelledby="sec-sound">
        <h2 className={styles.sectionTitle} id="sec-sound">Sound &amp; feedback</h2>
        <p className={styles.sectionDescription}>
          How the game responds when you throw.
        </p>

        <SettingRow label="Sound effects" scope="device" hint="Short sounds for hits, busts and won legs.">
          {({ labelId, hintId }) => (
            <Switch
              checked={prefs.soundEnabled}
              onChange={(v) => setPreference("soundEnabled", v)}
              labelledBy={labelId}
              describedBy={hintId}
            />
          )}
        </SettingRow>

        <SettingRow label="Show emotes" scope="device" hint="Emote button and reactions from others in lobbies.">
          {({ labelId, hintId }) => (
            <Switch
              checked={prefs.showEmotes}
              onChange={(v) => setPreference("showEmotes", v)}
              labelledBy={labelId}
              describedBy={hintId}
            />
          )}
        </SettingRow>

        <SettingRow label="Chat notifications" scope="device" hint="Pop-ups for new messages while the chat is closed.">
          {({ labelId, hintId }) => (
            <Switch
              checked={prefs.chatNotifications}
              onChange={(v) => setPreference("chatNotifications", v)}
              labelledBy={labelId}
              describedBy={hintId}
            />
          )}
        </SettingRow>

        <SettingRow label="Score caller" scope="device" hint="Reads out the score after each turn.">
          {({ labelId, hintId }) => (
            <Switch
              checked={prefs.callerEnabled}
              onChange={(v) => setPreference("callerEnabled", v)}
              labelledBy={labelId}
              describedBy={hintId}
            />
          )}
        </SettingRow>

        <SettingRow
          label="Haptic feedback"
          scope="device"
          hint={
            canVibrate
              ? "Vibrate briefly on throws and busts."
              : "Vibration is not supported on this device or browser."
          }
        >
          {({ labelId, hintId }) => (
            <Switch
              checked={prefs.hapticsEnabled}
              onChange={(v) => setPreference("hapticsEnabled", v)}
              labelledBy={labelId}
              describedBy={hintId}
              disabled={!canVibrate}
            />
          )}
        </SettingRow>
      </section>

      {/* Privacy & security */}
      <section className={styles.settingsSection} aria-labelledby="sec-privacy">
        <h2 className={styles.sectionTitle} id="sec-privacy">Privacy &amp; security</h2>
        <p className={styles.sectionDescription}>
          Control how others can interact with your account.
        </p>

        <SettingRow
          label="Allow no-auth local players"
          scope="account"
          hint={
            <>
              When enabled, friends can add you as a local player without entering your
              password. Useful for in-person games where several players share one device.
              <span className={styles.warningHint} style={{ display: "block" }}>
                ⚠️ Only works for friends. Enable at your own risk.
              </span>
            </>
          }
        >
          {({ labelId, hintId }) => (
            <Switch
              checked={allowNoAuth}
              onChange={(v) => {
                setAllowNoAuth(v);
                setShowSaved(false);
              }}
              labelledBy={labelId}
              describedBy={hintId}
            />
          )}
        </SettingRow>

        <SettingRow stacked label="Change password" hint="Changes apply immediately; you stay signed in on this device.">
          {() => <ChangePasswordForm />}
        </SettingRow>
      </section>

      {/* Reset */}
      <section className={styles.settingsSection} aria-labelledby="sec-reset">
        <h2 className={styles.sectionTitle} id="sec-reset">Reset</h2>
        <p className={styles.sectionDescription}>
          Restore all <strong>This device</strong> preferences (theme, gameplay defaults,
          sound) to their defaults. Account settings such as your darts are not affected.
        </p>
        {confirmReset ? (
          <div className={styles.buttonRow} role="group" aria-label="Confirm reset">
            <button type="button" className={styles.dangerButton} onClick={handleReset}>
              Yes, reset preferences
            </button>
            <button type="button" className={styles.ghostButton} onClick={() => setConfirmReset(false)}>
              Cancel
            </button>
          </div>
        ) : (
          <button type="button" className={styles.secondaryButton} onClick={() => setConfirmReset(true)}>
            Reset preferences to defaults
          </button>
        )}
      </section>

      {/* Floating Save Bar */}
      {hasChanges && (
        <div className={styles.floatingSaveBar} role="region" aria-label="Unsaved account settings">
          <span className={styles.unsavedText}>You have unsaved account changes</span>
          <button type="button" className={styles.ghostButton} onClick={handleDiscard} disabled={isSaving}>
            Discard
          </button>
          <button type="button" className={styles.saveButton} onClick={handleSave} disabled={isSaving}>
            {isSaving ? "Saving..." : "Save changes"}
          </button>
        </div>
      )}

      <div aria-live="polite">
        {showSaved && !hasChanges && (
          <div className={styles.floatingSaveBar}>
            <div className={styles.savedMessage}>
              <CheckCircleIcon className="w-5 h-5" aria-hidden="true" />
              Account settings saved
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
