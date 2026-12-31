"use client";

import React, { useState, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { User } from "@/app/utils/types";
import PlayerService, { endSession } from "@/app/services/backend/playerService";
import { onLogoutElsewhere } from "@/app/services/authToken";
import { StartupScreen } from "./startupScreen";
import {
  disconnectSignalR,
  registerUser,
  reviveConnection,
  wakeGameServer,
} from "@/app/services/gameServer/signalRClient";
import { RETRY_DELAYS_MS, isTemporaryFailure, sleep } from "@/app/utils/backoff";
import { listenForNotifications } from "@/app/utils/notificationStore";
import { onReturn } from "@/app/utils/onReturn";
import { isOversizedInlinePicture } from "@/app/utils/profilePicture";

// React warns about useLayoutEffect during server rendering.
const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** A server hiccup must not look like a logout, but nobody should wait long for the login page. */
async function restoreSession(): Promise<User | null> {
  const service = new PlayerService();
  for (const delay of [...RETRY_DELAYS_MS.slice(0, 3), null]) {
    try {
      return (await service.getUserBySession()).data as User;
    } catch (error) {
      if (delay === null || !isTemporaryFailure(error)) break;
      await sleep(delay);
    }
  }
  return null;
}

export const UserContext = React.createContext<{
  user: User | null;
  setUser: React.Dispatch<React.SetStateAction<User | null>>;
  inLobby: boolean;
  setInLobby: React.Dispatch<React.SetStateAction<boolean>>;
} | null>(null);

export const UserProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<User | null>(null);
  const [inLobby, setInLobby] = useState<boolean>(false);

  const [loading, setLoading] = useState(true);

  useEffect(() => {
    wakeGameServer();
    restoreSession().then((restored) => {
      setUser(restored);
      setLoading(false);
    });
  }, []);

  // A layout effect, because those run before the plain effects of every child.
  // Pages call the game server in their effects, which has to know the user by then.
  useIsomorphicLayoutEffect(() => {
    if (!user) return;
    listenForNotifications();
    registerUser(user.id, user.username).catch((error) =>
      console.warn("Could not register with the game server", error)
    );
  }, [user]);

  useEffect(
    () => onReturn(() => {
      reviveConnection().catch((error) => console.warn("Could not reconnect to the game server", error));
    }),
    []
  );

  const userRef = useRef(user);
  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(
    () => onLogoutElsewhere((userId) => {
      if (userRef.current?.id !== userId) return;
      endSession();
      void disconnectSignalR();
      setUser(null);
    }),
    []
  );

  // Pictures saved before the size limit are shrunk once. Loaded on demand, so
  // nobody else downloads the code.
  const userId = user?.id;
  const picture = user?.profilePicture;
  useEffect(() => {
    if (!userId || !isOversizedInlinePicture(picture)) return;
    import("@/app/utils/shrinkStoredPicture")
      .then((m) => m.shrinkStoredPicture(() => userRef.current, setUser))
      .catch((error) => console.warn("Could not shrink the profile picture", error));
  }, [userId, picture]);

  const context = useMemo(() => ({ user, setUser, inLobby, setInLobby }), [user, inLobby]);

  if (loading) {
    return <StartupScreen />;
  }

  return (
    <UserContext.Provider value={context}>{children}</UserContext.Provider>
  );
};
