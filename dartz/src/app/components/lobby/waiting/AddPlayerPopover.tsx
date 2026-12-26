"use client";

import React, { useRef, useState } from "react";
import { ArrowLeftIcon, MagnifyingGlassIcon, PlusIcon } from "@heroicons/react/24/solid";
import { toast } from "sonner";
import { Command, CommandEmpty, CommandGroup, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command as CommandPrimitive } from "cmdk";
import LobbyHandler from "@/app/handlers/lobbyHandler";
import PlayerService from "@/app/services/backend/playerService";
import { inviteUserToLobby } from "@/app/services/gameServer/userService";
import { useFriendsStore } from "@/app/utils/globalStore";
import { getHubErrorMessage } from "@/app/utils/hubError";
import type { Lobby, User } from "@/app/utils/types";
import styles from "@/app/styles/lobby.module.scss";

type View = "pick" | "friend" | "password" | "guest";
interface Target {
  id: number;
  username: string;
}

interface AddPlayerPopoverProps {
  lobby: Lobby;
  user: User;
}

export default function AddPlayerPopover({ lobby, user }: AddPlayerPopoverProps) {
  const friends = useFriendsStore((s) => s.friends);

  const [open, setOpen] = useState(false);
  /** Phones on their side have no room above or below the button. */
  const [side, setSide] = useState<"bottom" | "right">("bottom");
  const [view, setView] = useState<View>("pick");
  const [target, setTarget] = useState<Target | null>(null);
  /** null while the friend's setting is being fetched. */
  const [allowNoAuth, setAllowNoAuth] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [guestName, setGuestName] = useState("");
  const [busy, setBusy] = useState(false);

  const noAuthCache = useRef(new Map<number, boolean>());
  const lookupToken = useRef(0);

  const inLobbyIds = new Set(lobby.players.map((p) => p.user?.id));

  const reset = () => {
    lookupToken.current++;
    setView("pick");
    setTarget(null);
    setAllowNoAuth(null);
    setPassword("");
    setGuestName("");
    setBusy(false);
  };

  const onOpenChange = (next: boolean) => {
    if (next) setSide(window.innerHeight < 500 ? "right" : "bottom");
    setOpen(next);
    if (!next) reset();
  };

  const selectFriend = async (friendUser: NonNullable<User>) => {
    const token = ++lookupToken.current;
    setTarget({ id: friendUser.id, username: friendUser.username });
    setPassword("");
    setView("friend");

    const cached = noAuthCache.current.get(friendUser.id);
    if (cached !== undefined) {
      setAllowNoAuth(cached);
      return;
    }
    setAllowNoAuth(null);
    let allowed = false;
    try {
      allowed = !!(await new PlayerService().checkAllowNoAuth(friendUser.id)).data;
    } catch {
      allowed = false; // fall back to asking for the password
    }
    noAuthCache.current.set(friendUser.id, allowed);
    if (token === lookupToken.current) setAllowNoAuth(allowed);
  };

  const invite = async () => {
    if (!target || !user) return;
    setBusy(true);
    try {
      await inviteUserToLobby(
        lobby.id,
        target.id,
        user.id,
        user.username,
        user.profilePicture || null,
        user.initial || user.username.charAt(0)
      );
      toast.success(`Invite sent to ${target.username}`);
      onOpenChange(false);
    } catch (error) {
      toast.error(getHubErrorMessage(error, "Could not send the invite."));
      setBusy(false);
    }
  };

  const addLocal = async (targetId: number, pw: string | null) => {
    setBusy(true);
    const result = await LobbyHandler.addLocalPlayer(lobby.id, targetId, pw);
    if (result) {
      onOpenChange(false);
    } else {
      setPassword("");
      setBusy(false);
      if (pw === null) {
        // The friend may have turned off password-less adding since we checked:
        // forget the cached answer and ask for their password instead.
        noAuthCache.current.delete(targetId);
        setAllowNoAuth(false);
        setView("password");
      }
    }
  };

  const submitFriendPassword = () => {
    if (target && password && !busy) addLocal(target.id, password);
  };

  const submitGuest = async () => {
    const name = guestName.trim();
    if (!name || !password || busy) return;
    setBusy(true);
    let resolved: { id: number; username: string } | null = null;
    try {
      resolved = (await new PlayerService().getByUsername<{ id: number; username: string }>(name)).data;
    } catch {
      resolved = null;
    }
    if (!resolved) {
      toast.error(`No player named "${name}" was found.`);
      setBusy(false);
      return;
    }
    if (inLobbyIds.has(resolved.id)) {
      toast.error(`${resolved.username} is already in this lobby.`);
      setBusy(false);
      return;
    }
    await addLocal(resolved.id, password);
  };

  const onEnter = (action: () => void) => (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      action();
    }
  };

  const back = (to: View) => (
    <button type="button" className={styles.linkButton} onClick={() => { setPassword(""); setView(to); }}>
      <ArrowLeftIcon aria-hidden="true" className="size-3 inline mr-1" />
      Back
    </button>
  );

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button type="button" className={styles.addPlayer}>
          <span className={styles.addIcon}>
            <PlusIcon aria-hidden="true" className="size-6" />
          </span>
          Add player
        </button>
      </PopoverTrigger>
      <PopoverContent side={side} sideOffset={8} align="start" collisionPadding={12} className={styles.popover}>
        <div className={styles.popoverStack}>
          {view === "pick" && (
            <>
              <h4 className={styles.popoverTitle}>Add player</h4>
              <p className={styles.popoverText}>Pick a friend to invite, or to play on this device.</p>
              <Command className={styles.friendList}>
                <label className={styles.friendSearch}>
                  <MagnifyingGlassIcon aria-hidden="true" className="size-4 shrink-0" />
                  <CommandPrimitive.Input placeholder="Search friends…" aria-label="Search friends" />
                </label>
                <CommandList>
                  <CommandEmpty className={styles.friendEmpty}>No friend found.</CommandEmpty>
                  <CommandGroup>
                    {(friends ?? []).map((friend) => {
                      const u = friend.user;
                      if (!u) return null;
                      const already = inLobbyIds.has(u.id);
                      return (
                        <CommandItem
                          key={u.id}
                          value={u.username}
                          disabled={already}
                          className={styles.friendItem}
                          onSelect={() => !already && selectFriend(u)}
                        >
                          <span className="min-w-0 truncate">{u.username}</span>
                          <span className={styles.friendMeta}>
                            {already ? "In lobby" : friend.online ? "Online" : "Offline"}
                          </span>
                        </CommandItem>
                      );
                    })}
                  </CommandGroup>
                </CommandList>
              </Command>
              <button type="button" className={styles.linkButton} onClick={() => setView("guest")}>
                Not a friend? Add by username
              </button>
            </>
          )}

          {view === "friend" && target && (
            <>
              {back("pick")}
              <h4 className={styles.popoverTitle}>{target.username}</h4>
              <button type="button" className={`${styles.actionButton} ${styles.primary}`} onClick={invite} disabled={busy}>
                Invite to lobby
              </button>
              <button
                type="button"
                className={styles.actionButton}
                disabled={busy || allowNoAuth === null}
                onClick={() => (allowNoAuth ? addLocal(target.id, null) : setView("password"))}
              >
                {allowNoAuth === null ? "Checking…" : "Add as local player"}
              </button>
              <p className={styles.popoverText}>
                {allowNoAuth
                  ? `${target.username} lets friends add them without a password.`
                  : "Local players throw on your device. Their password is required."}
              </p>
            </>
          )}

          {view === "password" && target && (
            <>
              {back("friend")}
              <h4 className={styles.popoverTitle}>Add {target.username} as local player</h4>
              <div className={styles.field}>
                <label className={styles.fieldLabel} htmlFor="local-player-password">
                  {target.username}&apos;s password
                </label>
                <input
                  id="local-player-password"
                  type="password"
                  autoComplete="off"
                  autoFocus
                  className="dz-input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyDown={onEnter(submitFriendPassword)}
                />
              </div>
              <button
                type="button"
                className={`${styles.actionButton} ${styles.primary}`}
                disabled={!password || busy}
                onClick={submitFriendPassword}
              >
                Add player
              </button>
            </>
          )}

          {view === "guest" && (
            <>
              {back("pick")}
              <h4 className={styles.popoverTitle}>Add by username</h4>
              <p className={styles.popoverText}>Adds the player on this device. Their password is required.</p>
              <div className={styles.field}>
                <label className={styles.fieldLabel} htmlFor="local-player-username">
                  Username
                </label>
                <input
                  id="local-player-username"
                  type="text"
                  autoComplete="off"
                  autoCapitalize="off"
                  autoFocus
                  className="dz-input"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  onKeyDown={onEnter(submitGuest)}
                />
              </div>
              <div className={styles.field}>
                <label className={styles.fieldLabel} htmlFor="local-player-guest-password">
                  Password
                </label>
                <input
                  id="local-player-guest-password"
                  type="password"
                  autoComplete="off"
                  className="dz-input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyDown={onEnter(submitGuest)}
                />
              </div>
              <button
                type="button"
                className={`${styles.actionButton} ${styles.primary}`}
                disabled={!guestName.trim() || !password || busy}
                onClick={submitGuest}
              >
                Add player
              </button>
            </>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
