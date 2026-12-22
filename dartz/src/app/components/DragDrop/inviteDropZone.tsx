"use client";

import React, { useContext, useEffect } from "react";
import { DragDataType, Lobby } from "@/app/utils/types";
import { useCurrentLobbyStore } from "@/app/utils/currentLobbyStore";
import { UserContext } from "../userProvider/userProvider";
import DropZone from "./dropzone";
import { inviteFriend, inviteTargetOf } from "./inviteFriend";

/**
 * Drop a friend here to invite them (as spectator once the game runs). Also
 * publishes the lobby so the friend menu offers the same without dragging.
 */
export default function InviteDropZone({ lobby, children }: { lobby: Lobby; children: React.ReactNode }) {
  const { user } = useContext(UserContext)!;
  const target = inviteTargetOf(lobby);

  useEffect(() => {
    useCurrentLobbyStore.setState({ target: inviteTargetOf(lobby) });
  }, [lobby]);
  useEffect(() => () => useCurrentLobbyStore.setState({ target: null }), []);

  return (
    <DropZone
      dropzoneId="lobby-invite"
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
