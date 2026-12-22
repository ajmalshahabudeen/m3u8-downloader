"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_LINKS, isNavLinkActive } from "@/components/layout/nav-links";
import { cn } from "@/lib/utils";

export function MobileBottomNav() {
  const pathname = usePathname();
  const activeIndex = NAV_LINKS.findIndex(({ href }) =>
    isNavLinkActive(pathname, href),
  );

  return (
    <nav
      aria-label="Mobile navigation"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:hidden"
    >
      <div
        style={{ viewTransitionName: "mobile-nav" }}
        className="pointer-events-auto relative mx-auto max-w-lg rounded-2xl border border-border/70 bg-background/78 p-1.5 shadow-[0_8px_28px_rgba(15,23,42,0.14)] backdrop-blur-md dark:border-white/12 dark:bg-zinc-950/72 dark:shadow-[0_10px_30px_rgba(0,0,0,0.5)]"
      >
        <div className="relative grid grid-cols-6 items-center">
          {/* Single GPU-composited sliding pill & top accent bar (zero JS layout thrash) */}
          <div
            aria-hidden="true"
            style={{
              transform: `translate3d(${Math.max(0, activeIndex) * 100}%, 0, 0)`,
            }}
            className={cn(
              "pointer-events-none absolute inset-y-0 left-0 w-1/6 px-0.5 transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform",
              activeIndex < 0 ? "opacity-0" : "opacity-100",
            )}
          >
            <span className="relative block h-full w-full rounded-xl bg-muted/90 ring-1 ring-border/70 dark:bg-white/12 dark:ring-white/15">
              <span className="absolute top-0.5 left-1/2 h-0.5 w-5 -translate-x-1/2 rounded-full bg-indigo-500 dark:bg-indigo-400" />
            </span>
          </div>

          {NAV_LINKS.map(({ href, mobileLabel, icon: Icon }, index) => {
            const active = index === activeIndex;
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative z-10 flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[10px] leading-tight font-medium transition-colors duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <span
                  className={cn(
                    "flex h-5 w-5 items-center justify-center transition-transform duration-150 ease-out",
                    active ? "-translate-y-px scale-105" : "translate-y-0 scale-100",
                  )}
                >
                  <Icon className="h-[1.15rem] w-[1.15rem] shrink-0" />
                </span>
                <span className="max-w-full truncate tracking-tight">
                  {mobileLabel}
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
