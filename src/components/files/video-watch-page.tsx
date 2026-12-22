"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ViewTransition,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  Film,
  Info,
  Music,
  Pencil,
  Play,
  RectangleHorizontal,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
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
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ErrorCard } from "@/components/ui/error-card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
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
  withBasePath,
} from "@/lib/api";
import {
  formatBytes,
  formatDateKeyLabel,
  formatDateTime,
  getMediaExtension,
  isActiveDownload,
  isAudioFormat,
  isBrowserFriendlyVideo,
  isPlayableDownload,
  toLocalDateKey,
} from "@/lib/download-utils";
import { cn } from "@/lib/utils";
import { useDownloadStore } from "@/store/download-store";
import type { DownloadRecord } from "@/types/download";

const VideoJsPlayer = dynamic(
  () =>
    import("@/components/files/video-js-player").then((m) => m.VideoJsPlayer),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-zinc-950">
        <div className="size-10 animate-spin rounded-full border-2 border-white/20 border-t-red-500" />
      </div>
    ),
  },
);

type QueueFilter = "all" | "video" | "audio" | "same-format";

function getHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "local source";
  }
}

export function VideoWatchPage({ initialId }: { initialId?: string }) {
  const router = useRouter();
  const {
    downloads,
    history,
    historyLoaded,
    historyLoading,
    loading,
    load,
    loadAll,
    remove,
    retry,
  } = useDownloadStore();

  const [theaterMode, setTheaterMode] = useState(false);
  const [autoPlayNext, setAutoPlayNext] = useState(true);
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  const [queueFilter, setQueueFilter] = useState<QueueFilter>("all");
  const [queueSearch, setQueueSearch] = useState("");
  const [playbackErrorState, setPlaybackErrorState] = useState<{
    itemId: string;
    message: string;
  } | null>(null);
  const [renameTarget, setRenameTarget] = useState<DownloadRecord | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const allItems = historyLoaded ? history : downloads;

  const playableItems = useMemo(
    () => allItems.filter(isPlayableDownload),
    [allItems],
  );

  // Resolve requested item (even if active/missing/failed so user sees its status),
  // or default to the latest playable video when no ?id= is given.
  const activeItem = useMemo(() => {
    if (initialId) {
      return allItems.find((item) => item.id === initialId) ?? null;
    }
    return playableItems[0] ?? allItems[0] ?? null;
  }, [initialId, allItems, playableItems]);

  const activeIndex = activeItem
    ? playableItems.findIndex((item) => item.id === activeItem.id)
    : -1;
  const prevItem = activeIndex > 0 ? playableItems[activeIndex - 1] : null;
  const nextItem =
    activeIndex >= 0 && activeIndex < playableItems.length - 1
      ? playableItems[activeIndex + 1]
      : null;

  const filteredQueue = useMemo(() => {
    const query = queueSearch.trim().toLowerCase();
    return playableItems.filter((item) => {
      if (queueFilter === "video" && isAudioFormat(item.format, item.fileName)) {
        return false;
      }
      if (queueFilter === "audio" && !isAudioFormat(item.format, item.fileName)) {
        return false;
      }
      if (
        queueFilter === "same-format" &&
        activeItem &&
        item.format.toLowerCase() !== activeItem.format.toLowerCase()
      ) {
        return false;
      }
      if (query) {
        const hay = `${item.title} ${item.fileName ?? ""} ${item.format} ${item.engine ?? ""}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }, [playableItems, queueFilter, queueSearch, activeItem]);

  // YouTube-style 't' shortcut for theater mode when not typing in an input
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.key.toLowerCase() === "t") {
        setTheaterMode((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const navigateToItem = useCallback(
    (id: string) => {
      router.push(`/files/videos?id=${encodeURIComponent(id)}`, {
        scroll: false,
      });
    },
    [router],
  );

  const handlePlayerError = useCallback(
    (message: string) => {
      if (!activeItem) return;
      const ext = getMediaExtension(activeItem.format, activeItem.fileName);
      setPlaybackErrorState({
        itemId: activeItem.id,
        message: `${message} This browser may not support inline .${ext.toUpperCase()} playback (common for MKV, TS, or HEVC). Download the file to play it locally.`,
      });
    },
    [activeItem],
  );

  const handleEnded = useCallback(() => {
    if (!autoPlayNext || !nextItem) return;
    toast.message(`Up next: ${nextItem.title}`);
    navigateToItem(nextItem.id);
  }, [autoPlayNext, nextItem, navigateToItem]);

  const handleDownload = async (item: DownloadRecord) => {
    setSaving(true);
    try {
      await saveDownload(item);
      toast.success(`Saving “${item.title}”`);
    } catch (err) {
      toast.error(compactToastError(getApiErrorMessage(err, "Could not download file.")));
      void load();
    } finally {
      setSaving(false);
    }
  };

  const handleCopyWatchLink = async () => {
    if (!activeItem) return;
    try {
      const watchUrl = new URL(
        withBasePath(`/files/videos?id=${encodeURIComponent(activeItem.id)}`),
        window.location.origin,
      ).toString();
      await navigator.clipboard.writeText(watchUrl);
      toast.success("Watch page link copied");
    } catch {
      toast.error("Could not copy link");
    }
  };

  const handleDelete = async (item: DownloadRecord) => {
    setDeleting(true);
    try {
      await remove(item.id);
      toast.success(`Deleted “${item.title}”`);
      const fallback = nextItem ?? prevItem;
      if (fallback) {
        navigateToItem(fallback.id);
      } else {
        router.push("/files");
      }
    } catch (err) {
      toast.error(compactToastError(getApiErrorMessage(err, "Failed to delete file.")));
    } finally {
      setDeleting(false);
    }
  };

  const handleRetry = async (item: DownloadRecord) => {
    try {
      await retry(item.id);
      toast.message(`Retrying “${item.title}”`);
    } catch (err) {
      toast.error(compactToastError(getApiErrorMessage(err, "Failed to retry download.")));
    }
  };

  const isLoadingInitial =
    !historyLoaded && (loading || historyLoading) && allItems.length === 0;

  if (isLoadingInitial) {
    return (
      <div className="-mt-8 flex flex-col gap-4 sm:-mt-6 lg:-mt-5">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="space-y-4">
            <Skeleton className="-mx-4 aspect-video rounded-none sm:mx-0 sm:rounded-xl" />
            <Skeleton className="h-7 w-3/4 rounded-md" />
            <Skeleton className="h-12 w-full rounded-xl" />
          </div>
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-20 w-full rounded-xl" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (!activeItem) {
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
          <Button asChild variant="ghost" size="sm" className="gap-1.5">
            <Link href="/files" transitionTypes={["nav-back"]}>
              <ArrowLeft className="size-4" /> Back to Files
            </Link>
          </Button>
          <ErrorCard
            title={initialId ? "Video not found" : "No downloaded videos yet"}
            message={
              initialId
                ? "This file may have been deleted or moved. Return to Files to browse available downloads."
                : "Download a video first and it will appear here ready to stream."
            }
          />
          <Button asChild>
            <Link href="/files" transitionTypes={["nav-back"]}>
              Browse Files
            </Link>
          </Button>
        </div>
      </ViewTransition>
    );
  }

  const playable = isPlayableDownload(activeItem);
  const active = isActiveDownload(activeItem.status);
  const failed = activeItem.status === "FAILED" || Boolean(activeItem.fileMissing);
  const isAudio = isAudioFormat(activeItem.format, activeItem.fileName);
  const ext = getMediaExtension(activeItem.format, activeItem.fileName);
  const friendlyCodec = isAudio || isBrowserFriendlyVideo(activeItem.format, activeItem.fileName);
  const streamUrl = fileStreamUrl(activeItem.id);
  const playbackError =
    playbackErrorState && playbackErrorState.itemId === activeItem.id
      ? playbackErrorState.message
      : null;
  const hostLabel = getHostname(activeItem.url);

  const renderUpNextItem = (item: DownloadRecord) => {
    const isCurrent = item.id === activeItem.id;
    const itemAudio = isAudioFormat(item.format, item.fileName);

    return (
      <Link
        key={item.id}
        href={`/files/videos?id=${encodeURIComponent(item.id)}`}
        scroll={false}
        transitionTypes={["video-switch"]}
        aria-current={isCurrent ? "page" : undefined}
        className={cn(
          "group flex gap-2.5 rounded-xl p-1.5 transition-colors",
          isCurrent
            ? "bg-indigo-500/12 ring-1 ring-indigo-500/35"
            : "hover:bg-muted/75",
        )}
      >
        {/* 16:9 mini-thumbnail */}
        <div
          className={cn(
            "relative flex aspect-video w-36 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/10 sm:w-40 lg:w-36",
            itemAudio
              ? "bg-linear-to-br from-slate-900 via-indigo-950/90 to-fuchsia-950/80"
              : "bg-linear-to-br from-slate-950 via-zinc-900 to-indigo-950/85",
          )}
        >
          {itemAudio ? (
            <Music
              className={cn(
                "size-5 transition-transform duration-200 group-hover:scale-110",
                isCurrent ? "text-red-400" : "text-zinc-300",
              )}
            />
          ) : (
            <Play
              className={cn(
                "ml-0.5 size-5 fill-current transition-transform duration-200 group-hover:scale-110",
                isCurrent ? "text-red-400" : "text-zinc-200",
              )}
            />
          )}
          <span className="absolute top-1 left-1 rounded bg-black/70 px-1 py-px font-mono text-[9px] font-medium uppercase text-zinc-100">
            {item.format}
          </span>
          {item.fileSize != null && (
            <span className="absolute right-1 bottom-1 rounded bg-black/75 px-1 py-px text-[9px] font-medium tabular-nums text-zinc-100">
              {formatBytes(item.fileSize)}
            </span>
          )}
          {isCurrent && (
            <span className="absolute inset-x-0 bottom-0 h-0.5 bg-red-500" />
          )}
        </div>

        {/* Info */}
        <div className="min-w-0 flex-1 space-y-1 py-0.5">
          <p
            className={cn(
              "line-clamp-2 text-xs leading-snug font-semibold wrap-anywhere",
              isCurrent
                ? "text-foreground"
                : "text-foreground/90 group-hover:text-foreground",
            )}
          >
            {item.title}
          </p>
          <p className="truncate text-[11px] text-muted-foreground">
            {item.engine || hostLabel}
            {item.resolution ? ` · ${item.resolution}` : ""}
          </p>
          <p className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
            <span>{formatDateKeyLabel(toLocalDateKey(item.createdAt))}</span>
            {isCurrent && (
              <span className="rounded bg-red-500/15 px-1 py-px font-semibold text-red-600 dark:text-red-400">
                Playing
              </span>
            )}
          </p>
        </div>
      </Link>
    );
  };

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
      <div className="-mt-8 flex flex-col gap-3 sm:-mt-6 lg:-mt-5 lg:gap-4">
        {/* YouTube-style Watch Grid (2-col on lg+ desktop, single stack on mobile & Theater mode) */}
        <div
          className={cn(
            "grid grid-cols-1 gap-6",
            !theaterMode && "lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_24rem]",
          )}
        >
          {/* Main Video Column */}
          <div className="min-w-0 space-y-4">
            {/* Shared-element morph stage — edge-to-edge on mobile, rounded-xl cinema frame on sm+ */}
            <ViewTransition name={`media-${activeItem.id}`} share="morph">
              <div
                className={cn(
                  "relative -mx-4 aspect-video overflow-hidden bg-black shadow-2xl ring-1 ring-white/10 sm:mx-0 sm:rounded-xl",
                  theaterMode && "lg:max-h-[72vh] lg:w-full",
                )}
              >
                {!playable ? (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-4 bg-linear-to-br from-zinc-950 via-slate-950 to-zinc-900 p-6 text-center text-white">
                    {active ? (
                      <div className="w-full max-w-sm space-y-3">
                        <Film className="mx-auto size-10 text-indigo-400" />
                        <p className="text-sm font-medium">{activeItem.stageLabel}</p>
                        <Progress value={activeItem.progress} className="h-2" />
                        <p className="text-xs tabular-nums text-zinc-400">
                          {activeItem.progress}% complete
                        </p>
                      </div>
                    ) : (
                      <div className="w-full max-w-md space-y-3">
                        <ErrorCard
                          title={activeItem.fileMissing ? "File missing on disk" : "Download failed"}
                          message={
                            activeItem.error ||
                            "This file is not currently available to stream. Retry the download or pick another video from Up next."
                          }
                          onRetry={() => void handleRetry(activeItem)}
                          retryLabel={activeItem.fileMissing ? "Download again" : "Retry download"}
                        />
                      </div>
                    )}
                  </div>
                ) : playbackError ? (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-4 bg-zinc-950 p-6">
                    <div className="w-full max-w-md space-y-3">
                      <ErrorCard
                        title="Cannot play this format inline"
                        message={playbackError}
                        onRetry={() => setPlaybackErrorState(null)}
                        retryLabel="Try again"
                      />
                      <div className="flex flex-wrap justify-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => void handleDownload(activeItem)}
                          className="gap-1.5 rounded-full"
                        >
                          <Download className="size-3.5" /> Download file
                        </Button>
                        <Button
                          asChild
                          variant="outline"
                          size="sm"
                          className="gap-1.5 rounded-full border-white/20 bg-white/5 text-white hover:bg-white/10"
                        >
                          <a href={streamUrl} target="_blank" rel="noreferrer">
                            <ExternalLink className="size-3.5" /> Open raw stream
                          </a>
                        </Button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <VideoJsPlayer
                    key={activeItem.id}
                    src={streamUrl}
                    title={activeItem.title}
                    fileName={activeItem.fileName}
                    format={ext}
                    isAudio={isAudio}
                    onError={handlePlayerError}
                    onEnded={handleEnded}
                  />
                )}
              </div>
            </ViewTransition>

            {/* Video Title + Metadata + Action Pills (smooth crossfade when switching videos) */}
            <ViewTransition
              key={`meta-${activeItem.id}`}
              enter="video-switch"
              exit="video-switch"
              default="none"
            >
              <div className="space-y-3.5">
                <div className="space-y-1.5">
                  <h1 className="font-heading text-lg leading-snug font-bold tracking-tight sm:text-xl wrap-anywhere">
                    {activeItem.title}
                  </h1>
                  {!friendlyCodec && playable && (
                    <Badge
                      variant="outline"
                      className="border-amber-500/35 bg-amber-500/10 text-[11px] text-amber-700 dark:text-amber-300"
                    >
                      .{ext.toUpperCase()} playback depends on browser codec support
                    </Badge>
                  )}
                </div>

                {/* YouTube channel/source row + scrollable pill actions */}
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={cn(
                        "flex size-10 shrink-0 items-center justify-center rounded-full border font-mono text-[11px] font-bold uppercase text-white shadow-sm",
                        isAudio
                          ? "border-fuchsia-400/30 bg-linear-to-br from-fuchsia-600 to-indigo-700"
                          : "border-red-400/30 bg-linear-to-br from-red-600 to-rose-700",
                      )}
                    >
                      {ext.slice(0, 4)}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">
                        {activeItem.engine || activeItem.jobType}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {hostLabel} · {formatDateKeyLabel(toLocalDateKey(activeItem.createdAt))}
                      </p>
                    </div>
                    <DownloadStatusBadge
                      status={activeItem.fileMissing ? "FAILED" : activeItem.status}
                      label={
                        activeItem.fileMissing
                          ? "Missing"
                          : playable
                            ? "Ready"
                            : activeItem.stageLabel || activeItem.status
                      }
                    />
                  </div>

                  {/* Horizontally scrollable pill action bar on mobile (scrollbar hidden) */}
                  <div
                    data-lenis-prevent=""
                    className="no-scrollbar flex items-center gap-2 overflow-x-auto sm:flex-wrap sm:overflow-visible"
                  >
                    {playable ? (
                      <Button
                        type="button"
                        size="sm"
                        disabled={saving}
                        onClick={() => void handleDownload(activeItem)}
                        className="shrink-0 gap-1.5 rounded-full"
                      >
                        <Download className="size-3.5" />
                        {saving ? "Preparing…" : "Download"}
                      </Button>
                    ) : (
                      failed && (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => void handleRetry(activeItem)}
                          className="shrink-0 gap-1.5 rounded-full"
                        >
                          <RotateCcw className="size-3.5" />
                          {activeItem.fileMissing ? "Re-download" : "Retry"}
                        </Button>
                      )
                    )}
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={active}
                      onClick={() => setRenameTarget(activeItem)}
                      className="shrink-0 gap-1.5 rounded-full"
                    >
                      <Pencil className="size-3.5" /> Rename
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => void handleCopyWatchLink()}
                      className="shrink-0 gap-1.5 rounded-full"
                    >
                      <Copy className="size-3.5" /> Share
                    </Button>
                    <Button
                      asChild
                      variant="secondary"
                      size="sm"
                      className="shrink-0 gap-1.5 rounded-full"
                    >
                      <a href={activeItem.url} target="_blank" rel="noreferrer">
                        <ExternalLink className="size-3.5" /> Source
                      </a>
                    </Button>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          variant={theaterMode ? "default" : "secondary"}
                          size="icon-sm"
                          onClick={() => setTheaterMode((prev) => !prev)}
                          aria-label={theaterMode ? "Exit theater mode" : "Theater mode"}
                          aria-pressed={theaterMode}
                          className="hidden shrink-0 rounded-full lg:inline-flex"
                        >
                          <RectangleHorizontal className="size-3.5" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>
                        {theaterMode ? "Default view (T)" : "Theater view (T)"}
                      </TooltipContent>
                    </Tooltip>
                    <Button
                      type="button"
                      variant="secondary"
                      size="icon-sm"
                      onClick={() => setDetailsOpen(true)}
                      aria-label="File details"
                      className="shrink-0 rounded-full"
                    >
                      <Info className="size-3.5" />
                    </Button>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          type="button"
                          variant="secondary"
                          size="icon-sm"
                          disabled={deleting}
                          aria-label={`Delete ${activeItem.title}`}
                          className="shrink-0 rounded-full text-destructive hover:bg-destructive/15 hover:text-destructive"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Delete this file?</AlertDialogTitle>
                          <AlertDialogDescription className="wrap-anywhere">
                            This deletes “{activeItem.title}” and removes its file from server storage.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction onClick={() => void handleDelete(activeItem)}>
                            Delete file
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </div>

                {/* YouTube-style collapsible Description / File Specs Card */}
                <div className="rounded-xl border bg-muted/45 p-3.5 text-xs transition-colors hover:bg-muted/65">
                  <button
                    type="button"
                    onClick={() => setDescriptionExpanded((prev) => !prev)}
                    className="flex w-full items-start justify-between gap-3 text-left"
                    aria-expanded={descriptionExpanded}
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-semibold text-foreground">
                        <span className="uppercase">{ext}</span>
                        {activeItem.resolution && <span>· {activeItem.resolution}</span>}
                        {!activeItem.fileMissing && activeItem.fileSize != null && (
                          <span>· {formatBytes(activeItem.fileSize)}</span>
                        )}
                        <span>· {formatDateTime(activeItem.createdAt)}</span>
                      </p>
                      {!descriptionExpanded && (
                        <p className="truncate text-muted-foreground">
                          {activeItem.fileName || activeItem.url}
                        </p>
                      )}
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-foreground">
                      {descriptionExpanded ? (
                        <>
                          Less <ChevronUp className="size-3.5" />
                        </>
                      ) : (
                        <>
                          More <ChevronDown className="size-3.5" />
                        </>
                      )}
                    </span>
                  </button>

                  {descriptionExpanded && (
                    <div className="mt-3 space-y-3 border-t border-border/70 pt-3 text-muted-foreground">
                      <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
                        {activeItem.fileName && (
                          <div>
                            <dt className="text-[10px] font-medium uppercase tracking-wide">
                              Saved filename
                            </dt>
                            <dd className="font-mono text-foreground wrap-anywhere">
                              {activeItem.fileName}
                            </dd>
                          </div>
                        )}
                        <div>
                          <dt className="text-[10px] font-medium uppercase tracking-wide">
                            Source URL
                          </dt>
                          <dd>
                            <a
                              href={activeItem.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-indigo-600 hover:underline dark:text-indigo-400 break-all"
                            >
                              {activeItem.url}
                            </a>
                          </dd>
                        </div>
                        {activeItem.extractor && (
                          <div>
                            <dt className="text-[10px] font-medium uppercase tracking-wide">
                              Extractor
                            </dt>
                            <dd className="text-foreground">{activeItem.extractor}</dd>
                          </div>
                        )}
                        <div>
                          <dt className="text-[10px] font-medium uppercase tracking-wide">
                            Job type
                          </dt>
                          <dd className="text-foreground">{activeItem.jobType}</dd>
                        </div>
                      </dl>

                      <div className="rounded-lg border border-border/70 bg-background/50 p-2.5">
                        <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-foreground">
                          Player shortcuts
                        </p>
                        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px]">
                          <span><kbd className="rounded border bg-muted px-1 py-px font-mono text-[10px]">Space</kbd> / <kbd className="rounded border bg-muted px-1 py-px font-mono text-[10px]">K</kbd> Play</span>
                          <span><kbd className="rounded border bg-muted px-1 py-px font-mono text-[10px]">J</kbd> / <kbd className="rounded border bg-muted px-1 py-px font-mono text-[10px]">L</kbd> ±10s</span>
                          <span><kbd className="rounded border bg-muted px-1 py-px font-mono text-[10px]">F</kbd> Fullscreen</span>
                          <span><kbd className="rounded border bg-muted px-1 py-px font-mono text-[10px]">M</kbd> Mute</span>
                          <span><kbd className="rounded border bg-muted px-1 py-px font-mono text-[10px]">I</kbd> PiP</span>
                          <span><kbd className="rounded border bg-muted px-1 py-px font-mono text-[10px]">T</kbd> Theater</span>
                          <span><kbd className="rounded border bg-muted px-1 py-px font-mono text-[10px]">&lt;</kbd> / <kbd className="rounded border bg-muted px-1 py-px font-mono text-[10px]">&gt;</kbd> Speed</span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </ViewTransition>
          </div>

          {/* Up Next Queue Sidebar (flows under player on mobile & theater mode) */}
          <aside className={cn("min-w-0 space-y-3", theaterMode && "max-w-4xl")}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="font-heading text-sm font-semibold">Up next</h2>
                <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium tabular-nums text-muted-foreground">
                  {filteredQueue.length}
                </span>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-[11px] font-medium text-muted-foreground">
                <span>Autoplay</span>
                <Switch
                  checked={autoPlayNext}
                  onCheckedChange={setAutoPlayNext}
                  aria-label="Autoplay next video"
                />
              </label>
            </div>

            {/* Filter chips */}
            <div
              data-lenis-prevent=""
              className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1"
            >
              {(
                [
                  { id: "all", label: "All" },
                  { id: "video", label: "Videos" },
                  { id: "audio", label: "Audio" },
                  { id: "same-format", label: ext.toUpperCase() },
                ] as const
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setQueueFilter(chip.id)}
                  className={cn(
                    "shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors",
                    queueFilter === chip.id
                      ? "border-foreground bg-foreground text-background"
                      : "border-border bg-card/70 text-foreground/80 hover:bg-muted",
                  )}
                >
                  {chip.label}
                </button>
              ))}
            </div>

            {/* Queue search */}
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={queueSearch}
                onChange={(e) => setQueueSearch(e.target.value)}
                placeholder="Filter queue…"
                aria-label="Filter Up next queue"
                className="h-8 pr-8 pl-8 text-xs"
              />
              {queueSearch && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => setQueueSearch("")}
                  aria-label="Clear queue filter"
                  className="absolute top-1/2 right-1 size-6 -translate-y-1/2 text-muted-foreground"
                >
                  <X className="size-3" />
                </Button>
              )}
            </div>

            {/* Queue list */}
            {filteredQueue.length === 0 ? (
              <div className="rounded-xl border border-dashed p-6 text-center text-xs text-muted-foreground">
                No playable items match this filter.
              </div>
            ) : (
              <div
                data-lenis-prevent=""
                className={cn(
                  "space-y-1",
                  !theaterMode && "lg:max-h-[calc(100vh-14rem)] lg:overflow-y-auto lg:pr-1",
                )}
              >
                {filteredQueue.map(renderUpNextItem)}
              </div>
            )}
          </aside>
        </div>

        {/* Supporting dialogs */}
        <RenameDialog
          item={renameTarget}
          open={Boolean(renameTarget)}
          onOpenChange={(open) => {
            if (!open) setRenameTarget(null);
          }}
        />
        <FileDetailsDialog
          item={activeItem}
          open={detailsOpen}
          onOpenChange={setDetailsOpen}
        />
      </div>
    </ViewTransition>
  );
}
