import { DragEndEvent } from "@dnd-kit/core";
import type { ComponentType, ReactNode, SVGProps } from "react";

//user that is received by an api call
export type User = {
  id: number;
  username: string;
  profilePicture: string;
  bio: string;
  memberSince: Date; // ISO date string
  initial: string;
  dartColor?: string; // Hex color code for dart customization
  dartMaterial?: string; // see dartDesign.ts
  flightPicture?: string | null; // data URL
  allowNoAuth?: boolean; // Allow friends to add as local player without password
  token?: string; // JWT for the SignalR connection (kept in memory only)
} | null;

//Player Throws
export type Throw = {
  score1: number;
  multiplier1: Multiplier;
  score2: number;
  multiplier2: Multiplier;
  score3: number;
  multiplier3: Multiplier;
  /** Score (or sequence target) before this turn; set by the game server. */
  scoreBefore?: number;
  scoreAfter?: number;
  /** X01 bust (recorded by the server as an all-zero throw). */
  isBust?: boolean;
  /** 1-based, match-wide leg number this turn belongs to. */
  legNumber?: number;
};

//player that is used inside a lobby
export type Player = ConnectedPlayer & {
  score: number;
  throws: Throw[];
  legs: number;
  sets: number;
  /** Set when this is a local player throwing on another user's device. */
  controlledByUserId: number | null;
  /** Set for server-controlled bots; their user id is negative and has no account. */
  botDifficulty?: BotDifficulty | null;
  /** Another device that reads the darts of this player and of the local players on their device. */
  cameraId?: string | null;
  /** The connection this player's device was last seen on. */
  connectionId?: string | null;
};

export type BotDifficulty = "easy" | "medium" | "hard" | "pro";

export type ConnectedPlayer = {
  user: User;
  connected: boolean; //in case someone disconnects he doesnt get kicked out of lobby but remains as disconnected
};

export enum GameStatus {
  Waiting,
  Running,
  Finished,
}

export enum Multiplier {
  Single = 1,
  Double = 2,
  Tripple = 3,
}

export type Lobby = {
  id: string;
  players: Player[]; //actual players
  spectators: ConnectedPlayer[]; //spectators that join while game is already running
  owner: User;
  gameStatus: GameStatus;
  currentPlayerIndex: number;
  gameMode: GameMode;
  /** Target legs (per set when sets > 0). With sets == 0, 0 or 1 = single leg. */
  legs: number;
  /** Target sets; 0 = no sets. */
  sets: number;
  /** X01 finishing rule; Checkout Training always uses double-out. */
  outMode: OutMode;
  checkoutDifficulty: CheckoutDifficulty;
  checkoutResetAfterThreeDarts: boolean;
  checkoutSameSetupForAll: boolean;
  /** Index of the player who threw first in the current leg. */
  legStarterIndex: number;
  /** User id of the player whose turn was submitted last (null = nothing to undo). */
  lastTurnUserId: number | null;
  winnerUserId: number | null;
  /** Joining needs a password (the password itself never reaches clients). */
  hasPassword?: boolean;
  /** Devices that joined only to read the darts. */
  cameras?: LobbyCamera[];
  customData?: Record<string, any>; // game-specific data
};

export type CameraStatus = "starting" | "ready" | "blocked" | "lost" | "paused";

/** A dart or the emptied board, as reported by a camera in the lobby. */
export type CameraEvent = {
  /** Grows with every event of a camera. */
  seq: number;
  /** The turn it happened in, see turnKeyOf. */
  turn: string;
  type: "dart" | "cleared";
  x: number;
  y: number;
  score: number;
  multiplier: number;
  confidence: number;
  alternatives: { score: number; multiplier: number }[];
};

export type LobbyCamera = {
  id: string;
  /** The account the device is signed in with, which may well be one of the players; 0 without one. */
  userId: number;
  username: string;
  connected: boolean;
  status: CameraStatus;
  dartsInBoard: number;
  /** Ids of players who would like to use it and wait for an answer on the camera. */
  requests: number[];
  /** Of the current turn only. */
  events: CameraEvent[];
};

/** X01 finishing rule: double out, straight out, or master out (double or treble). */
export type OutMode = "double" | "straight" | "master";

// Dart position data synced for real-time display to all players
export interface CurrentTurnDarts {
  playerId: number;
  darts: Array<{ 
    x: number; 
    y: number; 
    z: number;
    score?: number;
    multiplier?: Multiplier;
  }>;
}

export type GameModeKey = "301" | "501" | "701" | "around-the-clock" | "double-training" | "checkout-training";
export type CheckoutDifficulty = "easy" | "medium" | "hard";

export interface GameMode {
  key: GameModeKey;
  name: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  /** "x01" counts down; "sequence" works through targets; checkout-training starts on a random finish. */
  kind: "x01" | "sequence" | "checkout-training";
  /** Starting score for X01 modes. */
  startScore?: number;
}

export interface LobbyInvite {
  key: string;
  lobbyId: string;
  senderUserId: number;
  senderUsername: string;
  senderProfilePicture?: string | null;
  senderInitial: string;
}

export interface FriendRequest {
  key: string;
  senderUserId: number;
  senderUsername: string;
}

export interface FriendlistUser {
  user: User;
  online: boolean;
  openLobbyInvites?: LobbyInvite[];
  openFriendRequests?: FriendRequest[];
}

export enum DragDataType {
  FRIEND = "FRIEND",
  PLAYER = "PLAYER",
  OTHER = "OTHER",
}

export interface DropZoneProps {
  dropzoneId: string;
  allowedDataTypes: DragDataType[];
  /** Name read out to screen readers. */
  label: string;
  onDrop: (event: DragEndEvent) => void;
}

export interface DragPayload {
  type: DragDataType;
  /** Shown in the drag overlay and hints. */
  label: string;
  picture?: string | null;
  customData?: any;
}

export interface DraggableProps {
  /** Unique across all draggables, so prefix it with the kind (`friend-3`). */
  id: string;
  data: DragPayload;
  children: ReactNode;
  className?: string; // allow styling
}

export interface ApiResponse<T> {
  data: any;
  status: number;
  error?: string;
}

// Match submission payload (sent to backend when game finishes)
export interface MatchSubmissionPayload {
  gameModeKey: string;
  sets: number;
  legs: number;
  winnerPlayerId: number;
  startedAt: string; // ISO date string
  finishedAt: string; // ISO date string
  players: MatchSubmissionPlayer[];
}

export interface MatchSubmissionPlayer {
  playerId: number;
  playerIndex: number;
  finalSets: number;
  finalLegs: number;
  throws: MatchSubmissionThrow[];
}

export interface MatchSubmissionThrow {
  score1: number;
  multiplier1: number;
  score2: number;
  multiplier2: number;
  score3: number;
  multiplier3: number;
}

// Match history entry (received from backend)
export interface MatchHistoryEntry {
  matchId: number;
  gameModeKey: string;
  finishedAt: string;
  winnerUsername: string;
  winnerPlayerId: number;
  sets: number;
  legs: number;
  players: MatchHistoryPlayer[];
}

export interface MatchHistoryPlayer {
  playerId: number;
  username: string;
  initial: string;
  finalSets: number;
  finalLegs: number;
  average: number;
}

// Full match detail (for replay)
export interface MatchDetail {
  matchId: number;
  gameModeKey: string;
  sets: number;
  legs: number;
  startedAt: string;
  finishedAt: string;
  winnerPlayerId: number;
  winnerUsername: string;
  players: MatchDetailPlayer[];
  matchLegs: MatchDetailLeg[];
}

export interface MatchDetailPlayer {
  playerId: number;
  username: string;
  initial: string;
  playerIndex: number;
  finalSets: number;
  finalLegs: number;
}

export interface MatchDetailLeg {
  legNumber: number;
  winnerPlayerId: number | null;
  turns: MatchDetailTurn[];
}

export interface MatchDetailTurn {
  turnNumber: number;
  playerId: number;
  username: string;
  scoreBefore: number;
  scoreAfter: number;
  totalPoints: number;
  isBust: boolean;
  darts: MatchDetailDart[];
}

export interface MatchDetailDart {
  dartNumber: number;
  baseScore: number;
  multiplier: number;
}

// Player statistics (precomputed)
export interface PlayerStatsResponse {
  playerId: number;
  username: string;
  totalMatches: number;
  totalWins: number;
  winRate: number;
  totalLegs: number;
  totalLegsWon: number;
  overallAverage: number;
  totalDarts: number;
  highestTurnScore: number;
  count100Plus: number;
  count140Plus: number;
  count180s: number;
  totalBusts: number;
  totalCheckoutAttempts: number;
  totalCheckouts: number;
  checkoutRate: number;
  highestCheckout: number;
  bestLegDarts: number | null;
  bestMatchAverage: number;
  worstMatchAverage: number;
  currentWinStreak: number;
  longestWinStreak: number;
  first9Average: number;
  dartsPerLeg: number;
  lastPlayedAt: string | null;
}

// Opponent head-to-head stats
export interface OpponentStatsEntry {
  opponentPlayerId: number;
  opponentUsername: string;
  opponentInitial: string;
  matchesPlayed: number;
  wins: number;
  losses: number;
  winRate: number;
  lastPlayedAt: string | null;
}

// Analytics
export interface ActivityDay {
  date: string; // "yyyy-MM-dd"
  count: number;
}

/** How often a player's darts landed in one segment; baseScore 0 is a miss. */
export interface SegmentCount {
  baseScore: number;
  multiplier: number;
  count: number;
}

export interface MatchTrendPoint {
  matchId: number;
  date: string;
  average: number;
  won: boolean;
}
