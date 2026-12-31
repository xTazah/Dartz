"use client";

import React, { useState } from "react";
import { CheckIcon } from "@heroicons/react/24/solid";
import { useFriendsStore } from "@/app/utils/globalStore";
import type { FriendlistUser, Lobby, User } from "@/app/utils/types";
import styles from "@/app/styles/lobby.module.scss";
import { inviteFriend, inviteTargetOf } from "../../DragDrop/inviteFriend";
import { FriendRow, FriendSearch, FriendsPending, InLobby } from "./FriendRow";
import FullNote, { isFull } from "./FullNote";
import LobbyShare from "./LobbyShare";
import { SEARCH_FROM, findFriends, seatOf } from "./friendOrder";

export type InviteState = "sending" | "sent" | "again";

/** An invite can be declined without us hearing of it, so offer another one after a while. */
const INVITE_AGAIN_MS = 30_000;

/** Invites by friend id. Lives outside the panel, so that reopening it still shows them. */
export function useInvites(lobby: Lobby, user: User) {
  const [invites, setInvites] = useState<Record<number, InviteState | undefined>>({});

  const invite = async (friendId: number) => {
    const set = (state?: InviteState) => setInvites((prev) => ({ ...prev, [friendId]: state }));
    set("sending");
    if (!(await inviteFriend(inviteTargetOf(lobby), friendId, user, { quiet: true }))) return set();
    set("sent");
    setTimeout(() => set("again"), INVITE_AGAIN_MS);
  };

  return { invites, invite };
}

interface InviteTabProps extends ReturnType<typeof useInvites> {
  lobby: Lobby;
}

/** For people with a device of their own: the lobby's code and link, and friends to invite. */
export default function InviteTab({ lobby, invites, invite }: InviteTabProps) {
  const friends = useFriendsStore((s) => s.friends);
  const [query, setQuery] = useState("");

  const placeIds = [...lobby.players, ...(lobby.spectators ?? [])].map((p) => p.user!.id);
  const connectedIds = inviteTargetOf(lobby).memberIds;
  const found = findFriends(friends ?? [], query);

  const row = ({ user: friend }: FriendlistUser) => {
    const { id, username } = friend!;
    const seat = seatOf(id, placeIds, connectedIds);
    const state = invites[id];
    const done = state === "sending" || state === "sent";
    return (
      <FriendRow
        key={id}
        friend={friend!}
        note={seat === "away" ? "In the lobby, but not connected" : undefined}
        action={
          seat === "in" ? (
            <InLobby />
          ) : (
            <button
              type="button"
              className={styles.rowButton}
              data-done={done || undefined}
              // Not `disabled`, which would throw the keyboard focus out of the list.
              aria-disabled={done || undefined}
              aria-label={done ? `${username} invited` : `Invite ${username}${state === "again" ? " again" : ""}`}
              onClick={() => !done && invite(id)}
            >
              {done && <CheckIcon aria-hidden="true" className="size-4" />}
              {done ? "Invited" : state === "again" ? "Invite again" : "Invite"}
            </button>
          )
        }
      />
    );
  };

  const group = (title: string, members: FriendlistUser[], hint?: string) =>
    members.length > 0 && (
      <section aria-label={title}>
        <h4 className={styles.groupTitle}>{title}</h4>
        {hint && <p className={styles.hint}>{hint}</p>}
        <ul className={styles.friendRows}>{members.map(row)}</ul>
      </section>
    );

  return (
    <>
      <p className={styles.tabIntro}>For people with their own phone or computer.</p>
      {isFull(lobby) && <FullNote>Whoever joins now can only watch.</FullNote>}
      <div className={styles.shareBox}>
        <LobbyShare lobbyId={lobby.id} />
        <p className={styles.hint}>
          {lobby.hasPassword
            ? "Anyone with the code or link and the lobby password can join. Invited friends don't need the password."
            : "Anyone with the code or link can join."}
        </p>
      </div>

      {friends && friends.length >= SEARCH_FROM && <FriendSearch value={query} onChange={setQuery} />}
      {!friends && <FriendsPending />}
      {friends?.length === 0 && (
        <p className={styles.friendEmpty}>
          Once you have friends on Dartz, you can invite them here with one tap. Add them with the + in your friend list.
        </p>
      )}
      {!!friends?.length && found.length === 0 && <p className={styles.friendEmpty}>No friend found.</p>}
      {group("Online", found.filter((f) => f.online))}
      {group("Offline", found.filter((f) => !f.online), "They see the invite when they are back online.")}
    </>
  );
}
