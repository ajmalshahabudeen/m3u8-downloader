"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getApiErrorMessage } from "@/lib/api";
import {
  isPlayableDownload,
  previewSanitizedFileName,
} from "@/lib/download-utils";
import { useDownloadStore } from "@/store/download-store";
import type { DownloadRecord } from "@/types/download";

interface RenameDialogProps {
  item: DownloadRecord | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRenamed?: (updated: DownloadRecord) => void;
}

function RenameDialogForm({
  item,
  onClose,
  onRenamed,
}: {
  item: DownloadRecord;
  onClose: () => void;
  onRenamed?: (updated: DownloadRecord) => void;
}) {
  const rename = useDownloadStore((s) => s.rename);
  const [title, setTitle] = useState(item.title);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trimmed = title.trim();
  const isUnchanged = trimmed === item.title.trim();
  const isTooLong = trimmed.length > 200;
  const playable = isPlayableDownload(item);
  const previewName = playable
    ? previewSanitizedFileName(
        trimmed || item.title,
        item.fileName,
        item.format,
      )
    : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trimmed) {
      setError("Please enter a title.");
      return;
    }
    if (isTooLong) {
      setError("Title must be 200 characters or less.");
      return;
    }
    if (isUnchanged) {
      onClose();
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const updated = await rename(item.id, trimmed);
      toast.success(`Renamed to “${updated.title}”`);
      onRenamed?.(updated);
      onClose();
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to rename download."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Pencil className="size-4 text-indigo-500 dark:text-indigo-400" />
          Rename download
        </DialogTitle>
        <DialogDescription>
          {playable
            ? "Updates the display title and renames the saved file on server storage while preserving its extension."
            : "Updates the display title in your download history."}
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="rename-download-title">Title</Label>
            <span className="text-[11px] tabular-nums text-muted-foreground">
              {trimmed.length}/200
            </span>
          </div>
          <Input
            id="rename-download-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Enter a new title"
            maxLength={210}
            autoFocus
            disabled={submitting}
          />
          {previewName && (
            <p className="rounded-md border bg-muted/40 px-2.5 py-1.5 font-mono text-[11px] text-muted-foreground wrap-anywhere">
              File: <span className="text-foreground">{previewName}</span>
            </p>
          )}
        </div>

        {error && (
          <ErrorCard
            size="sm"
            title="Rename failed"
            message={error}
            onDismiss={() => setError(null)}
          />
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={submitting}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={submitting || !trimmed || isTooLong}>
            {submitting ? "Renaming…" : "Save name"}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}

export function RenameDialog({
  item,
  open,
  onOpenChange,
  onRenamed,
}: RenameDialogProps) {
  return (
    <Dialog open={open && Boolean(item)} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {open && item && (
          <RenameDialogForm
            key={item.id}
            item={item}
            onClose={() => onOpenChange(false)}
            onRenamed={onRenamed}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
