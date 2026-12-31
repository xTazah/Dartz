"use client";

import React, { useContext, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { prefetchPageData } from "@/app/services/backend/queries";
import { LeaveWarning, useLeaveWarningStore } from "@/app/utils/leaveWarningStore";
import { UserContext } from "../userProvider/userProvider";

// Only needed in a drill, so it stays out of the shell every page loads.
const LeaveGameModal = dynamic(() => import("../modals/LeaveGameModal"), { ssr: false });

/**
 * Shared by everything in the shell that navigates: while something on the page
 * registered a warning (see leaveWarningStore), leaving that page asks for
 * confirmation first. Navigating to the page we are already on does not. A lobby
 * needs no question, it stays open in the background (see lobbySessionStore).
 *
 * Spread `linkProps(path)` on a next/link: its code is prefetched as soon as the
 * link is visible, its data once the user points at it.
 */
export function useGuardedNavigation() {
  const router = useRouter();
  const user = useContext(UserContext)?.user;
  const [isOpen, setIsOpen] = useState(false);
  const [pendingPath, setPendingPath] = useState<string | null>(null);

  // Load the modal as soon as leaving needs it, so it opens without delay. It
  // stays mounted afterwards, which lets the close animation finish.
  const warning = useLeaveWarningStore((s) => s.warning);
  const [shownWarning, setShownWarning] = useState<LeaveWarning | null>(null);
  useEffect(() => {
    if (warning) setShownWarning(warning);
  }, [warning]);

  /** True if leaving for `path` has to wait for an answer. */
  const ask = (path: string): boolean => {
    const current = window.location.pathname + window.location.search;
    if (!useLeaveWarningStore.getState().warning || path === current) return false;
    setPendingPath(path);
    setIsOpen(true);
    return true;
  };

  const navigate = (path: string) => {
    if (!ask(path)) router.push(path);
  };
  // For handlers that outlive a render, like the ones of toasts.
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;

  const linkProps = (path: string) => {
    const prefetchData = () => prefetchPageData(path, user?.id);
    return {
      href: path,
      prefetch: true,
      onClick: (e: React.MouseEvent<HTMLAnchorElement>) => {
        // Opening a new tab or window does not leave the page.
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        if (ask(path)) e.preventDefault(); // stops next/link from navigating
      },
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

  const leaveModal = shownWarning ? (
    <LeaveGameModal isOpen={isOpen} onClose={cancelLeave} onConfirm={confirmLeave} warning={shownWarning} />
  ) : null;

  return { linkProps, navigateRef, leaveModal };
}
