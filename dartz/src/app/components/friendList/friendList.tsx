"use client";

import React, { useContext, useEffect, useState } from "react";
import styles from "../../styles/friendList.module.scss";
import {
  UserIcon,
  BellSlashIcon,
  XMarkIcon,
  CheckIcon,
  PlusIcon,
  BellIcon,
  UserPlusIcon,
  PlayIcon,
} from "@heroicons/react/24/solid";
import Friend from "./friend";
import ThemeSwitcher from "../themeSwitcher/themeSwitcher";
import PlayerService, {
  getApiErrorStatus,
} from "@/app/services/backend/playerService";
import FriendsService from "@/app/services/backend/friendsService";
import { refreshAfterMatch } from "@/app/services/backend/queries";
import { listenToGameFinished } from "@/app/services/gameServer/lobbyService";
import { UserContext } from "../userProvider/userProvider";
import { Button as NextUiButton } from "@nextui-org/button";
import { Badge } from "@/components/ui/badge";
import { SettingsDropdown } from "../settingsDropdown/settingsDropdown";
import {
  DragDataType,
  FriendlistUser,
  FriendRequest,
  LobbyInvite,
} from "@/app/utils/types";
import {
  onLobbyInviteReceived,
  onLobbyInviteRemoved,
  onFriendRequestReceived,
  onPendingInvites,
  onPendingFriendRequests,
  clearLobbyInvite,
  clearFriendRequest,
  acceptFriendRequest,
  onFriendAdded,
  sendFriendRequest as sendFriendRequestSignalR,
} from "@/app/services/gameServer/userService";
import Draggable from "../DragDrop/draggable";
import { Tooltip } from "@nextui-org/tooltip";
import { useRouter } from "next/navigation";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { toast } from "sonner";
import { useFriendsStore } from "@/app/utils/globalStore";

type AddStatus = { kind: "error" | "success"; text: string } | null;

export default function FriendList() {
  const { user, inLobby } = useContext(UserContext)!;

  const { friends, fetchFriends } = useFriendsStore();

  // By id: the user object is replaced whenever the profile or settings are saved.
  const userId = user?.id;
  useEffect(() => {
    if (userId !== undefined) fetchFriends(userId);
  }, [userId, fetchFriends]);

  // This component stays mounted across all pages, including a running game.
  useEffect(() => listenToGameFinished(refreshAfterMatch), []);

  const [friendUsername, setFriendUsername] = useState("");
  const [addStatus, setAddStatus] = useState<AddStatus>(null);
  const [addBusy, setAddBusy] = useState(false);

  const router = useRouter();

  const [lobbyInvites, setLobbyInvites] = useState<Record<string, LobbyInvite>>(
    {}
  );
  const [friendRequests, setFriendRequests] = useState<
    Record<string, FriendRequest>
  >({});

  useEffect(() => {
    if (!user) return;

    const unsubInvites = onLobbyInviteReceived((invite: any) => {
      setLobbyInvites((prev: any) => ({ ...prev, [invite.key]: invite }));
    });
    const unsubRemoved = onLobbyInviteRemoved((key: string) => {
      setLobbyInvites((prev) => {
        if (!(key in prev)) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
    });
    // The game server notifies both sides once a request has been accepted.
    const unsubFriendAdded = onFriendAdded(() => fetchFriends(user!.id));
    const unsubRequests = onFriendRequestReceived((request: any) => {
      setFriendRequests((prev: any) => ({ ...prev, [request.key]: request }));
    });
    const unsubPending = onPendingInvites((invites: any[]) => {
      const mapped: Record<string, any> = {};
      invites.forEach((i: any) => { mapped[i.key] = i; });
      setLobbyInvites(mapped);
    });
    const unsubPendingFR = onPendingFriendRequests((requests: any[]) => {
      const mapped: Record<string, any> = {};
      requests.forEach((r: any) => { mapped[r.key] = r; });
      setFriendRequests(mapped);
    });

    return () => { unsubInvites(); unsubRemoved(); unsubFriendAdded(); unsubRequests(); unsubPending(); unsubPendingFR(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the id is used, fetchFriends is a stable store action
  }, [userId]);

  const handleAcceptFriend = (key: string) => {
    // The game server verifies the pending request and persists the friendship.
    acceptFriendRequest(key)
      .then((ok) => {
        if (ok) fetchFriends(user!.id);
        else toast("This friend request is no longer valid");
      })
      .catch(() => toast("Failed to accept friend request"));
    setFriendRequests((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleDeclineFriend = (key: string) => {
    clearFriendRequest(user!.id, key).catch(() =>
      toast.error("Failed to decline friend request")
    );
    setFriendRequests((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const removeInviteLocal = (key: string) => {
    setLobbyInvites((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleAcceptInvite = (key: string, lobbyId: string) => {
    clearLobbyInvite(user!.id, key);
    removeInviteLocal(key);
    router.push(`/lobby?id=${lobbyId}`);
  };

  const handleDeclineInvite = (key: string) => {
    clearLobbyInvite(user!.id, key);
    removeInviteLocal(key);
  };

  const handleAddFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = friendUsername.trim();
    if (!name) {
      setAddStatus({ kind: "error", text: "Enter a username." });
      return;
    }
    if (name.toLowerCase() === user!.username.toLowerCase()) {
      setAddStatus({ kind: "error", text: "That's you! You can't add yourself." });
      return;
    }

    setAddBusy(true);
    setAddStatus(null);
    try {
      const response = await new PlayerService().getByUsername<{
        id: number;
        username: string;
      }>(name);
      const receiver = response.data;

      if (receiver.id === user!.id) {
        setAddStatus({ kind: "error", text: "That's you! You can't add yourself." });
        return;
      }

      const alreadyFriends =
        !!friends?.some((f) => f.user!.id === receiver.id) ||
        (await new FriendsService().areFriends(user!.id, receiver.id));
      if (alreadyFriends) {
        setAddStatus({
          kind: "error",
          text: `You are already friends with ${receiver.username}.`,
        });
        return;
      }

      // The hub returns nothing, so a duplicate pending request is not reported back.
      await sendFriendRequestSignalR(receiver.id, user!.id, user!.username);
      setFriendUsername("");
      setAddStatus({
        kind: "success",
        text: `Friend request sent to ${receiver.username}.`,
      });
    } catch (error) {
      if (getApiErrorStatus(error) === 404) {
        setAddStatus({ kind: "error", text: `No player named "${name}" was found.` });
      } else {
        setAddStatus({
          kind: "error",
          text: "Couldn't send the request. Check your connection and try again.",
        });
      }
    } finally {
      setAddBusy(false);
    }
  };

  const numNotifications =
    Object.values(lobbyInvites).length + Object.values(friendRequests).length;

  return (
    <div
      className="w-full min-h-full p-4 pt-3 lg:pt-5 bg-[var(--component-background)]"
    >
      <div className={styles.userProfile}>
        <div className="flex flex-row items-center gap-2 min-w-0">
        <div className={`${styles.circle}`}>
        {user?.profilePicture ? (
          <img src={user.profilePicture} alt="" className={`${styles.friendListImage}`} />
          ) : (

              <UserIcon className="size-5" aria-hidden="true" />
            
          )}
          </div>
          <div className="truncate" title={user?.username}>{user?.username}</div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label={
                  numNotifications > 0
                    ? `Notifications, ${numNotifications} new`
                    : "Notifications"
                }
                className="relative p-1 rounded hover:bg-[var(--component-background-hover)] transition-colors"
              >
                <BellIcon className="h-5 w-5" aria-hidden="true" />
                {numNotifications > 0 && (
                  <Badge aria-hidden="true" className="absolute -top-1 -right-1 flex items-center justify-center min-w-4 h-4 px-1 rounded-full bg-red-500 text-white text-[0.65rem] leading-none font-medium">
                    {numNotifications}
                  </Badge>
                )}
              </button>
            </PopoverTrigger>
            <PopoverContent
              sideOffset={8}
              align="end"
              className="w-72 p-4 bg-[var(--component-background)] rounded-md shadow-lg outline outline-[var(--component-background-hover)]"
            >
              <div className="grid gap-3">
                <h4 className="font-medium leading-none text-sm text-[var(--font-color-muted)]">
                  Notifications
                </h4>
                
                {Object.keys(friendRequests).length > 0 && (
                  <div className="space-y-3 border-t border-[var(--component-outline)] pt-3">
                    {Object.entries(friendRequests).map(
                      ([key, friendRequest]) => (
                        <div
                          key={key}
                          className="flex items-start gap-3"
                        >
                          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#bc6c25] text-white flex-shrink-0">
                            <UserPlusIcon className="h-4 w-4" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm">
                              Friend request from{" "}
                              <span className="font-medium break-words">{friendRequest.senderUsername}</span>
                            </p>
                            <div className="flex gap-2 mt-2">
                              <NextUiButton
                                isIconOnly
                                aria-label={`Decline friend request from ${friendRequest.senderUsername}`}
                                onClick={() => handleDeclineFriend(key)}
                                className="min-w-6 h-6 w-6 flex items-center gap-1 text-sm text-white rounded-full bg-red-500"
                              >
                                <XMarkIcon className="size-4" aria-hidden="true" />
                              </NextUiButton>
                              <NextUiButton
                                aria-label={`Accept friend request from ${friendRequest.senderUsername}`}
                                onClick={() =>
                                  handleAcceptFriend(key)
                                }
                                isIconOnly
                                className="min-w-6 h-6 w-6 flex items-center gap-1 text-sm text-white rounded-full bg-[var(--primary)]"
                              >
                                <CheckIcon className="size-4" aria-hidden="true" />
                              </NextUiButton>
                            </div>
                          </div>
                        </div>
                      )
                    )}
                  </div>
                )}

                {Object.keys(lobbyInvites).length > 0 && (
                  <div className="space-y-3 border-t border-[var(--component-outline)] pt-3">
                    {Object.entries(lobbyInvites).map(([key, invite]) => (
                      <div key={key} className="flex items-start gap-3">
                        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#3b82f6] text-white flex-shrink-0">
                          <PlayIcon className="h-4 w-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm">
                            Lobby invite from{" "}
                            <span className="font-medium break-words">{invite.senderUsername}</span>
                          </p>
                          <div className="flex gap-2 mt-2">
                            <NextUiButton
                              isIconOnly
                              aria-label={`Decline lobby invite from ${invite.senderUsername}`}
                              onClick={() => handleDeclineInvite(key)}
                              className="min-w-6 h-6 w-6 flex items-center gap-1 text-sm text-white rounded-full bg-red-500"
                            >
                              <XMarkIcon className="size-4" aria-hidden="true" />
                            </NextUiButton>
                            <Tooltip
                              content={"You are already in a lobby"}
                              className="text-black"
                              showArrow
                              placement="top"
                              isDisabled={!inLobby}
                            >
                              <span>
                                <NextUiButton
                                  aria-label={`Accept lobby invite from ${invite.senderUsername}`}
                                  onClick={() =>
                                    handleAcceptInvite(key, invite.lobbyId)
                                  }
                                  isIconOnly
                                  isDisabled={inLobby}
                                  className="min-w-6 h-6 w-6 flex items-center gap-1 text-sm text-white rounded-full bg-[var(--primary)]"
                                >
                                  <CheckIcon className="size-4" aria-hidden="true" />
                                </NextUiButton>
                              </span>
                            </Tooltip>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {numNotifications <= 0 && (
                  <div className="flex items-center gap-3 text-[var(--font-color-muted)] py-2">
                    <BellSlashIcon className="h-5 w-5" />
                    <p className="text-sm">No new notifications</p>
                  </div>
                )}
              </div>
            </PopoverContent>
          </Popover>
          <ThemeSwitcher />
          <SettingsDropdown />
        </div>
      </div>
      <div className={` ${styles.list} `}>
        <div className="flex justify-between items-center">
          <h2 className="title">Friend List</h2>
          <Popover
            onOpenChange={(open) => {
              if (!open) setAddStatus(null);
            }}
          >
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label="Add friend"
                className="p-1 rounded hover:bg-[var(--component-background-hover)] transition-colors"
              >
                <PlusIcon className="size-5" color="#6F7172" aria-hidden="true" />
              </button>
            </PopoverTrigger>
            <PopoverContent
              sideOffset={5}
              align="end"
              className="w-72 p-4 bg-[var(--component-background)] rounded-md shadow-lg outline outline-[var(--component-background-hover)]"
            >
              <form className="grid gap-4" onSubmit={handleAddFriend} noValidate>
                <div className="space-y-2">
                  <h4 className="font-medium leading-none">Add Friend</h4>
                  <p className="text-sm">
                    Send a friend request to another player
                  </p>
                </div>
                <div className="grid gap-2">
                  <label htmlFor="add-friend-username" className="text-sm">
                    Username
                  </label>
                  <input
                    id="add-friend-username"
                    type="text"
                    autoComplete="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    value={friendUsername}
                    onChange={(e) => {
                      setFriendUsername(e.target.value);
                      setAddStatus(null);
                    }}
                    placeholder="Username"
                    className="dz-input"
                  />
                  <div aria-live="polite" className="min-h-[1.25rem]">
                    {addStatus && (
                      <p
                        className={`text-sm ${
                          addStatus.kind === "error"
                            ? "text-[var(--danger)]"
                            : "text-[var(--primary)]"
                        }`}
                      >
                        {addStatus.kind === "error" ? "Error: " : ""}
                        {addStatus.text}
                      </p>
                    )}
                  </div>
                  <NextUiButton
                    type="submit"
                    isLoading={addBusy}
                    className="w-full bg-[var(--primary)] text-white"
                  >
                    Send request
                  </NextUiButton>
                </div>
              </form>
            </PopoverContent>
          </Popover>
        </div>

        {friends && friends.length === 0 && (
          <p className="text-sm text-[var(--font-color-muted)]">
            No friends yet. Use the + button to send a friend request.
          </p>
        )}

        {friends &&
          [...friends]
            .sort((a: FriendlistUser, b: FriendlistUser) => {
              if (a.online && !b.online) return -1;
              if (!a.online && b.online) return 1;

              return a.user!.username.localeCompare(b.user!.username);
            })
            .map((friend) => (
              <Draggable
                id={`friend-${friend.user!.id}`}
                data={{
                  type: DragDataType.FRIEND,
                  label: friend.user!.username,
                  picture: friend.user!.profilePicture,
                  customData: friend.user,
                }}
                key={friend.user?.id}
              >
                <Friend friendlistUser={friend} />
              </Draggable>
            ))}
      </div>
    </div>
  );
}
