import type { IconType } from "react-icons";
import {
  HiOutlineCollection,
  HiOutlineDownload,
  HiOutlineGlobeAlt,
  HiOutlineSearchCircle,
  HiOutlineSparkles,
  HiOutlineViewGridAdd,
} from "react-icons/hi";

export interface NavLinkItem {
  href: string;
  label: string;
  mobileLabel: string;
  icon: IconType;
}

export const NAV_LINKS: readonly NavLinkItem[] = [
  {
    href: "/",
    label: "Analyze",
    mobileLabel: "Analyze",
    icon: HiOutlineSparkles,
  },
  {
    href: "/single",
    label: "Single",
    mobileLabel: "Single",
    icon: HiOutlineDownload,
  },
  {
    href: "/batch",
    label: "Batch",
    mobileLabel: "Batch",
    icon: HiOutlineViewGridAdd,
  },
  {
    href: "/extract",
    label: "From URL",
    mobileLabel: "Extract",
    icon: HiOutlineSearchCircle,
  },
  {
    href: "/all-video-downloader",
    label: "All Video",
    mobileLabel: "All Video",
    icon: HiOutlineGlobeAlt,
  },
  {
    href: "/youtube-playlist",
    label: "Playlist",
    mobileLabel: "Playlist",
    icon: HiOutlineCollection,
  },
];

export function isNavLinkActive(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}
