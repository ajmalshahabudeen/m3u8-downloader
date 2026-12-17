"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Home } from "lucide-react";
import { ErrorCard } from "@/components/ui/error-card";

export default function AppError({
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
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col items-center justify-center py-8 sm:py-12">
      <ErrorCard
        size="lg"
        title="Something went wrong"
        message={
          error?.message?.trim() ||
          "An unexpected error occurred while rendering this page."
        }
        details={error?.digest ? `Error digest: ${error.digest}` : undefined}
        hint="You can retry loading this view or return to the home page."
        collapsible
        copyable
        onRetry={handleRetry}
        actions={
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border/60 bg-background/60 px-2.5 py-1 text-xs font-medium text-foreground backdrop-blur-sm transition-colors hover:bg-muted/80"
          >
            <Home className="h-3.5 w-3.5" />
            Return home
          </Link>
        }
      />
    </div>
  );
}
