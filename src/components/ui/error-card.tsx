"use client";

import { useId, useState } from "react";
import {
  Check,
  ChevronDown,
  CircleAlert,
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

function errorSummary(message: string) {
  if (/\b403\b|forbidden/i.test(message)) {
    return "The source denied access. Check that the link is still valid and that you have access.";
  }
  if (/\b404\b|not found on server/i.test(message)) {
    return "The source could not find the video. Check the link or get a new one.";
  }
  if (/timed? out|timeout/i.test(message)) {
    return "The request timed out. Check the source and try again.";
  }
  if (/no space left on device|ENOSPC/i.test(message)) {
    return "Server storage is full. Free some space before trying again.";
  }
  if (/ffmpeg.*exited|invalid data found/i.test(message)) {
    return "FFmpeg could not process this stream. Check the playlist or try another output format.";
  }
  const first = message.split(/\r?\n| \| /)[0].trim();
  if (
    first.length < 160 &&
    !/^(Traceback|STAGE |PROGRESS |Error:|\[)/i.test(first)
  ) {
    return first;
  }
  return "Open the technical details to see what the server reported.";
}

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

  const [copyFailed, setCopyFailed] = useState(false);
  const detailsId = useId();
  const text = message?.trim();
  if (!text) return null;

  const summarize =
    collapsible &&
    (text.length > 180 || /[\r\n]| \| |ffmpeg.*exited/i.test(text));
  const summary = summarize ? errorSummary(text) : text;
  const technical = [summary !== text && text, details]
    .filter(Boolean)
    .join("\n\n");

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(
        [text, details].filter(Boolean).join("\n\n"),
      );
      setCopyFailed(false);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopyFailed(true);
      setExpanded(true);
    }
  };

  return (
    <div
      role="alert"
      className={cn(
        "w-full min-w-0 rounded-xl border border-red-500/25 bg-red-50/80 text-left text-sm whitespace-normal wrap-anywhere dark:bg-red-950/25",
        size === "sm" ? "p-3" : size === "lg" ? "p-5 sm:p-6" : "p-4",
        "motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200",
        className,
      )}
    >
      <div className="flex items-start gap-2.5">
        <CircleAlert
          aria-hidden
          className="mt-0.5 size-4 shrink-0 text-red-600 dark:text-red-400"
        />
        <div className="min-w-0 flex-1">
          {title && (
            <p
              className={cn(
                "font-semibold text-red-800 dark:text-red-300",
                size === "lg" && "text-base",
              )}
            >
              {title}
            </p>
          )}
          <p className="mt-0.5 leading-relaxed whitespace-pre-wrap text-foreground/85">
            {summary}
          </p>
          {hint && <p className="mt-1 text-muted-foreground">{hint}</p>}
        </div>
        {onDismiss && (
          <button
            type="button"
            aria-label="Dismiss error"
            className="-m-1.5 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-red-500/10"
            onClick={onDismiss}
          >
            <X className="size-4" />
          </button>
        )}
      </div>
      {(technical || onRetry || copyable || actions) && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 sm:pl-6">
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-red-500/25 bg-background px-2.5 text-xs font-medium transition-colors hover:bg-red-500/10"
            >
              <RotateCcw className="size-3.5" />
              {retryLabel}
            </button>
          )}
          {actions}
          {technical && (
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls={detailsId}
              onClick={() => setExpanded(!expanded)}
              className="inline-flex min-h-8 items-center gap-1 text-xs font-medium hover:underline"
            >
              {expanded ? "Hide details" : "Show details"}
              <ChevronDown
                className={cn(
                  "size-3.5 motion-safe:transition-transform",
                  expanded && "rotate-180",
                )}
              />
            </button>
          )}
          {copyable && (
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex min-h-8 items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              {copied ? (
                <Check className="size-3.5" />
              ) : (
                <Copy className="size-3.5" />
              )}
              {copied ? "Copied" : "Copy error"}
            </button>
          )}
        </div>
      )}
      {copyFailed && (
        <p className="mt-1 text-xs">
          Clipboard unavailable. Select the message to copy it.
        </p>
      )}
      {technical && (
        <div
          id={detailsId}
          aria-hidden={!expanded}
          className={cn(
            "grid motion-safe:transition-[grid-template-rows] motion-safe:duration-200",
            expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
          )}
        >
          <div className="min-h-0 min-w-0 overflow-hidden">
            <pre
              tabIndex={expanded ? 0 : -1}
              className="mt-2 max-h-48 overflow-auto rounded-lg border bg-background/80 p-3 text-xs leading-relaxed whitespace-pre-wrap wrap-anywhere"
            >
              {technical}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
