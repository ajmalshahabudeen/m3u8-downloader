"use client";

import { Copy, ExternalLink, Info } from "lucide-react";
import { toast } from "sonner";
import { DownloadStatusBadge } from "@/components/downloads/status-badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ErrorCard } from "@/components/ui/error-card";
import {
  formatBytes,
  formatDateTime,
  isAudioFormat,
} from "@/lib/download-utils";
import type { DownloadRecord } from "@/types/download";

interface FileDetailsDialogProps {
  item: DownloadRecord | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function DetailRow({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="grid grid-cols-1 gap-1 border-b py-2.5 last:border-b-0 sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:gap-3">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <div
        className={`min-w-0 text-xs text-foreground wrap-anywhere ${
          mono ? "font-mono" : ""
        }`}
      >
        {value}
      </div>
    </div>
  );
}

export function FileDetailsDialog({
  item,
  open,
  onOpenChange,
}: FileDetailsDialogProps) {
  if (!item) return null;

  const isAudio = isAudioFormat(item.format, item.fileName);

  const copyText = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`Copied ${label}`);
    } catch {
      toast.error(`Could not copy ${label}`);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Info className="size-4 text-indigo-500 dark:text-indigo-400" />
            File details
          </DialogTitle>
          <DialogDescription className="wrap-anywhere">
            {item.title}
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[60vh] overflow-y-auto pr-1">
          <div className="rounded-lg border bg-muted/20 px-3">
            <DetailRow
              label="Status"
              value={
                <DownloadStatusBadge
                  status={item.fileMissing ? "FAILED" : item.status}
                  label={
                    item.fileMissing
                      ? "File missing"
                      : item.stageLabel || item.status
                  }
                />
              }
            />
            <DetailRow label="Type" value={isAudio ? "Audio" : "Video"} />
            <DetailRow label="Format" value={item.format.toUpperCase()} />
            {item.resolution && (
              <DetailRow label="Resolution" value={item.resolution} />
            )}
            <DetailRow
              label="File size"
              value={
                item.fileMissing
                  ? "Missing on disk"
                  : formatBytes(item.fileSize)
              }
            />
            {item.fileName && (
              <DetailRow label="File name" value={item.fileName} mono />
            )}
            {item.engine && <DetailRow label="Engine" value={item.engine} />}
            {item.extractor && (
              <DetailRow label="Extractor" value={item.extractor} />
            )}
            <DetailRow label="Job type" value={item.jobType} />
            <DetailRow
              label="Downloaded"
              value={formatDateTime(item.createdAt)}
            />
            <DetailRow label="Updated" value={formatDateTime(item.updatedAt)} />
            <DetailRow
              label="Source URL"
              value={
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-indigo-600 hover:underline dark:text-indigo-400"
                  >
                    <span className="break-all">{item.url}</span>
                    <ExternalLink className="size-3 shrink-0" />
                  </a>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="size-6 shrink-0"
                    onClick={() => void copyText("source URL", item.url)}
                    aria-label="Copy source URL"
                  >
                    <Copy className="size-3" />
                  </Button>
                </div>
              }
            />
            {item.referer && (
              <DetailRow label="Referer" value={item.referer} mono />
            )}
          </div>

          {item.error && (
            <div className="mt-3">
              <ErrorCard
                size="sm"
                title="Recorded error"
                message={item.error}
                copyable
                collapsible
              />
            </div>
          )}
        </div>

        <DialogFooter showCloseButton />
      </DialogContent>
    </Dialog>
  );
}
