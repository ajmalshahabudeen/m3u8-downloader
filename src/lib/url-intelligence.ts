export type UrlKind =
  | "invalid"
  | "drm_blocked"
  | "youtube_playlist"
  | "youtube_video_in_playlist"
  | "hls_m3u8"
  | "dash_mpd"
  | "direct_media"
  | "known_site"
  | "generic_page";

export type RecommendedTarget =
  | "single"
  | "batch"
  | "extract"
  | "all-video"
  | "youtube-playlist"
  | "none";

export interface TargetMeta {
  id: Exclude<RecommendedTarget, "none">;
  label: string;
  shortLabel: string;
  href: string;
  description: string;
}

export const TARGET_META: Record<Exclude<RecommendedTarget, "none">, TargetMeta> = {
  single: {
    id: "single",
    label: "Single Download",
    shortLabel: "Single",
    href: "/single",
    description: "Download a direct .m3u8 HLS stream with resolution and format selection.",
  },
  batch: {
    id: "batch",
    label: "Batch Downloads",
    shortLabel: "Batch",
    href: "/batch",
    description: "Queue multiple .m3u8 stream links together in a table.",
  },
  extract: {
    id: "extract",
    label: "From URL Extractor",
    shortLabel: "Extract",
    href: "/extract",
    description: "Scrape JS/iframe pages with headless Chromium to discover hidden .m3u8 streams.",
  },
  "all-video": {
    id: "all-video",
    label: "All-Video Downloader",
    shortLabel: "All Video",
    href: "/all-video-downloader",
    description: "Download public videos, direct files, or DASH streams via yt-dlp, HLS, or direct HTTP.",
  },
  "youtube-playlist": {
    id: "youtube-playlist",
    label: "YouTube Playlist Downloader",
    shortLabel: "Playlist",
    href: "/youtube-playlist",
    description: "Flat-extract playlist entries and download selected videos sequentially.",
  },
};

export interface UrlClassification {
  ok: boolean;
  normalizedUrl: string;
  kind: UrlKind;
  typeLabel: string;
  summary: string;
  reason: string;
  confidence: number;
  engine: "ffmpeg" | "ytdlp" | "direct" | "extract_hls" | "auto" | "none";
  hostname: string | null;
  siteName: string | null;
  isYouTubePlaylist: boolean;
  isYouTubeVideo: boolean;
  isAutoMixPlaylist: boolean;
  needsCookiesHint: boolean;
  isDrmLikely: boolean;
  blocked: boolean;
  primaryTarget: RecommendedTarget;
  secondaryTargets: Array<Exclude<RecommendedTarget, "none">>;
  hints: string[];
}

const DRM_HINTS: ReadonlyArray<{ match: string; name: string }> = [
  { match: "crunchyroll.com", name: "Crunchyroll" },
  { match: "netflix.com", name: "Netflix" },
  { match: "disneyplus.com", name: "Disney+" },
  { match: "hulu.com", name: "Hulu" },
  { match: "max.com", name: "Max" },
  { match: "hbomax.com", name: "HBO Max" },
  { match: "primevideo.com", name: "Prime Video" },
  { match: "amazon.com/gp/video", name: "Amazon Prime Video" },
  { match: "play.google.com/movies", name: "Google Play Movies" },
  { match: "itunes.apple.com", name: "Apple iTunes" },
  { match: "tv.apple.com", name: "Apple TV" },
  { match: "peacocktv.com", name: "Peacock" },
  { match: "paramountplus.com", name: "Paramount+" },
];

const YTDLP_SITES: ReadonlyArray<{ host: string; name: string; needsCookies?: boolean }> = [
  { host: "youtube.com", name: "YouTube" },
  { host: "youtu.be", name: "YouTube" },
  { host: "youtube-nocookie.com", name: "YouTube" },
  { host: "twitter.com", name: "X / Twitter" },
  { host: "x.com", name: "X / Twitter" },
  { host: "vimeo.com", name: "Vimeo" },
  { host: "twitch.tv", name: "Twitch" },
  { host: "reddit.com", name: "Reddit" },
  { host: "redd.it", name: "Reddit" },
  { host: "instagram.com", name: "Instagram", needsCookies: true },
  { host: "facebook.com", name: "Facebook", needsCookies: true },
  { host: "fb.watch", name: "Facebook", needsCookies: true },
  { host: "tiktok.com", name: "TikTok", needsCookies: true },
  { host: "soundcloud.com", name: "SoundCloud" },
  { host: "dailymotion.com", name: "Dailymotion" },
  { host: "bilibili.com", name: "Bilibili" },
  { host: "nicovideo.jp", name: "Niconico" },
  { host: "streamable.com", name: "Streamable" },
  { host: "rumble.com", name: "Rumble" },
  { host: "odysee.com", name: "Odysee" },
  { host: "bitchute.com", name: "BitChute" },
];

const HLS_EXT_RE = /\.m3u8(\?|$|#)/i;
const HLS_QUERY_RE = /[?&](format|type|mime|ext)=m3u8\b/i;
const DASH_EXT_RE = /\.mpd(\?|$|#)/i;
const DIRECT_MEDIA_RE = /\.(mp4|webm|mkv|mov|m4v|mp3|m4a|aac|flac|ogg|opus|wav)(\?|$|#)/i;
const BARE_DOMAIN_RE = /^([a-z0-9-]+\.)+[a-z]{2,}([:/?#]|$)/i;

function hostMatches(hostname: string, target: string): boolean {
  return hostname === target || hostname.endsWith(`.${target}`);
}

/** Trim whitespace and prepend https:// when a user pastes a bare domain URL. */
export function normalizeInputUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) return trimmed;
  if (BARE_DOMAIN_RE.test(trimmed)) return `https://${trimmed}`;
  return trimmed;
}

/**
 * Deterministic client-safe URL classifier mirroring python/classify_media.py
 * with extra YouTube playlist / channel / video-in-playlist detection.
 */
export function classifyUrl(raw: string): UrlClassification {
  const normalizedUrl = normalizeInputUrl(raw);
  if (!normalizedUrl) {
    return {
      ok: false,
      normalizedUrl: "",
      kind: "invalid",
      typeLabel: "Empty URL",
      summary: "Paste any public video, playlist, or stream URL to analyze.",
      reason: "Enter a valid http:// or https:// URL.",
      confidence: 0,
      engine: "none",
      hostname: null,
      siteName: null,
      isYouTubePlaylist: false,
      isYouTubeVideo: false,
      isAutoMixPlaylist: false,
      needsCookiesHint: false,
      isDrmLikely: false,
      blocked: false,
      primaryTarget: "none",
      secondaryTargets: [],
      hints: [],
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(normalizedUrl);
  } catch {
    return {
      ok: false,
      normalizedUrl,
      kind: "invalid",
      typeLabel: "Invalid URL",
      summary: "That does not look like a valid web address yet.",
      reason: "Enter a full http:// or https:// URL (for example https://example.com/watch).",
      confidence: 1,
      engine: "none",
      hostname: null,
      siteName: null,
      isYouTubePlaylist: false,
      isYouTubeVideo: false,
      isAutoMixPlaylist: false,
      needsCookiesHint: false,
      isDrmLikely: false,
      blocked: true,
      primaryTarget: "none",
      secondaryTargets: [],
      hints: [],
    };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      ok: false,
      normalizedUrl,
      kind: "invalid",
      typeLabel: "Unsupported scheme",
      summary: `Only http:// and https:// links are supported (got ${parsed.protocol}).`,
      reason: "Only http(s) URLs are supported.",
      confidence: 1,
      engine: "none",
      hostname: parsed.hostname || null,
      siteName: null,
      isYouTubePlaylist: false,
      isYouTubeVideo: false,
      isAutoMixPlaylist: false,
      needsCookiesHint: false,
      isDrmLikely: false,
      blocked: true,
      primaryTarget: "none",
      secondaryTargets: [],
      hints: [],
    };
  }

  const hostname = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname || "/";
  const lowerFull = normalizedUrl.toLowerCase();
  const hostPlusPath = `${hostname}${pathname.toLowerCase()}`;

  // 1. DRM-protected platforms
  for (const drm of DRM_HINTS) {
    const matched = drm.match.includes("/")
      ? hostPlusPath.includes(drm.match) || lowerFull.includes(drm.match)
      : hostMatches(hostname, drm.match);
    if (matched) {
      return {
        ok: false,
        normalizedUrl,
        kind: "drm_blocked",
        typeLabel: `DRM-Protected (${drm.name})`,
        summary: `${drm.name} uses DRM protection and cannot be downloaded here.`,
        reason:
          "This host typically uses DRM (Widevine/PlayReady). Only official offline features are supported — DRM bypass is not performed.",
        confidence: 0.96,
        engine: "none",
        hostname,
        siteName: drm.name,
        isYouTubePlaylist: false,
        isYouTubeVideo: false,
        isAutoMixPlaylist: false,
        needsCookiesHint: false,
        isDrmLikely: true,
        blocked: true,
        primaryTarget: "none",
        secondaryTargets: [],
        hints: [
          "Only public, non-DRM streams and pages are supported.",
          "Use the platform's official app for offline viewing.",
        ],
      };
    }
  }

  // 2. Direct HLS (.m3u8) playlist
  if (
    HLS_EXT_RE.test(normalizedUrl) ||
    HLS_EXT_RE.test(pathname) ||
    HLS_QUERY_RE.test(parsed.search)
  ) {
    return {
      ok: true,
      normalizedUrl,
      kind: "hls_m3u8",
      typeLabel: "HLS Stream (.m3u8)",
      summary: "Direct HLS playlist detected — probe resolutions and download immediately.",
      reason: "Direct HLS (.m3u8) playlist URL",
      confidence: 0.98,
      engine: "ffmpeg",
      hostname,
      siteName: null,
      isYouTubePlaylist: false,
      isYouTubeVideo: false,
      isAutoMixPlaylist: false,
      needsCookiesHint: false,
      isDrmLikely: false,
      blocked: false,
      primaryTarget: "single",
      secondaryTargets: ["batch", "all-video"],
      hints: [
        "We'll probe the playlist for quality variants (e.g. 1080p, 720p) before you download.",
        "If the CDN returns 403, open All-Video Downloader to attach a Referer header.",
      ],
    };
  }

  // 3. YouTube playlist / channel / video-in-playlist detection
  const isYouTubeHost =
    hostMatches(hostname, "youtube.com") ||
    hostMatches(hostname, "youtu.be") ||
    hostMatches(hostname, "youtube-nocookie.com");

  if (isYouTubeHost) {
    const listId = parsed.searchParams.get("list")?.trim() || "";
    const videoId =
      parsed.searchParams.get("v")?.trim() ||
      (hostMatches(hostname, "youtu.be") && pathname.length > 1 ? pathname.slice(1) : "") ||
      pathname.match(/^\/(?:shorts|live|embed)\/([^/?#]+)/i)?.[1] ||
      "";
    const isPlaylistPath = /^\/playlist\/?$/i.test(pathname);
    const isChannelVideosPath =
      /^\/(?:@[^/]+|channel\/[^/]+|c\/[^/]+|user\/[^/]+)\/(?:videos|shorts|streams|playlists)\/?$/i.test(
        pathname,
      );
    const isAutoMix = /^RD/i.test(listId);

    if ((isPlaylistPath && listId) || isChannelVideosPath || (listId && !videoId)) {
      return {
        ok: true,
        normalizedUrl,
        kind: "youtube_playlist",
        typeLabel: isChannelVideosPath ? "YouTube Channel Videos" : "YouTube Playlist",
        summary:
          "YouTube collection detected — analyze all videos and queue them sequentially.",
        reason: isChannelVideosPath
          ? "YouTube channel videos listing — route to YouTube Playlist flat extractor."
          : "YouTube playlist URL (list parameter) — route to YouTube Playlist flat extractor.",
        confidence: 0.97,
        engine: "ytdlp",
        hostname,
        siteName: "YouTube",
        isYouTubePlaylist: true,
        isYouTubeVideo: false,
        isAutoMixPlaylist: isAutoMix,
        needsCookiesHint: false,
        isDrmLikely: false,
        blocked: false,
        primaryTarget: "youtube-playlist",
        secondaryTargets: ["all-video"],
        hints: isAutoMix
          ? [
              "This looks like an auto-generated YouTube Mix (list=RD...). Results can vary; verify the extracted entries before queuing.",
              "Provide cookies.txt in the Playlist Downloader if the list is private or unlisted.",
            ]
          : [
              "Flat extraction grabs titles, durations, and thumbnails without downloading everything upfront.",
              "Private or age-restricted playlists can be analyzed using cookies.txt on the Playlist page.",
            ],
      };
    }

    if (listId && videoId) {
      return {
        ok: true,
        normalizedUrl,
        kind: "youtube_video_in_playlist",
        typeLabel: "YouTube Video + Playlist",
        summary:
          "This link points to a YouTube video inside a playlist — download the whole list or just this video.",
        reason:
          "URL contains both a video ID and a list parameter. Choose Playlist Downloader for all entries or All-Video Downloader for just this video.",
        confidence: 0.95,
        engine: "ytdlp",
        hostname,
        siteName: "YouTube",
        isYouTubePlaylist: true,
        isYouTubeVideo: true,
        isAutoMixPlaylist: isAutoMix,
        needsCookiesHint: false,
        isDrmLikely: false,
        blocked: false,
        primaryTarget: isAutoMix ? "all-video" : "youtube-playlist",
        secondaryTargets: isAutoMix ? ["youtube-playlist"] : ["all-video"],
        hints: isAutoMix
          ? [
              "This appears to be a single video inside an auto-generated Mix (list=RD...), so downloading just the single video is usually best.",
            ]
          : [
              "Use Playlist Downloader to pick specific videos or batch-queue the entire playlist.",
              "Use All-Video Downloader if you only want this one video and full format selection.",
            ],
      };
    }
  }

  // 4. DASH (.mpd) manifest
  if (DASH_EXT_RE.test(normalizedUrl) || DASH_EXT_RE.test(pathname)) {
    return {
      ok: true,
      normalizedUrl,
      kind: "dash_mpd",
      typeLabel: "DASH Stream (.mpd)",
      summary: "DASH manifest detected — analyze formats and download via yt-dlp.",
      reason: "DASH (.mpd) manifest — route via yt-dlp.",
      confidence: 0.9,
      engine: "ytdlp",
      hostname,
      siteName: null,
      isYouTubePlaylist: false,
      isYouTubeVideo: false,
      isAutoMixPlaylist: false,
      needsCookiesHint: false,
      isDrmLikely: false,
      blocked: false,
      primaryTarget: "all-video",
      secondaryTargets: ["extract"],
      hints: [
        "All-Video Downloader uses yt-dlp to mux adaptive video and audio streams cleanly.",
      ],
    };
  }

  // 5. Direct progressive media file
  if (DIRECT_MEDIA_RE.test(normalizedUrl) || DIRECT_MEDIA_RE.test(pathname)) {
    const extMatch = pathname.match(DIRECT_MEDIA_RE) || normalizedUrl.match(DIRECT_MEDIA_RE);
    const extLabel = extMatch?.[1]?.toUpperCase() || "MEDIA";
    return {
      ok: true,
      normalizedUrl,
      kind: "direct_media",
      typeLabel: `Direct Media (.${extLabel.toLowerCase()})`,
      summary: `Direct ${extLabel} file URL — queue straight through All-Video Downloader.`,
      reason: `Direct progressive media file URL (.${extLabel.toLowerCase()}).`,
      confidence: 0.92,
      engine: "direct",
      hostname,
      siteName: null,
      isYouTubePlaylist: false,
      isYouTubeVideo: false,
      isAutoMixPlaylist: false,
      needsCookiesHint: false,
      isDrmLikely: false,
      blocked: false,
      primaryTarget: "all-video",
      secondaryTargets: ["single"],
      hints: [
        "Direct HTTP downloads bypass stream scraping and save rapidly.",
        "If the server requires a Referer header, open All-Video Downloader to include it.",
      ],
    };
  }

  // 6. Known yt-dlp video/audio platforms
  for (const site of YTDLP_SITES) {
    if (hostMatches(hostname, site.host)) {
      const isYouTube = site.name === "YouTube";
      return {
        ok: true,
        normalizedUrl,
        kind: "known_site",
        typeLabel: `${site.name} Video`,
        summary: `Recognized ${site.name} link — analyze available formats and queue with yt-dlp.`,
        reason: `Known site host (${site.host}) — handled best by yt-dlp via All-Video Downloader.`,
        confidence: 0.93,
        engine: "ytdlp",
        hostname,
        siteName: site.name,
        isYouTubePlaylist: false,
        isYouTubeVideo: isYouTube,
        isAutoMixPlaylist: false,
        needsCookiesHint: Boolean(site.needsCookies),
        isDrmLikely: false,
        blocked: false,
        primaryTarget: "all-video",
        secondaryTargets: isYouTube ? ["youtube-playlist"] : ["extract"],
        hints: site.needsCookies
          ? [
              `${site.name} often requires login cookies — if analysis fails, open All-Video Downloader and paste cookies.txt.`,
            ]
          : [
              "Click Analyze to inspect title, duration, and available resolutions before queuing.",
              "For age-gated or private videos, open All-Video Downloader to attach cookies.txt.",
            ],
      };
    }
  }

  // 7. Generic / unknown video web page
  return {
    ok: true,
    normalizedUrl,
    kind: "generic_page",
    typeLabel: "Video Web Page",
    summary:
      "Unrecognized site — we'll test yt-dlp first, or guide you to Deep JS Scrape to find an .m3u8 stream.",
    reason: "Unknown host — check yt-dlp extractors first, then fall back to page extraction / HLS.",
    confidence: 0.55,
    engine: "auto",
    hostname,
    siteName: null,
    isYouTubePlaylist: false,
    isYouTubeVideo: false,
    isAutoMixPlaylist: false,
    needsCookiesHint: false,
    isDrmLikely: false,
    blocked: false,
    primaryTarget: "all-video",
    secondaryTargets: ["extract"],
    hints: [
      "If yt-dlp doesn't support this page, use From URL Extractor (Deep JS Scrape) to intercept .m3u8 requests via headless Chromium.",
    ],
  };
}

/** Build a prefilled route href carrying the analyzed URL as a query parameter. */
export function buildTargetHref(
  target: Exclude<RecommendedTarget, "none">,
  url?: string,
): string {
  const base = TARGET_META[target].href;
  const trimmed = url?.trim();
  if (!trimmed || target === "batch") return base;
  return `${base}?url=${encodeURIComponent(trimmed)}`;
}

/** Read a single string query param safely from Next.js async searchParams. */
export function extractInitialUrl(
  searchParams: { [key: string]: string | string[] | undefined },
): string {
  const raw = searchParams.url;
  if (typeof raw === "string") return raw.trim();
  if (Array.isArray(raw) && typeof raw[0] === "string") return raw[0].trim();
  return "";
}
