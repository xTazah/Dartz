import { toast } from "sonner";
import { inviteUserToLobby } from "@/app/services/gameServer/userService";
import { InviteTarget } from "@/app/utils/currentLobbyStore";
import { useFriendsStore } from "@/app/utils/globalStore";
import { getHubErrorMessage } from "@/app/utils/hubError";
import { GameStatus, Lobby, User } from "@/app/utils/types";

export function inviteTargetOf(lobby: Lobby): InviteTarget {
  return {
    lobbyId: lobby.id,
    memberIds: [...lobby.players, ...(lobby.spectators ?? [])]
      .filter((m) => m.connected && m.user)
      .map((m) => m.user!.id),
    spectate: lobby.gameStatus === GameStatus.Running,
  };
}

/**
 * Invites a friend, reports the outcome in a toast and resolves to whether the invite
 * was sent. `quiet` is for callers that show success themselves.
 */
export async function inviteFriend(
  target: InviteTarget,
  friendId: number,
  me: User,
  { quiet = false } = {}
): Promise<boolean> {
  const friend = useFriendsStore.getState().friends?.find((f) => f.user!.id === friendId);
  const name = friend?.user!.username ?? "Your friend";

  if (target.memberIds.includes(friendId)) {
    toast.warning(`${name} is already in the lobby.`);
    return false;
  }
  try {
    await inviteUserToLobby(
      target.lobbyId,
      friendId,
      me!.id,
      me!.username,
      me!.profilePicture || null,
      me!.initial || me!.username.charAt(0)
    );
    if (quiet) return true;
    if (friend && !friend.online) {
      toast.warning(`${name} is offline and will see the invite when they come online.`);
    } else {
      toast.success(target.spectate ? `Invited ${name} to watch.` : `Invited ${name} to the lobby.`);
    }
    return true;
  } catch (error) {
    toast.error(getHubErrorMessage(error, "Could not send the invite."));
    return false;
  }
}
