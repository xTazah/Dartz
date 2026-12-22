"use client";

import React, { useContext, useState } from "react";
import { useRouter } from "next/navigation";
import { useDisclosure } from "@nextui-org/react";
import { UserContext } from "../userProvider/userProvider";
import LeaveGameModal from "../modals/LeaveGameModal";

/**
 * Shared by the desktop and mobile navigation so both behave identically:
 * while the user is in a lobby/game, leaving the current page asks for
 * confirmation first. Navigating to the page we are already on does not.
 */
export function useGuardedNavigation() {
  const router = useRouter();
  const { inLobby } = useContext(UserContext)!;
  const { isOpen, onOpen, onClose } = useDisclosure();
  const [pendingPath, setPendingPath] = useState<string | null>(null);

  const navigate = (path: string) => {
    const current = window.location.pathname + window.location.search;
    if (inLobby && path !== current) {
      setPendingPath(path);
      onOpen();
    } else {
      router.push(path);
    }
  };

  const cancelLeave = () => {
    setPendingPath(null);
    onClose();
  };

  const confirmLeave = () => {
    if (pendingPath) router.push(pendingPath);
    cancelLeave();
  };

  const leaveModal = (
    <LeaveGameModal isOpen={isOpen} onClose={cancelLeave} onConfirm={confirmLeave} />
  );

  return { navigate, leaveModal };
}
