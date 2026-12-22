import React from "react";
import { Modal, ModalContent, ModalHeader, ModalBody, ModalFooter, Button } from "@nextui-org/react";
import { ExclamationTriangleIcon } from "@heroicons/react/24/solid";

interface LeaveGameModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export default function LeaveGameModal({ isOpen, onClose, onConfirm }: LeaveGameModalProps) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} backdrop="blur" className="dark">
      <ModalContent className="bg-[var(--component-background)] text-[var(--font-color)]">
        <ModalHeader className="flex gap-2 items-center">
          <ExclamationTriangleIcon className="w-6 h-6 text-warning" />
          Leave this page?
        </ModalHeader>
        <ModalBody>
          <p>
            You will be shown as disconnected, but you keep your place in the lobby.
          </p>
          <p className="text-sm text-default-500">
            You can come back with the lobby code. If you are playing in a running game, the
            dashboard also shows a Rejoin button.
          </p>
        </ModalBody>
        <ModalFooter>
          <Button variant="light" onPress={onClose}>
            Stay
          </Button>
          <Button color="danger" onPress={onConfirm}>
            Leave page
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
