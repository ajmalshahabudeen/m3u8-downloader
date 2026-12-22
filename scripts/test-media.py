"""Exercise the download engines with a local HLS clip and no external sources."""
import json
import os
import subprocess
import sys
import tempfile
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

SCRIPTS = Path(os.environ.get("PYTHON_SCRIPTS_DIR", "python")).resolve()
sys.path.insert(0, str(SCRIPTS))
from probe_stream import probe
from worker.paths import sanitize_file_name


class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/test.m3u8":
            self.send_response(302)
            self.send_header("Location", "/hls/master.m3u8")
            self.end_headers()
            return
        super().do_GET()


def test_engines(url):
    variants = probe(url + "/test.m3u8")["variants"]
    assert len(variants) == 2
    assert variants[0]["codecs"] == "avc1.4d401e,mp4a.40.2"
    assert variants[0]["url"] == url + "/hls/clip.m3u8"
    assert len(sanitize_file_name("🎬旅行" * 90).encode()) <= 180
    for tool in ("ffmpeg", "downloadm3u8", "ytdlp"):
        name = f"{tool} café 100% 旅行 🎬.mp4"
        if tool == "ytdlp":
            args = [SCRIPTS / "all_video_download.py", "--mode", "download", "--engine", tool, "--no-ai"]
        else:
            args = [SCRIPTS / "download_stream.py", "--prefer", tool]
        result = subprocess.run(
            [sys.executable, *args, "--url", variants[0]["url"], "--output", name],
            capture_output=True, text=True, timeout=45,
        )
        assert result.returncode == 0, (result.stdout, result.stderr)
        data = json.loads(result.stdout.strip().splitlines()[-1])
        assert data["ok"] and data["tool"] == tool and Path(name).stat().st_size == data["fileSize"]
        duration = subprocess.check_output([
            "ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", name,
        ])
        assert float(duration) > 2.9
        print(tool, "passed")


if __name__ == "__main__":
    original = Path.cwd()
    with tempfile.TemporaryDirectory() as temp:
        os.chdir(temp)
        Path("hls").mkdir()
        subprocess.run([
            "ffmpeg", "-hide_banner", "-loglevel", "error",
            "-f", "lavfi", "-i", "testsrc2=size=256x144:rate=24",
            "-f", "lavfi", "-i", "sine=frequency=440", "-t", "3",
            "-c:v", "libx264", "-g", "24", "-c:a", "aac",
            "-f", "hls", "-hls_time", "1", "hls/clip.m3u8",
        ], check=True)
        Path("hls/master.m3u8").write_text(
            '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=250000,RESOLUTION=128x72\nlow.m3u8\n'
            '#EXT-X-STREAM-INF:BANDWIDTH=500000,RESOLUTION=256x144,CODECS="avc1.4d401e,mp4a.40.2"\nclip.m3u8\n'
        )
        with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            try:
                test_engines(f"http://127.0.0.1:{server.server_port}")
            finally:
                server.shutdown()
                os.chdir(original)
