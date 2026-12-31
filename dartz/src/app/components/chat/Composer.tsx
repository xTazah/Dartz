"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { FaceSmileIcon, GifIcon } from "@heroicons/react/24/outline";
import { PaperAirplaneIcon } from "@heroicons/react/24/solid";
import { GIFS_ENABLED } from "@/app/services/gifs/klipy";
import { ChatDraft, cleanText, MAX_MESSAGE_LENGTH } from "@/app/utils/chat";
import { drafts } from "@/app/utils/chatStore";
import EmojiPicker from "./EmojiPicker";
import GifPicker from "./GifPicker";
import styles from "./chat.module.scss";

interface ComposerProps {
  /** Identifies the chat, to keep its unsent text. */
  chatKey: string;
  placeholder: string;
  onSend: (draft: ChatDraft) => void;
}

export default function Composer({ chatKey, placeholder, onSend }: ComposerProps) {
  const [text, setText] = useState(() => drafts.get(chatKey) ?? "");
  const [gifsOpen, setGifsOpen] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (text) drafts.set(chatKey, text);
    else drafts.delete(chatKey);
  }, [chatKey, text]);

  // Focusing on touch devices would cover half of the chat with the keyboard.
  const focusField = () => {
    if (window.matchMedia("(pointer: fine)").matches) field.current?.focus();
  };
  useEffect(focusField, []);

  // Grows with the text up to the maximum height in the stylesheet.
  useLayoutEffect(() => {
    const element = field.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${element.scrollHeight + 2}px`; // plus the border
  }, [text]);

  const canSend = cleanText(text) !== "";
  const sendText = () => {
    if (!canSend) return;
    onSend({ text: cleanText(text), gif: null });
    setText("");
    field.current?.focus(); // also keeps the keyboard of phones open
  };

  const insert = (emoji: string) => {
    const { selectionStart = text.length, selectionEnd = text.length } = field.current ?? {};
    const next = text.slice(0, selectionStart) + emoji + text.slice(selectionEnd);
    if (next.length > MAX_MESSAGE_LENGTH) return;
    setText(next);
    const caret = selectionStart + emoji.length;
    requestAnimationFrame(() => field.current?.setSelectionRange(caret, caret));
  };

  return (
    <div
      className={styles.composer}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !gifsOpen) return;
        e.stopPropagation(); // would minimize the chat
        setGifsOpen(false);
        field.current?.focus();
      }}
    >
      {gifsOpen && (
        <GifPicker
          onPick={(gif) => {
            onSend({ text: null, gif });
            setGifsOpen(false);
            focusField();
          }}
        />
      )}
      <form
        className={styles.composerRow}
        onSubmit={(e) => {
          e.preventDefault();
          sendText();
        }}
      >
        <EmojiPicker label="Insert an emoji" onPick={insert}>
          <button type="button" className={styles.iconButton} aria-label="Insert an emoji">
            <FaceSmileIcon aria-hidden="true" />
          </button>
        </EmojiPicker>
        {GIFS_ENABLED && (
          <button
            type="button"
            className={styles.iconButton}
            aria-label="Send a GIF"
            aria-expanded={gifsOpen}
            onClick={() => setGifsOpen((open) => !open)}
          >
            <GifIcon aria-hidden="true" />
          </button>
        )}
        <textarea
          ref={field}
          rows={1}
          className={`dz-input ${styles.field}`}
          placeholder={placeholder}
          aria-label={placeholder}
          maxLength={MAX_MESSAGE_LENGTH}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            sendText();
          }}
        />
        <button
          type="submit"
          className={`${styles.iconButton} ${styles.sendButton}`}
          aria-label="Send"
          disabled={!canSend}
        >
          <PaperAirplaneIcon aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}
