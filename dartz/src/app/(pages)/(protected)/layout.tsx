"use client";

import "../../globals.css";
import Navigation from "../../components/navigation/navigation";
import FriendList from "../../components/friendList/friendList";
import { withAuth } from "@/app/components/withAuth";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import DndProvider from "@/app/components/DragDrop/dndProvider";
import { XMarkIcon } from "@heroicons/react/24/solid";
import PhoneNavigation from "@/app/components/navigation/phoneNavigation";
import ChatHost from "@/app/components/chat/ChatHost";
import LobbySessionHost from "@/app/components/lobby/session/LobbySessionHost";
import { useChatStore } from "@/app/utils/chatStore";

// The router prefetches a page's code but not its styles, so a prefetched page would
// flash unstyled. Load the (small) page styles up front, in the order the pages use them.
import "@/app/styles/dashboard.module.scss";
import "@/app/styles/profile.module.scss";
import "@/app/styles/statistics.module.scss";
import "@/app/styles/coach.module.scss";
import "@/app/styles/heatmap.module.scss";
import "@/app/styles/training.module.scss";
import "@/app/styles/matchHistory.module.scss";
import "@/app/styles/lobby.module.scss";
import "@/app/styles/bots.module.scss";
import "@/app/styles/camera.module.scss";
import "@/app/styles/matchDetail.module.scss";
import "@/app/styles/settings.module.scss";
import "@/app/components/lobby/emotes/emotes.module.scss";
import "@/app/components/chat/chat.module.scss";

const FRIEND_PANEL_ID = "friend-panel";

function ProtectedLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);

  // Mobile only: whether the friend list slide-over is open.
  const [friendListOpen, setFriendListOpen] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  const openFriendList = () => {
    returnFocusRef.current = document.activeElement as HTMLElement | null;
    setFriendListOpen(true);
  };
  const closeFriendList = () => {
    setFriendListOpen(false);
    returnFocusRef.current?.focus();
    returnFocusRef.current = null;
  };

  // Close when the user navigates somewhere or opens a chat.
  const chat = useChatStore((s) => s.target);
  useEffect(() => {
    setFriendListOpen(false);
  }, [pathname, chat]);

  // While open: Escape closes, the page behind does not scroll, focus moves in.
  useEffect(() => {
    if (!friendListOpen) return;
    closeButtonRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeFriendList();
    };
    const onResize = () => {
      if (window.innerWidth >= 1024) setFriendListOpen(false);
    };
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
      document.body.style.overflow = previousOverflow;
    };
  }, [friendListOpen]);

  return (
    <DndProvider onFriendPointerDrag={() => setFriendListOpen(false)}>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-3 focus:py-2 focus:rounded-md focus:bg-[var(--primary)] focus:text-white"
      >
        Skip to content
      </a>
      {/* Desktop: both sidebars are sticky at viewport height and scroll on
          their own, so only the middle column moves with the page. They are a
          sixth of the width each; plain lengths (no fr or auto), because only
          those animate. 5rem is a menu icon plus its padding. */}
      <div
        className={`grid grid-cols-1 gap-7 relative min-h-screen lg:transition-[grid-template-columns] lg:duration-[250ms] lg:ease-[ease] ${
          collapsed
            ? "lg:grid-cols-[5rem_minmax(0,1fr)_max(14rem,calc((100%-3.5rem)/6))]"
            : "lg:grid-cols-[max(10.75rem,calc((100%-3.5rem)/6))_minmax(0,1fr)_max(14rem,calc((100%-3.5rem)/6))]"
        }`}
      >
        <div className="hidden lg:block lg:sticky lg:top-0 lg:self-start lg:h-screen">
          <Navigation collapsed={collapsed} setCollapsed={setCollapsed} />
        </div>

        <div className="min-w-0 pt-20 pb-[calc(6rem+var(--live-bar-height))] px-4 sm:px-8 lg:p-0 lg:pb-6 relative">
          <main id="main-content" tabIndex={-1} className="lg:mt-4 outline-none">
            {children}
          </main>
        </div>

        {/* Backdrop (mobile only) */}
        {friendListOpen && (
          <div
            className="lg:hidden fixed inset-0 z-40 bg-black/50 backdrop-blur-[2px]"
            onClick={closeFriendList}
            aria-hidden="true"
          />
        )}

        {/* Friend list: slide-over on mobile, sticky column on desktop */}
        <aside
          id={FRIEND_PANEL_ID}
          aria-label="Friends and notifications"
          className={`fixed inset-y-0 right-0 z-50 w-[85vw] max-w-sm overflow-y-auto overflow-x-hidden bg-[var(--component-background)] shadow-2xl transition-[transform,visibility] duration-200 ${
            friendListOpen ? "translate-x-0 visible" : "translate-x-full invisible"
          } lg:sticky lg:top-0 lg:bottom-auto lg:right-auto lg:self-start lg:h-screen lg:z-auto lg:w-auto lg:min-w-0 lg:max-w-none lg:transform-none lg:visible lg:shadow-none`}
        >
          <div className="lg:hidden flex items-center justify-between px-5 pt-4">
            <span className="font-semibold">Friends</span>
            <button
              ref={closeButtonRef}
              type="button"
              onClick={closeFriendList}
              aria-label="Close friends panel"
              className="flex size-11 items-center justify-center rounded-md hover:bg-[var(--component-background-hover)] transition-colors"
            >
              <XMarkIcon className="size-6" aria-hidden="true" />
            </button>
          </div>
          <FriendList />
        </aside>

        <PhoneNavigation
          friendListOpen={friendListOpen}
          onToggleFriendList={() =>
            friendListOpen ? closeFriendList() : openFriendList()
          }
          friendListId={FRIEND_PANEL_ID}
        />
      </div>
      <LobbySessionHost />
      <ChatHost />
    </DndProvider>
  );
}

export default withAuth(ProtectedLayout);
