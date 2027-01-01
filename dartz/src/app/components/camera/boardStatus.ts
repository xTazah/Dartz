import { countOf } from "@/app/utils/plural";
import type { LobbyCamera } from "@/app/utils/types";
import { MAX_DARTS } from "@/app/components/lobby/game/turn";
import type { StatusTone } from "./StatusPill";
import type { LivePhase } from "./useLiveTracker";

/** What a fixed camera tells the player who is throwing. */
export function boardStatus(
  phase: LivePhase,
  entered: number,
  inBoard: number,
  autoConfirm: boolean
): [StatusTone, string] {
  if (phase === "searching" || phase === "settling") return ["busy", "Looking at the board…"];
  if (phase === "lost") return ["warn", "Can't see the board"];
  // Before "blocked", because pulling the darts puts a hand in front of the board.
  if (entered >= MAX_DARTS) return ["good", autoConfirm ? "Pull darts to confirm" : "Confirm your turn"];
  if (phase === "blocked") return ["warn", "Something is in front of the board"];
  if (entered === 0 && inBoard > 0) return ["warn", `Pull out the ${countOf(inBoard, "dart")} from before`];
  return ["good", `Throw dart ${entered + 1}`];
}

/** State of a camera on another device, independent of any turn. */
export function cameraStatus({ connected, status }: Pick<LobbyCamera, "connected" | "status">): [StatusTone, string] {
  if (!connected) return ["warn", "Offline"];
  switch (status) {
    case "starting":
      return ["busy", "Getting ready"];
    case "lost":
      return ["warn", "Can't see the board"];
    case "blocked":
      return ["warn", "Something is in front of the board"];
    case "paused":
      return ["warn", "Paused on the other device"];
    default:
      return ["good", "Sees the board"];
  }
}
