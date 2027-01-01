"use client";

import React, { useContext } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { UserContext } from "@/app/components/userProvider/userProvider";
import { cameraIdOf } from "@/app/components/camera/device/cameraId";
import CameraCodeForm from "@/app/components/camera/device/CameraCodeForm";
import GuestPass from "@/app/components/camera/device/GuestPass";

const CameraDevice = dynamic(() => import("@/app/components/camera/device/CameraDevice"), {
  ssr: false,
  loading: () => <p className="p-6 text-center text-[var(--font-color-muted)]">Starting the camera…</p>,
});

/**
 * `/camera?id=<code>&key=<key of the player>` turns this device into the camera of that lobby, for
 * as long as the page is open. Nobody has to sign in for that. Without a code it asks for one.
 */
export default function CameraPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const id = searchParams.get("id");
  const userId = useContext(UserContext)?.user?.id;

  if (!id) return <CameraCodeForm signedIn={userId !== undefined} />;

  const device = (cameraId: string) => (
    <CameraDevice
      key={`${id}:${cameraId}`}
      lobbyId={id}
      cameraId={cameraId}
      playerKey={searchParams.get("key")}
      onStop={() => router.push(userId === undefined ? "/camera" : "/")}
    />
  );
  return userId !== undefined ? device(cameraIdOf(userId)) : <GuestPass key={id} lobbyId={id}>{device}</GuestPass>;
}
