"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { Settings } from "lucide-react";
import { AnimatedThemeToggler } from "@/components/magic-ui/animated-theme-toggler";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { NAV_LINKS, isNavLinkActive } from "@/components/layout/nav-links";
import { cn } from "@/lib/utils";

export function Header() {
  const pathname = usePathname();

  return (
    <header
      style={{ viewTransitionName: "site-header" }}
      className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur-md"
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-4 sm:gap-6">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2 font-semibold tracking-tight"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-indigo-500/40 bg-linear-to-br from-slate-950 via-indigo-950 to-indigo-900 shadow-sm">
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="shrink-0"
              >
                <path
                  d="M3 5.5C3 4.6 4 4.1 4.8 4.6L11.2 9.1C11.9 9.6 11.9 10.7 11.2 11.1L4.8 15.6C4 16.1 3 15.6 3 14.7V5.5Z"
                  fill="url(#hdr-gradient-play)"
                />
                <path
                  d="M17 4V13M17 13L13.5 9.5M17 13L20.5 9.5"
                  stroke="url(#hdr-gradient-arrow)"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M13.5 17H20.5"
                  stroke="url(#hdr-gradient-arrow)"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
                <defs>
                  <linearGradient
                    id="hdr-gradient-play"
                    x1="3"
                    y1="4.6"
                    x2="11.2"
                    y2="15.6"
                    gradientUnits="userSpaceOnUse"
                  >
                    <stop stopColor="#6366F1" />
                    <stop offset="1" stopColor="#A855F7" />
                  </linearGradient>
                  <linearGradient
                    id="hdr-gradient-arrow"
                    x1="17"
                    y1="4"
                    x2="17"
                    y2="17"
                    gradientUnits="userSpaceOnUse"
                  >
                    <stop stopColor="#38BDF8" />
                    <stop offset="1" stopColor="#6366F1" />
                  </linearGradient>
                </defs>
              </svg>
            </span>
            <span className="font-heading whitespace-nowrap text-sm sm:text-base">
              Video Downloader
            </span>
          </Link>

          {/* Desktop & tablet top navigation (mobile uses MobileBottomNav) */}
          <nav
            aria-label="Primary"
            className="hidden items-center gap-1 md:flex"
          >
            {NAV_LINKS.map(({ href, label, icon: Icon }) => {
              const active = isNavLinkActive(pathname, href);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative inline-flex items-center gap-2 rounded-md px-2.5 py-2 text-sm whitespace-nowrap transition-colors lg:px-3",
                    active
                      ? "text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="desktop-nav-active-pill"
                      transition={{
                        type: "spring",
                        stiffness: 420,
                        damping: 34,
                      }}
                      className="absolute inset-0 -z-10 rounded-md bg-muted"
                    />
                  )}
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="hidden lg:inline">{label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                asChild
                variant="outline"
                size="icon"
                className={cn(
                  pathname.startsWith("/settings") &&
                    "border-primary/40 bg-muted text-foreground",
                )}
              >
                <Link
                  href="/settings"
                  aria-label="Settings"
                  aria-current={
                    pathname.startsWith("/settings") ? "page" : undefined
                  }
                >
                  <Settings className="h-4 w-4" />
                </Link>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Settings</TooltipContent>
          </Tooltip>
          <AnimatedThemeToggler />
        </div>
      </div>
    </header>
  );
}
