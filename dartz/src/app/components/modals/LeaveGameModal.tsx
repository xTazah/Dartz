import React from "react";
import { Modal, ModalContent, ModalHeader, ModalBody, ModalFooter } from "@nextui-org/react";
import { ExclamationTriangleIcon } from "@heroicons/react/24/solid";
import type { LeaveWarning } from "@/app/utils/leaveWarningStore";

interface LeaveGameModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  warning: LeaveWarning;
}

// Native buttons: NextUI's miss taps on some phones, and so does its close button.
const BUTTON = "min-h-[44px] px-4 rounded-xl text-sm font-semibold transition-colors";

export default function LeaveGameModal({ isOpen, onClose, onConfirm, warning }: LeaveGameModalProps) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} backdrop="blur" hideCloseButton>
      <ModalContent className="bg-[var(--component-background)] text-[rgb(var(--foreground-rgb))]">
        <ModalHeader className="flex gap-2 items-center">
          <ExclamationTriangleIcon className="w-6 h-6 shrink-0 text-warning" aria-hidden="true" />
          {warning.title}
        </ModalHeader>
        <ModalBody>
          <p>{warning.message}</p>
          {warning.hint && <p className="text-sm text-[var(--font-color-muted)]">{warning.hint}</p>}
        </ModalBody>
        <ModalFooter>
          <button
            type="button"
            className={`${BUTTON} hover:bg-[var(--component-background-hover)]`}
            onClick={onClose}
          >
            Stay
          </button>
          <button type="button" className={`${BUTTON} bg-red-600 text-white hover:bg-red-700`} onClick={onConfirm}>
            {warning.confirmLabel}
          </button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
