"use client";

import React, { useContext, useEffect, useRef, useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { FaceSmileIcon } from "@heroicons/react/24/solid";
import { toast } from "sonner";

import { listenToEmotes, sendEmote } from "@/app/services/gameServer/emoteService";
import { usePreferences } from "@/app/utils/preferencesStore";
import { getHubErrorMessage } from "@/app/utils/hubError";
import { Lobby } from "@/app/utils/types";
import { UserContext } from "../../userProvider/userProvider";
import { Emote, EMOTES, findEmote } from "./emotes";
import styles from "./emotes.module.scss";

/** Slightly longer than the server's 2 s, so network jitter can't get an emote dropped. */
const COOLDOWN_MS = 2500;
const BUBBLE_MS = 3000;
const MAX_BUBBLES = 5;

interface Bubble {
  id: string;
  userId: number;
  emote: Emote;
  name: string;
  initial: string;
  picture?: string;
  spectator: boolean;
}

/** Floating emote button plus the bubbles of everyone in the lobby. */
export default function EmoteLayer({ lobby }: { lobby: Lobby }) {
  const showEmotes = usePreferences((s) => s.showEmotes);
  // Unmounting while muted also drops the listener, timers and bubbles.
  return showEmotes ? <Emotes key={lobby.id} lobby={lobby} /> : null;
}

function Emotes({ lobby }: { lobby: Lobby }) {
  const meId = useContext(UserContext)?.user?.id;
  const reducedMotion = useReducedMotion();
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [open, setOpen] = useState(false);
  const [coolingDown, setCoolingDown] = useState(false);
  const cooldownTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lobbyRef = useRef(lobby);
  lobbyRef.current = lobby;

  useEffect(() => {
    const timers = new Map<number, ReturnType<typeof setTimeout>>();
    const unsubscribe = listenToEmotes(({ userId, emoteId, id }) => {
      const emote = findEmote(emoteId);
      const { players, spectators } = lobbyRef.current;
      const player = players.find((p) => p.user?.id === userId);
      const user = (player ?? spectators?.find((s) => s.user?.id === userId))?.user;
      if (!emote || !user) return;

      const bubble: Bubble = {
        id,
        userId,
        emote,
        name: user.username,
        initial: user.initial,
        picture: user.profilePicture || undefined,
        spectator: !player,
      };
      setBubbles((prev) => [...prev.filter((b) => b.userId !== userId), bubble].slice(-MAX_BUBBLES));

      clearTimeout(timers.get(userId));
      timers.set(
        userId,
        setTimeout(() => {
          timers.delete(userId);
          setBubbles((prev) => prev.filter((b) => b.id !== id));
        }, BUBBLE_MS)
      );
    });
    return () => {
      unsubscribe();
      timers.forEach(clearTimeout);
      if (cooldownTimer.current) clearTimeout(cooldownTimer.current);
    };
  }, []);

  const send = async (emoteId: string) => {
    if (coolingDown) return;
    setOpen(false);
    setCoolingDown(true);
    cooldownTimer.current = setTimeout(() => setCoolingDown(false), COOLDOWN_MS);
    try {
      await sendEmote(lobbyRef.current.id, emoteId);
    } catch (error) {
      toast.error(getHubErrorMessage(error, "Could not send the emote."));
    }
  };

  const isMember =
    lobby.players.some((p) => p.user?.id === meId) || !!lobby.spectators?.some((s) => s.user?.id === meId);

  // The chat button makes room for this one.
  useEffect(() => {
    if (!isMember) return;
    document.documentElement.dataset.emoteButton = "";
    return () => {
      delete document.documentElement.dataset.emoteButton;
    };
  }, [isMember]);

  return (
    <>
      <div className={styles.bubbles} aria-live="polite">
        <AnimatePresence>
          {bubbles.map((b) => (
            <motion.div
              key={b.id}
              layout={!reducedMotion}
              className={styles.bubble}
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.3, x: 60 }}
              animate={reducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1, x: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.6, y: -24 }}
              transition={{ type: "spring", stiffness: 420, damping: 24 }}
            >
              <span className={styles.avatar} aria-hidden="true">
                {b.picture ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={b.picture} alt="" />
                ) : (
                  b.initial
                )}
              </span>
              <span className={styles.text}>
                <span className={styles.name}>
                  <span>{b.name}</span>
                  {b.spectator && <span className={styles.spectator}>spectator</span>}
                </span>
                <span className={styles.phrase}>{b.emote.phrase}</span>
              </span>
              <motion.span
                className={styles.emoji}
                aria-hidden="true"
                animate={reducedMotion ? undefined : b.emote.animate}
              >
                {b.emote.emoji}
              </motion.span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {isMember && (
        // aria-disabled rather than disabled: focus returns here after picking.
        <Popover.Root open={open} onOpenChange={(next) => setOpen(next && !coolingDown)}>
          <Popover.Trigger
            className={styles.trigger}
            aria-label={coolingDown ? "Emotes (cooling down)" : "Send an emote"}
            aria-disabled={coolingDown}
          >
            <FaceSmileIcon aria-hidden="true" />
            {coolingDown && (
              <svg className={styles.cooldown} viewBox="0 0 44 44" aria-hidden="true">
                <motion.circle
                  cx="22"
                  cy="22"
                  r="20"
                  initial={{ pathLength: 1 }}
                  animate={{ pathLength: 0 }}
                  transition={{ duration: COOLDOWN_MS / 1000, ease: "linear" }}
                />
              </svg>
            )}
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content
              className={styles.picker}
              side="top"
              align="end"
              sideOffset={8}
              collisionPadding={8}
              aria-label="Emotes"
              // Keeps keys typed in the picker away from the dart shortcuts on window.
              onKeyDown={(e) => e.stopPropagation()}
            >
              {EMOTES.map((e) => (
                <button key={e.id} type="button" className={styles.option} onClick={() => send(e.id)}>
                  <span aria-hidden="true">{e.emoji}</span>
                  <small>{e.phrase}</small>
                </button>
              ))}
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      )}
    </>
  );
}
