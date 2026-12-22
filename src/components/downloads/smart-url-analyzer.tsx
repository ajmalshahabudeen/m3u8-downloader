"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "motion/react";
import { toast } from "sonner";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  ListVideo,
  Loader2,
  Play,
  ShieldAlert,
  Sparkles,
  User,
  X,
} from "lucide-react";
import {
  HiOutlineCollection,
  HiOutlineDownload,
  HiOutlineGlobeAlt,
  HiOutlineLink,
  HiOutlineSearchCircle,
  HiOutlineViewGridAdd,
} from "react-icons/hi";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ErrorCard } from "@/components/ui/error-card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  FormatSelect,
  ResolutionPicker,
} from "@/components/downloads/format-resolution-fields";
import { api, compactToastError, getApiErrorMessage } from "@/lib/api";
import {
  TARGET_META,
  type RecommendedTarget,
  type UrlClassification,
  buildTargetHref,
  classifyUrl,
} from "@/lib/url-intelligence";
import { useDownloadStore } from "@/store/download-store";
import type {
  AllVideoAnalyzeResult,
  OutputFormat,
  ProbeResult,
} from "@/types/download";
import type { YouTubePlaylistAnalyzeResult } from "@/app/api/youtube-playlist/analyze/route";

const QUALITIES = [
  { value: "best", label: "Best available" },
  { value: "1080", label: "≤ 1080p" },
  { value: "720", label: "≤ 720p" },
  { value: "480", label: "≤ 480p" },
  { value: "360", label: "≤ 360p" },
  { value: "worst", label: "Smallest / Audio" },
] as const;

const TOOL_LINKS: Array<{
  target: Exclude<RecommendedTarget, "none">;
  label: string;
  icon: typeof HiOutlineDownload;
}> = [
  { target: "single", label: "Single m3u8", icon: HiOutlineDownload },
  { target: "batch", label: "Batch", icon: HiOutlineViewGridAdd },
  { target: "extract", label: "From URL", icon: HiOutlineSearchCircle },
  { target: "all-video", label: "All Video", icon: HiOutlineGlobeAlt },
  { target: "youtube-playlist", label: "YT Playlist", icon: HiOutlineCollection },
];

type AnalysisPayload =
  | {
      mode: "hls";
      classification: UrlClassification;
      probe: ProbeResult | null;
      probeError: string | null;
    }
  | {
      mode: "playlist";
      classification: UrlClassification;
      playlist: YouTubePlaylistAnalyzeResult | null;
      playlistError: string | null;
    }
  | {
      mode: "all-video";
      classification: UrlClassification;
      allVideo: AllVideoAnalyzeResult | null;
      allVideoError: string | null;
    }
  | {
      mode: "blocked";
      classification: UrlClassification;
    };

function formatSeconds(secs?: number | null): string {
  if (!secs || secs <= 0) return "--:--";
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = Math.floor(secs % 60);
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  }
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function defaultTitleFromUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const segment = parsed.pathname.split("/").filter(Boolean).pop() || "";
    const cleaned = decodeURIComponent(segment)
      .replace(/\.[^.]+$/, "")
      .replace(/[-_]+/g, " ")
      .trim();
    return cleaned.slice(0, 120) || parsed.hostname.replace(/^www\./, "");
  } catch {
    return "Video download";
  }
}

function TargetIcon({
  target,
  className,
}: {
  target: Exclude<RecommendedTarget, "none">;
  className?: string;
}) {
  switch (target) {
    case "single":
      return <HiOutlineDownload className={className} />;
    case "batch":
      return <HiOutlineViewGridAdd className={className} />;
    case "extract":
      return <HiOutlineSearchCircle className={className} />;
    case "all-video":
      return <HiOutlineGlobeAlt className={className} />;
    case "youtube-playlist":
      return <HiOutlineCollection className={className} />;
  }
}

export function SmartUrlAnalyzer() {
  const addOne = useDownloadStore((s) => s.addOne);
  const addCreated = useDownloadStore((s) => s.addCreated);

  const [inputUrl, setInputUrl] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [result, setResult] = useState<AnalysisPayload | null>(null);
  const [inputError, setInputError] = useState<string | null>(null);

  // Quick-action state shared inside result cards
  const [title, setTitle] = useState("");
  const [format, setFormat] = useState<OutputFormat>("mp4");
  const [quality, setQuality] = useState("best");
  const [ytdlpFormat, setYtdlpFormat] = useState("");
  const [selectedVariantUrl, setSelectedVariantUrl] = useState<string | null>(null);
  const [queuing, setQueuing] = useState(false);
  const [queuedNotice, setQueuedNotice] = useState<string | null>(null);
  const [queueError, setQueueError] = useState<string | null>(null);

  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
      }
    };
  }, []);

  const liveClassification = useMemo(() => {
    const trimmed = inputUrl.trim();
    if (!trimmed) return null;
    return classifyUrl(trimmed);
  }, [inputUrl]);

  const progressHint = useMemo(() => {
    if (!analyzing || !liveClassification) return "Analyzing URL…";
    if (liveClassification.kind === "hls_m3u8") {
      return elapsed < 4
        ? "Probing HLS playlist variants…"
        : "Reading stream resolutions & segments…";
    }
    if (
      liveClassification.kind === "youtube_playlist" ||
      liveClassification.kind === "youtube_video_in_playlist"
    ) {
      return elapsed < 4
        ? "Inspecting YouTube playlist structure…"
        : "Extracting video titles & durations…";
    }
    if (elapsed < 4) return "Classifying link & checking extractors…";
    if (elapsed < 12) return "Probing video metadata & formats (yt-dlp)…";
    return "Still working — some sites respond slowly…";
  }, [analyzing, elapsed, liveClassification]);

  const stopTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const resetFeedback = () => {
    setInputError(null);
    setQueueError(null);
    setQueuedNotice(null);
    setYtdlpFormat("");
    setSelectedVariantUrl(null);
  };

  const handleClear = () => {
    setInputUrl("");
    setResult(null);
    resetFeedback();
  };

  const handleAnalyze = async (event?: React.FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    resetFeedback();
    setResult(null);

    const classified = classifyUrl(inputUrl);
    if (!inputUrl.trim()) {
      setInputError("Paste a video, playlist, or .m3u8 URL first.");
      return;
    }

    if (classified.kind === "invalid") {
      setInputError(classified.reason);
      setResult({ mode: "blocked", classification: classified });
      return;
    }

    // Show normalized URL in input if a scheme was auto-added.
    if (classified.normalizedUrl !== inputUrl.trim()) {
      setInputUrl(classified.normalizedUrl);
    }

    if (classified.blocked || classified.kind === "drm_blocked") {
      setResult({ mode: "blocked", classification: classified });
      return;
    }

    setAnalyzing(true);
    setElapsed(0);
    setFormat("mp4");
    setQuality("best");
    setTitle(defaultTitleFromUrl(classified.normalizedUrl));

    stopTimer();
    timerRef.current = window.setInterval(() => {
      setElapsed((prev) => prev + 1);
    }, 1000);

    try {
      if (classified.kind === "hls_m3u8") {
        try {
          const { data } = await api.post<{ result: ProbeResult }>(
            "/probe",
            { url: classified.normalizedUrl },
            { timeout: 45_000 },
          );
          const first = data.result.variants[0]?.url ?? classified.normalizedUrl;
          setSelectedVariantUrl(first);
          setResult({
            mode: "hls",
            classification: classified,
            probe: data.result,
            probeError: null,
          });
          toast.success("HLS stream identified and probed");
        } catch (err) {
          const msg = getApiErrorMessage(err, "Could not probe HLS playlist");
          setSelectedVariantUrl(classified.normalizedUrl);
          setResult({
            mode: "hls",
            classification: classified,
            probe: null,
            probeError: msg,
          });
          toast.message("HLS URL detected, but stream probe failed");
        }
        return;
      }

      if (
        classified.kind === "youtube_playlist" ||
        classified.kind === "youtube_video_in_playlist"
      ) {
        try {
          const { data } = await api.post<{
            result: YouTubePlaylistAnalyzeResult;
          }>(
            "/youtube-playlist/analyze",
            { url: classified.normalizedUrl },
            { timeout: 150_000 },
          );
          const pl = data.result;
          setResult({
            mode: "playlist",
            classification: classified,
            playlist: pl,
            playlistError: null,
          });
          const count = pl.videos?.length ?? pl.playlistCount ?? 0;
          toast.success(
            `Playlist ready (${count} video${count === 1 ? "" : "s"})`,
          );
        } catch (err) {
          const msg = getApiErrorMessage(err, "Could not analyze playlist");
          setResult({
            mode: "playlist",
            classification: classified,
            playlist: null,
            playlistError: msg,
          });
          toast.error(compactToastError(msg));
        }
        return;
      }

      // Known yt-dlp site, DASH, direct media, or unknown generic page
      try {
        const { data } = await api.post<{ result: AllVideoAnalyzeResult }>(
          "/all-video/analyze",
          {
            url: classified.normalizedUrl,
            useAi: true,
          },
          { timeout: 150_000 },
        );
        const av = data.result;
        if (av.title) setTitle(av.title);
        setResult({
          mode: "all-video",
          classification: classified,
          allVideo: av,
          allVideoError: av.ok ? null : av.error || "Could not analyze URL",
        });
        if (av.classification?.blocked) {
          toast.error(compactToastError(av.error || "This URL is blocked"));
        } else if (av.ok) {
          toast.success("Analysis complete — ready to download");
        } else {
          toast.message("Try Deep JS Scrape (From URL Extractor)");
        }
      } catch (err) {
        const msg = getApiErrorMessage(err, "Analyze request failed");
        setResult({
          mode: "all-video",
          classification: classified,
          allVideo: null,
          allVideoError: msg,
        });
        toast.error(compactToastError(msg));
      }
    } finally {
      stopTimer();
      setAnalyzing(false);
    }
  };

  const handleQueueHls = async () => {
    if (!result || result.mode !== "hls") return;
    setQueueError(null);
    setQueuedNotice(null);
    setQueuing(true);
    try {
      const targetUrl =
        selectedVariantUrl && result.probe?.isMaster
          ? selectedVariantUrl
          : result.classification.normalizedUrl;
      const variant = result.probe?.variants.find((v) => v.url === targetUrl);
      const finalTitle =
        title.trim() || defaultTitleFromUrl(result.classification.normalizedUrl);
      await addOne({
        title: finalTitle,
        url: targetUrl,
        format,
        resolution: variant?.label ?? null,
      });
      setQueuedNotice(`Queued “${finalTitle}” (${format.toUpperCase()})`);
      toast.success("Download queued", { description: finalTitle });
    } catch (err) {
      const msg = getApiErrorMessage(err, "Failed to queue download");
      setQueueError(msg);
      toast.error(compactToastError(msg));
    } finally {
      setQueuing(false);
    }
  };

  const handleQueueAllVideo = async () => {
    if (!result || result.mode !== "all-video") return;
    setQueueError(null);
    setQueuedNotice(null);
    setQueuing(true);
    try {
      const finalTitle =
        title.trim() ||
        result.allVideo?.title ||
        defaultTitleFromUrl(result.classification.normalizedUrl);
      const detectedEngine = result.allVideo?.engine;
      const engine =
        detectedEngine &&
        detectedEngine !== "none" &&
        detectedEngine !== "extract_hls"
          ? detectedEngine
          : "auto";
      const { data } = await api.post(
        "/all-video",
        {
          url: result.classification.normalizedUrl,
          title: finalTitle,
          format,
          quality,
          engine,
          playlist: false,
          ytdlpFormat: ytdlpFormat.trim() || undefined,
        },
        { timeout: 60_000 },
      );
      if (data.download) {
        addCreated([data.download]);
      }
      setQueuedNotice(`Queued “${finalTitle}” on worker pool`);
      toast.success("Queued on worker pool", { description: finalTitle });
    } catch (err) {
      const msg = getApiErrorMessage(err, "Failed to queue download");
      setQueueError(msg);
      toast.error(compactToastError(msg));
    } finally {
      setQueuing(false);
    }
  };

  const handleQueuePlaylist = async () => {
    if (!result || result.mode !== "playlist" || !result.playlist?.videos?.length) {
      return;
    }
    const items = result.playlist.videos;
    setQueueError(null);
    setQueuedNotice(null);
    setQueuing(true);
    try {
      const { data } = await api.post(
        "/youtube-playlist/batch-queue",
        {
          items: items.map((item) => ({
            url: item.url,
            title: item.title,
            format,
            quality,
            engine: "auto",
          })),
        },
        { timeout: 90_000 },
      );
      if (Array.isArray(data.downloads)) {
        addCreated(data.downloads);
      }
      const msg = `Queued ${items.length} playlist video${items.length === 1 ? "" : "s"}`;
      setQueuedNotice(msg);
      toast.success(msg);
    } catch (err) {
      const msg = getApiErrorMessage(err, "Failed to queue playlist");
      setQueueError(msg);
      toast.error(compactToastError(msg));
    } finally {
      setQueuing(false);
    }
  };

  const hasResultOrLoading = analyzing || Boolean(result);

  return (
    <section
      className={`flex w-full min-w-0 flex-col items-center transition-[padding] duration-300 ${
        hasResultOrLoading
          ? "justify-start py-6 sm:py-10"
          : "min-h-[calc(100dvh-15rem)] justify-center py-8 sm:py-12"
      }`}
    >
      {/* Centered Hero Heading & Single Input */}
      <motion.div
        layout
        transition={{ type: "spring", stiffness: 280, damping: 28 }}
        className="w-full max-w-2xl space-y-6 text-center"
      >
        <div className="space-y-2.5">
          <h1 className="font-heading text-4xl font-semibold tracking-tight sm:text-5xl">
            Video Downloader
          </h1>
          <p className="mx-auto max-w-lg text-sm text-muted-foreground sm:text-base">
            Paste any video, playlist, or stream URL — we&apos;ll detect what it
            is and show you what to do next.
          </p>
        </div>

        <form onSubmit={handleAnalyze} className="space-y-2.5 text-left">
          <div className="flex flex-col gap-2.5 rounded-2xl border border-border/70 bg-card/75 p-2 shadow-lg backdrop-blur-md sm:flex-row sm:items-center">
            <div className="relative flex-1 min-w-0">
              <HiOutlineLink className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="smart-url-input"
                type="text"
                inputMode="url"
                value={inputUrl}
                onChange={(e) => {
                  setInputUrl(e.target.value);
                  if (inputError) setInputError(null);
                }}
                placeholder="Paste a YouTube, playlist, video page, MP4, or .m3u8 URL…"
                autoComplete="off"
                spellCheck={false}
                disabled={analyzing}
                aria-label="Video or stream URL"
                className="h-11 border-0 bg-transparent pr-9 pl-10 font-mono text-sm shadow-none focus-visible:ring-0"
              />
              {inputUrl && !analyzing && (
                <button
                  type="button"
                  onClick={handleClear}
                  aria-label="Clear URL"
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <Button
              type="submit"
              size="lg"
              disabled={analyzing}
              className="h-11 shrink-0 rounded-xl px-6 font-medium"
            >
              {analyzing ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Analyzing…
                </>
              ) : (
                <>
                  <Sparkles className="mr-2 h-4 w-4" />
                  Analyze
                </>
              )}
            </Button>
          </div>

          {/* Live lightweight pre-flight hint */}
          <div className="flex min-h-6 flex-wrap items-center justify-center gap-2 px-1">
            <AnimatePresence mode="wait">
              {inputError ? (
                <motion.p
                  key="input-error"
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  className="text-xs font-medium text-destructive wrap-anywhere"
                >
                  {inputError}
                </motion.p>
              ) : liveClassification ? (
                <motion.div
                  key={liveClassification.kind + liveClassification.typeLabel}
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  className="flex flex-wrap items-center justify-center gap-2 text-xs text-muted-foreground"
                >
                  <Badge
                    variant={
                      liveClassification.blocked ? "destructive" : "secondary"
                    }
                    className="gap-1.5 font-normal"
                  >
                    {liveClassification.blocked ? (
                      <ShieldAlert className="h-3 w-3" />
                    ) : (
                      <Sparkles className="h-3 w-3" />
                    )}
                    {liveClassification.typeLabel}
                  </Badge>
                  {liveClassification.primaryTarget !== "none" && (
                    <span className="hidden sm:inline">
                      → Recommended:{" "}
                      <strong className="font-medium text-foreground">
                        {TARGET_META[liveClassification.primaryTarget].label}
                      </strong>
                    </span>
                  )}
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>
        </form>

        {/* Subtle direct tool links */}
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          {TOOL_LINKS.map(({ target, label, icon: Icon }) => (
            <Link
              key={target}
              href={buildTargetHref(
                target,
                liveClassification?.ok ? liveClassification.normalizedUrl : undefined,
              )}
              className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-background/60 px-3 py-1.5 text-xs text-muted-foreground backdrop-blur-sm transition-colors hover:border-border hover:bg-muted/70 hover:text-foreground"
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </Link>
          ))}
        </div>
      </motion.div>

      {/* Analyzing Progress */}
      <AnimatePresence mode="wait">
        {analyzing && (
          <motion.div
            key="analyzing-card"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.25 }}
            className="mt-8 w-full max-w-2xl"
          >
            <Card className="border-primary/25 bg-card/75 backdrop-blur-md">
              <CardContent className="space-y-3 p-5">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" />
                  <span className="font-medium">{progressHint}</span>
                  <Badge variant="secondary" className="ml-auto font-mono text-xs">
                    {elapsed}s
                  </Badge>
                </div>
                <Progress
                  value={Math.min(94, 12 + elapsed * 4)}
                  className="h-1.5"
                />
                {liveClassification && (
                  <p className="font-mono text-xs text-muted-foreground break-all">
                    {liveClassification.normalizedUrl}
                  </p>
                )}
              </CardContent>
            </Card>
          </motion.div>
        )}

        {/* Analysis Result & Next Steps */}
        {!analyzing && result && (
          <motion.div
            key="result-card"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.3 }}
            className="mt-8 w-full max-w-3xl space-y-4"
          >
            {/* 1. Blocked / Invalid */}
            {result.mode === "blocked" && (
              <ErrorCard
                size="lg"
                title={result.classification.typeLabel}
                message={result.classification.summary}
                details={result.classification.reason}
                hint={result.classification.hints[0]}
                copyable
              />
            )}

            {/* 2. HLS (.m3u8) → Single Download */}
            {result.mode === "hls" && (
              <Card className="border-border/60 bg-card/80 shadow-lg backdrop-blur-md">
                <CardHeader className="pb-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge className="gap-1">
                      <HiOutlineDownload className="h-3.5 w-3.5" />
                      {result.classification.typeLabel}
                    </Badge>
                    <Badge variant="outline" className="font-mono text-xs">
                      engine: ffmpeg
                    </Badge>
                    <Badge variant="outline" className="font-mono text-xs">
                      conf {Math.round(result.classification.confidence * 100)}%
                    </Badge>
                    {result.probe?.variants.length ? (
                      <Badge variant="secondary" className="font-mono text-xs">
                        {result.probe.variants.length} variant
                        {result.probe.variants.length === 1 ? "" : "s"}
                      </Badge>
                    ) : null}
                  </div>
                  <CardTitle className="pt-1 text-xl">
                    Direct HLS stream — ready for Single Download
                  </CardTitle>
                  <CardDescription className="wrap-anywhere">
                    {result.probeError
                      ? "We recognized this .m3u8 playlist, but probing failed (often caused by a missing Referer or expiring token). You can still try queuing it below or open From URL / All-Video."
                      : result.classification.summary}
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-5">
                  {result.probeError && (
                    <ErrorCard
                      size="sm"
                      title="Stream probe warning"
                      message={result.probeError}
                      hint="If the CDN requires a Referer header, open All-Video Downloader or extract from the original video page."
                      collapsible
                      copyable
                    />
                  )}

                  <div className="space-y-2">
                    <Label htmlFor="smart-hls-title">File name (title)</Label>
                    <Input
                      id="smart-hls-title"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="My stream recording"
                      disabled={queuing}
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormatSelect
                      id="smart-hls-format"
                      value={format}
                      onChange={(v) => setFormat(v as OutputFormat)}
                    />
                    <div className="min-w-0">
                      <ResolutionPicker
                        loading={false}
                        variants={result.probe?.variants ?? []}
                        selectedUrl={selectedVariantUrl}
                        onSelect={setSelectedVariantUrl}
                      />
                    </div>
                  </div>

                  {queuedNotice && (
                    <QueuedBanner message={queuedNotice} />
                  )}
                  {queueError && (
                    <ErrorCard
                      size="sm"
                      title="Could not queue download"
                      message={queueError}
                      onDismiss={() => setQueueError(null)}
                      collapsible
                      copyable
                    />
                  )}

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <Button
                      type="button"
                      disabled={queuing}
                      onClick={() => void handleQueueHls()}
                    >
                      {queuing ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Queuing…
                        </>
                      ) : (
                        <>
                          <HiOutlineDownload className="mr-2 h-4 w-4" />
                          Start download (.{format})
                        </>
                      )}
                    </Button>
                    <NextStepLink
                      target="single"
                      url={result.classification.normalizedUrl}
                      label="Open Single Download"
                    />
                    {result.probeError && (
                      <NextStepLink
                        target="all-video"
                        url={result.classification.normalizedUrl}
                        label="Open All-Video (Referer)"
                      />
                    )}
                    <NextStepLink target="batch" label="Batch Downloads" />
                  </div>
                </CardContent>
              </Card>
            )}

            {/* 3. YouTube Playlist / Video-in-Playlist */}
            {result.mode === "playlist" && (
              <Card className="border-border/60 bg-card/80 shadow-lg backdrop-blur-md">
                <CardHeader className="pb-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge className="gap-1 bg-red-600 text-white hover:bg-red-700">
                      <ListVideo className="h-3.5 w-3.5" />
                      {result.classification.typeLabel}
                    </Badge>
                    <Badge variant="outline" className="font-mono text-xs">
                      engine: ytdlp
                    </Badge>
                    {result.classification.isAutoMixPlaylist && (
                      <Badge variant="secondary" className="text-xs">
                        Auto Mix
                      </Badge>
                    )}
                    {result.playlist?.videos?.length ? (
                      <Badge variant="secondary" className="font-mono text-xs">
                        {result.playlist.videos.length} videos
                      </Badge>
                    ) : null}
                  </div>
                  <CardTitle className="pt-1 text-xl wrap-anywhere">
                    {result.playlist?.title ||
                      (result.classification.isYouTubeVideo
                        ? "YouTube video inside a playlist"
                        : "YouTube Playlist detected")}
                  </CardTitle>
                  <CardDescription className="space-y-1 wrap-anywhere">
                    <span className="block">{result.classification.summary}</span>
                    {result.playlist?.uploader && (
                      <span className="inline-flex items-center gap-1 text-xs">
                        <User className="h-3.5 w-3.5" />
                        {result.playlist.uploader}
                      </span>
                    )}
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-5">
                  {result.playlistError && (
                    <ErrorCard
                      size="sm"
                      title="Playlist analysis failed"
                      message={result.playlistError}
                      hint="If this playlist is private or age-gated, open YouTube Playlist Downloader and paste cookies.txt."
                      collapsible
                      copyable
                    />
                  )}

                  {result.playlist?.videos &&
                    result.playlist.videos.length > 0 && (
                      <>
                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-xs text-muted-foreground">
                            <span className="font-medium text-foreground">
                              Playlist preview
                            </span>
                            <span>
                              Showing first{" "}
                              {Math.min(4, result.playlist.videos.length)} of{" "}
                              {result.playlist.videos.length}
                            </span>
                          </div>
                          <div className="space-y-2">
                            {result.playlist.videos.slice(0, 4).map((v, idx) => (
                              <div
                                key={(v.id || v.url) + idx}
                                className="flex items-center gap-3 rounded-lg border border-border/60 bg-muted/25 p-2"
                              >
                                <div className="relative h-11 w-20 shrink-0 overflow-hidden rounded bg-slate-950">
                                  {v.thumbnail ? (
                                    /* eslint-disable-next-line @next/next/no-img-element */
                                    <img
                                      src={v.thumbnail}
                                      alt={v.title}
                                      className="h-full w-full object-cover"
                                      loading="lazy"
                                    />
                                  ) : (
                                    <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                                      <Play className="h-4 w-4" />
                                    </div>
                                  )}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-sm font-medium">
                                    #{v.index || idx + 1} · {v.title}
                                  </p>
                                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                    {v.duration ? (
                                      <span className="inline-flex items-center gap-1 font-mono">
                                        <Clock className="h-3 w-3" />
                                        {formatSeconds(v.duration)}
                                      </span>
                                    ) : null}
                                    {v.uploader && (
                                      <span className="truncate">
                                        {v.uploader}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="grid gap-4 sm:grid-cols-2">
                          <FormatSelect
                            id="smart-pl-format"
                            value={format}
                            onChange={(v) => setFormat(v as OutputFormat)}
                          />
                          <div className="space-y-2">
                            <Label htmlFor="smart-pl-quality">Quality</Label>
                            <Select
                              value={quality}
                              onValueChange={setQuality}
                              disabled={queuing}
                            >
                              <SelectTrigger id="smart-pl-quality" className="w-full">
                                <SelectValue placeholder="Quality" />
                              </SelectTrigger>
                              <SelectContent>
                                {QUALITIES.map((q) => (
                                  <SelectItem key={q.value} value={q.value}>
                                    {q.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                      </>
                    )}

                  <HintsList hints={result.classification.hints} />

                  {queuedNotice && <QueuedBanner message={queuedNotice} />}
                  {queueError && (
                    <ErrorCard
                      size="sm"
                      title="Could not queue playlist"
                      message={queueError}
                      onDismiss={() => setQueueError(null)}
                      collapsible
                      copyable
                    />
                  )}

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    {result.playlist?.videos &&
                      result.playlist.videos.length > 0 && (
                        <Button
                          type="button"
                          disabled={queuing}
                          onClick={() => void handleQueuePlaylist()}
                          className="bg-red-600 text-white hover:bg-red-700 dark:bg-red-600 dark:hover:bg-red-700"
                        >
                          {queuing ? (
                            <>
                              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                              Queuing…
                            </>
                          ) : (
                            <>
                              <ListVideo className="mr-2 h-4 w-4" />
                              Queue all {result.playlist.videos.length} videos
                            </>
                          )}
                        </Button>
                      )}
                    <NextStepLink
                      target="youtube-playlist"
                      url={result.classification.normalizedUrl}
                      label="Open Playlist Downloader"
                    />
                    <NextStepLink
                      target="all-video"
                      url={result.classification.normalizedUrl}
                      label={
                        result.classification.isYouTubeVideo
                          ? "Download single video only"
                          : "Open All-Video"
                      }
                    />
                  </div>
                </CardContent>
              </Card>
            )}

            {/* 4. All-Video / Direct / DASH / Generic Page */}
            {result.mode === "all-video" && (
              <AllVideoResultCard
                result={result}
                title={title}
                onTitleChange={setTitle}
                format={format}
                onFormatChange={setFormat}
                quality={quality}
                onQualityChange={setQuality}
                ytdlpFormat={ytdlpFormat}
                onYtdlpFormatChange={setYtdlpFormat}
                queuing={queuing}
                queuedNotice={queuedNotice}
                queueError={queueError}
                onDismissQueueError={() => setQueueError(null)}
                onQueue={() => void handleQueueAllVideo()}
              />
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

function AllVideoResultCard({
  result,
  title,
  onTitleChange,
  format,
  onFormatChange,
  quality,
  onQualityChange,
  ytdlpFormat,
  onYtdlpFormatChange,
  queuing,
  queuedNotice,
  queueError,
  onDismissQueueError,
  onQueue,
}: {
  result: Extract<AnalysisPayload, { mode: "all-video" }>;
  title: string;
  onTitleChange: (val: string) => void;
  format: OutputFormat;
  onFormatChange: (val: OutputFormat) => void;
  quality: string;
  onQualityChange: (val: string) => void;
  ytdlpFormat: string;
  onYtdlpFormatChange: (val: string) => void;
  queuing: boolean;
  queuedNotice: string | null;
  queueError: string | null;
  onDismissQueueError: () => void;
  onQueue: () => void;
}) {
  const av = result.allVideo;
  const blocked = Boolean(av?.classification?.blocked);
  const ready = Boolean(av?.ok && !blocked);
  const url = result.classification.normalizedUrl;
  const engine = av?.engine || result.classification.engine;
  const needsCookies =
    result.classification.needsCookiesHint ||
    Boolean(av?.classification?.needs_cookies);
  const suggestExtractFirst = !ready && !blocked && !needsCookies;
  const hints = [
    ...result.classification.hints,
    ...(av?.warnings ?? []),
  ].filter((v, i, arr) => v && arr.indexOf(v) === i);

  if (blocked) {
    return (
      <ErrorCard
        size="lg"
        title="URL blocked (DRM / unsupported)"
        message={av?.error || result.classification.summary}
        details={av?.classification?.reason || av?.error_code}
        hint={av?.disclaimer || result.classification.hints[0]}
        copyable
      />
    );
  }

  return (
    <Card className="border-border/60 bg-card/80 shadow-lg backdrop-blur-md">
      <CardHeader className="pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={ready ? "default" : "secondary"} className="gap-1">
            {ready ? (
              <HiOutlineGlobeAlt className="h-3.5 w-3.5" />
            ) : (
              <HiOutlineSearchCircle className="h-3.5 w-3.5" />
            )}
            {result.classification.typeLabel}
          </Badge>
          {engine && engine !== "none" && (
            <Badge variant="outline" className="font-mono text-xs">
              engine: {engine}
            </Badge>
          )}
          {av?.extractor && (
            <Badge variant="outline" className="font-mono text-xs">
              {av.extractor}
            </Badge>
          )}
          {av?.classification?.confidence != null && (
            <Badge variant="outline" className="font-mono text-xs">
              conf {Math.round(av.classification.confidence * 100)}%
            </Badge>
          )}
          {needsCookies && (
            <Badge
              variant="outline"
              className="border-amber-500/40 bg-amber-500/10 text-xs text-amber-700 dark:text-amber-300"
            >
              Cookies recommended
            </Badge>
          )}
        </div>

        <CardTitle className="pt-1 text-xl wrap-anywhere">
          {ready
            ? av?.title || "Ready to download via All-Video"
            : suggestExtractFirst
              ? "Next step: try Deep JS Scrape (From URL Extractor)"
              : needsCookies
                ? "Next step: open All-Video Downloader with cookies"
                : "Could not analyze automatically"}
        </CardTitle>
        <CardDescription className="wrap-anywhere">
          {ready
            ? av?.classification?.reason || result.classification.summary
            : suggestExtractFirst
              ? "yt-dlp couldn't extract this page directly. Open From URL Extractor to launch headless Chromium and capture hidden .m3u8 streams."
              : "This site may require login cookies or a Referer header. Open All-Video Downloader to attach cookies.txt or try From URL Extractor."}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        {!ready && (result.allVideoError || av?.error) && (
          <ErrorCard
            size="sm"
            title="Auto-analysis couldn't extract media"
            message={result.allVideoError || av?.error || "Unsupported URL"}
            hint={
              suggestExtractFirst
                ? "Embedded JS players and iframes usually work with Deep JS Scrape in From URL Extractor."
                : "Try exporting Netscape cookies.txt from your browser and pasting them in All-Video Downloader."
            }
            collapsible
            copyable
          />
        )}

        {ready && (
          <>
            {(av?.thumbnail || av?.duration) && (
              <div className="flex items-center gap-3 rounded-xl border border-border/60 bg-muted/25 p-2.5">
                {av?.thumbnail && (
                  <div className="relative h-14 w-24 shrink-0 overflow-hidden rounded bg-slate-950">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={av.thumbnail}
                      alt={av.title || "Video thumbnail"}
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="line-clamp-2 text-sm font-medium wrap-anywhere">
                    {av?.title || url}
                  </p>
                  {av?.duration ? (
                    <p className="inline-flex items-center gap-1 font-mono text-xs text-muted-foreground">
                      <Clock className="h-3 w-3" />
                      {formatSeconds(av.duration)}
                    </p>
                  ) : null}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="smart-av-title">File name (title)</Label>
              <Input
                id="smart-av-title"
                value={title}
                onChange={(e) => onTitleChange(e.target.value)}
                placeholder="Video title"
                disabled={queuing}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormatSelect
                id="smart-av-format"
                value={format}
                onChange={(v) => onFormatChange(v as OutputFormat)}
              />
              <div className="space-y-2">
                <Label htmlFor="smart-av-quality">Quality</Label>
                <Select
                  value={quality}
                  onValueChange={onQualityChange}
                  disabled={queuing}
                >
                  <SelectTrigger id="smart-av-quality" className="w-full">
                    <SelectValue placeholder="Quality" />
                  </SelectTrigger>
                  <SelectContent>
                    {QUALITIES.map((q) => (
                      <SelectItem key={q.value} value={q.value}>
                        {q.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {av?.formats && av.formats.length > 0 && (
              <div className="space-y-2">
                <Label className="text-xs text-muted-foreground">
                  Detected formats (click to select)
                </Label>
                <div className="flex max-h-32 flex-wrap gap-1.5 overflow-auto rounded-lg border p-2">
                  {av.formats.slice(0, 12).map((f, i) => {
                    const selected = ytdlpFormat === f.id;
                    return (
                      <button
                        key={(f.id || "fmt") + i}
                        type="button"
                        onClick={() => {
                          if (
                            f.height &&
                            QUALITIES.some((q) => q.value === String(f.height))
                          ) {
                            onQualityChange(String(f.height));
                          }
                          onYtdlpFormatChange(f.id || "");
                          toast.info(
                            `Selected format: ${f.id || "auto"}${
                              f.height ? ` (${f.height}p)` : ""
                            }`,
                          );
                        }}
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-[11px] transition-colors hover:border-primary ${
                          selected
                            ? "border-primary bg-primary/10 font-semibold text-primary"
                            : "border-border/60 bg-muted/20 text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <span>{f.id}</span>
                        {f.height ? <span>{f.height}p</span> : null}
                        {f.ext ? (
                          <span className="uppercase opacity-70">{f.ext}</span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}

        <HintsList hints={hints.slice(0, 3)} />

        {queuedNotice && <QueuedBanner message={queuedNotice} />}
        {queueError && (
          <ErrorCard
            size="sm"
            title="Could not queue download"
            message={queueError}
            onDismiss={onDismissQueueError}
            collapsible
            copyable
          />
        )}

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          {ready ? (
            <>
              <Button type="button" disabled={queuing} onClick={onQueue}>
                {queuing ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Queuing…
                  </>
                ) : (
                  <>
                    <HiOutlineDownload className="mr-2 h-4 w-4" />
                    Queue download (.{format})
                  </>
                )}
              </Button>
              <NextStepLink
                target="all-video"
                url={url}
                label="Open All-Video (advanced)"
              />
              <NextStepLink
                target="extract"
                url={url}
                label="Try Deep JS Extract"
              />
            </>
          ) : suggestExtractFirst ? (
            <>
              <Button asChild>
                <Link href={buildTargetHref("extract", url)}>
                  <HiOutlineSearchCircle className="mr-2 h-4 w-4" />
                  Open From URL Extractor
                  <ArrowRight className="ml-1.5 h-4 w-4" />
                </Link>
              </Button>
              <NextStepLink
                target="all-video"
                url={url}
                label="Open All-Video (cookies / referer)"
              />
            </>
          ) : (
            <>
              <Button asChild>
                <Link href={buildTargetHref("all-video", url)}>
                  <HiOutlineGlobeAlt className="mr-2 h-4 w-4" />
                  Open All-Video Downloader
                  <ArrowRight className="ml-1.5 h-4 w-4" />
                </Link>
              </Button>
              <NextStepLink
                target="extract"
                url={url}
                label="Open From URL Extractor"
              />
            </>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function NextStepLink({
  target,
  url,
  label,
}: {
  target: Exclude<RecommendedTarget, "none">;
  url?: string;
  label: string;
}) {
  return (
    <Button asChild variant="outline" size="sm" className="h-9">
      <Link href={buildTargetHref(target, url)}>
        <TargetIcon target={target} className="mr-1.5 h-4 w-4" />
        {label}
        <ExternalLink className="ml-1.5 h-3 w-3 opacity-60" />
      </Link>
    </Button>
  );
}

function QueuedBanner({ message }: { message: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-sm text-emerald-800 dark:text-emerald-200">
      <span className="inline-flex items-center gap-2 font-medium">
        <CheckCircle2 className="h-4 w-4 shrink-0" />
        {message}
      </span>
      <a
        href="#recent-downloads"
        className="text-xs font-medium underline underline-offset-4 hover:opacity-80"
      >
        View queue ↓
      </a>
    </div>
  );
}

function HintsList({ hints }: { hints: string[] }) {
  if (!hints.length) return null;
  return (
    <ul className="space-y-1 rounded-lg border border-dashed bg-muted/20 px-3.5 py-2.5 text-xs text-muted-foreground">
      {hints.map((hint, idx) => (
        <li
          key={idx}
          className="list-inside list-disc wrap-anywhere"
        >
          {hint}
        </li>
      ))}
    </ul>
  );
}
