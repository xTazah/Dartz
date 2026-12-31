"use client";

import React, { useContext } from "react";
import { DragDataType, Lobby } from "@/app/utils/types";
import { UserContext } from "../userProvider/userProvider";
import DropZone from "./dropzone";
import { inviteFriend, inviteTargetOf } from "./inviteFriend";

interface InviteDropZoneProps {
  lobby: Lobby;
  /** Only needed when several are on screen. */
  id?: string;
  children: React.ReactNode;
}

/**
 * Drop a friend here to invite them (as spectator once the game runs). The
 * friend menu offers the same without dragging, see currentLobbyStore.
 */
export default function InviteDropZone({ lobby, id = "lobby-invite", children }: InviteDropZoneProps) {
  const { user } = useContext(UserContext)!;
  const target = inviteTargetOf(lobby);

  return (
    <DropZone
      dropzoneId={id}
      allowedDataTypes={[DragDataType.FRIEND]}
      label={target.spectate ? "the running game" : "the lobby"}
      hint={(name) => (target.spectate ? `Invite ${name} to watch` : `Invite ${name} to the lobby`)}
      onDrop={({ active }) => {
        if (user) void inviteFriend(target, active.data.current!.customData.id, user);
      }}
    >
      {children}
    </DropZone>
  );
}
