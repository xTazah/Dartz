"use client";

import React, { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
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
  selectedColor: string;
  onColorChange: (color: string) => void;
  showInfo?: boolean;
}

/**
 * DartColorPicker component with 3D preview
 * Can be used in both settings page and signup flow
 */
export default function DartColorPicker({
  selectedColor,
  onColorChange,
  showInfo = false,
}: DartColorPickerProps) {
  const [customColor, setCustomColor] = useState(selectedColor);

  // Keep the custom swatch in sync when the parent resets the colour (e.g. Discard).
  useEffect(() => {
    setCustomColor(selectedColor);
  }, [selectedColor]);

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

  const handlePresetClick = (color: string) => {
    setCustomColor(color);
    onColorChange(color);
  };

  const handleCustomColorChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const color = e.target.value;
    setCustomColor(color);
    onColorChange(color);
  };

  return (
    <div className={styles.colorPickerContainer}>
      {/* 3D Dart Preview */}
      <div ref={previewRef} className={styles.dartPreview}>
        {previewMounted && <DartPreview color={selectedColor} active={previewVisible} />}
      </div>

      {/* Color Selection */}
      <div className={styles.colorSelection}>
        <h3 className={styles.colorTitle}>Choose your dart colour</h3>
        
        {showInfo && (
          <p className={styles.colorInfo}>
            💡 You can change this later in Settings
          </p>
        )}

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
              onClick={() => handlePresetClick(preset.color)}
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
              value={customColor}
              onChange={handleCustomColorChange}
              className={styles.customColorInput}
            />
          </label>
        </div>
      </div>
    </div>
  );
}
