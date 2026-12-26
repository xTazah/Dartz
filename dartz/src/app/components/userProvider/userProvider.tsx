"use client";

import React, { useState, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { User } from "@/app/utils/types";
import PlayerService from "@/app/services/backend/playerService";
import { StartupScreen } from "./startupScreen";
import {
  registerUser,
  setGameServerToken,
  wakeGameServer,
} from "@/app/services/gameServer/signalRClient";
import { isOversizedInlinePicture } from "@/app/utils/profilePicture";

// React warns about useLayoutEffect during server rendering.
const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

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
    const service = new PlayerService();
    try {
      service
        .getUserBySession()
        .then((response) => {
          if (response.status === 200) {
            const user = response.data as User;

            setUser(user);
          }
        })
        .catch(() => setUser(null))
        .finally(() => setLoading(false));
    } catch {
      setUser(null); // Explicitly set user to null
      setLoading(false);
    }
  }, []);

  // A layout effect, because those run before the plain effects of every child.
  // Pages connect to the game server in their effects, and connecting without
  // the JWT fails and is only retried a second later.
  useIsomorphicLayoutEffect(() => {
    setGameServerToken(user?.token ?? null);
    if (user) registerUser(user.id, user.username);
  }, [user]);

  const userRef = useRef(user);
  useEffect(() => {
    userRef.current = user;
  }, [user]);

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
