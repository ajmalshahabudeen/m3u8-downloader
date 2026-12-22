"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { Music, Pause, Play } from "lucide-react";
import { selectError, selectPlayback } from "@videojs/react";
import {
  Audio,
  AudioPlayer,
  AudioSkin,
  usePlayer as useAudioPlayer,
} from "@videojs/react/audio";
import "@videojs/react/audio/skin.css";
import {
  NeutralVideoSkin,
  Video,
  VideoPlayer,
  usePlayer as useVideoPlayer,
} from "@videojs/react/video";
import "@videojs/react/video/neutral-skin.css";
import { cn } from "@/lib/utils";

function VideoEventBridge({
  onError,
  onEnded,
}: {
  onError: (message: string) => void;
  onEnded: () => void;
}) {
  const error = useVideoPlayer(selectError)?.error;
  const ended = useVideoPlayer(selectPlayback)?.ended ?? false;
  const prevEndedRef = useRef(false);

  useEffect(() => {
    if (error) {
      onError(error.message || `Playback error (code ${error.code}).`);
    }
  }, [error, onError]);

  useEffect(() => {
    if (ended && !prevEndedRef.current) {
      onEnded();
    }
    prevEndedRef.current = ended;
  }, [ended, onEnded]);

  return null;
}

function AudioStageContent({
  title,
  fileName,
  formatLabel,
  onError,
  onEnded,
}: {
  title: string;
  fileName?: string | null;
  formatLabel: string;
  onError: (message: string) => void;
  onEnded: () => void;
}) {
  const error = useAudioPlayer(selectError)?.error;
  const playback = useAudioPlayer(selectPlayback);
  const paused = playback?.paused ?? true;
  const ended = playback?.ended ?? false;
  const prevEndedRef = useRef(false);

  useEffect(() => {
    if (error) {
      onError(error.message || `Audio playback error (code ${error.code}).`);
    }
  }, [error, onError]);

  useEffect(() => {
    if (ended && !prevEndedRef.current) {
      onEnded();
    }
    prevEndedRef.current = ended;
  }, [ended, onEnded]);

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-5 px-6 pt-8 pb-4 text-center">
      <div className="relative flex size-24 items-center justify-center sm:size-28">
        <span
          aria-hidden="true"
          className={cn(
            "absolute inset-0 rounded-full bg-red-500/20 blur-2xl transition-opacity duration-500",
            !paused ? "animate-pulse opacity-100" : "opacity-35",
          )}
        />
        <span
          className={cn(
            "relative flex size-full items-center justify-center rounded-full border border-white/15 bg-linear-to-br from-zinc-800 via-zinc-900 to-indigo-950 shadow-2xl transition-transform duration-300",
            !paused && "scale-105 border-red-400/35",
          )}
        >
          <Music className="size-10 text-zinc-100 sm:size-11" />
        </span>
      </div>
      <div className="max-w-lg space-y-1">
        <p className="line-clamp-2 font-heading text-sm font-semibold text-white sm:text-base wrap-anywhere">
          {title}
        </p>
        <p className="inline-flex items-center gap-1.5 text-[11px] text-zinc-400">
          <span className="font-mono uppercase text-zinc-300">{formatLabel}</span>
          <span>·</span>
          <span className="inline-flex items-center gap-1">
            {paused ? (
              <>
                <Pause className="size-3" /> Paused
              </>
            ) : (
              <>
                <Play className="size-3 fill-current text-red-400" /> Now playing
              </>
            )}
          </span>
        </p>
        {fileName && (
          <p className="line-clamp-1 font-mono text-[10px] text-zinc-500 wrap-anywhere">
            {fileName}
          </p>
        )}
      </div>
    </div>
  );
}

interface VideoJsPlayerProps {
  src: string;
  title: string;
  fileName?: string | null;
  format: string;
  isAudio: boolean;
  onError: (message: string) => void;
  onEnded: () => void;
}

const YOUTUBE_VIDEO_SKIN_STYLE = {
  "--media-accent-color": "#ff0000",
  "--media-accent-text-color": "#ffffff",
  "--media-border-color": "transparent",
  "--media-border-radius": "0px",
  "--media-controls-before-start": "visible",
  "--media-focus-ring-color": "#ff4d4d",
  "--media-font-family": "var(--font-exo-2), system-ui, sans-serif",
} as CSSProperties;

const YOUTUBE_AUDIO_SKIN_STYLE = {
  "--media-accent-color": "#ff0000",
  "--media-accent-text-color": "#ffffff",
  "--media-border-color": "rgba(255,255,255,0.1)",
  "--media-border-radius": "0.75rem",
  "--media-focus-ring-color": "#ff4d4d",
  "--media-font-family": "var(--font-exo-2), system-ui, sans-serif",
  colorScheme: "dark",
} as CSSProperties;

export function VideoJsPlayer({
  src,
  title,
  fileName,
  format,
  isAudio,
  onError,
  onEnded,
}: VideoJsPlayerProps) {
  if (isAudio) {
    return (
      <div className="flex h-full w-full flex-col justify-between bg-linear-to-br from-zinc-950 via-slate-950 to-indigo-950/90 p-3 sm:p-5">
        <AudioPlayer title={title}>
          <AudioStageContent
            title={title}
            fileName={fileName}
            formatLabel={format}
            onError={onError}
            onEnded={onEnded}
          />
          <AudioSkin
            style={YOUTUBE_AUDIO_SKIN_STYLE}
            className="mx-auto w-full max-w-2xl"
          >
            <Audio src={src} autoPlay preload="metadata" />
          </AudioSkin>
        </AudioPlayer>
      </div>
    );
  }

  return (
    <div className="yt-watch-player h-full w-full bg-black">
      <VideoPlayer title={title}>
        <VideoEventBridge onError={onError} onEnded={onEnded} />
        <NeutralVideoSkin
          style={YOUTUBE_VIDEO_SKIN_STYLE}
          className="h-full w-full"
        >
          <Video
            src={src}
            autoPlay
            playsInline
            preload="metadata"
          />
        </NeutralVideoSkin>
      </VideoPlayer>
    </div>
  );
}
