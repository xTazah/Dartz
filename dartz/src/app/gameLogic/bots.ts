import type { BotDifficulty, Lobby, Player } from "@/app/utils/types";

/** Difficulties in ascending order, matching the game server's keys. */
export const BOT_DIFFICULTIES: readonly { value: BotDifficulty; label: string; average: string }[] = [
  { value: "easy", label: "Easy", average: "about 30" },
  { value: "medium", label: "Medium", average: "about 50" },
  { value: "hard", label: "Hard", average: "about 70" },
  { value: "pro", label: "Pro", average: "over 90" },
];

export const toBotDifficulty = (value: unknown): BotDifficulty | null =>
  BOT_DIFFICULTIES.find((d) => d.value === value)?.value ?? null;

export const isBot = (player: Pick<Player, "botDifficulty"> | undefined): boolean => player?.botDifficulty != null;

export const hasBots = (lobby: Pick<Lobby, "players">): boolean => lobby.players.some(isBot);

/** "Bot · Hard" */
export const botLabel = (player: Pick<Player, "botDifficulty">): string => {
  const label = BOT_DIFFICULTIES.find((d) => d.value === player.botDifficulty)?.label;
  return label ? `Bot · ${label}` : "Bot";
};
