"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { FaceSmileIcon, GifIcon } from "@heroicons/react/24/outline";
import { PaperAirplaneIcon } from "@heroicons/react/24/solid";
import { GIFS_ENABLED } from "@/app/services/gifs/klipy";
import { ChatDraft, MAX_MESSAGE_LENGTH } from "@/app/utils/chat";
import { drafts } from "@/app/utils/chatStore";
import EmojiPicker from "./EmojiPicker";
import GifPicker from "./GifPicker";
import styles from "./chat.module.scss";

interface ComposerProps {
  /** Identifies the chat, to keep its unsent text. */
  chatKey: string;
  placeholder: string;
  onSend: (draft: ChatDraft) => Promise<boolean>;
}

export default function Composer({ chatKey, placeholder, onSend }: ComposerProps) {
  const [text, setText] = useState(() => drafts.get(chatKey) ?? "");
  const [gifsOpen, setGifsOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (text) drafts.set(chatKey, text);
    else drafts.delete(chatKey);
  }, [chatKey, text]);

  // Focusing on touch devices would cover half of the chat with the keyboard.
  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) field.current?.focus();
  }, []);

  // Grows with the text up to the maximum height in the stylesheet.
  useLayoutEffect(() => {
    const element = field.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${element.scrollHeight + 2}px`; // plus the border
  }, [text]);

  /** The text stays in the field until it is sent, so nothing is lost if that fails. */
  const send = async (draft: ChatDraft): Promise<boolean> => {
    if (sending) return false;
    setSending(true);
    const ok = await onSend(draft);
    setSending(false);
    return ok;
  };

  const sendText = async () => {
    if (!text.trim()) return;
    if (await send({ text, gif: null })) setText("");
    field.current?.focus();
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
    <div className={styles.composer}>
      {gifsOpen && (
        <GifPicker
          disabled={sending}
          onPick={async (gif) => {
            if (await send({ text: null, gif })) setGifsOpen(false);
          }}
        />
      )}
      <form
        className={styles.composerRow}
        onSubmit={(e) => {
          e.preventDefault();
          void sendText();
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
          readOnly={sending}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            void sendText();
          }}
        />
        <button
          type="submit"
          className={`${styles.iconButton} ${styles.sendButton}`}
          aria-label="Send"
          disabled={sending || !text.trim()}
        >
          <PaperAirplaneIcon aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}
