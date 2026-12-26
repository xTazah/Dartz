"use client";

import React, { useContext, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { prefetchPageData } from "@/app/services/backend/queries";
import { LeaveWarning, useLeaveWarningStore } from "@/app/utils/leaveWarningStore";
import { UserContext } from "../userProvider/userProvider";

// Only needed in a lobby or a drill, so it stays out of the shell every page loads.
const LeaveGameModal = dynamic(() => import("../modals/LeaveGameModal"), { ssr: false });

/**
 * Shared by the desktop and mobile navigation so both behave identically:
 * while the user is in a lobby/game or something else registered a warning
 * (see leaveWarningStore), leaving the current page asks for confirmation
 * first. Navigating to the page we are already on does not.
 *
 * Spread `linkProps(path)` on a next/link: its code is prefetched as soon as the
 * link is visible, its data once the user points at it.
 */
export function useGuardedNavigation() {
  const router = useRouter();
  const { user, inLobby } = useContext(UserContext)!;
  const [isOpen, setIsOpen] = useState(false);
  const [pendingPath, setPendingPath] = useState<string | null>(null);

  const warning = useLeaveWarningStore((s) => s.warning);
  const guarded = inLobby || warning !== null;

  // Load the modal as soon as leaving needs it, so it opens without delay. It
  // stays mounted afterwards, which lets the close animation finish.
  const [modalMounted, setModalMounted] = useState(false);
  const shownWarning = useRef<LeaveWarning | undefined>(undefined);
  useEffect(() => {
    if (!guarded) return;
    setModalMounted(true);
    // Kept while the modal fades out, after the warning is gone.
    shownWarning.current = warning ?? undefined;
  }, [guarded, warning]);

  const guard = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    // Opening a new tab or window does not leave the lobby.
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const current = window.location.pathname + window.location.search;
    if (guarded && path !== current) {
      e.preventDefault(); // stops next/link from navigating
      setPendingPath(path);
      setIsOpen(true);
    }
  };

  const linkProps = (path: string) => {
    const prefetchData = () => prefetchPageData(path, user?.id);
    return {
      href: path,
      prefetch: true,
      onClick: (e: React.MouseEvent<HTMLAnchorElement>) => guard(e, path),
      onMouseEnter: prefetchData,
      onFocus: prefetchData,
      onTouchStart: prefetchData,
    };
  };

  const cancelLeave = () => {
    setPendingPath(null);
    setIsOpen(false);
  };

  const confirmLeave = () => {
    if (pendingPath) router.push(pendingPath);
    cancelLeave();
  };

  const leaveModal = modalMounted ? (
    <LeaveGameModal isOpen={isOpen} onClose={cancelLeave} onConfirm={confirmLeave} warning={shownWarning.current} />
  ) : null;

  return { linkProps, leaveModal };
}
