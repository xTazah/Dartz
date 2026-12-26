"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "../../styles/navigation.module.scss";
import Image from "next/image";
import { UserGroupIcon } from "@heroicons/react/24/solid";
import { NAV_ITEMS } from "./navConfig";
import { useGuardedNavigation } from "./useGuardedNavigation";
import UnreadBadge from "../chat/UnreadBadge";
import { selectTotalUnread, useChatStore } from "@/app/utils/chatStore";

interface PhoneNavigationProps {
  friendListOpen: boolean;
  onToggleFriendList: () => void;
  friendListId: string;
}

export default function PhoneNavigation({
  friendListOpen,
  onToggleFriendList,
  friendListId,
}: PhoneNavigationProps) {
  const pathname = usePathname();
  const { linkProps, leaveModal } = useGuardedNavigation();
  const unread = useChatStore(selectTotalUnread);

  return (
    <>
      <div className="shadow-lg lg:hidden fixed z-30 w-full px-3 py-2 rounded-b-xl bg-[var(--component-background)] top-0">
        <div className="flex justify-between items-center">
          <Link {...linkProps("/")} aria-label="Dartz home">
            <Image src="/images/dartz-logo.svg" width={80} height={100} alt="" className="dz-logo" />
          </Link>
          <button
            type="button"
            className={`relative ${styles.phoneTopButton}`}
            onClick={onToggleFriendList}
            aria-label={`Friends and notifications${unread > 0 ? `, ${unread} unread messages` : ""}`}
            aria-expanded={friendListOpen}
            aria-controls={friendListId}
          >
            <UserGroupIcon className="size-6" color="#6F7172" aria-hidden="true" />
            <UnreadBadge count={unread} />
          </button>
        </div>
      </div>

      <nav
        aria-label="Main"
        className="shadow-lg lg:hidden fixed z-30 w-full px-2 py-1 rounded-t-xl bg-[var(--component-background)] bottom-0"
      >
        <ul className={styles.phoneNavList}>
          {NAV_ITEMS.map(({ key, label, path, Icon, isActive }) => {
            const active = isActive(pathname);
            return (
              <li key={key} className="flex-1">
                <Link
                  {...linkProps(path)}
                  className={`${styles.phoneNavigationButton} ${active ? styles.selected : ""}`}
                  aria-current={active ? "page" : undefined}
                >
                  <Icon className="size-5" color="#6F7172" aria-hidden="true" />
                  <span>{label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {leaveModal}
    </>
  );
}
