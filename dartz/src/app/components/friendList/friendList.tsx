"use client";

import React, { useContext, useEffect, useState } from "react";
import styles from "../../styles/friendList.module.scss";
import {
  UserIcon,
  BellSlashIcon,
  XMarkIcon,
  CheckIcon,
  ExclamationTriangleIcon,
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
import { Badge } from "@/components/ui/badge";
import { SettingsDropdown } from "../settingsDropdown/settingsDropdown";
import {
  DragDataType,
  FriendlistUser,
} from "@/app/utils/types";
import {
  clearLobbyInvite,
  clearFriendRequest,
  acceptFriendRequest,
  onFriendAdded,
  sendFriendRequest as sendFriendRequestSignalR,
} from "@/app/services/gameServer/userService";
import Draggable from "../DragDrop/draggable";
import { useRouter } from "next/navigation";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { toast } from "sonner";
import { useFriendsStore } from "@/app/utils/globalStore";
import { useNotificationStore } from "@/app/utils/notificationStore";
import { onReturn } from "@/app/utils/onReturn";
import { onReconnected } from "@/app/services/gameServer/signalRClient";

type AddStatus = { kind: "error" | "success"; text: string } | null;

interface NotificationActionsProps {
  /** Names the notification for screen readers, e.g. "lobby invite from ben". */
  subject: string;
  onDecline: () => void;
  onAccept: () => void;
  acceptDisabled?: boolean;
}

function NotificationActions({ subject, onDecline, onAccept, acceptDisabled }: NotificationActionsProps) {
  return (
    <div className="flex gap-2 mt-2">
      <button
        type="button"
        className={`flex-1 ${styles.button}`}
        aria-label={`Decline ${subject}`}
        onClick={onDecline}
      >
        <XMarkIcon className="size-4" aria-hidden="true" />
        Decline
      </button>
      <button
        type="button"
        className={`flex-1 ${styles.button} ${styles.primary}`}
        aria-label={`Accept ${subject}`}
        disabled={acceptDisabled}
        onClick={onAccept}
      >
        <CheckIcon className="size-4" aria-hidden="true" />
        Accept
      </button>
    </div>
  );
}

function LoadingRows() {
  return (
    <div role="status" className="dz-delayed-fade-in">
      <span className="sr-only">Loading your friends</span>
      {["70%", "45%", "60%", "50%"].map((width) => (
        <div key={width} className={`animate-pulse ${styles.friendRow}`} aria-hidden="true">
          <div className={`${styles.friendCircle} ${styles.placeholder}`} />
          <div className={`h-3 rounded ${styles.placeholder}`} style={{ width }} />
        </div>
      ))}
    </div>
  );
}

export default function FriendList() {
  const { user, inLobby } = useContext(UserContext)!;

  const { friends, failed, fetchFriends, refreshFriends } = useFriendsStore();

  // By id: the user object is replaced whenever the profile or settings are saved.
  const userId = user?.id;
  useEffect(() => {
    if (userId !== undefined) fetchFriends(userId);
  }, [userId, fetchFriends]);

  // Changes were missed while the tab was in the background or a connection was lost.
  useEffect(() => {
    const refresh = () => void refreshFriends();
    const unsubscribe = [onReturn(refresh), onReconnected(refresh)];
    return () => unsubscribe.forEach((stop) => stop());
  }, [refreshFriends]);

  // This component stays mounted across all pages, including a running game.
  useEffect(() => listenToGameFinished(refreshAfterMatch), []);

  const [friendUsername, setFriendUsername] = useState("");
  const [addStatus, setAddStatus] = useState<AddStatus>(null);
  const [addBusy, setAddBusy] = useState(false);
  const [addOpen, setAddOpen] = useState(false);

  const router = useRouter();

  const { lobbyInvites, friendRequests, setInvite, setRequest } = useNotificationStore();

  // The game server notifies both sides once a request has been accepted.
  useEffect(() => {
    if (userId === undefined) return;
    return onFriendAdded(() => fetchFriends(userId));
  }, [userId, fetchFriends]);

  // Answered notifications disappear at once and come back if the server didn't get the answer.
  const handleAcceptFriend = (key: string) => {
    const request = friendRequests[key];
    setRequest(key, null);
    // The game server verifies the pending request and persists the friendship.
    acceptFriendRequest(key)
      .then((ok) => {
        if (ok) fetchFriends(user!.id);
        else toast("This friend request is no longer valid");
      })
      .catch(() => {
        setRequest(key, request);
        toast.error("Failed to accept friend request");
      });
  };

  const handleDeclineFriend = (key: string) => {
    const request = friendRequests[key];
    setRequest(key, null);
    clearFriendRequest(user!.id, key).catch(() => {
      setRequest(key, request);
      toast.error("Failed to decline friend request");
    });
  };

  const handleAcceptInvite = (key: string, lobbyId: string) => {
    setInvite(key, null);
    // Joining works without this, the invite would only show up again.
    clearLobbyInvite(user!.id, key).catch(() => {});
    router.push(`/lobby?id=${lobbyId}`);
  };

  const handleDeclineInvite = (key: string) => {
    const invite = lobbyInvites[key];
    setInvite(key, null);
    clearLobbyInvite(user!.id, key).catch(() => {
      setInvite(key, invite);
      toast.error("Failed to decline lobby invite");
    });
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
        <div className={styles.userName}>
        <div className={`${styles.circle}`}>
        {user?.profilePicture ? (
          <img src={user.profilePicture} alt="" className={`${styles.friendListImage}`} />
          ) : (

              <UserIcon className="size-5" aria-hidden="true" />
            
          )}
          </div>
          <div className="truncate" title={user?.username}>{user?.username}</div>
        </div>
        <div className={styles.userActions}>
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label={
                  numNotifications > 0
                    ? `Notifications, ${numNotifications} new`
                    : "Notifications"
                }
                className={styles.iconButton}
              >
                <span className={styles.badgeAnchor}>
                  <BellIcon className="h-5 w-5" aria-hidden="true" />
                  {numNotifications > 0 && (
                    <Badge aria-hidden="true" className="absolute -top-0.5 -right-1 flex items-center justify-center min-w-4 h-4 px-1 rounded-full bg-red-500 text-white text-[0.65rem] leading-none font-medium">
                      {numNotifications}
                    </Badge>
                  )}
                </span>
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
                            <NotificationActions
                              subject={`friend request from ${friendRequest.senderUsername}`}
                              onDecline={() => handleDeclineFriend(key)}
                              onAccept={() => handleAcceptFriend(key)}
                            />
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
                          {inLobby && (
                            <p className="mt-1 text-xs text-[var(--font-color-muted)]">
                              Leave your current lobby to join this one.
                            </p>
                          )}
                          <NotificationActions
                            subject={`lobby invite from ${invite.senderUsername}`}
                            onDecline={() => handleDeclineInvite(key)}
                            onAccept={() => handleAcceptInvite(key, invite.lobbyId)}
                            acceptDisabled={inLobby}
                          />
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
            open={addOpen}
            onOpenChange={(open) => {
              setAddOpen(open);
              if (!open) setAddStatus(null);
            }}
          >
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label="Add friend"
                className={styles.iconButton}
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
                  <button
                    type="submit"
                    disabled={addBusy}
                    className={`w-full ${styles.button} ${styles.primary}`}
                  >
                    {addBusy ? "Sending…" : "Send request"}
                  </button>
                </div>
              </form>
            </PopoverContent>
          </Popover>
        </div>

        {!friends && !failed && <LoadingRows />}

        {!friends && failed && (
          <div role="alert" className={styles.notice}>
            <ExclamationTriangleIcon className="size-6 text-[var(--warning)]" aria-hidden="true" />
            <p>Couldn&apos;t load your friends</p>
            <button type="button" className={styles.button} onClick={() => fetchFriends(user!.id)}>
              Retry
            </button>
          </div>
        )}

        {friends?.length === 0 && (
          <div className={styles.notice}>
            <UserPlusIcon className="size-6" aria-hidden="true" />
            <p>No friends here yet. Add someone you play with to chat and invite them to a game.</p>
            <button
              type="button"
              className={`${styles.button} ${styles.primary}`}
              onClick={() => setAddOpen(true)}
            >
              Add a friend
            </button>
          </div>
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
