"use client";

import { useEffect, useState } from "react";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorCard } from "@/components/ui/error-card";
import { api, getApiErrorMessage } from "@/lib/api";
import {
  OUTPUT_FORMATS,
  type ProbeResult,
  type StreamVariant,
} from "@/types/download";
import { cn } from "@/lib/utils";

export function FormatSelect({
  value,
  onChange,
  id,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  id?: string;
  className?: string;
}) {
  return (
    <div className={cn("space-y-2", className)}>
      <Label htmlFor={id}>Output format</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue placeholder="Format" />
        </SelectTrigger>
        <SelectContent>
          {OUTPUT_FORMATS.map((f) => (
            <SelectItem key={f.value} value={f.value}>
              {f.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function useStreamProbe(url: string) {
  const [probedUrl, setProbedUrl] = useState("");
  const [probe, setProbe] = useState<ProbeResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedUrl, setSelectedUrl] = useState<string | null>(null);

  const trimmed = url.trim();
  const valid = /^https?:\/\//i.test(trimmed);
  useEffect(() => {
    if (!valid) return;
    const controller = new AbortController();

    // Debounce probe
    const t = setTimeout(() => {
      void (async () => {
        try {
          const { data } = await api.post<{ result: ProbeResult }>(
            "/probe",
            {
              url: trimmed,
            },
            { signal: controller.signal },
          );
          if (controller.signal.aborted) return;
          setError(null);
          setProbe(data.result);
          const first = data.result.variants[0];
          setSelectedUrl(first?.url ?? trimmed);
        } catch (e) {
          if (controller.signal.aborted) return;
          setProbe(null);
          setSelectedUrl(trimmed);
          setError(getApiErrorMessage(e, "Could not probe resolutions"));
        } finally {
          if (!controller.signal.aborted) setProbedUrl(trimmed);
        }
      })();
    }, 500);

    return () => {
      clearTimeout(t);
      controller.abort();
    };
  }, [trimmed, valid]);

  const ready = valid && probedUrl === trimmed;
  return {
    loading: valid && !ready,
    probe: ready ? probe : null,
    error: ready ? error : null,
    selectedUrl: ready ? selectedUrl : null,
    setSelectedUrl,
  };
}

export function ResolutionPicker({
  loading,
  variants,
  selectedUrl,
  onSelect,
  error,
}: {
  loading: boolean;
  variants: StreamVariant[];
  selectedUrl: string | null;
  onSelect: (url: string) => void;
  error?: string | null;
}) {
  if (loading) {
    return (
      <div className="space-y-2">
        <Label>Resolution</Label>
        <Skeleton className="h-9 w-full" />
        <p className="text-xs text-muted-foreground">
          Probing stream variants…
        </p>
      </div>
    );
  }

  if (!variants.length) {
    return error ? (
      <ErrorCard
        size="sm"
        title="Could not check resolutions"
        message={error}
        hint="You can still download using the original URL."
        collapsible
        copyable
      />
    ) : null;
  }

  if (variants.length === 1 && !variants[0]?.resolution) {
    return (
      <p className="text-xs text-muted-foreground">
        Single stream detected — no resolution choice needed.
      </p>
    );
  }

  const value =
    selectedUrl && variants.some((v) => v.url === selectedUrl)
      ? selectedUrl
      : (variants[0]?.url ?? "");

  return (
    <div className="min-w-0 space-y-2">
      <Label htmlFor="resolution-picker">Resolution / quality</Label>
      <Select value={value} onValueChange={(v) => onSelect(v)}>
        <SelectTrigger
          id="resolution-picker"
          className="w-full font-mono text-xs"
        >
          <SelectValue placeholder="Choose resolution" />
        </SelectTrigger>
        <SelectContent>
          {variants.map((v) => (
            <SelectItem
              key={v.id + v.url}
              value={v.url}
              className="font-mono text-xs"
            >
              {v.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {error && (
        <p className="text-xs text-red-700 break-words wrap-anywhere dark:text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}
