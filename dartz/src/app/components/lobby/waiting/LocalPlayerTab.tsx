"use client";

import React, { useId, useState } from "react";
import { PlusIcon, UserPlusIcon } from "@heroicons/react/24/solid";
import PlayerService, { getApiErrorStatus } from "@/app/services/backend/playerService";
import { addLocalPlayer } from "@/app/services/gameServer/lobbyService";
import { useFriendsStore } from "@/app/utils/globalStore";
import { getHubErrorMessage } from "@/app/utils/hubError";
import type { Lobby } from "@/app/utils/types";
import styles from "@/app/styles/lobby.module.scss";
import FullNote, { isFull } from "./FullNote";
import { FriendRow, FriendSearch, FriendsPending, InLobby } from "./FriendRow";
import { SEARCH_FROM, findFriends } from "./friendOrder";

const ADD_FAILED = "Could not add the player. Please try again.";

interface PlayerFormProps {
  /** The friend to add; without one the form asks for a username. */
  username?: string;
  /** Resolves to an error message, or null when the player was added. */
  onSubmit: (password: string, username: string) => Promise<string | null>;
  autoFocus?: boolean;
}

function PlayerForm({ username, onSubmit, autoFocus = true }: PlayerFormProps) {
  const id = useId();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    if ((!username && !name.trim()) || !password) {
      setError(username ? "Enter the password." : "Enter the username and the password.");
      form.querySelector<HTMLInputElement>("input:placeholder-shown")?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    const failed = await onSubmit(password, username ?? name.trim());
    setBusy(false);
    setError(failed);
    if (failed) {
      form.querySelector<HTMLInputElement>('input[type="password"]')?.select();
    } else {
      // Usually gone by now; without friends in the list the form stays for the next one.
      setName("");
      setPassword("");
    }
  };

  // The blank placeholders are what `:placeholder-shown` above needs to find empty fields.
  const field = { placeholder: " ", autoComplete: "off", autoCapitalize: "none", spellCheck: false };

  return (
    <form className={styles.playerForm} onSubmit={submit} noValidate>
      {!username && (
        <div className={styles.field}>
          <label className={styles.fieldLabel} htmlFor={`${id}-name`}>
            Username
          </label>
          <input
            {...field}
            id={`${id}-name`}
            type="text"
            autoFocus={autoFocus}
            className="dz-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
      )}
      <div className={styles.field}>
        <label className={styles.fieldLabel} htmlFor={`${id}-password`}>
          {username ? `Password of ${username}` : "Their password"}
        </label>
        <div className={styles.passwordLine}>
          <input
            {...field}
            id={`${id}-password`}
            type="password"
            autoFocus={autoFocus && !!username}
            className="dz-input"
            value={password}
            aria-invalid={!!error}
            aria-describedby={error ? `${id}-error` : undefined}
            onChange={(e) => {
              setPassword(e.target.value);
              setError(null);
            }}
          />
          <button type="submit" className={styles.rowButton} data-primary aria-disabled={busy}>
            {busy ? "Adding…" : "Add"}
          </button>
        </div>
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className={styles.formError}>
          {error}
        </p>
      ) : (
        <p className={styles.hint}>
          They play with their own Dartz account, so they need to enter their password.
        </p>
      )}
    </form>
  );
}

/** For people next to you: they get a seat that is played on this device. */
export default function LocalPlayerTab({ lobby, isOwner }: { lobby: Lobby; isOwner: boolean }) {
  const { friends, failed } = useFriendsStore();
  const [query, setQuery] = useState("");
  /** Whose password is being asked for. */
  const [asking, setAsking] = useState<number | "other" | null>(null);
  const [adding, setAdding] = useState<number | null>(null);

  const memberIds = [...lobby.players, ...(lobby.spectators ?? [])].map((p) => p.user!.id);

  const add = async (userId: number, password: string | null): Promise<string | null> => {
    try {
      await addLocalPlayer(lobby.id, userId, password); // the new player arrives via LobbyUpdated
      setAsking(null);
      return null;
    } catch (error) {
      return getHubErrorMessage(error, ADD_FAILED);
    }
  };

  /** Adds a friend right away if they allow it, and asks for their password otherwise. */
  const addFriend = async (friendId: number) => {
    if (asking === friendId) return setAsking(null);
    if (adding !== null) return;
    setAdding(friendId);
    let allowed = false;
    try {
      allowed = !!(await new PlayerService().checkAllowNoAuth(friendId)).data;
    } catch {
      // ask for the password
    }
    if (!allowed || (await add(friendId, null)) !== null) setAsking(friendId);
    setAdding(null);
  };

  const addByName = async (password: string, username: string): Promise<string | null> => {
    let player: { id: number; username: string };
    try {
      player = (await new PlayerService().getByUsername<typeof player>(username)).data;
    } catch (error) {
      return getApiErrorStatus(error) === 404 ? `No player named "${username}" was found.` : ADD_FAILED;
    }
    if (memberIds.includes(player.id)) return `${player.username} is already in this lobby.`;
    return add(player.id, password);
  };

  const intro = <p className={styles.tabIntro}>For people next to you. You take turns on this device.</p>;
  if (isFull(lobby)) {
    return (
      <>
        {intro}
        <FullNote>{isOwner && "To make room, remove a bot or a local player."}</FullNote>
      </>
    );
  }

  return (
    <>
      {intro}
      {friends && friends.length >= SEARCH_FROM && <FriendSearch value={query} onChange={setQuery} />}
      {!friends && <FriendsPending />}
      {!!friends?.length && (
        <ul className={styles.friendRows} aria-label="Friends">
          {findFriends(friends, query).map(({ user: friend }) => {
            const { id, username } = friend!;
            const open = asking === id;
            return (
              <FriendRow
                key={id}
                friend={friend!}
                action={
                  memberIds.includes(id) ? (
                    <InLobby />
                  ) : (
                    <button
                      type="button"
                      className={styles.rowButton}
                      aria-label={open ? `Cancel adding ${username}` : `Add ${username} on this device`}
                      aria-expanded={open}
                      aria-disabled={adding === id || undefined}
                      onClick={() => addFriend(id)}
                    >
                      {!open && adding !== id && <PlusIcon aria-hidden="true" className="size-4" />}
                      {open ? "Cancel" : adding === id ? "Adding…" : "Add"}
                    </button>
                  )
                }
              >
                {open && !memberIds.includes(id) && (
                  <PlayerForm username={username} onSubmit={(password) => add(id, password)} />
                )}
              </FriendRow>
            );
          })}
        </ul>
      )}
      {(friends || failed) && (
        <section aria-label="Someone else">
          {!friends?.length ? (
            <h4 className={styles.groupTitle}>Add by username</h4>
          ) : (
            <button
              type="button"
              className={styles.actionButton}
              aria-expanded={asking === "other"}
              onClick={() => setAsking(asking === "other" ? null : "other")}
            >
              <UserPlusIcon aria-hidden="true" className="size-5" />
              Someone who isn&apos;t your friend
            </button>
          )}
          {(asking === "other" || !friends?.length) && (
            <PlayerForm onSubmit={addByName} autoFocus={!!friends?.length} />
          )}
        </section>
      )}
    </>
  );
}
