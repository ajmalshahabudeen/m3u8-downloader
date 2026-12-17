"use client";

import { useState } from "react";
import {
  AlertOctagon,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  RotateCcw,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";

export interface ErrorCardProps {
  title?: string;
  message?: string | null;
  details?: string | null;
  hint?: string | null;
  size?: "sm" | "md" | "lg";
  collapsible?: boolean;
  copyable?: boolean;
  onRetry?: () => void;
  retryLabel?: string;
  onDismiss?: () => void;
  actions?: React.ReactNode;
  className?: string;
}

const COLLAPSE_CHAR_THRESHOLD = 180;
const COLLAPSE_LINE_THRESHOLD = 3;

export function ErrorCard({
  title,
  message,
  details,
  hint,
  size = "md",
  collapsible = false,
  copyable = false,
  onRetry,
  retryLabel = "Try again",
  onDismiss,
  actions,
  className,
}: ErrorCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);

  const trimmedMessage = message?.trim();
  if (!trimmedMessage) return null;

  const isLong =
    collapsible &&
    (trimmedMessage.length > COLLAPSE_CHAR_THRESHOLD ||
      trimmedMessage.split("\n").length > COLLAPSE_LINE_THRESHOLD);

  const isSm = size === "sm";
  const isLg = size === "lg";

  const handleCopy = async () => {
    try {
      const fullText = details
        ? `${trimmedMessage}\n\n${details}`
        : trimmedMessage;
      await navigator.clipboard.writeText(fullText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard permission unavailable */
    }
  };

  return (
    <div
      role="alert"
      aria-live="polite"
      className={cn(
        "relative w-full min-w-0 max-w-full overflow-hidden rounded-xl border border-red-500/30 bg-red-500/[0.08] text-left text-red-950 whitespace-normal shadow-sm shadow-red-500/5 ring-1 ring-inset ring-red-500/15 backdrop-blur-md dark:border-red-500/35 dark:bg-red-950/35 dark:text-red-50 dark:ring-red-400/10",
        isSm ? "rounded-lg px-3 py-2.5" : isLg ? "p-5 sm:p-6" : "p-3.5 sm:p-4",
        className,
      )}
    >
      <div className={cn("flex min-w-0 items-start", isSm ? "gap-2.5" : "gap-3")}>
        <span
          aria-hidden="true"
          className={cn(
            "flex shrink-0 items-center justify-center rounded-lg border border-red-500/25 bg-red-500/15 text-red-600 dark:border-red-400/25 dark:bg-red-500/20 dark:text-red-400",
            isSm ? "mt-0.5 h-6 w-6" : isLg ? "h-10 w-10" : "mt-0.5 h-8 w-8",
          )}
        >
          <AlertOctagon
            className={cn(isSm ? "h-3.5 w-3.5" : isLg ? "h-5 w-5" : "h-4 w-4")}
          />
        </span>

        <div className="min-w-0 flex-1 space-y-1.5">
          {(title || copyable || onDismiss) && (
            <div className="flex min-w-0 items-start justify-between gap-2">
              {title ? (
                <p
                  className={cn(
                    "min-w-0 flex-1 font-semibold leading-snug text-red-800 break-words [overflow-wrap:anywhere] dark:text-red-300",
                    isSm ? "text-xs" : isLg ? "text-base" : "text-sm",
                  )}
                >
                  {title}
                </p>
              ) : (
                <span className="flex-1" />
              )}

              {(copyable || onDismiss) && (
                <div className="flex shrink-0 items-center gap-1">
                  {copyable && (
                    <button
                      type="button"
                      onClick={() => void handleCopy()}
                      title={copied ? "Copied error" : "Copy error message"}
                      aria-label={copied ? "Copied error" : "Copy error message"}
                      className="inline-flex h-6 w-6 items-center justify-center rounded-md text-red-700/75 transition-colors hover:bg-red-500/15 hover:text-red-900 dark:text-red-300/75 dark:hover:bg-red-500/20 dark:hover:text-red-100"
                    >
                      {copied ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  )}
                  {onDismiss && (
                    <button
                      type="button"
                      onClick={onDismiss}
                      title="Dismiss error"
                      aria-label="Dismiss error"
                      className="inline-flex h-6 w-6 items-center justify-center rounded-md text-red-700/75 transition-colors hover:bg-red-500/15 hover:text-red-900 dark:text-red-300/75 dark:hover:bg-red-500/20 dark:hover:text-red-100"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          <div
            className={cn(
              "min-w-0 w-full",
              expanded &&
                "max-h-48 overflow-y-auto overflow-x-hidden pr-1",
            )}
          >
            <p
              className={cn(
                "whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed text-red-800/90 dark:text-red-200/90",
                isSm ? "text-xs" : "text-sm",
                isLong && !expanded && "line-clamp-3",
              )}
            >
              {trimmedMessage}
            </p>
          </div>

          {details && (
            <p className="font-mono text-[11px] leading-snug text-red-700/80 break-words [overflow-wrap:anywhere] dark:text-red-300/80">
              {details}
            </p>
          )}

          {hint && (
            <p className="text-xs leading-snug text-red-700/85 break-words [overflow-wrap:anywhere] dark:text-red-300/85">
              {hint}
            </p>
          )}

          {(isLong || onRetry || actions) && (
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {isLong && (
                <button
                  type="button"
                  onClick={() => setExpanded((prev) => !prev)}
                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-500/15 hover:text-red-900 dark:text-red-300 dark:hover:bg-red-500/20 dark:hover:text-red-100"
                >
                  {expanded ? (
                    <>
                      <ChevronUp className="h-3.5 w-3.5" />
                      Show less
                    </>
                  ) : (
                    <>
                      <ChevronDown className="h-3.5 w-3.5" />
                      Show full error
                    </>
                  )}
                </button>
              )}

              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/35 bg-red-500/15 px-2.5 py-1 text-xs font-medium text-red-800 transition-colors hover:bg-red-500/25 dark:border-red-400/30 dark:bg-red-500/20 dark:text-red-100 dark:hover:bg-red-500/30"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {retryLabel}
                </button>
              )}

              {actions}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
