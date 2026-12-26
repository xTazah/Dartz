"use client";

import React from "react";
import * as Popover from "@radix-ui/react-popover";
import { EMOJI_GROUPS, QUICK_REACTIONS } from "./emojis";
import styles from "./chat.module.scss";

interface EmojiPickerProps {
  /** The button that opens the picker. */
  children: React.ReactElement;
  label: string;
  onPick: (emoji: string) => void;
  /** Puts the quick reactions first and closes after one pick. */
  forReaction?: boolean;
}

export default function EmojiPicker({ children, label, onPick, forReaction }: EmojiPickerProps) {
  const [open, setOpen] = React.useState(false);

  const pick = (emoji: string) => {
    onPick(emoji);
    if (forReaction) setOpen(false);
  };
  const buttons = (emojis: string[]) =>
    emojis.map((emoji) => (
      <button key={emoji} type="button" className={styles.emoji} onClick={() => pick(emoji)}>
        {emoji}
      </button>
    ));

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>{children}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className={styles.emojiPicker}
          side="top"
          sideOffset={6}
          collisionPadding={8}
          aria-label={label}
          // Escape closes only the picker, and keys stay away from the dart shortcuts on window.
          onKeyDown={(e) => e.stopPropagation()}
        >
          {forReaction && <div className={styles.quickEmojis}>{buttons(QUICK_REACTIONS)}</div>}
          <div className={styles.emojiGroups}>
            {EMOJI_GROUPS.map((group) => (
              <section key={group.label} aria-label={group.label}>
                <h4>{group.label}</h4>
                <div className={styles.emojiGrid}>{buttons(group.emojis)}</div>
              </section>
            ))}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
