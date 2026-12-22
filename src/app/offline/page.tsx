import type { Metadata } from "next";
import { OfflineView } from "@/components/pwa/offline-view";

export const metadata: Metadata = {
  title: "Offline · m3u8 Downloader",
};

export default function OfflinePage() {
  return <OfflineView />;
}
