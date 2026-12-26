"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Frame } from "@/app/vision/types";
import { isCameraSupported } from "./cameraStore";

export type CameraError = "unsupported" | "denied" | "missing" | "busy" | "failed";
export type StreamStatus = "off" | "starting" | "live" | "error";

export interface CameraDevice {
  id: string;
  label: string;
}

interface Options {
  enabled: boolean;
  deviceId?: string;
  deviceLabel?: string;
}

/** Long side of the frames the engine gets. More pixels cost time without moving the tip any closer. */
const FRAME_SIDE = 1280;

const errorOf = (error: unknown): CameraError => {
  switch ((error as DOMException)?.name) {
    case "NotAllowedError":
    case "SecurityError":
      return "denied";
    case "NotFoundError":
    case "OverconstrainedError":
      return "missing";
    case "NotReadableError":
    case "AbortError":
      return "busy";
    default:
      return "failed";
  }
};

async function listCameras(): Promise<CameraDevice[]> {
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices
    .filter((d) => d.kind === "videoinput" && d.deviceId)
    .map((d, i) => ({ id: d.deviceId, label: d.label || `Camera ${i + 1}` }));
}

function openCamera(deviceId?: string): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: "environment" } }),
      width: { ideal: 1280 },
      height: { ideal: 720 },
    },
  });
}

/** Opens the wanted camera, or any other one when it is gone or has got a new id. */
async function openWantedCamera(deviceId?: string, label?: string): Promise<MediaStream> {
  if (!deviceId) return openCamera();
  try {
    return await openCamera(deviceId);
  } catch (error) {
    if (errorOf(error) !== "missing") throw error;
    const stream = await openCamera();
    const renamed = (await listCameras()).find((c) => c.label === label);
    if (!renamed || stream.getVideoTracks()[0]?.getSettings().deviceId === renamed.id) return stream;
    stream.getTracks().forEach((t) => t.stop());
    return openCamera(renamed.id);
  }
}

/** The camera picture while `enabled`, attached to the <video> that gets `videoRef`. Keeps the screen awake. */
export function useCameraStream({ enabled, deviceId, deviceLabel }: Options) {
  const [status, setStatus] = useState<StreamStatus>("off");
  const [error, setError] = useState<CameraError | null>(null);
  const [devices, setDevices] = useState<CameraDevice[]>([]);
  const [activeDevice, setActiveDevice] = useState<CameraDevice | null>(null);
  const [aspect, setAspect] = useState(16 / 9);
  const [attempt, setAttempt] = useState(0);

  const video = useRef<HTMLVideoElement | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);

  const attach = useCallback(() => {
    const element = video.current;
    if (!element || element.srcObject === stream.current) return;
    element.srcObject = stream.current;
    if (stream.current) void element.play().catch(() => {});
  }, []);

  const videoRef = useCallback(
    (element: HTMLVideoElement | null) => {
      video.current = element;
      attach();
    },
    [attach]
  );

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    if (!enabled) return;
    if (!isCameraSupported()) {
      setError("unsupported");
      setStatus("error");
      return;
    }

    let stale = false;
    setError(null);
    setStatus("starting");
    openWantedCamera(deviceId, deviceLabel)
      .then(async (opened) => {
        if (stale) return opened.getTracks().forEach((t) => t.stop());
        stream.current = opened;
        const track = opened.getVideoTracks()[0];
        // Unplugged, or taken away by the system.
        track.addEventListener("ended", () => {
          if (stale) return;
          setError("busy");
          setStatus("error");
        });
        attach();
        setActiveDevice({ id: track.getSettings().deviceId ?? "", label: track.label });
        setStatus("live");
        const cameras = await listCameras(); // labels are only readable once access is granted
        if (!stale) setDevices(cameras);
      })
      .catch((e) => {
        if (stale) return;
        setError(errorOf(e));
        setStatus("error");
      });

    return () => {
      stale = true;
      stream.current?.getTracks().forEach((t) => t.stop());
      stream.current = null;
      attach();
      setStatus("off");
    };
  }, [enabled, deviceId, deviceLabel, attempt, attach]);

  // iOS ends the camera while the app is in the background.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (stream.current?.getVideoTracks()[0]?.readyState === "ended") retry();
      else void video.current?.play().catch(() => {});
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [retry]);

  useWakeLock(status === "live");

  /** Changes when the phone is turned, too. */
  const onVideoResize = useCallback((e: React.SyntheticEvent<HTMLVideoElement>) => {
    const { videoWidth, videoHeight } = e.currentTarget;
    if (videoWidth && videoHeight) setAspect(videoWidth / videoHeight);
  }, []);

  const grab = useCallback((): Frame | null => {
    const element = video.current;
    if (!element || !stream.current || element.readyState < 2 || !element.videoWidth) return null;
    const scale = Math.min(1, FRAME_SIDE / Math.max(element.videoWidth, element.videoHeight));
    const width = Math.round(element.videoWidth * scale);
    const height = Math.round(element.videoHeight * scale);
    canvas.current ??= document.createElement("canvas");
    if (canvas.current.width !== width) canvas.current.width = width;
    if (canvas.current.height !== height) canvas.current.height = height;
    const context = canvas.current.getContext("2d", { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(element, 0, 0, width, height);
    return context.getImageData(0, 0, width, height);
  }, []);

  return {
    status,
    error,
    devices,
    activeDevice,
    aspect,
    grab,
    retry,
    videoProps: { ref: videoRef, onLoadedMetadata: onVideoResize, onResize: onVideoResize },
  };
}

export type CameraStream = ReturnType<typeof useCameraStream>;

/** The browser drops the lock whenever the page is hidden, so it is taken again on return. */
function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let stale = false;
    const acquire = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (stale) void next.release();
        else lock = next;
      } catch {
        // Low battery mode refuses it; the screen then just dims.
      }
    };
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      stale = true;
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release();
    };
  }, [active]);
}
