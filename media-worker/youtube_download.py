"""Kênh Studio: download one authorized YouTube video. No browser profile access."""
import argparse
import contextlib
import http.cookiejar
import json
import os
from pathlib import Path
import re
import shutil
import sys
import subprocess
import tempfile

MAX_BYTES = 256 * 1024 * 1024
MAX_SECONDS = 15 * 60
HEIGHTS = (360, 480, 720, 1080)


class Problem(Exception):
    pass


class QuietLog:
    def debug(self, message):
        pass

    warning = error = debug


def youtube_cookies(source, folder):
    if source.stat().st_size > 2 * 1024 * 1024:
        raise Problem("cookies")
    cookies = http.cookiejar.MozillaCookieJar(str(source))
    cookies.load(ignore_discard=True, ignore_expires=True)
    filtered = http.cookiejar.MozillaCookieJar(str(folder / "youtube.cookies"))
    for cookie in cookies:
        host = cookie.domain.lstrip(".").lower()
        if cookie.expires == 0:  # Netscape browser exports use zero for a session cookie.
            cookie.expires = None
            cookie.discard = True
        if not cookie.is_expired() and (host == "youtube.com" or host.endswith(".youtube.com")):
            filtered.set_cookie(cookie)
    if not len(filtered):
        raise Problem("cookies")
    filtered.save(ignore_discard=True)
    return filtered.filename


def fits_resolution(stream, maximum):
    if stream.get("vcodec") == "none":
        return True  # Audio-only tracks are needed for the final MP4.
    sides = [stream[key] for key in ("width", "height") if stream.get(key)]
    return bool(sides) and min(sides) <= maximum


def download(video_id, height, folder, ffmpeg_dir, cookie_file):
    from yt_dlp import YoutubeDL
    from yt_dlp.utils import DownloadError

    def check_entry(info, *, incomplete=False):
        if info.get("is_live") or info.get("live_status") in ("is_live", "is_upcoming", "post_live"):
            raise Problem("limits")
        if not incomplete and not 0 < (info.get("duration") or 0) <= MAX_SECONDS:
            raise Problem("limits")
        return None

    sizes = {}

    def progress(status):
        path = status.get("filename")
        sizes[path] = max(sizes.get(path, 0), status.get("downloaded_bytes") or 0)
        if sum(sizes.values()) > MAX_BYTES:
            raise Problem("limits")

    def select_formats(context):
        candidates = [f for f in context["formats"] if fits_resolution(f, height)]
        return select_mp4({**context, "formats": candidates})

    opts = {
        "format": select_formats,
        "outtmpl": str(folder / "result.%(ext)s"),
        "merge_output_format": "mp4", "allowed_extractors": ["youtube"],
        "noplaylist": True, "cachedir": False, "js_runtimes": {"node": {}},
        "logger": QuietLog(), "quiet": True, "noprogress": True,
        "socket_timeout": 15, "retries": 1, "extractor_retries": 0,
        "max_filesize": MAX_BYTES, "match_filter": check_entry, "progress_hooks": [progress],
    }
    if ffmpeg_dir:
        opts["ffmpeg_location"] = ffmpeg_dir
    if cookie_file:
        opts["cookiefile"] = youtube_cookies(cookie_file, folder)
    try:
        with YoutubeDL(opts) as client:
            select_mp4 = client.build_format_selector(
                "bv[ext=mp4][protocol=https]+ba[ext=m4a][protocol=https]/b[ext=mp4][protocol=https]")
            info = client.extract_info("https://www.youtube.com/watch?v=" + video_id, download=True)
    except DownloadError as exc:
        message = str(exc).lower()
        if any(word in message for word in ("sign in", "not a bot", "captcha", "private", "members-only", "403")):
            raise Problem("access") from None
        raise Problem("unavailable") from None
    result = folder / "result.mp4"
    if not info or info.get("id") != video_id or not result.is_file() or not 0 < result.stat().st_size <= MAX_BYTES:
        raise Problem("incomplete")
    return {"title": info.get("title") or video_id, "height": info.get("height"), "duration": info.get("duration")}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--id", required=True)
    parser.add_argument("--height", type=int, choices=HEIGHTS, default=720)
    parser.add_argument("--worker", action="store_true")
    parser.add_argument("--ffmpeg-dir")
    cookie_mode = parser.add_mutually_exclusive_group()
    cookie_mode.add_argument("--choose-cookies", action="store_true")
    cookie_mode.add_argument("--cookie-file", type=Path)
    args = parser.parse_args()
    if not re.fullmatch(r"[\w-]{11}", args.id, flags=re.ASCII) or (args.worker and (args.choose_cookies or args.cookie_file)):
        parser.error("Invalid video ID or mode")
    cookie = args.cookie_file
    try:
        dest = Path.cwd() / f"{args.id}-{args.height}p-max.mp4"
        if not args.worker and dest.exists():
            raise FileExistsError()
        if args.choose_cookies:
            from tkinter import Tk, filedialog
            window = Tk()
            window.withdraw()
            try:
                chosen = filedialog.askopenfilename(title="Chọn tệp cookie Netscape của chính bạn")
            finally:
                window.destroy()
            if not chosen:
                raise Problem("cancelled")
            cookie = Path(chosen)
        context = contextlib.nullcontext(os.getcwd()) if args.worker else tempfile.TemporaryDirectory()
        with context as location:
            folder = Path(location)
            info = download(args.id, args.height, folder, args.ffmpeg_dir, cookie)
            if not args.worker:
                probe = subprocess.run(
                    ["ffprobe", "-v", "error", "-protocol_whitelist", "file", "-show_streams",
                     "-show_format", "-of", "json", str(folder / "result.mp4")],
                    capture_output=True, timeout=20, check=True)
                details = json.loads(probe.stdout)
                tracks = {s.get("codec_type") for s in details["streams"]}
                if not {"audio", "video"} <= tracks or not 0 < float(details["format"]["duration"]) <= MAX_SECONDS + 1:
                    raise Problem("incomplete")
                decoded = subprocess.run(
                    ["ffmpeg", "-v", "error", "-xerror", "-nostdin", "-threads", "2",
                     "-protocol_whitelist", "file", "-i", str(folder / "result.mp4"),
                     "-map", "0:V:0", "-map", "0:a:0", "-f", "null", "-"],
                    stderr=subprocess.DEVNULL, timeout=240)
                if decoded.returncode:
                    raise Problem("incomplete")
                with dest.open("xb") as target:
                    try:
                        with (folder / "result.mp4").open("rb") as source:
                            shutil.copyfileobj(source, target)
                    except BaseException:
                        target.close()
                        dest.unlink(missing_ok=True)
                        raise
                info["file"] = dest.name
            print(json.dumps(info))
    except Exception as exc:
        code = str(exc) if isinstance(exc, Problem) else (
            "file_exists" if isinstance(exc, FileExistsError) else
            "installation" if isinstance(exc, ImportError) else "failed")
        print(json.dumps({"error": code}))
        if not args.worker:
            sys.exit(1)


if __name__ == "__main__":
    main()
