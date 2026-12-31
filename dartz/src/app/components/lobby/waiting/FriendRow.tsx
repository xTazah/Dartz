import React, { useContext } from "react";
import { CheckIcon, MagnifyingGlassIcon } from "@heroicons/react/24/solid";
import { useFriendsStore } from "@/app/utils/globalStore";
import type { User } from "@/app/utils/types";
import styles from "@/app/styles/lobby.module.scss";
import { UserContext } from "../../userProvider/userProvider";

interface FriendRowProps {
  friend: NonNullable<User>;
  note?: string;
  /** Button or state at the end of the row. */
  action: React.ReactNode;
  /** Shown below the row. */
  children?: React.ReactNode;
}

export function FriendRow({ friend, note, action, children }: FriendRowProps) {
  return (
    <li className={styles.friendRow}>
      <div className={styles.friendLine}>
        <span className={styles.friendAvatar} aria-hidden="true">
          {friend.profilePicture ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={friend.profilePicture} alt="" loading="lazy" className={styles.avatarImage} />
          ) : (
            friend.initial || friend.username.charAt(0)
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className={styles.friendName}>{friend.username}</span>
          {note && <span className={styles.hint}>{note}</span>}
        </span>
        {action}
      </div>
      {children}
    </li>
  );
}

export const InLobby = () => (
  <span className={styles.rowState}>
    <CheckIcon aria-hidden="true" className="size-4" />
    In lobby
  </span>
);

/** In place of the friends while they are loading or could not be loaded. */
export function FriendsPending() {
  const { user } = useContext(UserContext)!;
  const { failed, fetchFriends } = useFriendsStore();
  if (!failed) {
    return (
      <p className={`${styles.friendEmpty} dz-delayed-fade-in`} role="status">
        Loading your friends…
      </p>
    );
  }
  return (
    <div className={styles.friendLine} role="alert">
      <p className={`${styles.friendEmpty} flex-1`}>Your friends could not be loaded.</p>
      <button type="button" className={styles.rowButton} onClick={() => fetchFriends(user!.id)}>
        Retry
      </button>
    </div>
  );
}

export function FriendSearch({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <label className={styles.friendSearch}>
      <MagnifyingGlassIcon aria-hidden="true" className="size-5 shrink-0" />
      <input
        type="search"
        placeholder="Search friends"
        aria-label="Search friends"
        autoComplete="off"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
