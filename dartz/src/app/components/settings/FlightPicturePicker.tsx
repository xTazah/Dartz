"use client";

import React, { useEffect, useRef, useState } from "react";
import { PhotoIcon } from "@heroicons/react/24/outline";
import { fileToFlightPicture } from "@/app/utils/shrinkPicture";
import styles from "@/app/styles/settings.module.scss";

interface FlightPicturePickerProps {
  picture: string | null;
  onChange: (picture: string | null) => void;
  labelledBy: string;
}

export default function FlightPicturePicker({ picture, onChange, labelledBy }: FlightPicturePickerProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The design may have changed while a picture was being prepared.
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // choosing the same file again should work
    if (!file) return;
    setProcessing(true);
    setError(null);
    try {
      onChangeRef.current(await fileToFlightPicture(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't use that image.");
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div role="group" aria-labelledby={labelledBy}>
      <div className={styles.flightPicture}>
        <span className={styles.flightPictureThumb}>
          {picture ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={picture} alt="Current flight picture" />
          ) : (
            <PhotoIcon className="w-5 h-5" aria-hidden="true" />
          )}
        </span>
        <input ref={fileInput} type="file" accept="image/*" onChange={handleFile} className="hidden" />
        <button
          type="button"
          className={styles.secondaryButton}
          disabled={processing}
          onClick={() => fileInput.current?.click()}
        >
          {processing ? "Preparing..." : picture ? "Change picture" : "Choose picture"}
        </button>
        {picture && (
          <button
            type="button"
            className={styles.ghostButton}
            disabled={processing}
            onClick={() => {
              setError(null);
              onChange(null);
            }}
          >
            Remove
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className={styles.flightPictureError}>
          {error}
        </p>
      )}
    </div>
  );
}
