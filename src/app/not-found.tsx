import Link from "next/link";
import { Home } from "lucide-react";
import { ErrorCard } from "@/components/ui/error-card";

export default function NotFound() {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col items-center justify-center py-10 sm:py-16">
      <ErrorCard
        size="lg"
        title="404 — Page not found"
        message="The page you requested does not exist or may have been moved."
        actions={
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/15 px-3 py-1.5 text-xs font-medium text-red-800 transition-colors hover:bg-red-500/25 dark:border-red-400/30 dark:bg-red-500/20 dark:text-red-100 dark:hover:bg-red-500/30"
          >
            <Home className="h-3.5 w-3.5" />
            Back to home
          </Link>
        }
      />
    </div>
  );
}
