"use client";

import { useEffect } from "react";
import { RefreshCw } from "lucide-react";
import { ErrorCard } from "@/components/ui/error-card";
import "./globals.css";

export default function GlobalError({
  error,
  unstable_retry,
  reset,
}: {
  error: Error & { digest?: string };
  unstable_retry?: () => void;
  reset?: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const handleRetry = () => {
    if (unstable_retry) {
      unstable_retry();
    } else if (reset) {
      reset();
    } else {
      window.location.reload();
    }
  };

  return (
    <html lang="en" className="h-full antialiased">
      <body className="relative flex min-h-full flex-col overflow-x-clip bg-background font-sans text-foreground">
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,rgba(239,68,68,0.12),transparent_60%)]"
        />
        <main className="mx-auto flex w-full min-w-0 max-w-2xl flex-1 items-center justify-center px-4 py-12 sm:px-6">
          <ErrorCard
            size="lg"
            title="Application error"
            message={
              error?.message?.trim() ||
              "A critical error prevented the application layout from rendering."
            }
            details={error?.digest ? `Error digest: ${error.digest}` : undefined}
            hint="Try recovering below or reload the page."
            collapsible
            copyable
            onRetry={handleRetry}
            actions={
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/25 bg-background/60 px-2.5 py-1 text-xs font-medium text-foreground backdrop-blur-sm transition-colors hover:bg-muted/80"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Reload page
              </button>
            }
          />
        </main>
      </body>
    </html>
  );
}
