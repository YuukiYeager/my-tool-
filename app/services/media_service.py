"""Media downloader service supporting YouTube, Instagram, TikTok, and more via yt-dlp."""

from __future__ import annotations

import re
import shutil
import tempfile
from pathlib import Path
from urllib.parse import urlparse

import yt_dlp


def has_ffmpeg() -> bool:
    """Return True if ffmpeg is available on PATH."""
    return shutil.which("ffmpeg") is not None


def detect_platform(url: str) -> str:
    """Identify media platform from URL."""
    host = (urlparse(url).hostname or "").lower()
    if any(k in host for k in ("youtube.com", "youtu.be")):
        return "YouTube"
    if "instagram.com" in host or "instagr.am" in host:
        return "Instagram"
    if "tiktok.com" in host:
        return "TikTok"
    if any(k in host for k in ("twitter.com", "x.com")):
        return "X / Twitter"
    if any(k in host for k in ("facebook.com", "fb.watch")):
        return "Facebook"
    return "Lainnya"


def validate_url(url: str) -> str:
    """Ensure the URL is a valid HTTP(S) URL."""
    cleaned = url.strip()
    parsed = urlparse(cleaned)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValueError("URL tidak valid. Pastikan dimulai dengan https:// atau http://")
    return cleaned


def _format_duration(seconds: int | float | None) -> str:
    if not seconds:
        return "--:--"
    total = int(seconds)
    hours, rem = divmod(total, 3600)
    mins, secs = divmod(rem, 60)
    if hours > 0:
        return f"{hours}:{mins:02d}:{secs:02d}"
    return f"{mins}:{secs:02d}"


def sanitize_filename(name: str, fallback: str = "media") -> str:
    """Clean a title into a safe download filename."""
    cleaned = re.sub(r'[\\/*?:"<>|\r\n\t]+', "", name).strip()
    cleaned = re.sub(r"\s+", " ", cleaned)
    if not cleaned:
        return fallback
    return cleaned[:90]


def inspect_media(url: str) -> dict:
    """Fetch metadata for a YouTube / Instagram / TikTok video without downloading."""
    valid_url = validate_url(url)
    ydl_opts = {
        "quiet": True,
        "no_warnings": True,
        "skip_download": True,
        "noplaylist": True,
        "socket_timeout": 20,
    }
    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(valid_url, download=False)
    except Exception as exc:
        raise ValueError(f"Gagal membaca info video: {exc}") from exc

    if not info:
        raise ValueError("Tidak ada informasi media yang ditemukan dari URL tersebut.")

    # Handle playlist/carousel wrappers by picking first entry
    if "entries" in info and info["entries"]:
        entries = [e for e in info["entries"] if e]
        if entries:
            info = entries[0]

    ffmpeg_ready = has_ffmpeg()
    return {
        "title": info.get("title") or "Untitled Media",
        "uploader": info.get("uploader") or info.get("channel") or "Unknown",
        "duration": info.get("duration"),
        "duration_string": _format_duration(info.get("duration")),
        "thumbnail": info.get("thumbnail"),
        "platform": detect_platform(valid_url),
        "view_count": info.get("view_count"),
        "webpage_url": info.get("webpage_url") or valid_url,
        "has_ffmpeg": ffmpeg_ready,
        "modes": [
            {
                "id": "video_best",
                "label": "Video Kualitas Terbaik (MP4)",
                "hint": "HD penuh (merge video+audio)" if ffmpeg_ready else "MP4 terbaik langsung",
            },
            {
                "id": "video_720",
                "label": "Video 720p (MP4 Hemat)",
                "hint": "Ideal untuk materi kuliah & penyimpanan",
            },
            {
                "id": "video_480",
                "label": "Video 480p (Ukuran Kecil)",
                "hint": "Cepat diunduh & hemat kuota",
            },
            {
                "id": "audio_best",
                "label": "Audio Saja (MP3)" if ffmpeg_ready else "Audio Saja (M4A/WebM)",
                "hint": "Cocok untuk podcast, rekaman kuliah & musik",
            },
        ],
    }


def download_media(url: str, mode: str = "video_best") -> tuple[Path, Path, str]:
    """Download video or audio into a temp folder.

    Returns (temp_dir, downloaded_file_path, safe_download_filename).
    Caller is responsible for cleaning up temp_dir.
    """
    valid_url = validate_url(url)
    ffmpeg_ready = has_ffmpeg()
    temp_dir = Path(tempfile.mkdtemp(prefix="mytool_media_"))

    outtmpl = str(temp_dir / "media.%(ext)s")
    ydl_opts: dict = {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "outtmpl": outtmpl,
        "socket_timeout": 30,
        "restrictfilenames": True,
    }

    if mode == "audio_best":
        ydl_opts["format"] = "bestaudio[ext=m4a]/bestaudio/best"
        if ffmpeg_ready:
            ydl_opts["postprocessors"] = [
                {
                    "key": "FFmpegExtractAudio",
                    "preferredcodec": "mp3",
                    "preferredquality": "192",
                }
            ]
    elif mode == "video_720":
        if ffmpeg_ready:
            ydl_opts["format"] = "bestvideo[height<=720][ext=mp4]+bestaudio[ext=m4a]/best[height<=720][ext=mp4]/best[height<=720]/best"
            ydl_opts["merge_output_format"] = "mp4"
        else:
            ydl_opts["format"] = "best[height<=720][ext=mp4]/best[height<=720]/best[ext=mp4]/best"
    elif mode == "video_480":
        if ffmpeg_ready:
            ydl_opts["format"] = "bestvideo[height<=480][ext=mp4]+bestaudio[ext=m4a]/best[height<=480][ext=mp4]/best[height<=480]/best"
            ydl_opts["merge_output_format"] = "mp4"
        else:
            ydl_opts["format"] = "best[height<=480][ext=mp4]/best[height<=480]/best[ext=mp4]/best"
    else:  # video_best
        if ffmpeg_ready:
            ydl_opts["format"] = "bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best"
            ydl_opts["merge_output_format"] = "mp4"
        else:
            ydl_opts["format"] = "best[ext=mp4]/best"

    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(valid_url, download=True)
            title = info.get("title") if isinstance(info, dict) else "media"
    except Exception as exc:
        shutil.rmtree(temp_dir, ignore_errors=True)
        raise ValueError(f"Gagal mengunduh media: {exc}") from exc

    files = [p for p in temp_dir.iterdir() if p.is_file() and not p.name.endswith(".part")]
    if not files:
        shutil.rmtree(temp_dir, ignore_errors=True)
        raise ValueError("Unduhan selesai tetapi file hasil tidak ditemukan.")

    downloaded_file = max(files, key=lambda p: p.stat().st_size)
    ext = downloaded_file.suffix or ".mp4"
    safe_name = f"{sanitize_filename(title or 'media')}{ext}"
    return temp_dir, downloaded_file, safe_name
