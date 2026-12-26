"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "../../styles/navigation.module.scss";
import Image from "next/image";
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/solid";
import { NAV_ITEMS } from "./navConfig";
import { useGuardedNavigation } from "./useGuardedNavigation";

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
          {collapsed ? (
            <ChevronRightIcon className="size-5" aria-hidden="true" />
          ) : (
            <ChevronLeftIcon className="size-5" aria-hidden="true" />
          )}
        </button>
      </div>

      <Link
        {...linkProps("/")}
        aria-label="Dartz home"
        className={`inline-block ${collapsed ? "mt-3 mb-8" : ""}`}
      >
        {collapsed ? (
          <Image
            src="/images/DartzIconTransparent.png"
            width={40}
            height={100}
            alt=""
            className="dz-logo"
          />
        ) : (
          <Image src="/images/DartsLogo.png" width={130} height={100} alt="" className="dz-logo" />
        )}
      </Link>

      {NAV_ITEMS.map(({ key, label, path, Icon, isActive }) => {
        const active = isActive(pathname);
        return (
          <Link
            key={key}
            {...linkProps(path)}
            className={`${styles.navigationButton} ${active ? styles.selected : ""}`}
            aria-current={active ? "page" : undefined}
            aria-label={collapsed ? label : undefined}
            title={collapsed ? label : undefined}
          >
            <Icon className="size-5" color="#6F7172" aria-hidden="true" />
            {!collapsed && label}
          </Link>
        );
      })}

      {leaveModal}
    </nav>
  );
}
