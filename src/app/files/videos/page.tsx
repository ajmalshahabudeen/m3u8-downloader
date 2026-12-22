import type { Metadata } from "next";
import { VideoWatchPage } from "@/components/files/video-watch-page";

export const metadata: Metadata = {
  title: "Watch · Files · Video Downloader",
  description: "Stream downloaded videos and audio in a YouTube-style player.",
};

export default async function FilesVideosPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const rawId = params.id ?? params.play;
  const initialId =
    typeof rawId === "string"
      ? rawId.trim() || undefined
      : Array.isArray(rawId)
        ? rawId[0]?.trim() || undefined
        : undefined;

  return <VideoWatchPage initialId={initialId} />;
}
