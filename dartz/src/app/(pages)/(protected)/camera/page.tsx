"use client";

import React, { useContext, useEffect } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { UserContext } from "@/app/components/userProvider/userProvider";

const CameraDevice = dynamic(() => import("@/app/components/camera/device/CameraDevice"), {
  ssr: false,
  loading: () => <p className="text-center text-[var(--font-color-muted)]">Starting the camera…</p>,
});

/** `/camera?id=<code>&key=<key of the player>` turns this device into the camera of that lobby, for as long as the page is open. */
export default function CameraPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const id = searchParams.get("id");
  const user = useContext(UserContext)!.user;

  useEffect(() => {
    if (!id) router.replace("/");
  }, [id, router]);

  return id && user ? <CameraDevice key={`${id}:${user.id}`} lobbyId={id} playerKey={searchParams.get("key")} user={user} /> : null;
}
