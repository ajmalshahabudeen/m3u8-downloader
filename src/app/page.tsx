import { SmartUrlAnalyzer } from "@/components/downloads/smart-url-analyzer";
import { DownloadsList } from "@/components/downloads/downloads-list";

export default function HomePage() {
  return (
    <div className="space-y-16">
      <SmartUrlAnalyzer />

      <section id="recent-downloads" className="scroll-mt-24">
        <DownloadsList
          title="Recent downloads"
          emptyMessage="Analyze and queue a video link above to get started."
        />
      </section>
    </div>
  );
}
