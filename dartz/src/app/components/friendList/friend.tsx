import React, { useContext, useState } from "react";
import { useRouter } from "next/navigation";
import iconStyles from "../../styles/icon.module.scss";
import {
  UserMinusIcon,
  EllipsisHorizontalIcon,
  UserIcon,
  PaperAirplaneIcon,
  ChatBubbleLeftEllipsisIcon,
} from "@heroicons/react/24/solid";
import { FriendlistUser } from "@/app/utils/types";
import UserComponent from "./User";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import FriendsService from "@/app/services/backend/friendsService";
import { prefetchPageData } from "@/app/services/backend/queries";
import { UserContext } from "../userProvider/userProvider";
import { useFriendsStore } from "@/app/utils/globalStore";
import { toast } from "sonner";
import { useCurrentLobbyStore } from "@/app/utils/currentLobbyStore";
import { inviteFriend } from "../DragDrop/inviteFriend";
import UnreadBadge from "../chat/UnreadBadge";
import { openChat, useChatStore } from "@/app/utils/chatStore";

const friendsService = new FriendsService();

interface FriendProps {
  friendlistUser: FriendlistUser;
}

export default function Friend({ friendlistUser }: FriendProps) {
  const router = useRouter();
  const { user, inLobby } = useContext(UserContext)!;
  const inviteTarget = useCurrentLobbyStore((s) => s.target);
  const fetchFriends = useFriendsStore((s) => s.fetchFriends);
  const unread = useChatStore((s) => s.unread[friendlistUser.user!.id] ?? 0);
  const [open, setOpen] = useState(false);
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const username = friendlistUser.user!.username;
  const profilePath = `/profile/${friendlistUser.user!.id}`;

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setConfirmingRemove(false);
      return;
    }
    // "Show Profile" is one click away now.
    router.prefetch(profilePath);
    prefetchPageData(profilePath, user?.id);
  };

  const handleRemoveFriend = async () => {
    setOpen(false);
    setConfirmingRemove(false);
    try {
      await friendsService.removeFriend(user!.id, friendlistUser.user!.id);
      toast(`${username} was removed from your friends`);
    } catch {
      toast.error(`Could not remove ${username}`);
    }
    fetchFriends(user!.id);
  };

  // Non-drag counterpart of dropping a friend on the lobby or a mode tile.
  const handleInvite = () => {
    setOpen(false);
    if (inviteTarget) void inviteFriend(inviteTarget, friendlistUser.user!.id, user!);
    else router.push(`/lobby?mode=x01&invite=${friendlistUser.user!.id}`);
  };

  const handleShowProfile = () => {
    setOpen(false);
    router.push(profilePath);
  };

  return (
    <div className="flex items-center justify-between gap-1 mb-5 text-sm">
      <div className="flex items-center gap-2 min-w-0">
        <UserComponent username={username} ProfilePicture={friendlistUser.user!.profilePicture} />
        {/* Status is shown by shape (filled vs hollow), colour and hidden text, never colour alone. */}
        <span
          role="img"
          aria-label={friendlistUser.online ? "online" : "offline"}
          title={friendlistUser.online ? "Online" : "Offline"}
          className={`inline-block size-2.5 shrink-0 rounded-full border-2 ${
            friendlistUser.online
              ? "bg-green-500 border-green-500"
              : "bg-transparent border-[var(--secondary)]"
          }`}
        />
      </div>

      <button
        type="button"
        onClick={() => openChat({ kind: "friend", friendId: friendlistUser.user!.id })}
        aria-label={`Chat with ${username}${unread > 0 ? `, ${unread} unread` : ""}`}
        className="relative shrink-0 p-1 ml-auto mr-1 rounded hover:bg-[var(--component-background-hover)] transition-colors"
      >
        <ChatBubbleLeftEllipsisIcon className="size-5" color="#6F7172" aria-hidden="true" />
        <UnreadBadge count={unread} />
      </button>
      <Popover open={open} onOpenChange={handleOpenChange}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={`Options for ${username}`}
            className="shrink-0 p-1 rounded hover:bg-[var(--component-background-hover)] transition-colors"
          >
            <EllipsisHorizontalIcon
              className={`size-5 ${iconStyles.icon}`}
              color="#6F7172"
              aria-hidden="true"
            />
          </button>
        </PopoverTrigger>
        <PopoverContent
          sideOffset={5}
          align="end"
          className="w-48 p-3 bg-[var(--component-background)] rounded-md shadow-lg outline outline-[var(--component-background-hover)]"
        >
          <div className="grid gap-1">
            <h4 className="font-medium leading-tight break-words mb-2 text-sm text-[var(--font-color-muted)]">
              {username}
            </h4>
            {confirmingRemove ? (
              <div role="group" aria-label={`Confirm removing ${username}`} className="grid gap-2">
                <p className="text-sm">Remove {username} from your friends?</p>
                <button
                  type="button"
                  onClick={handleRemoveFriend}
                  className="flex items-center justify-center gap-2 w-full px-2 py-2 rounded-md text-sm font-medium bg-red-600 text-white hover:bg-red-700 transition-colors"
                >
                  <UserMinusIcon className="size-4" aria-hidden="true" />
                  Remove
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingRemove(false)}
                  className="w-full px-2 py-2 rounded-md text-sm hover:bg-[var(--component-background-hover)] transition-colors"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <>
                {(inviteTarget || !inLobby) && (
                  <button
                    type="button"
                    onClick={handleInvite}
                    className="flex items-center gap-3 w-full px-2 py-2 rounded-md text-sm hover:bg-[var(--component-background-hover)] transition-colors text-left"
                  >
                    <PaperAirplaneIcon className="size-4" aria-hidden="true" />
                    {!inviteTarget ? "Start lobby & invite" : inviteTarget.spectate ? "Invite to watch" : "Invite to lobby"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleShowProfile}
                  className="flex items-center gap-3 w-full px-2 py-2 rounded-md text-sm hover:bg-[var(--component-background-hover)] transition-colors text-left"
                >
                  <UserIcon className="size-4" aria-hidden="true" />
                  Show Profile
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingRemove(true)}
                  className="flex items-center gap-3 w-full px-2 py-2 rounded-md text-sm text-[var(--danger)] hover:bg-[var(--component-background-hover)] transition-colors text-left"
                >
                  <UserMinusIcon className="size-4" aria-hidden="true" />
                  Remove Friend
                </button>
              </>
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
