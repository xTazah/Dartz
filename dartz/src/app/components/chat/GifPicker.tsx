"use client";

import React, { useEffect, useRef, useState } from "react";
import { findGifs, GifResult, registerGifShare } from "@/app/services/gifs/klipy";
import { ChatGif } from "@/app/utils/chat";
import styles from "./chat.module.scss";

const SEARCH_DELAY_MS = 400;

interface GifPickerProps {
  onPick: (gif: ChatGif) => void;
  disabled: boolean;
}

/** GIF search above the message field; shows popular GIFs until something is typed. */
export default function GifPicker({ onPick, disabled }: GifPickerProps) {
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<GifResult[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const running = useRef<AbortController | null>(null);

  const load = async (query: string, pos: string | null) => {
    running.current?.abort();
    const controller = new AbortController();
    running.current = controller;
    setStatus("loading");
    try {
      const page = await findGifs(query, pos, controller.signal);
      if (controller.signal.aborted) return;
      setResults((previous) => (pos ? [...previous, ...page.results] : page.results));
      setNext(page.next);
      setStatus("ready");
    } catch (error) {
      if (controller.signal.aborted) return;
      console.warn("Could not load GIFs", error);
      setStatus("error");
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => setSearch(input.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [input]);

  useEffect(() => {
    setResults([]);
    setNext(null);
    void load(search, null);
    return () => running.current?.abort();
  }, [search]);

  const pick = (result: GifResult) => {
    registerGifShare(result.id, search);
    onPick(result.gif);
  };

  return (
    <section className={styles.gifPicker} aria-label="GIFs">
      {/* The placeholder and the mark below are KLIPY's terms of use. */}
      <input
        type="search"
        className="dz-input"
        placeholder="Search KLIPY"
        aria-label="Search GIFs on KLIPY"
        autoFocus
        value={input}
        onChange={(e) => setInput(e.target.value)}
      />
      <div className={styles.gifResults}>
        <div className={styles.gifGrid}>
          {results.map((result, i) => (
            <button
              key={`${result.id}-${i}`}
              type="button"
              disabled={disabled}
              onClick={() => pick(result)}
              aria-label={`Send GIF: ${result.gif.title ?? "untitled"}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={result.previewUrl} alt="" loading="lazy" decoding="async" />
            </button>
          ))}
        </div>
        <div role="status" className={styles.gifStatus}>
          {status === "loading" && "Loading GIFs…"}
          {status === "ready" && results.length === 0 && "No GIFs found."}
          {status === "error" && "GIFs can't be loaded right now."}
        </div>
        {status === "error" && (
          <button type="button" className={styles.textButton} onClick={() => load(search, next)}>
            Try again
          </button>
        )}
        {status === "ready" && next && results.length > 0 && (
          <button type="button" className={styles.textButton} onClick={() => load(search, next)}>
            Show more
          </button>
        )}
      </div>
      <p className={styles.gifCredit}>Powered by KLIPY</p>
    </section>
  );
}
