import {
  AcademicCapIcon,
  UserCircleIcon,
  ChartPieIcon,
  Cog6ToothIcon,
} from "@heroicons/react/24/solid";

export interface NavItem {
  key: string;
  label: string;
  path: string;
  Icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  /** Decides whether this entry is the current page for a given pathname. */
  isActive: (pathname: string) => boolean;
}

/** The way home is the logo. */
export const NAV_ITEMS: NavItem[] = [
  {
    key: "statistics",
    label: "Statistics",
    path: "/statistics",
    Icon: ChartPieIcon,
    isActive: (p) => p.startsWith("/statistics") || p.startsWith("/match"),
  },
  {
    key: "training",
    label: "Training",
    path: "/training",
    Icon: AcademicCapIcon,
    isActive: (p) => p.startsWith("/training"),
  },
  {
    key: "profile",
    label: "Profile",
    path: "/profile",
    Icon: UserCircleIcon,
    isActive: (p) => p === "/profile",
  },
  {
    key: "settings",
    label: "Settings",
    path: "/settings",
    Icon: Cog6ToothIcon,
    isActive: (p) => p.startsWith("/settings"),
  },
];
