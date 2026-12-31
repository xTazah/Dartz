"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { friendChatActions, friendKey, loadOlder, loadThread, markRead, useChatStore } from "@/app/utils/chatStore";
import { User } from "@/app/utils/types";
import ChatThread from "./ChatThread";
import { usePageVisible } from "./usePageVisible";
import styles from "./chat.module.scss";

interface FriendChatProps {
  me: NonNullable<User>;
  friend: NonNullable<User>;
}

export default function FriendChat({ me, friend }: FriendChatProps) {
  const thread = useChatStore((s) => s.threads[friend.id]);
  const unread = useChatStore((s) => s.unread[friend.id] ?? 0);
  const visible = usePageVisible();
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    loadThread(friend.id).catch(() => setFailed(true));
  }, [friend.id]);
  useEffect(() => {
    if (visible) load();
  }, [visible, load]);

  const newestId = thread?.messages[thread.messages.length - 1]?.id;
  useEffect(() => {
    if (visible && unread > 0 && newestId !== undefined) void markRead(friend.id, newestId);
  }, [visible, unread, newestId, friend.id]);

  const actions = useMemo(() => friendChatActions(friend.id, me.id), [friend.id, me.id]);

  if (!thread) {
    return (
      <div className={styles.empty} role="status">
        {failed ? "Could not load the messages." : "Loading messages…"}
        {failed && (
          <button type="button" className={styles.textButton} onClick={load}>
            Try again
          </button>
        )}
      </div>
    );
  }

  return (
    <ChatThread
      chatKey={friendKey(friend.id)}
      messages={thread.messages}
      meId={me.id}
      personOf={(id) => {
        const user = id === me.id ? me : id === friend.id ? friend : undefined;
        return user && { name: user.username, picture: user.profilePicture };
      }}
      actions={actions}
      placeholder={`Message ${friend.username}`}
      empty={`No messages yet. Say hi to ${friend.username}!`}
      onLoadOlder={thread.hasMore ? () => loadOlder(friend.id) : undefined}
    />
  );
}
