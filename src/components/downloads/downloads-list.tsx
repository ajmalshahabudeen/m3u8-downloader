"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  History,
  Play,
  Sparkles,
  X,
} from "lucide-react";
import { FiDownload, FiExternalLink, FiTrash2 } from "react-icons/fi";
import { DownloadStatusBadge } from "@/components/downloads/status-badge";
import { HistoryDatePicker } from "@/components/downloads/history-date-picker";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ErrorCard } from "@/components/ui/error-card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { compactToastError, getApiErrorMessage, saveDownload } from "@/lib/api";
import {
  buildDownloadsByDate,
  computeSmartRecentDownloads,
  formatBytes,
  formatDateKeyLabel,
  formatFullDateKey,
  formatTime,
  groupDownloadsByDate,
  isAudioFormat,
  isPlayableDownload,
} from "@/lib/download-utils";
import { cn } from "@/lib/utils";
import { useDownloadStore } from "@/store/download-store";
import type { DownloadRecord } from "@/types/download";

type ViewMode = "smart" | "date" | "all";

const SMART_RECENT_THRESHOLD = 10;

export function DownloadsList({
  title,
  emptyMessage = "No downloads yet.",
}: {
  title?: string;
  emptyMessage?: string;
}) {
  const {
    downloads,
    history,
    historyLoaded,
    historyLoading,
    historyError,
    loading,
    error,
    connection,
    load,
    loadAll,
    remove,
    removeMany,
    retry,
  } = useDownloadStore();

  const [viewMode, setViewMode] = useState<ViewMode>("smart");
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);

  // Track unselected item IDs so all new/existing items default to checked (selected)
  const [unselectedIds, setUnselectedIds] = useState<Set<string>>(new Set());
  const [isBatchSaving, setIsBatchSaving] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [saveErrors, setSaveErrors] = useState<Record<string, string>>({});

  // Load complete history lazily if the user switches to Full History or Calendar
  // and the live snapshot hit its 100-item ceiling.
  const ensureFullHistory = () => {
    if (!historyLoaded && !historyLoading && downloads.length >= 100) {
      void loadAll();
    }
  };

  useEffect(() => {
    if (
      viewMode === "all" &&
      !historyLoaded &&
      !historyLoading &&
      downloads.length >= 100
    ) {
      void loadAll();
    }
  }, [viewMode, historyLoaded, historyLoading, downloads.length, loadAll]);

  const sourceDownloads = historyLoaded ? history : downloads;

  const downloadsByDate = useMemo(
    () => buildDownloadsByDate(sourceDownloads),
    [sourceDownloads],
  );

  const dateCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const [key, items] of downloadsByDate.entries()) {
      counts.set(key, items.length);
    }
    return counts;
  }, [downloadsByDate]);

  const sortedActiveKeys = useMemo(
    () => Array.from(dateCounts.keys()).sort((a, b) => b.localeCompare(a)),
    [dateCounts],
  );

  const smartView = useMemo(
    () =>
      computeSmartRecentDownloads(
        sourceDownloads,
        new Date(),
        SMART_RECENT_THRESHOLD,
      ),
    [sourceDownloads],
  );

  const visibleDownloads = useMemo(() => {
    if (viewMode === "all") return sourceDownloads;
    if (viewMode === "date" && selectedDateKey) {
      return downloadsByDate.get(selectedDateKey) ?? [];
    }
    return smartView.visible;
  }, [
    viewMode,
    selectedDateKey,
    downloadsByDate,
    sourceDownloads,
    smartView.visible,
  ]);

  const groupedVisible = useMemo(
    () => groupDownloadsByDate(visibleDownloads),
    [visibleDownloads],
  );

  const showDateHeaders =
    viewMode === "all" || (viewMode === "smart" && groupedVisible.length > 1);

  const handleSelectDate = (dateKey: string | null) => {
    if (!dateKey) {
      setSelectedDateKey(null);
      setViewMode("smart");
      return;
    }
    setSelectedDateKey(dateKey);
    setViewMode("date");
  };

  const toggleFullHistory = () => {
    if (viewMode === "all") {
      setViewMode(selectedDateKey ? "date" : "smart");
    } else {
      ensureFullHistory();
      setSelectedDateKey(null);
      setViewMode("all");
    }
  };

  const handleCalendarOpenChange = (open: boolean) => {
    if (open) ensureFullHistory();
    setCalendarOpen(open);
  };

  // Stepping between active dates in descending order (newer -> smaller index, older -> larger index)
  const currentActiveIndex = selectedDateKey
    ? sortedActiveKeys.indexOf(selectedDateKey)
    : -1;
  const olderDateKey =
    currentActiveIndex >= 0 && currentActiveIndex < sortedActiveKeys.length - 1
      ? sortedActiveKeys[currentActiveIndex + 1]
      : null;
  const newerDateKey =
    currentActiveIndex > 0 ? sortedActiveKeys[currentActiveIndex - 1] : null;

  const onDelete = async (item: DownloadRecord) => {
    try {
      await remove(item.id);
      toast.success(`Removed “${item.title}”`);
    } catch (err) {
      toast.error(
        compactToastError(getApiErrorMessage(err, "Failed to delete download")),
      );
    }
  };

  const onRetry = async (item: DownloadRecord) => {
    try {
      await retry(item.id);
      setSaveErrors((prev) => ({ ...prev, [item.id]: "" }));
      toast.message(`Retrying “${item.title}”`);
    } catch (err) {
      toast.error(
        compactToastError(getApiErrorMessage(err, "Failed to retry download")),
      );
    }
  };

  const toggleItem = (id: string) => {
    setUnselectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  // Selection strictly applies to currently visible items so users never
  // accidentally delete or save hidden items from other dates.
  const selectedDownloads = visibleDownloads.filter(
    (item) => !unselectedIds.has(item.id),
  );
  const selectedCompletedDownloads =
    selectedDownloads.filter(isPlayableDownload);

  const allSelected =
    visibleDownloads.length > 0 &&
    visibleDownloads.every((item) => !unselectedIds.has(item.id));
  const someSelected = selectedDownloads.length > 0 && !allSelected;

  const toggleAll = () => {
    if (allSelected) {
      setUnselectedIds((prev) => {
        const next = new Set(prev);
        for (const item of visibleDownloads) next.add(item.id);
        return next;
      });
    } else {
      setUnselectedIds((prev) => {
        const next = new Set(prev);
        for (const item of visibleDownloads) next.delete(item.id);
        return next;
      });
    }
  };

  const onClearDownloads = async () => {
    if (selectedDownloads.length === 0) {
      toast.error("No downloads selected to clear.");
      return;
    }

    setIsClearing(true);
    const count = selectedDownloads.length;
    try {
      await removeMany(selectedDownloads.map((d) => d.id));
      toast.success(
        `Removed ${count} selected download${count === 1 ? "" : "s"}`,
      );
    } catch (err) {
      toast.error(
        compactToastError(getApiErrorMessage(err, "Failed to clear downloads")),
      );
    } finally {
      setIsClearing(false);
    }
  };

  const onSave = async (item: DownloadRecord) => {
    setSaving(item.id);
    setSaveErrors((prev) => ({ ...prev, [item.id]: "" }));
    try {
      await saveDownload(item);
      return true;
    } catch (err) {
      const message = getApiErrorMessage(
        err,
        "Could not start the file transfer.",
      );
      setSaveErrors((prev) => ({ ...prev, [item.id]: message }));
      void load();
      return false;
    } finally {
      setSaving(null);
    }
  };

  const saveSelected = async () => {
    setIsBatchSaving(true);
    let failed = 0;
    for (const [index, item] of selectedCompletedDownloads.entries()) {
      if (index) await new Promise((resolve) => setTimeout(resolve, 350));
      if (!(await onSave(item))) failed++;
    }
    setIsBatchSaving(false);
    if (failed) {
      toast.error(
        `Could not start ${failed} transfer${failed === 1 ? "" : "s"}. Check the queue for details.`,
      );
    }
  };

  const selected = selectedDownloads.length;
  const ready = selectedCompletedDownloads.length;
  const totalCount = sourceDownloads.length;

  const smartSummary = useMemo(() => {
    if (totalCount === 0) return null;
    if (viewMode === "all") {
      return `Showing all ${totalCount} download${totalCount === 1 ? "" : "s"} across ${sortedActiveKeys.length} day${sortedActiveKeys.length === 1 ? "" : "s"}`;
    }
    if (viewMode === "date" && selectedDateKey) {
      const count = visibleDownloads.length;
      return `${formatFullDateKey(selectedDateKey)} · ${count} download${count === 1 ? "" : "s"}`;
    }
    if (smartView.usedTodayOnly) {
      return smartView.hiddenCount > 0
        ? `Today (${smartView.todayCount}) · ${smartView.hiddenCount} earlier in history`
        : `Today (${smartView.todayCount})`;
    }
    if (smartView.hiddenCount > 0) {
      return `Latest ${smartView.visible.length} (${smartView.shownFromToday} today, ${smartView.shownFromEarlier} earlier) · ${smartView.hiddenCount} older in history`;
    }
    return `Showing all ${smartView.visible.length} download${smartView.visible.length === 1 ? "" : "s"}`;
  }, [
    totalCount,
    viewMode,
    sortedActiveKeys.length,
    selectedDateKey,
    visibleDownloads.length,
    smartView,
  ]);

  if (loading && !downloads.length) {
    return (
      <div className="space-y-3">
        {title && <h2 className="font-heading text-lg font-medium">{title}</h2>}
        <Skeleton className="h-28 w-full rounded-xl" />
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-3">
      {/* Header & Smart History Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            {title && (
              <h2 className="font-heading text-lg font-semibold tracking-tight">
                {title}
              </h2>
            )}
            {connection === "live" && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                <span className="size-1.5 rounded-full bg-emerald-500" />
                Live
              </span>
            )}
            {viewMode === "smart" && totalCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-indigo-500/20 bg-indigo-500/8 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:text-indigo-300">
                <Sparkles className="size-3" />
                Smart view
              </span>
            )}
          </div>
          {smartSummary && (
            <p className="text-xs text-muted-foreground wrap-anywhere">
              {smartSummary}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <HistoryDatePicker
            dateCounts={dateCounts}
            selectedDateKey={viewMode === "date" ? selectedDateKey : null}
            onSelectDate={handleSelectDate}
            open={calendarOpen}
            onOpenChange={handleCalendarOpenChange}
            disabled={totalCount === 0}
          />

          <Button
            type="button"
            variant={viewMode === "all" ? "default" : "outline"}
            size="sm"
            onClick={toggleFullHistory}
            disabled={totalCount === 0 && !historyLoading}
            className="gap-1.5 whitespace-nowrap"
          >
            <History className="size-3.5 shrink-0" />
            <span>{historyLoading ? "Loading…" : "Full history"}</span>
            {totalCount > 0 && (
              <span
                className={cn(
                  "rounded-full px-1.5 py-px text-[10px] font-semibold tabular-nums",
                  viewMode === "all"
                    ? "bg-primary-foreground/20 text-primary-foreground"
                    : "bg-muted text-muted-foreground",
                )}
              >
                {historyLoaded
                  ? totalCount
                  : downloads.length >= 100
                    ? "100+"
                    : totalCount}
              </span>
            )}
          </Button>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                asChild
                variant="outline"
                size="sm"
                className="gap-1.5 px-2.5 whitespace-nowrap"
              >
                <Link href="/files" aria-label="Open Files library">
                  <FolderOpen className="size-3.5 shrink-0 text-indigo-500 dark:text-indigo-400" />
                  <span className="hidden sm:inline">Files</span>
                </Link>
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              Open Files library &amp; video player
            </TooltipContent>
          </Tooltip>
        </div>
      </div>

      {/* Active Date Filter Stepper */}
      {viewMode === "date" && selectedDateKey && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-500/25 bg-indigo-500/8 px-3 py-2 text-xs">
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              disabled={!olderDateKey}
              onClick={() => olderDateKey && handleSelectDate(olderDateKey)}
              aria-label="Older active download day"
              className="size-7"
            >
              <ChevronLeft className="size-3.5" />
            </Button>
            <span className="font-medium text-foreground">
              {formatDateKeyLabel(selectedDateKey)} ·{" "}
              {formatFullDateKey(selectedDateKey)}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              disabled={!newerDateKey}
              onClick={() => newerDateKey && handleSelectDate(newerDateKey)}
              aria-label="Newer active download day"
              className="size-7"
            >
              <ChevronRight className="size-3.5" />
            </Button>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => handleSelectDate(null)}
            className="h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
          >
            <X className="size-3" /> Back to recent
          </Button>
        </div>
      )}

      {error ? (
        <ErrorCard
          title="Could not refresh downloads"
          message={error}
          onRetry={() => void load()}
          copyable
        />
      ) : (
        connection === "reconnecting" && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm"
          >
            Reconnecting to live updates…
            <Button
              size="sm"
              variant="outline"
              disabled={loading}
              onClick={() => void load()}
            >
              Refresh now
            </Button>
          </div>
        )
      )}

      {historyError && viewMode === "all" && (
        <ErrorCard
          title="Could not load older download history"
          message={historyError}
          onRetry={() => void loadAll()}
          copyable
        />
      )}

      {!totalCount ? (
        !error && (
          <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
            {emptyMessage}
          </div>
        )
      ) : !visibleDownloads.length ? (
        <div className="space-y-3 rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          <p>No downloads found for the selected date.</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => handleSelectDate(null)}
          >
            Back to recent downloads
          </Button>
        </div>
      ) : (
        <div className="min-w-0 overflow-hidden rounded-xl border bg-card/75 shadow-sm backdrop-blur-sm">
          {/* Batch selection bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-muted/40 px-3 py-2.5 sm:px-5">
            <div className="flex items-center gap-3 text-sm">
              <Checkbox
                id="select-all-downloads"
                checked={
                  allSelected ? true : someSelected ? "indeterminate" : false
                }
                onCheckedChange={toggleAll}
                aria-label="Select all visible downloads"
              />
              <label
                htmlFor="select-all-downloads"
                className="cursor-pointer text-xs sm:text-sm"
              >
                {selected} of {visibleDownloads.length} selected
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={isClearing || !selected}
                    className="text-destructive hover:text-destructive"
                  >
                    <FiTrash2 /> {isClearing ? "Removing…" : "Remove"}
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>
                      Remove {selected} selected download
                      {selected === 1 ? "" : "s"}?
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                      This deletes the selected entries and their files from
                      server storage. Copies already saved to your device will
                      stay there.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction onClick={onClearDownloads}>
                      Remove downloads
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    size="sm"
                    disabled={isBatchSaving || !!saving || !ready}
                  >
                    <FiDownload />{" "}
                    {isBatchSaving ? "Starting…" : `Save selected (${ready})`}
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>
                      Save {ready} file{ready === 1 ? "" : "s"} to this device?
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                      Only completed files will be saved. Your browser may ask
                      for permission to download multiple files.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction onClick={saveSelected}>
                      Save to device
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </div>

          {/* Grouped download rows */}
          <div className="divide-y">
            {groupedVisible.map((group) => (
              <div key={group.dateKey}>
                {showDateHeaders && (
                  <div className="flex items-center justify-between gap-2 border-b bg-muted/25 px-3 py-1.5 text-[11px] font-medium text-muted-foreground sm:px-5">
                    <span className="flex items-center gap-2">
                      <span className="text-foreground/85">{group.label}</span>
                      <span className="opacity-70">
                        {formatFullDateKey(group.dateKey)}
                      </span>
                    </span>
                    <span className="tabular-nums">
                      {group.items.length} item
                      {group.items.length === 1 ? "" : "s"}
                    </span>
                  </div>
                )}
                <ul className="divide-y">
                  {group.items.map((item) => {
                    const completed = isPlayableDownload(item);
                    const failed = item.status === "FAILED" || item.fileMissing;
                    const saveError = saveErrors[item.id];
                    const audio = isAudioFormat(item.format, item.fileName);

                    return (
                      <li
                        key={item.id}
                        className="space-y-3 px-3 py-3.5 sm:px-5"
                      >
                        <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3 md:grid-cols-[auto_minmax(0,1fr)_11.5rem_11.5rem]">
                          <Checkbox
                            checked={!unselectedIds.has(item.id)}
                            onCheckedChange={() => toggleItem(item.id)}
                            aria-label={`Select ${item.title}`}
                            className="mt-1 self-start"
                          />
                          <div className="col-span-2 min-w-0 space-y-1 md:col-span-1">
                            <p className="text-sm font-semibold wrap-anywhere">
                              {item.title}
                            </p>
                            {item.fileName &&
                              item.fileName !==
                                `${item.title}.${item.format}` && (
                                <p className="text-xs text-muted-foreground wrap-anywhere">
                                  {item.fileName}
                                </p>
                              )}
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground wrap-anywhere">
                              <span className="font-medium uppercase">
                                {item.format}
                              </span>
                              {item.resolution && (
                                <span>{item.resolution}</span>
                              )}
                              {!item.fileMissing && item.fileSize != null && (
                                <span>{formatBytes(item.fileSize)}</span>
                              )}
                              {item.engine && <span>{item.engine}</span>}
                              <span>{formatTime(item.createdAt)}</span>
                              <a
                                href={item.url}
                                target="_blank"
                                rel="noreferrer"
                                title={item.url}
                                className="inline-flex items-center gap-1 hover:text-foreground hover:underline"
                              >
                                Source <FiExternalLink />
                              </a>
                            </div>
                          </div>
                          <div className="col-span-2 min-w-0 space-y-2 md:col-span-1">
                            <div className="flex items-center justify-between gap-1">
                              <DownloadStatusBadge
                                status={
                                  item.fileMissing ? "FAILED" : item.status
                                }
                                label={
                                  item.fileMissing
                                    ? "File missing"
                                    : item.stageLabel || item.status
                                }
                              />
                              {!completed && !failed && (
                                <span className="text-xs tabular-nums">
                                  {item.progress}%
                                </span>
                              )}
                            </div>
                            {!completed && !failed && (
                              <Progress
                                aria-label={`Progress for ${item.title}`}
                                value={item.progress}
                                className="h-1.5"
                              />
                            )}
                          </div>
                          <div className="flex items-center justify-end gap-1">
                            {completed && (
                              <>
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <Button
                                      asChild
                                      variant="ghost"
                                      size="icon-sm"
                                      aria-label={`${audio ? "Listen to" : "Watch"} ${item.title} in Files`}
                                      className="text-indigo-600 hover:bg-indigo-500/10 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300"
                                    >
                                      <Link
                                        href={`/files/videos?id=${encodeURIComponent(item.id)}`}
                                        transitionTypes={["nav-forward"]}
                                      >
                                        <Play className="size-3.5 fill-current" />
                                      </Link>
                                    </Button>
                                  </TooltipTrigger>
                                  <TooltipContent>
                                    {audio
                                      ? "Listen in Files"
                                      : "Watch in Files"}
                                  </TooltipContent>
                                </Tooltip>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={!!saving || isBatchSaving}
                                  onClick={() => void onSave(item)}
                                  aria-label={`Save ${item.title} to device`}
                                >
                                  <FiDownload />{" "}
                                  {saving === item.id ? "Checking…" : "Save"}
                                </Button>
                              </>
                            )}
                            <AlertDialog>
                              <AlertDialogTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label={`Remove ${item.title}`}
                                  className="text-muted-foreground hover:text-destructive"
                                >
                                  <FiTrash2 />
                                </Button>
                              </AlertDialogTrigger>
                              <AlertDialogContent>
                                <AlertDialogHeader>
                                  <AlertDialogTitle>
                                    Remove this download?
                                  </AlertDialogTitle>
                                  <AlertDialogDescription className="wrap-anywhere">
                                    This deletes “{item.title}” and its files
                                    from server storage.
                                  </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                                  <AlertDialogAction
                                    onClick={() => void onDelete(item)}
                                  >
                                    Remove download
                                  </AlertDialogAction>
                                </AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>
                          </div>
                        </div>
                        {item.fileMissing ? (
                          <ErrorCard
                            size="sm"
                            title="Server copy unavailable"
                            message="The saved file is missing or empty. Download it again from the original source before saving it to your device."
                            onRetry={() => void onRetry(item)}
                            retryLabel="Download again"
                          />
                        ) : saveError ? (
                          <ErrorCard
                            size="sm"
                            title="Could not save to this device"
                            message={saveError}
                            onDismiss={() =>
                              setSaveErrors((prev) => ({
                                ...prev,
                                [item.id]: "",
                              }))
                            }
                          />
                        ) : (
                          (failed || item.error) && (
                            <ErrorCard
                              size="sm"
                              title={
                                failed
                                  ? "Download failed"
                                  : "Previous attempt failed"
                              }
                              message={
                                item.error ||
                                "The server could not download this video. Check the source link and try again."
                              }
                              onRetry={
                                failed ? () => void onRetry(item) : undefined
                              }
                              retryLabel="Retry download"
                              collapsible
                              copyable
                            />
                          )
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>

          {/* Intelligent footer prompting access to hidden older downloads */}
          {viewMode === "smart" && smartView.hiddenCount > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-muted/30 px-3 py-2.5 text-xs text-muted-foreground sm:px-5">
              <span>
                <strong className="font-medium text-foreground">
                  {smartView.hiddenCount}
                </strong>{" "}
                older download{smartView.hiddenCount === 1 ? "" : "s"} hidden
                behind date history
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => handleCalendarOpenChange(true)}
                >
                  Pick a date
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={toggleFullHistory}
                >
                  View full history
                </Button>
              </div>
            </div>
          )}

          {viewMode === "all" && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-muted/30 px-3 py-2.5 text-xs text-muted-foreground sm:px-5">
              <span>
                Showing full history ({totalCount} download
                {totalCount === 1 ? "" : "s"})
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1.5 text-xs"
                >
                  <Link href="/files">
                    <FolderOpen className="size-3" /> Search &amp; play in Files
                  </Link>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => setViewMode("smart")}
                >
                  Back to smart view
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
