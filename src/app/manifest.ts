import type { MetadataRoute } from "next";
import { withBasePath } from "@/lib/api";

export default function manifest(): MetadataRoute.Manifest {
  const rootUrl = withBasePath("/");

  return {
    id: rootUrl,
    name: "m3u8 Downloader",
    short_name: "m3u8 DL",
    description:
      "Download public videos & HLS — single, batch, extract, all-video (yt-dlp), and playlists.",
    start_url: rootUrl,
    scope: rootUrl,
    display: "standalone",
    orientation: "any",
    background_color: "#090d16",
    theme_color: "#090d16",
    categories: ["utilities", "multimedia"],
    icons: [
      {
        src: withBasePath("/icon"),
        sizes: "32x32",
        type: "image/png",
        purpose: "any",
      },
      {
        src: withBasePath("/apple-icon"),
        sizes: "180x180",
        type: "image/png",
        purpose: "any",
      },
      {
        src: withBasePath("/pwa-icon/192"),
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: withBasePath("/pwa-icon/512"),
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: withBasePath("/pwa-icon/maskable-192"),
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: withBasePath("/pwa-icon/maskable-512"),
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name: "Video Downloader",
        short_name: "Analyze",
        url: withBasePath("/"),
        icons: [{ src: withBasePath("/pwa-icon/192"), sizes: "192x192" }],
      },
      {
        name: "Single Download",
        short_name: "Single",
        url: withBasePath("/single"),
        icons: [{ src: withBasePath("/pwa-icon/192"), sizes: "192x192" }],
      },
      {
        name: "Batch Downloads",
        short_name: "Batch",
        url: withBasePath("/batch"),
        icons: [{ src: withBasePath("/pwa-icon/192"), sizes: "192x192" }],
      },
      {
        name: "All Video Downloader",
        short_name: "All Video",
        url: withBasePath("/all-video-downloader"),
        icons: [{ src: withBasePath("/pwa-icon/192"), sizes: "192x192" }],
      },
      {
        name: "Settings",
        short_name: "Settings",
        url: withBasePath("/settings"),
        icons: [{ src: withBasePath("/pwa-icon/192"), sizes: "192x192" }],
      },
    ],
  };
}
