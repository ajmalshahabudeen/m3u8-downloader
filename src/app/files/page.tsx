import type { Metadata } from "next";
import { FilesLibrary } from "@/components/files/files-library";

export const metadata: Metadata = {
  title: "Files · Video Downloader",
  description: "Browse, search, filter, stream inline, rename, and manage downloaded files.",
};

export default async function FilesPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const rawPlay = params.play;
  const initialPlayId =
    typeof rawPlay === "string"
      ? rawPlay.trim() || undefined
      : Array.isArray(rawPlay)
        ? rawPlay[0]?.trim() || undefined
        : undefined;

  return <FilesLibrary initialPlayId={initialPlayId} />;
}
