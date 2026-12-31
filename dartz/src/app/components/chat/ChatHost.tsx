"use client";

import React, { useContext, useEffect, useLayoutEffect, useRef } from "react";
import dynamic from "next/dynamic";
import { useShallow } from "zustand/react/shallow";
import { listenToConversationRead, listenToDirectMessages } from "@/app/services/gameServer/chatService";
import { onReconnected } from "@/app/services/gameServer/signalRClient";
import {
  closeFriendTab,
  handleConversationRead,
  handleDirectMessage,
  loadThread,
  loadUnread,
  restoreTabs,
  useChatStore,
} from "@/app/utils/chatStore";
import { useFriendsStore } from "@/app/utils/globalStore";
import { UserContext } from "../userProvider/userProvider";
import ChatLauncher from "./ChatLauncher";
import { usePageVisible } from "./usePageVisible";

const ChatPanel = dynamic(() => import("./ChatPanel"), { ssr: false });

/** Receives direct messages on every page and shows the open chats, or the button for them. */
export default function ChatHost() {
  const userId = useContext(UserContext)?.user?.id;
  const { target, minimized } = useChatStore(useShallow(({ target, minimized }) => ({ target, minimized })));
  const inLobby = useChatStore((s) => s.lobby !== null);
  // Only messages from friends count as unread, so the badges depend on the list.
  const friendIds = useFriendsStore((s) => s.friends?.map((f) => f.user!.id).join());

  // Phones cut off tabs in the background, so look again on return.
  const visible = usePageVisible();

  useEffect(() => {
    if (visible && userId !== undefined && friendIds !== undefined) void loadUnread();
  }, [visible, userId, friendIds]);

  useEffect(() => {
    if (userId !== undefined) restoreTabs(userId);
  }, [userId]);

  // Former friends lose their tab.
  useEffect(() => {
    const { friends } = useFriendsStore.getState();
    if (!friends) return;
    const { friendTabs } = useChatStore.getState();
    friendTabs.filter((id) => !friends.some((f) => f.user!.id === id)).forEach(closeFriendTab);
  }, [friendIds]);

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

  // After a reload the tabs are back before the friends are.
  const hasChat = target !== null && (target.kind === "lobby" ? inLobby : friendIds !== undefined);
  const open = hasChat && !minimized;

  // The focus goes back to where it was, or to the button if there is one now. A layout
  // effect, because the text field takes the focus in a plain one.
  const launcher = useRef<HTMLButtonElement>(null);
  const opener = useRef<Element | null>(null);
  useLayoutEffect(() => {
    if (open) {
      opener.current = document.activeElement;
      return;
    }
    const previous = opener.current;
    if (!previous) return; // was not open before
    opener.current = null;
    if (launcher.current) launcher.current.focus();
    else if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
  }, [open]);

  if (open) return <ChatPanel target={target} />;
  return hasChat || inLobby ? <ChatLauncher ref={launcher} /> : null;
}
