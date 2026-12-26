"use client";
import * as gameServerLobby from "../services/gameServer/lobbyService";
import { joinLobbyWithPassword } from "../services/gameServer/accessService";
import { GameMode, Lobby, GameStatus, OutMode, User, Throw } from "../utils/types";
import IdGenerator from "../utils/idGenerator";
import { GAME_MODES, findGameMode } from "../utils/constants";
import { withHubToast } from "../utils/hubError";
import { toBotDifficulty } from "../gameLogic/bots";
import { dartDesignOf, sameDartDesign } from "../utils/dartDesign";

const OUT_MODES: OutMode[] = ["double", "straight", "master"];

const toOutMode = (value: unknown): OutMode =>
  OUT_MODES.includes(value as OutMode) ? (value as OutMode) : "double";

// Bots have negative ids; only 0 is never a player.
const toUserId = (value: unknown): number | null =>
  typeof value === "number" && value !== 0 ? value : null;

// Maps a ServerLobby (from the game server, camelCase JSON) to a frontend Lobby.
export function mapServerLobbyToLobby(serverLobby: any): Lobby {
  const gameMode = findGameMode(serverLobby.gameModeKey);
  return {
    id: serverLobby.id,
    players: (serverLobby.players ?? []).map((p: any) => ({
      user: {
        id: p.userId,
        username: p.username,
        initial: p.initial,
        profilePicture: p.profilePicture,
        dartColor: p.dartColor,
        dartMaterial: p.dartMaterial ?? undefined,
        flightPicture: p.flightPicture ?? null,
        bio: "",
        memberSince: new Date(),
      },
      connected: p.connected,
      score: p.score,
      throws: (p.throws ?? []).map((t: any) => ({
        score1: t.score1, multiplier1: t.multiplier1,
        score2: t.score2, multiplier2: t.multiplier2,
        score3: t.score3, multiplier3: t.multiplier3,
        scoreBefore: typeof t.scoreBefore === "number" ? t.scoreBefore : undefined,
        scoreAfter: typeof t.scoreAfter === "number" ? t.scoreAfter : undefined,
        isBust: t.isBust === true,
        legNumber: typeof t.legNumber === "number" && t.legNumber > 0 ? t.legNumber : undefined,
      })),
      legs: p.legs,
      sets: p.sets,
      controlledByUserId: toUserId(p.controlledByUserId),
      botDifficulty: toBotDifficulty(p.botDifficulty),
    })),
    spectators: (serverLobby.spectators ?? []).map((s: any) => ({
      user: {
        id: s.userId,
        username: s.username,
        initial: s.initial,
        profilePicture: s.profilePicture,
        bio: "",
        memberSince: new Date(),
      },
      connected: s.connected,
    })),
    owner: {
      id: serverLobby.ownerUserId,
      username: serverLobby.ownerUsername,
      initial: "",
      profilePicture: "",
      bio: "",
      memberSince: new Date(),
    },
    gameStatus: serverLobby.gameStatus as GameStatus,
    currentPlayerIndex: serverLobby.currentPlayerIndex,
    gameMode: gameMode ?? GAME_MODES[1], // fallback to 501
    legs: serverLobby.targetLegs,
    sets: serverLobby.targetSets,
    outMode: toOutMode(serverLobby.outMode),
    checkoutDifficulty: serverLobby.checkoutDifficulty ?? "easy",
    checkoutResetAfterThreeDarts: serverLobby.checkoutResetAfterThreeDarts === true,
    checkoutSameSetupForAll: serverLobby.checkoutSameSetupForAll !== false,
    legStarterIndex: typeof serverLobby.legStarterIndex === "number" ? serverLobby.legStarterIndex : 0,
    lastTurnUserId: toUserId(serverLobby.lastTurnUserId),
    winnerUserId: toUserId(serverLobby.winnerUserId),
    hasPassword: serverLobby.hasPassword === true,
    customData: serverLobby.currentTurnDarts
      ? { currentTurnDarts: serverLobby.currentTurnDarts }
      : undefined,
  };
}

/**
 * Joining only sends the colour of the darts, so the rest follows here if it
 * differs. A dart that looks wrong is no reason to fail joining.
 */
async function withOwnDarts(serverLobby: any, user: User): Promise<any> {
  const me = serverLobby?.players?.find((p: any) => p.userId === user!.id);
  if (!me) return serverLobby;
  const wanted = { ...dartDesignOf(user), color: me.dartColor };
  if (sameDartDesign(dartDesignOf(me), wanted)) return serverLobby;
  try {
    return await gameServerLobby.setDartDesign(serverLobby.id, wanted.material, wanted.flightPicture);
  } catch (error) {
    console.warn("Could not send the dart design", error);
    return serverLobby;
  }
}

/**
 * Thin wrapper over the game hub. Methods for user actions catch the
 * HubException the server throws when it rejects an action, show its message
 * in a toast and report success as a boolean (or null for lobby results).
 */
class LobbyHandler {
  static async getLobbyExists(lobbyId: string): Promise<boolean> {
    return gameServerLobby.checkLobbyExists(lobbyId);
  }

  static async createLobby(user: User, gameMode: GameMode): Promise<string> {
    const lobbyId = IdGenerator.generateId();
    await gameServerLobby.createLobby(
      lobbyId, user!.id, user!.username, gameMode.key
    );
    return lobbyId;
  }

  static async joinLobby(
    lobbyId: string,
    user: User
  ): Promise<Lobby | null> {
    const serverLobby = await gameServerLobby.joinLobby(
      lobbyId,
      user!.id,
      user!.username,
      user!.initial,
      user!.profilePicture,
      user!.dartColor ?? "#e42b2bff"
    );
    if (!serverLobby) return null;
    return mapServerLobbyToLobby(await withOwnDarts(serverLobby, user));
  }

  /** Rejects with the server's message when the password is wrong. */
  static async joinLobbyWithPassword(lobbyId: string, user: User, password: string): Promise<Lobby | null> {
    const serverLobby = await joinLobbyWithPassword(
      lobbyId, user!.profilePicture, user!.dartColor ?? "#e42b2bff", password
    );
    return serverLobby ? mapServerLobbyToLobby(await withOwnDarts(serverLobby, user)) : null;
  }

  static async leaveLobby(lobbyId: string, userId: number): Promise<void> {
    await gameServerLobby.leaveLobby(lobbyId, userId);
  }

  static async startGame(lobbyId: string): Promise<boolean> {
    return (await withHubToast(() => gameServerLobby.startGame(lobbyId).then(() => true), "Could not start the game.")) ?? false;
  }

  static async handlePlayerScore(
    lobbyId: string,
    userId: number,
    score: Throw
  ): Promise<boolean> {
    const result = await withHubToast(
      () =>
        gameServerLobby
          .submitThrow(lobbyId, userId, {
            score1: score.score1, multiplier1: score.multiplier1,
            score2: score.score2, multiplier2: score.multiplier2,
            score3: score.score3, multiplier3: score.multiplier3,
          })
          .then(() => true),
      "Could not submit the turn."
    );
    return result ?? false;
  }

  /** `userId` is the requesting user (owner, last thrower, or their controller). */
  static async handleUndo(lobbyId: string, userId: number): Promise<boolean> {
    return (await withHubToast(() => gameServerLobby.undoTurn(lobbyId, userId).then(() => true), "Could not undo the turn.")) ?? false;
  }

  static async changeGameMode(lobbyId: string, gameModeKey: string): Promise<boolean> {
    return (await withHubToast(() => gameServerLobby.changeGameMode(lobbyId, gameModeKey).then(() => true))) ?? false;
  }

  static async changeSetsAndLegs(lobbyId: string, sets: number, legs: number): Promise<boolean> {
    return (await withHubToast(() => gameServerLobby.changeSetsAndLegs(lobbyId, sets, legs).then(() => true))) ?? false;
  }

  static async changeOutMode(lobbyId: string, outMode: OutMode): Promise<boolean> {
    return (await withHubToast(() => gameServerLobby.changeOutMode(lobbyId, outMode).then(() => true))) ?? false;
  }

  static async changeCheckoutDifficulty(lobbyId: string, difficulty: "easy" | "medium" | "hard"): Promise<boolean> {
    return (await withHubToast(() => gameServerLobby.changeCheckoutDifficulty(lobbyId, difficulty).then(() => true))) ?? false;
  }

  static async changeCheckoutResetAfterThreeDarts(lobbyId: string, reset: boolean): Promise<boolean> {
    return (await withHubToast(() => gameServerLobby.changeCheckoutResetAfterThreeDarts(lobbyId, reset).then(() => true))) ?? false;
  }

  static async changeCheckoutSameSetupForAll(lobbyId: string, sameSetup: boolean): Promise<boolean> {
    return (await withHubToast(() => gameServerLobby.changeCheckoutSameSetupForAll(lobbyId, sameSetup).then(() => true))) ?? false;
  }

  /** Adds a local player; `password` null works only for no-auth friends. */
  static async addLocalPlayer(lobbyId: string, targetUserId: number, password: string | null): Promise<Lobby | null> {
    const serverLobby = await withHubToast(
      () => gameServerLobby.addLocalPlayer(lobbyId, targetUserId, password),
      "Could not add the local player."
    );
    return serverLobby ? mapServerLobbyToLobby(serverLobby) : null;
  }

  static async removeLocalPlayer(lobbyId: string, targetUserId: number): Promise<boolean> {
    return (await withHubToast(() => gameServerLobby.removeLocalPlayer(lobbyId, targetUserId).then(() => true), "Could not remove the player.")) ?? false;
  }

  static async voteSkip(lobbyId: string, voterUserId: number): Promise<boolean> {
    return (await withHubToast(() => gameServerLobby.voteSkipTurn(lobbyId, voterUserId).then(() => true))) ?? false;
  }

  /** Live dart positions for spectators; failures are not worth a toast. */
  static async syncCurrentTurnDarts(
    lobbyId: string,
    playerId: number,
    darts: Array<{ x: number; y: number; z: number; score?: number; multiplier?: number }>
  ): Promise<void> {
    try {
      await gameServerLobby.syncDartPositions(lobbyId, playerId, darts);
    } catch (error) {
      console.warn("Dart sync failed", error);
    }
  }
}

export default LobbyHandler;
