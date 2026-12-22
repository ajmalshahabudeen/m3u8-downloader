"use client";

import { useEffect } from "react";
import { MotionConfig } from "motion/react";
import { ThemeProvider } from "next-themes";
import { connectDownloads } from "@/store/download-store";
import { startConnectivityMonitor } from "@/store/connectivity-store";
import { PwaManager } from "@/components/pwa/pwa-manager";
import { SmoothScroll } from "@/components/layout/smooth-scroll";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";

export function Providers({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const disconnectDownloads = connectDownloads();
    const stopConnectivity = startConnectivityMonitor();
    return () => {
      disconnectDownloads();
      stopConnectivity();
    };
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
        <TooltipProvider delayDuration={200}>
          <SmoothScroll />
          <PwaManager />
          {children}
          <Toaster richColors position="top-right" />
        </TooltipProvider>
      </ThemeProvider>
    </MotionConfig>
  );
}
