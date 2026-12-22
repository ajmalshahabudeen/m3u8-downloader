"use client";

import { ViewTransition, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowUpDown,
  Copy,
  Download,
  ExternalLink,
  Film,
  FolderOpen,
  HardDrive,
  Info,
  LayoutGrid,
  List,
  MoreHorizontal,
  Music,
  Pencil,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { HistoryDatePicker } from "@/components/downloads/history-date-picker";
import { DownloadStatusBadge } from "@/components/downloads/status-badge";
import { FileDetailsDialog } from "@/components/files/file-details-dialog";
import { RenameDialog } from "@/components/files/rename-dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ErrorCard } from "@/components/ui/error-card";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  compactToastError,
  fileStreamUrl,
  getApiErrorMessage,
  saveDownload,
} from "@/lib/api";
import {
  buildDownloadsByDate,
  formatBytes,
  formatDateKeyLabel,
  formatDateTime,
  formatTime,
  isActiveDownload,
  isAudioFormat,
  isPlayableDownload,
  toLocalDateKey,
} from "@/lib/download-utils";
import { cn } from "@/lib/utils";
import { useDownloadStore } from "@/store/download-store";
import type { DownloadRecord } from "@/types/download";

type StatusFilter = "all" | "ready" | "active" | "failed" | "missing";
type MediaTypeFilter = "all" | "video" | "audio";
type SortOption =
  | "newest"
  | "oldest"
  | "title_asc"
  | "title_desc"
  | "size_desc"
  | "size_asc";
type LayoutMode = "grid" | "list";

const SORT_LABELS: Record<SortOption, string> = {
  newest: "Newest first",
  oldest: "Oldest first",
  title_asc: "Title (A–Z)",
  title_desc: "Title (Z–A)",
  size_desc: "Largest size",
  size_asc: "Smallest size",
};

const STATUS_LABELS: Record<StatusFilter, string> = {
  all: "All statuses",
  ready: "Ready to play",
  active: "In progress",
  failed: "Failed",
  missing: "Missing file",
};

export function FilesLibrary() {
  const {
    downloads,
    history,
    historyLoaded,
    historyLoading,
    historyError,
    loading,
    connection,
    load,
    loadAll,
    remove,
    retry,
  } = useDownloadStore();

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [mediaTypeFilter, setMediaTypeFilter] =
    useState<MediaTypeFilter>("all");
  const [formatFilter, setFormatFilter] = useState<string>("all");
  const [engineFilter, setEngineFilter] = useState<string>("all");
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<SortOption>("newest");
  const [layoutMode, setLayoutMode] = useState<LayoutMode>("grid");
  const [filterOpen, setFilterOpen] = useState(false);

  const [renameTarget, setRenameTarget] = useState<DownloadRecord | null>(null);
  const [detailsTarget, setDetailsTarget] = useState<DownloadRecord | null>(
    null,
  );
  const [deleteTarget, setDeleteTarget] = useState<DownloadRecord | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const allItems = historyLoaded ? history : downloads;

  const stats = useMemo(() => {
    let readyCount = 0;
    let activeCount = 0;
    let issueCount = 0;
    let totalBytes = 0;
    const daySet = new Set<string>();
    const formats = new Set<string>();
    const engines = new Set<string>();

    for (const item of allItems) {
      daySet.add(toLocalDateKey(item.createdAt));
      if (item.format) formats.add(item.format.toLowerCase());
      if (item.engine) engines.add(item.engine);
      if (isPlayableDownload(item)) {
        readyCount += 1;
        totalBytes += item.fileSize ?? 0;
      } else if (isActiveDownload(item.status)) {
        activeCount += 1;
      } else {
        issueCount += 1;
      }
    }

    return {
      total: allItems.length,
      readyCount,
      activeCount,
      issueCount,
      totalBytes,
      activeDays: daySet.size,
      formats: Array.from(formats).sort(),
      engines: Array.from(engines).sort(),
    };
  }, [allItems]);

  const dateCounts = useMemo(() => {
    const byDate = buildDownloadsByDate(allItems);
    const counts = new Map<string, number>();
    for (const [key, list] of byDate.entries()) {
      counts.set(key, list.length);
    }
    return counts;
  }, [allItems]);

  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const matches = allItems.filter((item) => {
      if (statusFilter === "ready" && !isPlayableDownload(item)) return false;
      if (statusFilter === "active" && !isActiveDownload(item.status))
        return false;
      if (statusFilter === "failed" && item.status !== "FAILED") return false;
      if (statusFilter === "missing" && !item.fileMissing) return false;

      if (mediaTypeFilter !== "all") {
        const audio = isAudioFormat(item.format, item.fileName);
        if (mediaTypeFilter === "audio" && !audio) return false;
        if (mediaTypeFilter === "video" && audio) return false;
      }

      if (
        formatFilter !== "all" &&
        item.format.toLowerCase() !== formatFilter
      ) {
        return false;
      }

      if (engineFilter !== "all" && (item.engine ?? "") !== engineFilter) {
        return false;
      }

      if (
        selectedDateKey &&
        toLocalDateKey(item.createdAt) !== selectedDateKey
      ) {
        return false;
      }

      if (query) {
        const haystack = [
          item.title,
          item.fileName ?? "",
          item.url,
          item.format,
          item.resolution ?? "",
          item.engine ?? "",
          item.extractor ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }

      return true;
    });

    return [...matches].sort((a, b) => {
      switch (sortBy) {
        case "oldest":
          return (
            new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
          );
        case "title_asc":
          return a.title.localeCompare(b.title, undefined, {
            sensitivity: "base",
          });
        case "title_desc":
          return b.title.localeCompare(a.title, undefined, {
            sensitivity: "base",
          });
        case "size_desc":
          return (b.fileSize ?? -1) - (a.fileSize ?? -1);
        case "size_asc":
          return (
            (a.fileSize ?? Number.MAX_SAFE_INTEGER) -
            (b.fileSize ?? Number.MAX_SAFE_INTEGER)
          );
        case "newest":
        default:
          return (
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
      }
    });
  }, [
    allItems,
    searchQuery,
    statusFilter,
    mediaTypeFilter,
    formatFilter,
    engineFilter,
    selectedDateKey,
    sortBy,
  ]);

  const activeFilterCount =
    (statusFilter !== "all" ? 1 : 0) +
    (mediaTypeFilter !== "all" ? 1 : 0) +
    (formatFilter !== "all" ? 1 : 0) +
    (engineFilter !== "all" ? 1 : 0) +
    (selectedDateKey ? 1 : 0);

  const hasAnyFilterOrSearch =
    activeFilterCount > 0 || searchQuery.trim().length > 0;

  const clearAllFilters = () => {
    setSearchQuery("");
    setStatusFilter("all");
    setMediaTypeFilter("all");
    setFormatFilter("all");
    setEngineFilter("all");
    setSelectedDateKey(null);
  };

  const handleSave = async (item: DownloadRecord) => {
    setSavingId(item.id);
    try {
      await saveDownload(item);
      toast.success(`Saving “${item.title}”`);
    } catch (err) {
      toast.error(
        compactToastError(getApiErrorMessage(err, "Could not download file.")),
      );
      void load();
    } finally {
      setSavingId(null);
    }
  };

  const handleDelete = async (item: DownloadRecord) => {
    try {
      await remove(item.id);
      toast.success(`Deleted “${item.title}”`);
    } catch (err) {
      toast.error(
        compactToastError(getApiErrorMessage(err, "Failed to delete file.")),
      );
    }
  };

  const handleRetry = async (item: DownloadRecord) => {
    try {
      await retry(item.id);
      toast.message(`Retrying “${item.title}”`);
    } catch (err) {
      toast.error(
        compactToastError(getApiErrorMessage(err, "Failed to retry download.")),
      );
    }
  };

  const handleCopy = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`Copied ${label}`);
    } catch {
      toast.error(`Could not copy ${label}`);
    }
  };

  const renderMoreMenu = (item: DownloadRecord) => {
    const playable = isPlayableDownload(item);
    const active = isActiveDownload(item.status);
    const failed = item.status === "FAILED" || Boolean(item.fileMissing);

    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`More actions for ${item.title}`}
            className="text-muted-foreground hover:text-foreground"
          >
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          {playable && (
            <>
              <DropdownMenuItem asChild>
                <Link
                  href={`/files/videos?id=${encodeURIComponent(item.id)}`}
                  transitionTypes={["nav-forward"]}
                >
                  <Play className="size-3.5" />
                  {isAudioFormat(item.format, item.fileName)
                    ? "Listen in player"
                    : "Watch in player"}
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void handleSave(item)}>
                <Download className="size-3.5" />
                Download to device
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => {
                  const abs = new URL(
                    fileStreamUrl(item.id),
                    window.location.origin,
                  ).toString();
                  void handleCopy("stream link", abs);
                }}
              >
                <Copy className="size-3.5" />
                Copy stream link
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <a
                  href={fileStreamUrl(item.id)}
                  target="_blank"
                  rel="noreferrer"
                >
                  <ExternalLink className="size-3.5" />
                  Open stream in tab
                </a>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuItem
            disabled={active}
            onSelect={() => setRenameTarget(item)}
          >
            <Pencil className="size-3.5" />
            Rename
          </DropdownMenuItem>
          {failed && (
            <DropdownMenuItem onSelect={() => void handleRetry(item)}>
              <RotateCcw className="size-3.5" />
              {item.fileMissing ? "Download again" : "Retry download"}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => setDetailsTarget(item)}>
            <Info className="size-3.5" />
            File details
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => void handleCopy("source URL", item.url)}
          >
            <Copy className="size-3.5" />
            Copy source URL
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <a href={item.url} target="_blank" rel="noreferrer">
              <ExternalLink className="size-3.5" />
              Open source link
            </a>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => setDeleteTarget(item)}
          >
            <Trash2 className="size-3.5" />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };

  const initialLoading =
    !historyLoaded && (loading || historyLoading) && allItems.length === 0;

  return (
    <ViewTransition
      enter={{
        "nav-forward": "nav-forward",
        "nav-back": "nav-back",
        default: "none",
      }}
      exit={{
        "nav-forward": "nav-forward",
        "nav-back": "nav-back",
        default: "none",
      }}
      default="none"
    >
      <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Link
              href="/"
              className="inline-flex items-center gap-1 transition-colors hover:text-foreground"
            >
              <ArrowLeft className="size-3.5" /> Home
            </Link>
            <span>/</span>
            <span className="text-foreground">Files</span>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-xl border border-indigo-500/30 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
              <FolderOpen className="size-4.5" />
            </span>
            <h1 className="font-heading text-2xl font-semibold tracking-tight sm:text-3xl">
              Files
            </h1>
            {connection === "live" && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                <span className="size-1.5 rounded-full bg-emerald-500" />
                Live
              </span>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            Browse, search, stream inline, rename, and manage every downloaded
            video and audio file.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {stats.readyCount > 0 && (
            <Button asChild size="sm" className="w-fit gap-1.5">
              <Link href="/files/videos" transitionTypes={["nav-forward"]}>
                <Play className="size-3.5 fill-current" />
                Open player
              </Link>
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={historyLoading}
            onClick={() => void loadAll()}
            className="w-fit gap-1.5"
          >
            <RefreshCw
              className={cn("size-3.5", historyLoading && "animate-spin")}
            />
            {historyLoading ? "Syncing…" : "Refresh"}
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border bg-card/75 p-3.5 shadow-sm backdrop-blur-sm">
          <p className="text-[11px] font-medium text-muted-foreground">
            Total downloads
          </p>
          <p className="mt-1 font-heading text-xl font-semibold tabular-nums">
            {stats.total}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {stats.readyCount} ready to stream
          </p>
        </div>
        <div className="rounded-xl border bg-card/75 p-3.5 shadow-sm backdrop-blur-sm">
          <p className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
            <HardDrive className="size-3" /> Storage used
          </p>
          <p className="mt-1 font-heading text-xl font-semibold tabular-nums">
            {formatBytes(stats.totalBytes)}
          </p>
          <p className="text-[11px] text-muted-foreground">On server disk</p>
        </div>
        <div className="rounded-xl border bg-card/75 p-3.5 shadow-sm backdrop-blur-sm">
          <p className="text-[11px] font-medium text-muted-foreground">
            {stats.activeCount > 0 ? "In progress" : "Issues"}
          </p>
          <p className="mt-1 font-heading text-xl font-semibold tabular-nums">
            {stats.activeCount > 0 ? stats.activeCount : stats.issueCount}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {stats.activeCount > 0
              ? `${stats.issueCount} failed / missing`
              : "Failed or missing files"}
          </p>
        </div>
        <div className="rounded-xl border bg-card/75 p-3.5 shadow-sm backdrop-blur-sm">
          <p className="text-[11px] font-medium text-muted-foreground">
            Active days
          </p>
          <p className="mt-1 font-heading text-xl font-semibold tabular-nums">
            {stats.activeDays}
          </p>
          <p className="text-[11px] text-muted-foreground">
            Days with downloads
          </p>
        </div>
      </div>

      {historyError && (
        <ErrorCard
          title="Could not load all files"
          message={historyError}
          onRetry={() => void loadAll()}
          copyable
        />
      )}

      {/* Search, Filter, Sort & View Controls */}
      <div className="space-y-3 rounded-xl border bg-card/75 p-3 shadow-sm backdrop-blur-sm sm:p-4">
        <div className="flex flex-col gap-2.5 md:flex-row md:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search titles, filenames, URLs, formats, engines…"
              aria-label="Search files"
              className="pr-9 pl-9"
            />
            {searchQuery && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute top-1/2 right-1.5 size-6 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" />
              </Button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Filter Popover */}
            <Popover open={filterOpen} onOpenChange={setFilterOpen}>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant={activeFilterCount > 0 ? "secondary" : "outline"}
                  size="sm"
                  className={cn(
                    "h-8 gap-1.5 whitespace-nowrap",
                    activeFilterCount > 0 &&
                      "border-indigo-500/40 bg-indigo-500/10 text-indigo-700 hover:bg-indigo-500/15 dark:text-indigo-300",
                  )}
                >
                  <SlidersHorizontal className="size-3.5 shrink-0" />
                  <span>Filter</span>
                  {activeFilterCount > 0 && (
                    <span className="rounded-full bg-indigo-500 px-1.5 py-px text-[10px] font-semibold tabular-nums text-white">
                      {activeFilterCount}
                    </span>
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent
                align="end"
                sideOffset={8}
                className="w-80 space-y-4 rounded-xl border bg-popover/95 p-4 shadow-xl backdrop-blur-xl"
              >
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold">Filter downloads</p>
                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setStatusFilter("all");
                        setMediaTypeFilter("all");
                        setFormatFilter("all");
                        setEngineFilter("all");
                        setSelectedDateKey(null);
                      }}
                      className="text-xs text-indigo-600 hover:underline dark:text-indigo-400"
                    >
                      Reset
                    </button>
                  )}
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium text-muted-foreground">
                    Status
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {(Object.keys(STATUS_LABELS) as StatusFilter[]).map(
                      (key) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setStatusFilter(key)}
                          className={cn(
                            "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                            statusFilter === key
                              ? "border-indigo-500/60 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300"
                              : "border-border bg-background/70 text-muted-foreground hover:text-foreground",
                          )}
                        >
                          {STATUS_LABELS[key]}
                        </button>
                      ),
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium text-muted-foreground">
                    Media type
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { value: "all", label: "All" },
                        { value: "video", label: "Video" },
                        { value: "audio", label: "Audio" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setMediaTypeFilter(opt.value)}
                        className={cn(
                          "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                          mediaTypeFilter === opt.value
                            ? "border-indigo-500/60 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300"
                            : "border-border bg-background/70 text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {stats.formats.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-medium text-muted-foreground">
                      Format
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => setFormatFilter("all")}
                        className={cn(
                          "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                          formatFilter === "all"
                            ? "border-indigo-500/60 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300"
                            : "border-border bg-background/70 text-muted-foreground hover:text-foreground",
                        )}
                      >
                        All
                      </button>
                      {stats.formats.map((fmt) => (
                        <button
                          key={fmt}
                          type="button"
                          onClick={() => setFormatFilter(fmt)}
                          className={cn(
                            "rounded-full border px-2.5 py-1 text-[11px] font-medium uppercase transition-colors",
                            formatFilter === fmt
                              ? "border-indigo-500/60 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300"
                              : "border-border bg-background/70 text-muted-foreground hover:text-foreground",
                          )}
                        >
                          {fmt}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {stats.engines.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-medium text-muted-foreground">
                      Engine
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEngineFilter("all")}
                        className={cn(
                          "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                          engineFilter === "all"
                            ? "border-indigo-500/60 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300"
                            : "border-border bg-background/70 text-muted-foreground hover:text-foreground",
                        )}
                      >
                        All
                      </button>
                      {stats.engines.map((eng) => (
                        <button
                          key={eng}
                          type="button"
                          onClick={() => setEngineFilter(eng)}
                          className={cn(
                            "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                            engineFilter === eng
                              ? "border-indigo-500/60 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300"
                              : "border-border bg-background/70 text-muted-foreground hover:text-foreground",
                          )}
                        >
                          {eng}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-1.5 border-t pt-3">
                  <p className="text-[11px] font-medium text-muted-foreground">
                    Download date
                  </p>
                  <HistoryDatePicker
                    dateCounts={dateCounts}
                    selectedDateKey={selectedDateKey}
                    onSelectDate={setSelectedDateKey}
                    align="start"
                    triggerClassName="w-full justify-start"
                    disabled={stats.total === 0}
                  />
                </div>
              </PopoverContent>
            </Popover>

            {/* Sort Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 gap-1.5 whitespace-nowrap"
                >
                  <ArrowUpDown className="size-3.5 shrink-0" />
                  <span className="hidden sm:inline">
                    {SORT_LABELS[sortBy]}
                  </span>
                  <span className="sm:hidden">Sort</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuRadioGroup
                  value={sortBy}
                  onValueChange={(value) => setSortBy(value as SortOption)}
                >
                  {(Object.keys(SORT_LABELS) as SortOption[]).map((option) => (
                    <DropdownMenuRadioItem key={option} value={option}>
                      {SORT_LABELS[option]}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Layout Toggle */}
            <div
              role="group"
              aria-label="Layout view"
              className="inline-flex h-8 items-center rounded-lg border bg-muted/40 p-0.5"
            >
              <Button
                type="button"
                variant={layoutMode === "grid" ? "secondary" : "ghost"}
                size="icon-sm"
                className="size-7 rounded-md"
                onClick={() => setLayoutMode("grid")}
                aria-label="Grid view"
                aria-pressed={layoutMode === "grid"}
              >
                <LayoutGrid className="size-3.5" />
              </Button>
              <Button
                type="button"
                variant={layoutMode === "list" ? "secondary" : "ghost"}
                size="icon-sm"
                className="size-7 rounded-md"
                onClick={() => setLayoutMode("list")}
                aria-label="List view"
                aria-pressed={layoutMode === "list"}
              >
                <List className="size-3.5" />
              </Button>
            </div>
          </div>
        </div>

        {/* Active filter chips & count */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="tabular-nums">
              Showing{" "}
              <strong className="font-medium text-foreground">
                {filteredItems.length}
              </strong>{" "}
              of{" "}
              <strong className="font-medium text-foreground">
                {allItems.length}
              </strong>
            </span>
            {statusFilter !== "all" && (
              <Badge variant="secondary" className="gap-1 pr-1">
                {STATUS_LABELS[statusFilter]}
                <button
                  type="button"
                  onClick={() => setStatusFilter("all")}
                  aria-label="Remove status filter"
                  className="rounded-full p-0.5 hover:bg-foreground/10"
                >
                  <X className="size-2.5" />
                </button>
              </Badge>
            )}
            {mediaTypeFilter !== "all" && (
              <Badge variant="secondary" className="gap-1 pr-1 capitalize">
                {mediaTypeFilter}
                <button
                  type="button"
                  onClick={() => setMediaTypeFilter("all")}
                  aria-label="Remove media type filter"
                  className="rounded-full p-0.5 hover:bg-foreground/10"
                >
                  <X className="size-2.5" />
                </button>
              </Badge>
            )}
            {formatFilter !== "all" && (
              <Badge variant="secondary" className="gap-1 pr-1 uppercase">
                {formatFilter}
                <button
                  type="button"
                  onClick={() => setFormatFilter("all")}
                  aria-label="Remove format filter"
                  className="rounded-full p-0.5 hover:bg-foreground/10"
                >
                  <X className="size-2.5" />
                </button>
              </Badge>
            )}
            {engineFilter !== "all" && (
              <Badge variant="secondary" className="gap-1 pr-1">
                {engineFilter}
                <button
                  type="button"
                  onClick={() => setEngineFilter("all")}
                  aria-label="Remove engine filter"
                  className="rounded-full p-0.5 hover:bg-foreground/10"
                >
                  <X className="size-2.5" />
                </button>
              </Badge>
            )}
            {selectedDateKey && (
              <Badge variant="secondary" className="gap-1 pr-1">
                {formatDateKeyLabel(selectedDateKey)}
                <button
                  type="button"
                  onClick={() => setSelectedDateKey(null)}
                  aria-label="Remove date filter"
                  className="rounded-full p-0.5 hover:bg-foreground/10"
                >
                  <X className="size-2.5" />
                </button>
              </Badge>
            )}
          </div>

          {hasAnyFilterOrSearch && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="font-medium text-indigo-600 hover:underline dark:text-indigo-400"
            >
              Clear all
            </button>
          )}
        </div>
      </div>

      {/* Results */}
      {initialLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <Skeleton key={idx} className="h-64 w-full rounded-xl" />
          ))}
        </div>
      ) : allItems.length === 0 ? (
        <div className="space-y-3 rounded-xl border border-dashed bg-card/50 p-12 text-center">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <FolderOpen className="size-5" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-medium">No downloaded files yet</p>
            <p className="text-xs text-muted-foreground">
              Analyze and download a video from the home page to build your
              library.
            </p>
          </div>
          <Button asChild size="sm">
            <Link href="/">Analyze a video</Link>
          </Button>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="space-y-3 rounded-xl border border-dashed bg-card/50 p-12 text-center">
          <p className="text-sm font-medium">
            No files match your search or filters
          </p>
          <p className="text-xs text-muted-foreground">
            Try loosening your search terms or clearing active filters.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={clearAllFilters}
          >
            Clear filters
          </Button>
        </div>
      ) : layoutMode === "grid" ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredItems.map((item) => {
            const playable = isPlayableDownload(item);
            const active = isActiveDownload(item.status);
            const failed =
              item.status === "FAILED" || Boolean(item.fileMissing);
            const audio = isAudioFormat(item.format, item.fileName);

            return (
              <article
                key={item.id}
                className="group flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card/80 shadow-sm backdrop-blur-sm transition-colors hover:border-indigo-500/40"
              >
                {/* Preview header (shared-element morph target into /files/videos) */}
                {(() => {
                  const previewInner = (
                    <>
                      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(99,102,241,0.22),transparent_65%)]" />

                      {/* Corner badges */}
                      <div className="absolute top-2.5 left-2.5 flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md border border-white/15 bg-black/55 px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase text-zinc-100 backdrop-blur-sm">
                          {item.format}
                        </span>
                        {item.resolution && (
                          <span className="rounded-md border border-white/15 bg-black/55 px-1.5 py-0.5 text-[10px] font-medium text-zinc-200 backdrop-blur-sm">
                            {item.resolution}
                          </span>
                        )}
                      </div>

                      <div className="absolute top-2.5 right-2.5">
                        <DownloadStatusBadge
                          status={item.fileMissing ? "FAILED" : item.status}
                          label={
                            item.fileMissing
                              ? "Missing"
                              : playable
                                ? "Ready"
                                : item.stageLabel || item.status
                          }
                        />
                      </div>

                      {/* Center media glyph / play control */}
                      {playable ? (
                        <span className="relative z-10 flex size-12 items-center justify-center rounded-full border border-white/25 bg-black/55 text-white shadow-lg backdrop-blur-md transition-transform duration-200 group-hover:scale-110 group-hover:bg-red-600/90">
                          <Play className="ml-0.5 size-5 fill-current" />
                        </span>
                      ) : audio ? (
                        <Music className="size-10 text-zinc-500" />
                      ) : (
                        <Film className="size-10 text-zinc-500" />
                      )}

                      {/* Bottom bar info */}
                      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-linear-to-t from-black/80 via-black/40 to-transparent px-3 pt-6 pb-2 text-[11px] text-zinc-200">
                        <span className="truncate opacity-85">
                          {item.engine || item.jobType}
                        </span>
                        {!item.fileMissing && item.fileSize != null && (
                          <span className="shrink-0 font-medium tabular-nums">
                            {formatBytes(item.fileSize)}
                          </span>
                        )}
                      </div>
                    </>
                  );

                  const previewClass = cn(
                    "relative flex aspect-video w-full items-center justify-center overflow-hidden border-b text-left outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    audio
                      ? "bg-linear-to-br from-slate-900 via-indigo-950/90 to-fuchsia-950/80"
                      : "bg-linear-to-br from-slate-950 via-zinc-900 to-indigo-950/85",
                    playable ? "cursor-pointer" : "cursor-default",
                  );

                  return playable ? (
                    <ViewTransition name={`media-${item.id}`} share="morph">
                      <Link
                        href={`/files/videos?id=${encodeURIComponent(item.id)}`}
                        transitionTypes={["nav-forward"]}
                        className={previewClass}
                        aria-label={`${audio ? "Listen to" : "Watch"} ${item.title}`}
                      >
                        {previewInner}
                      </Link>
                    </ViewTransition>
                  ) : (
                    <div className={previewClass}>{previewInner}</div>
                  );
                })()}

                {/* Body */}
                <div className="flex flex-1 flex-col gap-3 p-3.5">
                  <div className="min-w-0 flex-1 space-y-1">
                    {playable ? (
                      <Link
                        href={`/files/videos?id=${encodeURIComponent(item.id)}`}
                        transitionTypes={["nav-forward"]}
                        className="line-clamp-2 text-left text-sm font-semibold transition-colors hover:text-indigo-600 dark:hover:text-indigo-400 wrap-anywhere"
                      >
                        {item.title}
                      </Link>
                    ) : (
                      <p className="line-clamp-2 text-sm font-semibold wrap-anywhere">
                        {item.title}
                      </p>
                    )}
                    <p className="text-[11px] text-muted-foreground">
                      {formatDateTime(item.createdAt)}
                    </p>
                    {active && (
                      <div className="space-y-1 pt-1">
                        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                          <span className="truncate">{item.stageLabel}</span>
                          <span className="tabular-nums">{item.progress}%</span>
                        </div>
                        <Progress value={item.progress} className="h-1.5" />
                      </div>
                    )}
                    {failed && item.error && !item.fileMissing && (
                      <p className="line-clamp-2 pt-1 text-[11px] text-red-600 dark:text-red-400 wrap-anywhere">
                        {item.error}
                      </p>
                    )}
                  </div>

                  {/* Card Actions */}
                  <div className="flex items-center justify-between gap-1 border-t pt-2.5">
                    <div className="flex items-center gap-1">
                      {playable ? (
                        <Button
                          asChild
                          size="sm"
                          variant="secondary"
                          className="h-7 gap-1.5 px-2.5 text-xs"
                        >
                          <Link
                            href={`/files/videos?id=${encodeURIComponent(item.id)}`}
                            transitionTypes={["nav-forward"]}
                          >
                            <Play className="size-3 fill-current" />
                            {audio ? "Listen" : "Watch"}
                          </Link>
                        </Button>
                      ) : failed ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void handleRetry(item)}
                          className="h-7 gap-1.5 px-2.5 text-xs"
                        >
                          <RotateCcw className="size-3" />
                          {item.fileMissing ? "Re-download" : "Retry"}
                        </Button>
                      ) : (
                        <span className="px-1 text-[11px] text-muted-foreground">
                          Processing…
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-0.5">
                      {playable && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              disabled={savingId === item.id}
                              onClick={() => void handleSave(item)}
                              aria-label={`Download ${item.title}`}
                            >
                              <Download className="size-3.5" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Download to device</TooltipContent>
                        </Tooltip>
                      )}
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            disabled={active}
                            onClick={() => setRenameTarget(item)}
                            aria-label={`Rename ${item.title}`}
                          >
                            <Pencil className="size-3.5" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>
                          {active
                            ? "Finish downloading before renaming"
                            : "Rename"}
                        </TooltipContent>
                      </Tooltip>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => setDeleteTarget(item)}
                            aria-label={`Delete ${item.title}`}
                            className="text-muted-foreground hover:text-destructive"
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Delete</TooltipContent>
                      </Tooltip>
                      {renderMoreMenu(item)}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        /* List view */
        <div className="min-w-0 overflow-hidden rounded-xl border bg-card/80 shadow-sm backdrop-blur-sm">
          <ul className="divide-y">
            {filteredItems.map((item) => {
              const playable = isPlayableDownload(item);
              const active = isActiveDownload(item.status);
              const failed =
                item.status === "FAILED" || Boolean(item.fileMissing);
              const audio = isAudioFormat(item.format, item.fileName);

              return (
                <li
                  key={item.id}
                  className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2.5 px-3 py-3 sm:px-5 md:grid-cols-[auto_minmax(0,1fr)_10rem_5.5rem_auto]"
                >
                  {/* Thumbnail link (shared-element morph target into /files/videos) */}
                  {playable ? (
                    <ViewTransition name={`media-${item.id}`} share="morph">
                      <Link
                        href={`/files/videos?id=${encodeURIComponent(item.id)}`}
                        transitionTypes={["nav-forward"]}
                        aria-label={`${audio ? "Listen to" : "Watch"} ${item.title}`}
                        className={cn(
                          "flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border text-zinc-200 transition-colors hover:border-red-400/70",
                          audio
                            ? "border-fuchsia-500/30 bg-linear-to-br from-slate-900 to-fuchsia-950"
                            : "border-indigo-500/30 bg-linear-to-br from-slate-900 to-indigo-950",
                        )}
                      >
                        <Play className="ml-0.5 size-4 fill-current" />
                      </Link>
                    </ViewTransition>
                  ) : (
                    <div
                      className={cn(
                        "flex size-11 shrink-0 items-center justify-center rounded-lg border text-zinc-200 opacity-60",
                        audio
                          ? "border-fuchsia-500/30 bg-linear-to-br from-slate-900 to-fuchsia-950"
                          : "border-indigo-500/30 bg-linear-to-br from-slate-900 to-indigo-950",
                      )}
                    >
                      {audio ? (
                        <Music className="size-4" />
                      ) : (
                        <Film className="size-4" />
                      )}
                    </div>
                  )}

                  {/* Title & meta */}
                  <div className="min-w-0 space-y-0.5">
                    {playable ? (
                      <Link
                        href={`/files/videos?id=${encodeURIComponent(item.id)}`}
                        transitionTypes={["nav-forward"]}
                        className="block max-w-full truncate text-left text-sm font-semibold transition-colors hover:text-indigo-600 dark:hover:text-indigo-400"
                      >
                        {item.title}
                      </Link>
                    ) : (
                      <p className="truncate text-sm font-semibold">
                        {item.title}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-muted-foreground">
                      <span className="font-mono font-medium uppercase">
                        {item.format}
                      </span>
                      {item.resolution && <span>{item.resolution}</span>}
                      {item.engine && <span>{item.engine}</span>}
                      <span>
                        {formatDateKeyLabel(toLocalDateKey(item.createdAt))} ·{" "}
                        {formatTime(item.createdAt)}
                      </span>
                      <span className="tabular-nums md:hidden">
                        {item.fileMissing
                          ? "Missing"
                          : formatBytes(item.fileSize)}
                      </span>
                    </div>
                  </div>

                  {/* Status */}
                  <div className="col-span-2 min-w-0 space-y-1 md:col-span-1">
                    <div className="flex items-center justify-between gap-2">
                      <DownloadStatusBadge
                        status={item.fileMissing ? "FAILED" : item.status}
                        label={
                          item.fileMissing
                            ? "Missing"
                            : playable
                              ? "Ready"
                              : item.stageLabel || item.status
                        }
                      />
                      {active && (
                        <span className="text-[11px] tabular-nums text-muted-foreground">
                          {item.progress}%
                        </span>
                      )}
                    </div>
                    {active && (
                      <Progress value={item.progress} className="h-1.5" />
                    )}
                  </div>

                  {/* Size (desktop) */}
                  <span className="hidden text-right text-xs tabular-nums text-muted-foreground md:block">
                    {item.fileMissing ? "—" : formatBytes(item.fileSize)}
                  </span>

                  {/* Actions */}
                  <div className="flex items-center justify-end gap-0.5">
                    {playable ? (
                      <>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              asChild
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`${audio ? "Listen to" : "Watch"} ${item.title}`}
                              className="text-indigo-600 hover:bg-indigo-500/10 hover:text-indigo-700 dark:text-indigo-400"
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
                            {audio ? "Listen" : "Watch"}
                          </TooltipContent>
                        </Tooltip>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              disabled={savingId === item.id}
                              onClick={() => void handleSave(item)}
                              aria-label={`Download ${item.title}`}
                            >
                              <Download className="size-3.5" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Download</TooltipContent>
                        </Tooltip>
                      </>
                    ) : (
                      failed && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => void handleRetry(item)}
                              aria-label={`Retry ${item.title}`}
                            >
                              <RotateCcw className="size-3.5" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>
                            {item.fileMissing ? "Download again" : "Retry"}
                          </TooltipContent>
                        </Tooltip>
                      )
                    )}
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          disabled={active}
                          onClick={() => setRenameTarget(item)}
                          aria-label={`Rename ${item.title}`}
                        >
                          <Pencil className="size-3.5" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>
                        {active
                          ? "Finish downloading before renaming"
                          : "Rename"}
                      </TooltipContent>
                    </Tooltip>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => setDeleteTarget(item)}
                          aria-label={`Delete ${item.title}`}
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>Delete</TooltipContent>
                    </Tooltip>
                    {renderMoreMenu(item)}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Rename Dialog */}
      <RenameDialog
        item={renameTarget}
        open={Boolean(renameTarget)}
        onOpenChange={(open) => {
          if (!open) setRenameTarget(null);
        }}
      />

      {/* File Details Dialog */}
      <FileDetailsDialog
        item={detailsTarget}
        open={Boolean(detailsTarget)}
        onOpenChange={(open) => {
          if (!open) setDetailsTarget(null);
        }}
      />

      {/* Shared Delete Confirmation Dialog */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this download?</AlertDialogTitle>
            <AlertDialogDescription className="wrap-anywhere">
              This deletes “{deleteTarget?.title}” and its files from server
              storage. Copies already saved to your device will stay there.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (deleteTarget) {
                  void handleDelete(deleteTarget);
                  setDeleteTarget(null);
                }
              }}
            >
              Delete file
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      </div>
    </ViewTransition>
  );
}
