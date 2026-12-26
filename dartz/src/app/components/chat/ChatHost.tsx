"use client";

import React, { useContext, useEffect } from "react";
import dynamic from "next/dynamic";
import { listenToConversationRead, listenToDirectMessages } from "@/app/services/gameServer/chatService";
import { onReconnected } from "@/app/services/gameServer/signalRClient";
import {
  handleConversationRead,
  handleDirectMessage,
  loadThread,
  loadUnread,
  useChatStore,
} from "@/app/utils/chatStore";
import { useFriendsStore } from "@/app/utils/globalStore";
import { UserContext } from "../userProvider/userProvider";
import { usePageVisible } from "./usePageVisible";

const ChatPanel = dynamic(() => import("./ChatPanel"), { ssr: false });

/** Receives direct messages on every page and shows the open chat. */
export default function ChatHost() {
  const userId = useContext(UserContext)?.user?.id;
  const target = useChatStore((s) => s.target);
  // Only messages from friends count as unread, so the badges depend on the list.
  const friendIds = useFriendsStore((s) => s.friends?.map((f) => f.user!.id).join());

  // Phones cut off tabs in the background, so look again on return.
  const visible = usePageVisible();

  useEffect(() => {
    if (visible && userId !== undefined && friendIds !== undefined) void loadUnread();
  }, [visible, userId, friendIds]);

  useEffect(() => {
    if (userId === undefined) return;
    const unsubscribe = [
      listenToDirectMessages((...args) => void handleDirectMessage(...args)),
      listenToConversationRead(handleConversationRead),
      // Signals were missed while the connection was gone.
      onReconnected(() => {
        void loadUnread();
        const current = useChatStore.getState().target;
        if (current?.kind === "friend") loadThread(current.friendId).catch(() => {});
      }),
    ];
    return () => unsubscribe.forEach((stop) => stop());
  }, [userId]);

  return target ? <ChatPanel target={target} /> : null;
}
