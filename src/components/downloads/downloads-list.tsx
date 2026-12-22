"use client";

import { useState } from "react";
import { toast } from "sonner";
import {
  FiDownload,
  FiTrash2,
  FiExternalLink,
} from "react-icons/fi";
import { DownloadStatusBadge } from "@/components/downloads/status-badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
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
import { compactToastError, saveDownload, getApiErrorMessage } from "@/lib/api";
import { ErrorCard } from "@/components/ui/error-card";
import { useDownloadStore } from "@/store/download-store";
import type { DownloadRecord } from "@/types/download";

function formatBytes(bytes: number | null) {
  if (!bytes || bytes <= 0) return "—";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i += 1;
  }
  return `${value.toFixed(value >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
}

export function DownloadsList({
  emptyMessage = "No downloads yet.",
}: {
  emptyMessage?: string;
}) {
  const { downloads, loading, error, connection, load, remove, removeMany, retry } =
    useDownloadStore();

  // Track unselected item IDs so all new/existing items default to checked (selected)
  const [unselectedIds, setUnselectedIds] = useState<Set<string>>(new Set());
  const [isBatchSaving, setIsBatchSaving] = useState(false);
  const [isClearing, setIsClearing] = useState(false);

  const [saving, setSaving] = useState<string | null>(null);
  const [saveErrors, setSaveErrors] = useState<Record<string, string>>({});

  const onDelete = async (item: DownloadRecord) => {
    try {
      await remove(item.id);
      toast.success(`Removed “${item.title}”`);
    } catch (err) {
      toast.error(compactToastError(getApiErrorMessage(err, "Failed to delete download")));
    }
  };

  const onRetry = async (item: DownloadRecord) => {
    try {
      await retry(item.id);
      setSaveErrors((prev) => ({ ...prev, [item.id]: "" }));
      toast.message(`Retrying “${item.title}”`);
    } catch (err) {
      toast.error(compactToastError(getApiErrorMessage(err, "Failed to retry download")));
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

  const selectedDownloads = downloads.filter(
    (item) => !unselectedIds.has(item.id)
  );

  const selectedCompletedDownloads = selectedDownloads.filter(
    (item) => item.status === "COMPLETED" && !item.fileMissing
  );

  const allSelected =
    downloads.length > 0 && downloads.every((item) => !unselectedIds.has(item.id));
  const someSelected =
    selectedDownloads.length > 0 && !allSelected;

  const toggleAll = () => {
    if (allSelected) {
      // Unselect all current items
      setUnselectedIds(new Set(downloads.map((item) => item.id)));
    } else {
      // Select all
      setUnselectedIds(new Set());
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
      toast.success(`Removed ${count} selected download${count === 1 ? '' : 's'}`);
    } catch (err) {
      toast.error(compactToastError(getApiErrorMessage(err, "Failed to clear downloads")));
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
      const message = getApiErrorMessage(err, "Could not start the file transfer.");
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
    if (failed) toast.error(`Could not start ${failed} transfer${failed === 1 ? "" : "s"}. Check the queue for details.`);
  };

  const selected = selectedDownloads.length;
  const ready = selectedCompletedDownloads.length;

  if (loading && !downloads.length) {
    return <Skeleton className="h-28 w-full" />;
  }

  return (
    <div className="min-w-0 space-y-3">
      {error ? (
        <ErrorCard
          title="Could not refresh downloads"
          message={error}
          onRetry={() => void load()}
          copyable
        />
      ) : connection === "reconnecting" && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
          Reconnecting to live updates…
          <Button size="sm" variant="outline" disabled={loading} onClick={() => void load()}>
            Refresh now
          </Button>
        </div>
      )}
      {!downloads.length ? (
        !error && <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          {emptyMessage}
        </div>
      ) : (
        <div className="min-w-0 overflow-hidden rounded-xl border bg-card/75 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-muted/40 px-3 py-3 sm:px-5">
            <div className="flex items-center gap-3 text-sm">
              <Checkbox
                id="select-all-downloads"
                checked={allSelected ? true : someSelected ? "indeterminate" : false}
                onCheckedChange={toggleAll}
                aria-label="Select all downloads"
              />
              <label htmlFor="select-all-downloads" className="cursor-pointer">
                {selected} of {downloads.length} selected
              </label>
              {connection === "live" && (
                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <span className="size-1.5 rounded-full bg-emerald-500" /> Live
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="ghost" disabled={isClearing || !selected} className="text-destructive">
                    <FiTrash2 /> {isClearing ? "Removing…" : "Remove"}
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Remove {selected} selected download{selected === 1 ? "" : "s"}?</AlertDialogTitle>
                    <AlertDialogDescription>
                      This deletes the selected entries and their files from server storage. Copies already saved to your device will stay there.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction onClick={onClearDownloads}>Remove downloads</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button disabled={isBatchSaving || !!saving || !ready}>
                    <FiDownload /> {isBatchSaving ? "Starting…" : `Save selected (${ready})`}
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Save {ready} file{ready === 1 ? "" : "s"} to this device?</AlertDialogTitle>
                    <AlertDialogDescription>
                      Only completed files will be saved. Your browser may ask for permission to download multiple files.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction onClick={saveSelected}>Save to device</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </div>
          <ul className="divide-y">
            {downloads.map((item) => {
              const completed = item.status === "COMPLETED" && !item.fileMissing;
              const failed = item.status === "FAILED" || item.fileMissing;
              const saveError = saveErrors[item.id];
              return (
                <li key={item.id} className="space-y-3 px-3 py-4 sm:px-5">
                  <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3 md:grid-cols-[auto_minmax(0,1fr)_12rem_9rem]">
                    <Checkbox
                      checked={!unselectedIds.has(item.id)}
                      onCheckedChange={() => toggleItem(item.id)}
                      aria-label={`Select ${item.title}`}
                      className="mt-1 self-start"
                    />
                    <div className="col-span-2 min-w-0 space-y-1 md:col-span-1">
                      <p className="text-sm font-semibold [overflow-wrap:anywhere]">{item.title}</p>
                      {item.fileName && item.fileName !== `${item.title}.${item.format}` && (
                        <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{item.fileName}</p>
                      )}
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                        <span className="font-medium uppercase">{item.format}</span>
                        {item.resolution && <span>{item.resolution}</span>}
                        {!item.fileMissing && item.fileSize != null && <span>{formatBytes(item.fileSize)}</span>}
                        {item.engine && <span>{item.engine}</span>}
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
                          status={item.fileMissing ? "FAILED" : item.status}
                          label={item.fileMissing ? "File missing" : item.stageLabel || item.status}
                        />
                        {!completed && !failed && <span className="text-xs tabular-nums">{item.progress}%</span>}
                      </div>
                      {!completed && !failed && (
                        <Progress aria-label={`Progress for ${item.title}`} value={item.progress} className="h-1.5" />
                      )}
                    </div>
                    <div className="flex items-center justify-end gap-1">
                      {completed && (
                        <Button
                          variant="outline"
                          disabled={!!saving || isBatchSaving}
                          onClick={() => void onSave(item)}
                          aria-label={`Save ${item.title} to device`}
                        >
                          <FiDownload /> {saving === item.id ? "Checking…" : "Save"}
                        </Button>
                      )}
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button variant="ghost" size="icon" aria-label={`Remove ${item.title}`} className="text-muted-foreground hover:text-destructive">
                            <FiTrash2 />
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Remove this download?</AlertDialogTitle>
                            <AlertDialogDescription className="[overflow-wrap:anywhere]">
                              This deletes “{item.title}” and its files from server storage.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction onClick={() => void onDelete(item)}>Remove download</AlertDialogAction>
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
                      onDismiss={() => setSaveErrors((prev) => ({ ...prev, [item.id]: "" }))}
                    />
                  ) : (failed || item.error) && (
                    <ErrorCard
                      size="sm"
                      title={failed ? "Download failed" : "Previous attempt failed"}
                      message={item.error || "The server could not download this video. Check the source link and try again."}
                      onRetry={failed ? () => void onRetry(item) : undefined}
                      retryLabel="Retry download"
                      collapsible
                      copyable
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
