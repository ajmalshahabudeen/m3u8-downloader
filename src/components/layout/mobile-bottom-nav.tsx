"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { NAV_LINKS, isNavLinkActive } from "@/components/layout/nav-links";
import { cn } from "@/lib/utils";

export function MobileBottomNav() {
  const pathname = usePathname();

  return (
    <motion.nav
      aria-label="Mobile navigation"
      initial={{ y: 72, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ type: "spring", stiffness: 360, damping: 32 }}
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:hidden"
    >
      <div
        style={{ viewTransitionName: "mobile-nav" }}
        className="pointer-events-auto mx-auto grid max-w-lg grid-cols-6 items-center gap-0.5 rounded-2xl border border-border/70 bg-background/75 p-1.5 shadow-[0_8px_32px_rgba(15,23,42,0.16)] backdrop-blur-xl backdrop-saturate-150 dark:border-white/12 dark:bg-background/70 dark:shadow-[0_12px_36px_rgba(0,0,0,0.55)]"
      >
        {NAV_LINKS.map(({ href, mobileLabel, icon: Icon }) => {
          const active = isNavLinkActive(pathname, href);
          return (
            <motion.div key={href} whileTap={{ scale: 0.9 }} className="min-w-0">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[10px] leading-tight font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {active && (
                  <>
                    <motion.span
                      layoutId="mobile-bottom-nav-pill"
                      transition={{
                        type: "spring",
                        stiffness: 420,
                        damping: 32,
                        mass: 0.75,
                      }}
                      className="absolute inset-0 -z-10 rounded-xl bg-muted/95 ring-1 ring-border/70 dark:bg-white/12 dark:ring-white/15"
                    />
                    <motion.span
                      layoutId="mobile-bottom-nav-indicator"
                      transition={{
                        type: "spring",
                        stiffness: 420,
                        damping: 32,
                        mass: 0.75,
                      }}
                      className="absolute top-0.5 h-0.5 w-5 rounded-full bg-indigo-500 dark:bg-indigo-400"
                    />
                  </>
                )}
                <motion.span
                  animate={{
                    y: active ? -1 : 0,
                    scale: active ? 1.1 : 1,
                  }}
                  transition={{ type: "spring", stiffness: 500, damping: 28 }}
                  className="flex h-5 w-5 items-center justify-center"
                >
                  <Icon className="h-[1.15rem] w-[1.15rem] shrink-0" />
                </motion.span>
                <span className="max-w-full truncate tracking-tight">
                  {mobileLabel}
                </span>
              </Link>
            </motion.div>
          );
        })}
      </div>
    </motion.nav>
  );
}
