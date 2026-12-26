import React from "react";
import { Modal, ModalContent, ModalHeader, ModalBody, ModalFooter, Button } from "@nextui-org/react";
import { ExclamationTriangleIcon } from "@heroicons/react/24/solid";
import type { LeaveWarning } from "@/app/utils/leaveWarningStore";

interface LeaveGameModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  /** Lobby wording by default. */
  warning?: LeaveWarning;
}

const LOBBY_WARNING: LeaveWarning = {
  title: "Leave this page?",
  message: "You will be shown as disconnected, but you keep your place in the lobby.",
  hint: "You can come back with the lobby code. If you are playing in a running game, the dashboard also shows a Rejoin button.",
  confirmLabel: "Leave page",
};

export default function LeaveGameModal({ isOpen, onClose, onConfirm, warning = LOBBY_WARNING }: LeaveGameModalProps) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} backdrop="blur">
      <ModalContent className="bg-[var(--component-background)] text-[rgb(var(--foreground-rgb))]">
        <ModalHeader className="flex gap-2 items-center">
          <ExclamationTriangleIcon className="w-6 h-6 text-warning" />
          {warning.title}
        </ModalHeader>
        <ModalBody>
          <p>{warning.message}</p>
          {warning.hint && <p className="text-sm text-[var(--font-color-muted)]">{warning.hint}</p>}
        </ModalBody>
        <ModalFooter>
          <Button
            variant="light"
            onPress={onClose}
            className="text-[rgb(var(--foreground-rgb))] data-[hover=true]:bg-[var(--component-background-hover)]"
          >
            Stay
          </Button>
          <Button className="bg-red-600 text-white" onPress={onConfirm}>
            {warning.confirmLabel}
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
