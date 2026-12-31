"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "../../styles/navigation.module.scss";
import Image from "next/image";
import { ChevronLeftIcon } from "@heroicons/react/24/solid";
import { NAV_ITEMS } from "./navConfig";
import { useGuardedNavigation } from "./useGuardedNavigation";
import LiveGame from "../lobby/session/LiveGame";

interface NavigationProps {
  collapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
}

export default function Navigation({ collapsed, setCollapsed }: NavigationProps) {
  const pathname = usePathname();
  const { linkProps, leaveModal } = useGuardedNavigation();

  return (
    <nav
      aria-label="Main"
      className={`${styles.navigation} ${collapsed ? styles.collapsed : ""}`}
    >
      <div className={styles.toggleButton}>
        <button
          type="button"
          onClick={() => setCollapsed(!collapsed)}
          aria-label={collapsed ? "Expand navigation" : "Collapse navigation"}
          aria-expanded={!collapsed}
        >
          <ChevronLeftIcon className={`size-5 ${styles.toggleIcon}`} aria-hidden="true" />
        </button>
      </div>

      <Link
        {...linkProps("/")}
        aria-label="Dartz home"
        aria-current={pathname === "/" ? "page" : undefined}
        title="Home"
        className={styles.logo}
      >
        {/* The same image twice, cut into symbol and text, so the text can fade out on its own. */}
        <Image src="/images/dartz-logo.svg" width={130} height={65} alt="" className={`dz-logo ${styles.logoSymbol}`} />
        <Image src="/images/dartz-logo.svg" width={130} height={65} alt="" className={`dz-logo ${styles.logoText}`} />
      </Link>

      {NAV_ITEMS.map(({ key, label, path, Icon, isActive }) => {
        const active = isActive(pathname);
        return (
          <Link
            key={key}
            {...linkProps(path)}
            className={`${styles.navigationButton} ${active ? styles.selected : ""}`}
            aria-current={active ? "page" : undefined}
            title={collapsed ? label : undefined}
          >
            <Icon className="size-5 shrink-0" color="#6F7172" aria-hidden="true" />
            <span className={styles.label}>{label}</span>
          </Link>
        );
      })}

      <LiveGame variant={collapsed ? "mini" : "card"} />

      {leaveModal}
    </nav>
  );
}
