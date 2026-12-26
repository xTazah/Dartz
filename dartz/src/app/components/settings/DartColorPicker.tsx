"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { DART_MATERIALS, DartDesign, DartMaterial } from "@/app/utils/dartDesign";
import { Segmented } from "./controls";
import FlightPicturePicker from "./FlightPicturePicker";
import styles from "@/app/styles/settings.module.scss";

// three.js is by far the heaviest dependency; load it after the page is visible.
const DartPreview = dynamic(() => import("./DartPreview"), { ssr: false });

// Preset dart colors
const DART_COLOR_PRESETS = [
  { name: "Silver", color: "#C0C0C0" },
  { name: "Gold", color: "#FFD700" },
  { name: "Red", color: "#DC143C" },
  { name: "Blue", color: "#1E90FF" },
  { name: "Green", color: "#32CD32" },
  { name: "Purple", color: "#9370DB" },
  { name: "Orange", color: "#FF8C00" },
  { name: "Pink", color: "#FF69B4" },
];

interface DartColorPickerProps {
  design: DartDesign;
  onChange: (design: DartDesign) => void;
  showInfo?: boolean;
}

/**
 * Colour, material and flight picture of the darts, with a 3D preview.
 * Can be used in both settings page and signup flow
 */
export default function DartColorPicker({
  design,
  onChange,
  showInfo = false,
}: DartColorPickerProps) {
  const uid = useId();
  const selectedColor = design.color;
  const setColor = (color: string) => onChange({ ...design, color });

  // Mount the 3D preview once its box is on screen, pause it when scrolled away.
  const previewRef = useRef<HTMLDivElement>(null);
  const [previewVisible, setPreviewVisible] = useState(false);
  const [previewMounted, setPreviewMounted] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      setPreviewVisible(entry.isIntersecting);
      if (entry.isIntersecting) setPreviewMounted(true);
    });
    observer.observe(previewRef.current!);
    return () => observer.disconnect();
  }, []);

  return (
    <div className={styles.colorPickerContainer}>
      {/* 3D Dart Preview */}
      <div ref={previewRef} className={styles.dartPreview}>
        {previewMounted && <DartPreview design={design} active={previewVisible} />}
      </div>

      {showInfo && (
        <p className={styles.colorInfo}>
          💡 You can change this later in Settings
        </p>
      )}

      <div className={styles.colorSelection}>
        <h3 className={styles.colorTitle} id={`${uid}-material`}>Barrel material</h3>
        <Segmented<DartMaterial>
          labelledBy={`${uid}-material`}
          value={design.material}
          onChange={(material) => onChange({ ...design, material })}
          options={[...DART_MATERIALS]}
        />
      </div>

      {/* Color Selection */}
      <div className={styles.colorSelection}>
        <h3 className={styles.colorTitle}>Colour</h3>

        {/* Preset Colors */}
        <div className={styles.colorPresets} role="group" aria-label="Preset dart colours">
          {DART_COLOR_PRESETS.map((preset) => (
            <button
              key={preset.name}
              type="button"
              aria-label={preset.name}
              aria-pressed={selectedColor === preset.color}
              className={`${styles.colorPresetButton} ${
                selectedColor === preset.color ? styles.selected : ""
              }`}
              style={{ backgroundColor: preset.color }}
              onClick={() => setColor(preset.color)}
              title={preset.name}
            >
              {selectedColor === preset.color && (
                <span className={styles.checkmark} aria-hidden="true">✓</span>
              )}
            </button>
          ))}
        </div>

        {/* Custom Color Picker */}
        <div className={styles.customColorContainer}>
          <label className={styles.customColorLabel}>
            Custom colour:
            <input
              type="color"
              aria-label="Custom dart colour"
              value={selectedColor.slice(0, 7)}
              onChange={(e) => setColor(e.target.value)}
              className={styles.customColorInput}
            />
          </label>
        </div>
      </div>

      <div className={styles.colorSelection}>
        <h3 className={styles.colorTitle} id={`${uid}-picture`}>Picture on the flights</h3>
        <FlightPicturePicker
          labelledBy={`${uid}-picture`}
          picture={design.flightPicture}
          onChange={(flightPicture) => onChange({ ...design, flightPicture })}
        />
      </div>
    </div>
  );
}
