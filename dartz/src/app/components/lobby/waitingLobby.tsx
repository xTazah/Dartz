"use client";

import React, { useContext, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRightOnRectangleIcon, LockClosedIcon, PlayIcon } from "@heroicons/react/24/solid";
import { Lobby, Player } from "@/app/utils/types";
import LobbyHandler from "@/app/handlers/lobbyHandler";
import { OUT_MODE_LABELS, describeFormat, isLocalPlayer } from "@/app/gameLogic/matchFormat";
import { hasBots, isBot } from "@/app/gameLogic/bots";
import { MAX_LOBBY_PLAYERS } from "@/app/utils/constants";
import { removeBot } from "@/app/services/gameServer/botService";
import { leaveLobbyForGood } from "@/app/utils/lobbySessionStore";
import { UserContext } from "../userProvider/userProvider";
import InviteDropZone from "../DragDrop/inviteDropZone";
import styles from "@/app/styles/lobby.module.scss";
import LobbyShare from "./waiting/LobbyShare";
import SortablePlayerGrid from "./waiting/SortablePlayerGrid";
import AddPlayers from "./waiting/AddPlayers";
import CameraCard from "./waiting/CameraCard";
import BotNote from "./waiting/BotNote";
import ModeSettings from "./waiting/ModeSettings";
import MatchFormatSettings from "./waiting/MatchFormatSettings";
import LobbyPasswordSettings from "./waiting/LobbyPasswordSettings";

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
      void leaveLobbyForGood(lobby.id, user.id);
    }
    router.push("/");
  };

  const removePlayer = (player: Player) => {
    if (!player.user) return;
    if (isBot(player)) removeBot(lobby.id, player.user.id);
    else LobbyHandler.removeLocalPlayer(lobby.id, player.user.id);
  };

  const isX01 = lobby.gameMode.kind === "x01";
  const summary = [lobby.gameMode.name, isX01 ? OUT_MODE_LABELS[lobby.outMode] : null, describeFormat(lobby)]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className={styles.container}>
      <InviteDropZone lobby={lobby}>
        <section className={styles.section} aria-labelledby="lobby-players-title">
          <LobbyShare lobbyId={lobby.id} />
          <div className={styles.sectionHeader}>
            <h3 id="lobby-players-title" className={styles.sectionTitle}>
              Players ({players.length} of {MAX_LOBBY_PLAYERS})
            </h3>
          </div>
          <SortablePlayerGrid
            lobby={lobby}
            players={players}
            currentUserId={user?.id}
            connectedOf={connectedOf}
            onRemove={removePlayer}
          >
            <li>
              <AddPlayers lobby={lobby} user={user} isOwner={isOwner} />
            </li>
          </SortablePlayerGrid>
          {hasBots(lobby) && (
            <div className="mt-4">
              <BotNote />
            </div>
          )}
        </section>
      </InviteDropZone>

      <CameraCard lobby={lobby} meId={user?.id} />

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
          <LobbyPasswordSettings lobby={lobby} isOwner={isOwner} />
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
