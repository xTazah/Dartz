"use client";

import React, { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import * as Tabs from "@radix-ui/react-tabs";
import {
  CpuChipIcon,
  DevicePhoneMobileIcon,
  EyeIcon,
  PaperAirplaneIcon,
  PlusIcon,
  XMarkIcon,
} from "@heroicons/react/24/solid";
import { isLocalPlayer } from "@/app/gameLogic/matchFormat";
import { MAX_LOBBY_PLAYERS } from "@/app/utils/constants";
import type { Lobby, User } from "@/app/utils/types";
import styles from "@/app/styles/lobby.module.scss";
import InviteTab, { useInvites } from "./InviteTab";
import LocalPlayerTab from "./LocalPlayerTab";
import BotTab from "./BotTab";
import { isFull } from "./FullNote";
import { useVisibleViewport } from "./useVisibleViewport";

interface AddPlayersProps {
  lobby: Lobby;
  user: User;
  isOwner: boolean;
}

/**
 * The empty seat after the players. It opens the one place to fill the lobby: invite people,
 * add somebody on this device, or add bots. The panel stays open, so several can be added.
 */
export default function AddPlayers({ lobby, user, isOwner }: AddPlayersProps) {
  const { invites, invite } = useInvites(lobby, user);
  const [panel, setPanel] = useState<HTMLElement | null>(null);
  useVisibleViewport(panel);

  // What the game server allows: bots for the owner, local players for everyone with a seat.
  const hasSeat = lobby.players.some((p) => p.user?.id === user?.id && !isLocalPlayer(p));
  const tabs = [
    {
      id: "invite",
      label: "Invite",
      Icon: PaperAirplaneIcon,
      content: <InviteTab lobby={lobby} invites={invites} invite={invite} />,
    },
    hasSeat && {
      id: "local",
      label: "On this device",
      Icon: DevicePhoneMobileIcon,
      content: <LocalPlayerTab lobby={lobby} isOwner={isOwner} />,
    },
    isOwner && { id: "bots", label: "Bots", Icon: CpuChipIcon, content: <BotTab lobby={lobby} /> },
  ].filter((tab) => !!tab);

  const count = lobby.players.length;
  const full = isFull(lobby);
  const SeatIcon = full ? EyeIcon : PlusIcon;

  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <button type="button" className={styles.addPlayer}>
          <span className={styles.addIcon}>
            <SeatIcon aria-hidden="true" className="size-6" />
          </span>
          <span className={styles.addTitle}>{full ? "Lobby is full" : "Add player"}</span>
          <span>{full ? "Invite people to watch" : isOwner ? "Friend, guest or bot" : "Friend or guest"}</span>
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.panelOverlay} />
        <Dialog.Content
          ref={setPanel}
          className={styles.panel}
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => {
            // Start on the choices rather than on the close button.
            const tab = (e.currentTarget as HTMLElement).querySelector<HTMLElement>('[role="tab"][data-state="active"]');
            if (!tab) return;
            e.preventDefault();
            tab.focus();
          }}
          onInteractOutside={(e) => {
            if ((e.target as Element).closest?.("[data-sonner-toaster]")) e.preventDefault();
          }}
        >
          <Tabs.Root defaultValue="invite" className={styles.panelLayout}>
            <header className={styles.panelHeader}>
              <Dialog.Title className={styles.panelTitle}>Add players</Dialog.Title>
              {tabs.length > 1 && (
                <Tabs.List className={styles.segmented} aria-label="How do they play?">
                  {tabs.map(({ id, label, Icon }) => (
                    <Tabs.Trigger key={id} value={id} className={styles.segment}>
                      <Icon aria-hidden="true" className={styles.segmentIcon} />
                      <span className={styles.segmentLabel}>{label}</span>
                    </Tabs.Trigger>
                  ))}
                </Tabs.List>
              )}
              <Dialog.Close className={styles.iconButton} aria-label="Close">
                <XMarkIcon aria-hidden="true" className="size-6" />
              </Dialog.Close>
            </header>
            {tabs.map(({ id, content }) => (
              <Tabs.Content key={id} value={id} className={styles.panelBody}>
                {content}
              </Tabs.Content>
            ))}
            <footer className={styles.panelFooter}>
              <span role="status">
                {count} of {MAX_LOBBY_PLAYERS} players
              </span>
              <Dialog.Close className={`${styles.actionButton} ${styles.primary}`}>Done</Dialog.Close>
            </footer>
          </Tabs.Root>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
