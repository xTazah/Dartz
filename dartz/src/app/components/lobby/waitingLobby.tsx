"use client";

import React, { useContext, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowRightOnRectangleIcon, LockClosedIcon, PlayIcon } from "@heroicons/react/24/solid";
import { DragDataType, DropZoneProps, Lobby, Player, User } from "@/app/utils/types";
import LobbyHandler from "@/app/handlers/lobbyHandler";
import { OUT_MODE_LABELS, describeFormat, isLocalPlayer } from "@/app/gameLogic/matchFormat";
import { inviteUserToLobby } from "@/app/services/gameServer/userService";
import { leaveLobby } from "@/app/services/gameServer/lobbyService";
import { UserContext } from "../userProvider/userProvider";
import DropZone from "../DragDrop/dropzone";
import styles from "@/app/styles/lobby.module.scss";
import SharePanel from "./waiting/SharePanel";
import PlayerCard from "./waiting/PlayerCard";
import AddPlayerPopover from "./waiting/AddPlayerPopover";
import ModeSettings from "./waiting/ModeSettings";
import MatchFormatSettings from "./waiting/MatchFormatSettings";

interface WaitingLobbyProps {
  lobby: Lobby;
}

/** Why the lobby can't start yet, or null when it can. */
function startBlocker(lobby: Lobby, connectedOf: (p: Player) => boolean): string | null {
  if (lobby.players.length < 1) return "Add at least one player to start.";
  const waiting = lobby.players.filter((p) => !connectedOf(p));
  if (waiting.length > 0) {
    const names = waiting.map((p) => p.user?.username ?? "A player").join(", ");
    return `Waiting for ${names} to connect.`;
  }
  return null;
}

const WaitingLobby = ({ lobby }: WaitingLobbyProps) => {
  const router = useRouter();
  const { user } = useContext(UserContext)!;
  const [starting, setStarting] = useState(false);

  const isOwner = user?.id === lobby.owner?.id;
  const players = Array.isArray(lobby.players) ? lobby.players : [];

  /** A local player is as connected as the user whose device they are on. */
  const connectedOf = (player: Player): boolean => {
    if (!isLocalPlayer(player)) return player.connected;
    const controller = players.find((p) => p.user?.id === player.controlledByUserId);
    return controller ? controller.connected : player.connected;
  };

  const blocker = startBlocker({ ...lobby, players }, connectedOf);

  const startGame = async () => {
    if (blocker || starting) return;
    setStarting(true);
    const ok = await LobbyHandler.startGame(lobby.id);
    if (!ok) setStarting(false); // on success the lobby switches to the running game
  };

  const leave = () => {
    if (user?.id !== undefined) {
      leaveLobby(lobby.id, user.id);
    }
    router.push("/");
  };

  const removeLocal = (player: Player) => {
    if (player.user) LobbyHandler.removeLocalPlayer(lobby.id, player.user.id);
  };

  const DragDropProperties: DropZoneProps = {
    dropzoneId: "lobby-dropzone",
    allowedDataTypes: [DragDataType.FRIEND],
    onDrop: (event: any): void => {
      const invited = event.active.data.current.customData as User;

      if (!invited) {
        toast.error("Invalid drop data. Please invite player manually!");
        return;
      }
      if (user) {
        inviteUserToLobby(
          lobby.id,
          invited.id,
          user.id,
          user.username,
          user.profilePicture || null,
          user.initial || user.username.charAt(0)
        );
      }
    },
  };

  const isX01 = lobby.gameMode.kind === "x01";
  const summary = [lobby.gameMode.name, isX01 ? OUT_MODE_LABELS[lobby.outMode] : null, describeFormat(lobby)]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className={styles.container}>
      <SharePanel lobbyId={lobby.id} />

      <DropZone
        dropzoneId={DragDropProperties.dropzoneId}
        allowedDataTypes={DragDropProperties.allowedDataTypes}
        onDrop={DragDropProperties.onDrop}
      >
        <section className={styles.section} aria-labelledby="lobby-players-title">
          <div className={styles.sectionHeader}>
            <h3 id="lobby-players-title" className={styles.sectionTitle}>
              Players ({players.length})
            </h3>
          </div>
          <ul className={styles.playerGrid}>
            {players.map((player) => (
              <PlayerCard
                key={player.user?.id}
                lobby={lobby}
                player={player}
                currentUserId={user?.id}
                connected={connectedOf(player)}
                onRemove={removeLocal}
              />
            ))}
            <li>
              <AddPlayerPopover lobby={lobby} user={user} />
            </li>
          </ul>
        </section>
      </DropZone>

      <section className={styles.section} aria-labelledby="lobby-settings-title">
        <div className={styles.sectionHeader}>
          <h3 id="lobby-settings-title" className={styles.sectionTitle}>
            Match settings
          </h3>
        </div>
        <p className={styles.summary}>{summary}</p>
        {!isOwner && (
          <p className={styles.readOnlyNote}>
            <LockClosedIcon aria-hidden="true" className="size-4 shrink-0" />
            Only the host can change settings
          </p>
        )}
        <div className={styles.settings}>
          <ModeSettings lobby={lobby} isOwner={isOwner} />
          <MatchFormatSettings lobby={lobby} isOwner={isOwner} />
        </div>
      </section>

      <div className={styles.actionBar}>
        <button type="button" className={styles.buttonSecondary} onClick={leave}>
          <ArrowRightOnRectangleIcon aria-hidden="true" className="size-5" />
          Leave lobby
        </button>
        {isOwner && (
          <button
            type="button"
            className={styles.buttonPrimary}
            onClick={startGame}
            disabled={!!blocker || starting}
            aria-describedby={blocker ? "lobby-start-reason" : undefined}
          >
            <PlayIcon aria-hidden="true" className="size-5" />
            {starting ? "Starting…" : "Start game"}
          </button>
        )}
        {isOwner && blocker && (
          <p id="lobby-start-reason" className={styles.startReason} role="status">
            {blocker}
          </p>
        )}
        {!isOwner && (
          <p className={styles.startReason} role="status">
            Waiting for the host to start the game.
          </p>
        )}
      </div>
    </div>
  );
};

export default WaitingLobby;
