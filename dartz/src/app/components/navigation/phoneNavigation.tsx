"use client";

import React from "react";
import { usePathname } from "next/navigation";
import styles from "../../styles/navigation.module.scss";
import Image from "next/image";
import { UserGroupIcon } from "@heroicons/react/24/solid";
import { NAV_ITEMS } from "./navConfig";
import { useGuardedNavigation } from "./useGuardedNavigation";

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
  const { navigate, leaveModal } = useGuardedNavigation();

  return (
    <>
      <div className="shadow-lg lg:hidden fixed z-30 w-full px-3 py-2 rounded-b-xl bg-[var(--component-background)] top-0">
        <div className="flex justify-between items-center">
          <button type="button" aria-label="Dartz home" onClick={() => navigate("/")}>
            <Image src="/images/DartsLogo.png" width={80} height={100} alt="" className="dz-logo" />
          </button>
          <button
            type="button"
            className={styles.phoneTopButton}
            onClick={onToggleFriendList}
            aria-label="Friends and notifications"
            aria-expanded={friendListOpen}
            aria-controls={friendListId}
          >
            <UserGroupIcon className="size-6" color="#6F7172" aria-hidden="true" />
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
                <button
                  type="button"
                  className={`${styles.phoneNavigationButton} ${active ? styles.selected : ""}`}
                  onClick={() => navigate(path)}
                  aria-current={active ? "page" : undefined}
                >
                  <Icon className="size-5" color="#6F7172" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      {leaveModal}
    </>
  );
}
