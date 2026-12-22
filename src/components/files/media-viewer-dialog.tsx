"use client";

import { useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Music,
  Pencil,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { ErrorCard } from "@/components/ui/error-card";
import { fileStreamUrl } from "@/lib/api";
import {
  formatBytes,
  formatDateTime,
  getMediaExtension,
  isAudioFormat,
  isBrowserFriendlyVideo,
} from "@/lib/download-utils";
import type { DownloadRecord } from "@/types/download";

interface MediaViewerDialogProps {
  item: DownloadRecord | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDownload: (item: DownloadRecord) => void;
  onRename: (item: DownloadRecord) => void;
  onDelete: (item: DownloadRecord) => Promise<void>;
  hasPrev?: boolean;
  hasNext?: boolean;
  onPrev?: () => void;
  onNext?: () => void;
  positionLabel?: string;
}

export function MediaViewerDialog({
  item,
  open,
  onOpenChange,
  onDownload,
  onRename,
  onDelete,
  hasPrev = false,
  hasNext = false,
  onPrev,
  onNext,
  positionLabel,
}: MediaViewerDialogProps) {
  const [playbackErrorState, setPlaybackErrorState] = useState<{
    itemId: string;
    message: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  if (!item) return null;

  const playbackError =
    playbackErrorState && playbackErrorState.itemId === item.id
      ? playbackErrorState.message
      : null;

  const streamUrl = fileStreamUrl(item.id);
  const ext = getMediaExtension(item.format, item.fileName);
  const isAudio = isAudioFormat(item.format, item.fileName);
  const friendlyVideo =
    isAudio || isBrowserFriendlyVideo(item.format, item.fileName);

  const handleOpenChange = (next: boolean) => {
    if (!next) setPlaybackErrorState(null);
    onOpenChange(next);
  };

  const handleCopyStream = async () => {
    try {
      const absolute = new URL(streamUrl, window.location.origin).toString();
      await navigator.clipboard.writeText(absolute);
      toast.success("Stream link copied");
    } catch {
      toast.error("Could not copy stream link");
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await onDelete(item);
      handleOpenChange(false);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="gap-0 overflow-hidden border-white/10 bg-zinc-950 p-0 text-zinc-100 shadow-2xl sm:max-w-4xl"
      >
        {/* Top bar */}
        <div className="flex items-start justify-between gap-3 border-b border-white/10 bg-zinc-950/95 px-4 py-3 sm:px-5">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <DialogTitle className="truncate font-heading text-sm font-semibold text-white sm:text-base wrap-anywhere">
                {item.title}
              </DialogTitle>
              {positionLabel && (
                <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-medium tabular-nums text-zinc-300">
                  {positionLabel}
                </span>
              )}
            </div>
            <DialogDescription className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-zinc-400">
              <span className="font-mono uppercase text-zinc-300">{ext}</span>
              {item.resolution && <span>{item.resolution}</span>}
              {item.fileSize != null && (
                <span>{formatBytes(item.fileSize)}</span>
              )}
              {item.engine && <span>{item.engine}</span>}
              <span>{formatDateTime(item.createdAt)}</span>
            </DialogDescription>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => handleOpenChange(false)}
            aria-label="Close viewer"
            className="shrink-0 text-zinc-300 hover:bg-white/10 hover:text-white"
          >
            <X className="size-4" />
          </Button>
        </div>

        {/* Media stage */}
        <div className="relative flex min-h-[16rem] items-center justify-center bg-black sm:min-h-[24rem]">
          {playbackError ? (
            <div className="w-full max-w-md p-6">
              <ErrorCard
                title="Browser cannot play this file inline"
                message={playbackError}
                onRetry={() => setPlaybackErrorState(null)}
                retryLabel="Try again"
              />
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => onDownload(item)}
                  className="gap-1.5"
                >
                  <Download className="size-3.5" /> Download file
                </Button>
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="gap-1.5 border-white/20 bg-white/5 text-white hover:bg-white/10"
                >
                  <a href={streamUrl} target="_blank" rel="noreferrer">
                    <ExternalLink className="size-3.5" /> Open raw stream
                  </a>
                </Button>
              </div>
            </div>
          ) : isAudio ? (
            <div className="flex w-full flex-col items-center justify-center gap-6 bg-linear-to-br from-slate-950 via-indigo-950/60 to-zinc-950 px-6 py-12">
              <div className="flex size-24 items-center justify-center rounded-full border border-indigo-400/30 bg-indigo-500/15 shadow-[0_0_50px_rgba(99,102,241,0.25)]">
                <Music className="size-10 text-indigo-300" />
              </div>
              <div className="max-w-lg space-y-1 text-center">
                <p className="text-sm font-medium text-white wrap-anywhere">
                  {item.title}
                </p>
                {item.fileName && (
                  <p className="font-mono text-xs text-zinc-400 wrap-anywhere">
                    {item.fileName}
                  </p>
                )}
              </div>
              <audio
                key={item.id}
                src={streamUrl}
                controls
                autoPlay
                preload="metadata"
                className="w-full max-w-md"
                onError={() =>
                  setPlaybackErrorState({
                    itemId: item.id,
                    message: `This browser could not decode the .${ext} audio stream. Download it to play locally in a media player.`,
                  })
                }
              />
            </div>
          ) : (
            <video
              key={item.id}
              src={streamUrl}
              controls
              autoPlay
              playsInline
              preload="metadata"
              className="max-h-[65vh] w-full bg-black object-contain outline-none"
              onError={() =>
                setPlaybackErrorState({
                  itemId: item.id,
                  message: `This browser could not decode this .${ext} video codec inline (common with MKV, TS, or HEVC). Download the file to play it in VLC or another local player.`,
                })
              }
            />
          )}
        </div>

        {/* Footer controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 bg-zinc-900/95 px-4 py-3 sm:px-5">
          <div className="flex flex-wrap items-center gap-2">
            {(hasPrev || hasNext) && (
              <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 p-0.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={!hasPrev}
                  onClick={onPrev}
                  className="h-7 gap-1 px-2 text-xs text-zinc-200 hover:bg-white/10 hover:text-white disabled:opacity-40"
                >
                  <ChevronLeft className="size-3.5" /> Prev
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={!hasNext}
                  onClick={onNext}
                  className="h-7 gap-1 px-2 text-xs text-zinc-200 hover:bg-white/10 hover:text-white disabled:opacity-40"
                >
                  Next <ChevronRight className="size-3.5" />
                </Button>
              </div>
            )}
            {!friendlyVideo && !playbackError && (
              <Badge
                variant="outline"
                className="border-amber-400/30 bg-amber-500/10 text-[10px] text-amber-200"
              >
                .{ext.toUpperCase()} playback depends on browser codecs
              </Badge>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onRename(item)}
              className="gap-1.5 text-zinc-200 hover:bg-white/10 hover:text-white"
            >
              <Pencil className="size-3.5" /> Rename
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => void handleCopyStream()}
              className="gap-1.5 text-zinc-200 hover:bg-white/10 hover:text-white"
            >
              <Copy className="size-3.5" /> Copy link
            </Button>
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="gap-1.5 text-zinc-200 hover:bg-white/10 hover:text-white"
            >
              <a href={item.url} target="_blank" rel="noreferrer">
                <ExternalLink className="size-3.5" /> Source
              </a>
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => onDownload(item)}
              className="gap-1.5 bg-indigo-600 text-white hover:bg-indigo-500"
            >
              <Download className="size-3.5" /> Download
            </Button>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={deleting}
                  aria-label={`Delete ${item.title}`}
                  className="text-red-300 hover:bg-red-500/20 hover:text-red-200"
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete this file?</AlertDialogTitle>
                  <AlertDialogDescription className="wrap-anywhere">
                    This deletes “{item.title}” and removes its file from server
                    storage.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={() => void handleDelete()}>
                    Delete file
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
