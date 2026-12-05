"""Universal media & story downloader service via yt-dlp + bundled FFmpeg & Deno."""

from __future__ import annotations

import base64
import json
import os
import re
import shutil
import tempfile
from functools import lru_cache
from pathlib import Path
from urllib.parse import urlparse

import yt_dlp

ALLOWED_COOKIE_BROWSERS = {"chrome", "edge", "firefox", "brave", "opera", "vivaldi"}


@lru_cache(maxsize=1)
def get_ffmpeg_path() -> str | None:
    """Return system ffmpeg path, or fall back to bundled imageio-ffmpeg binary."""
    sys_ff = shutil.which("ffmpeg")
    if sys_ff:
        return sys_ff
    try:
        import imageio_ffmpeg

        exe = imageio_ffmpeg.get_ffmpeg_exe()
        if exe and Path(exe).exists():
            return exe
    except Exception:
        pass
    return None


@lru_cache(maxsize=1)
def get_deno_path() -> str | None:
    """Return system deno path, or fall back to bundled deno wheel binary."""
    sys_deno = shutil.which("deno")
    if sys_deno:
        return sys_deno
    try:
        import deno

        exe = deno.find_deno_bin()
        if exe and Path(exe).exists():
            return str(exe)
    except Exception:
        pass
    return None


@lru_cache(maxsize=1)
def _detect_js_runtimes_cached() -> tuple[tuple[str, str], ...]:
    found_list: list[tuple[str, str]] = []
    deno_exe = get_deno_path()
    if deno_exe:
        found_list.append(("deno", deno_exe))

    for rt_name, bins in (
        ("node", ("node", "nodejs")),
        ("bun", ("bun",)),
        ("quickjs", ("qjs", "quickjs")),
    ):
        for b in bins:
            found = shutil.which(b)
            if found:
                found_list.append((rt_name, found))
                break
    return tuple(found_list)


def get_js_runtimes() -> dict[str, dict[str, str]]:
    """Detect all available JS runtimes for yt-dlp EJS (deno, node, bun, quickjs)."""
    return {name: {"path": path} for name, path in _detect_js_runtimes_cached()}


def has_ffmpeg() -> bool:
    """Return True if ffmpeg (system or bundled) is available."""
    return get_ffmpeg_path() is not None


def has_deno() -> bool:
    """Return True if deno or any supported JS runtime is available."""
    return len(get_js_runtimes()) > 0


def has_yt_dlp_ejs() -> bool:
    """Return True if yt_dlp_ejs package is installed."""
    try:
        import yt_dlp_ejs  # noqa: F401

        return True
    except Exception:
        return False


def get_server_cookies_txt() -> str | None:
    """Load optional server-side fallback cookies from environment / secret file.

    Supported env vars (never commit secrets to git):
    - MYTOOL_COOKIES_FILE: path to a secret file (e.g. /etc/secrets/cookies.txt on Render)
    - MYTOOL_COOKIES_B64 : base64-encoded cookies.txt content
    - MYTOOL_COOKIES_TXT : raw cookies.txt content
    """
    file_env = os.getenv("MYTOOL_COOKIES_FILE", "").strip()
    if file_env:
        p = Path(file_env)
        if p.is_file():
            try:
                content = p.read_text(encoding="utf-8", errors="ignore").strip()
                if content:
                    return content
            except OSError:
                pass

    b64_env = os.getenv("MYTOOL_COOKIES_B64", "").strip()
    if b64_env:
        try:
            decoded = base64.b64decode(b64_env).decode("utf-8", errors="ignore").strip()
            if decoded:
                return decoded
        except Exception:
            pass

    raw_env = os.getenv("MYTOOL_COOKIES_TXT", "").strip()
    if raw_env:
        return raw_env

    return None


def has_server_cookies() -> bool:
    """Return True if server-side fallback cookies are configured via env/secret file."""
    return get_server_cookies_txt() is not None


def get_proxy_url() -> str | None:
    """Return optional proxy URL from MYTOOL_PROXY env var for cloud deployments."""
    proxy = os.getenv("MYTOOL_PROXY", "").strip()
    return proxy or None


def detect_platform(url: str) -> str:
    """Identify social media / video platform (including Shorts & Stories) from URL."""
    parsed = urlparse(url)
    host = (parsed.hostname or "").lower()
    path = (parsed.path or "").lower()

    if any(k in host for k in ("youtube.com", "youtu.be")):
        if "/shorts/" in path:
            return "YouTube Shorts"
        if "music.youtube.com" in host:
            return "YouTube Music"
        return "YouTube"
    if "instagram.com" in host or "instagr.am" in host:
        if "/stories/" in path:
            return "Instagram Story"
        if "/reel/" in path or "/reels/" in path:
            return "Instagram Reels"
        return "Instagram"
    if "tiktok.com" in host:
        return "TikTok"
    if any(k in host for k in ("facebook.com", "fb.watch", "fb.com", "m.facebook.com")):
        if "/stories/" in path:
            return "Facebook Story"
        if "/reel/" in path or "/share/r/" in path:
            return "Facebook Reels"
        return "Facebook"
    if any(k in host for k in ("twitter.com", "x.com")):
        return "X / Twitter"
    if "threads.net" in host or "threads.com" in host:
        return "Threads"
    if "pinterest.com" in host or "pin.it" in host:
        return "Pinterest"
    if "reddit.com" in host or "redd.it" in host:
        return "Reddit"
    if "bilibili." in host or "b23.tv" in host:
        return "Bilibili"
    if "vimeo.com" in host:
        return "Vimeo"
    if "soundcloud.com" in host:
        return "SoundCloud"
    if "twitch.tv" in host:
        return "Twitch"
    if "dailymotion.com" in host or "dai.ly" in host:
        return "Dailymotion"
    return "Web / Lainnya"


def is_story_url(url: str) -> bool:
    """Return True if URL looks like a social media Story (which usually needs cookies)."""
    path = (urlparse(url).path or "").lower()
    return "/stories/" in path


def validate_url(url: str) -> str:
    """Ensure the URL is a valid HTTP(S) URL and clean YouTube Mix/Radio query noise."""
    cleaned = url.strip()
    parsed = urlparse(cleaned)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValueError("URL tidak valid. Pastikan dimulai dengan https:// atau http://")

    # Strip YouTube Radio/Mix params (&list=RD...&start_radio=1) on single watch URLs
    host = (parsed.hostname or "").lower()
    if "youtube.com" in host and parsed.path == "/watch" and parsed.query:
        from urllib.parse import parse_qs, urlencode, urlunparse

        qs = parse_qs(parsed.query)
        if "v" in qs and qs["v"]:
            clean_query = urlencode({"v": qs["v"][0]})
            cleaned = urlunparse((parsed.scheme, parsed.netloc, parsed.path, "", clean_query, ""))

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


def _is_youtube_url(url: str) -> bool:
    host = (urlparse(url).hostname or "").lower()
    return any(k in host for k in ("youtube.com", "youtu.be"))


def _build_base_ydl_opts(
    url: str,
    cookies_browser: str | None = None,
    cookie_file: Path | None = None,
    use_cookies: bool = True,
    yt_clients: list[str] | None = None,
) -> dict:
    """Create base yt-dlp options with bundled FFmpeg, Deno JS runtime, and optional cookies."""
    opts: dict = {
        "quiet": True,
        "no_warnings": True,
        "noprogress": True,
        "socket_timeout": 25,
        "retries": 3,
        "fragment_retries": 3,
        "geo_bypass": True,
    }

    # Allow playlist extraction for Story links (IG/FB stories can have multiple slides)
    if not is_story_url(url):
        opts["noplaylist"] = True

    ffmpeg_exe = get_ffmpeg_path()
    if ffmpeg_exe:
        opts["ffmpeg_location"] = ffmpeg_exe

    js_runtimes = get_js_runtimes()
    if js_runtimes:
        opts["js_runtimes"] = js_runtimes
        if not has_yt_dlp_ejs():
            opts["remote_components"] = ["ejs:github"]

    proxy_url = get_proxy_url()
    if proxy_url:
        opts["proxy"] = proxy_url

    if yt_clients and _is_youtube_url(url):
        opts["extractor_args"] = {"youtube": {"player_client": yt_clients}}

    # Optional cookies for Stories or private/age-restricted media
    if use_cookies:
        if cookie_file and cookie_file.exists():
            opts["cookiefile"] = str(cookie_file)
        elif cookies_browser:
            browser_key = cookies_browser.strip().lower()
            if browser_key in ALLOWED_COOKIE_BROWSERS:
                opts["cookiesfrombrowser"] = (browser_key,)

    return opts


def _is_cookie_read_error(exc: Exception) -> bool:
    """Return True if yt-dlp failed to read/decrypt the user's browser cookie store."""
    low = str(exc).lower()
    return any(
        k in low
        for k in (
            "could not copy",
            "permission denied",
            "dpapi",
            "failed to decrypt",
            "app-bound",
            "could not find chrome",
            "could not find edge",
            "could not find firefox",
            "cookie database",
            "keyring",
        )
    )


def _build_attempt_strategies(
    url: str,
    cookies_browser: str | None,
    cookie_file: Path | None,
) -> list[tuple[bool, list[str] | None]]:
    """Return ordered (use_cookies, yt_clients) fallback strategies.

    Uses yt-dlp's PO-token-free clients (`visionos`, `ios_producer`, `tv_samsung`)
    so YouTube works reliably even when `web` hits bot checks or lacks a PO Token.
    """
    has_cookie = bool(
        (cookie_file and cookie_file.exists())
        or (cookies_browser and cookies_browser.strip().lower() in ALLOWED_COOKIE_BROWSERS)
    )

    if _is_youtube_url(url):
        if has_cookie:
            # When the user explicitly provides their own cookies, try standard authenticated
            # clients (default, web_safari HLS, tv_samsung, mweb) before cookieless fallback.
            return [
                (True, None),             # Standard authenticated yt-dlp default
                (True, ["web_safari"]),   # Authenticated HLS streams
                (True, ["tv_samsung"]),   # Authenticated TV client
                (True, ["mweb"]),         # Authenticated mobile web
                (False, ["visionos"]),    # Fast cookieless fallback
            ]
        # Cookieless: try fast JS-free clients first, then default + JS runtime
        return [
            (False, ["visionos"]),        # Zero-JS, up to 4K
            (False, ["ios_producer"]),    # Zero-JS, up to 1080p
            (False, None),                # Default + Deno/Node
        ]

    if has_cookie:
        # User explicitly supplied cookies for IG/FB/TikTok/Story — use them directly
        # so any browser-cookie decryption error is surfaced honestly instead of masked!
        return [(True, None)]

    return [(False, None)]


def _friendly_error(exc: Exception, url: str) -> str:
    """Translate common yt-dlp errors into helpful Indonesian guidance + concise raw detail."""
    raw = str(exc).strip()
    # Strip verbose yt-dlp hint boilerplate while keeping the real cause
    short_raw = raw.split("Use --cookies-from-browser")[0].strip()
    if len(short_raw) > 220:
        short_raw = short_raw[:220] + "..."
    low = raw.lower()

    runtimes = list(get_js_runtimes().keys())
    diag = f"[Server: ffmpeg={'OK' if has_ffmpeg() else 'TIDAK ADA'}, js={','.join(runtimes) if runtimes else 'TIDAK ADA'}]"

    if _is_cookie_read_error(exc):
        return (
            "Gagal membaca cookie langsung dari browser Windows (Chrome/Edge terbaru mengunci cookie dengan enkripsi App-Bound/DPAPI). "
            "Solusi paling ampuh: ekspor cookie memakai ekstensi 'Get cookies.txt LOCALLY' (atau 'Cookie-Editor' JSON) "
            "lalu unggah lewat tombol 'Pilih File Cookie' di atas — atau pakai browser Firefox. "
            f"(Detail: {short_raw}) {diag}"
        )
    if any(
        k in low
        for k in (
            "login required",
            "sign in to confirm",
            "not logged in",
            "authentication",
            "only available to logged-in",
            "registered users",
            "age-restricted",
            "confirm your age",
        )
    ):
        if is_story_url(url) or "instagram" in low or "facebook" in low:
            return (
                "Konten Instagram/Facebook ini memerlukan sesi login yang aktif. "
                "Unggah file cookies.txt (diekspor saat Anda sudah login di instagram.com / facebook.com menggunakan ekstensi 'Get cookies.txt LOCALLY' atau 'Cookie-Editor'). "
                f"(Detail: {short_raw}) {diag}"
            )
        return (
            "Platform meminta verifikasi login / batasan usia / cek bot untuk video ini. "
            "Unggah file cookies.txt dari browser tempat Anda login (pastikan domain .youtube.com ikut terekspor). "
            f"(Detail: {short_raw}) {diag}"
        )
    if "requested format is not available" in low and not runtimes:
        return (
            "Server tidak menemukan JS Runtime (Deno/Node) sehingga YouTube tidak dapat membuka format video saat memakai cookie. "
            "Jalankan `uv sync` (atau `pip install -r requirements.txt`) agar `deno` & `yt-dlp-ejs` terpasang di server. "
            f"(Detail: {short_raw}) {diag}"
        )
    return f"Gagal memproses media: {short_raw} {diag}"


def normalize_cookies_to_netscape(raw_text: str) -> str:
    """Accept either Netscape cookies.txt or JSON cookies (e.g. Cookie-Editor) and return Netscape format."""
    stripped = raw_text.lstrip("\ufeff").strip()
    if not stripped:
        return ""

    # Support JSON array exported by Cookie-Editor / EditThisCookie
    if stripped.startswith("[") or stripped.startswith("{"):
        try:
            parsed = json.loads(stripped)
            if isinstance(parsed, dict) and "cookies" in parsed:
                parsed = parsed["cookies"]
            if isinstance(parsed, list):
                lines = ["# Netscape HTTP Cookie File", "# Converted automatically by MyTool"]
                for item in parsed:
                    if not isinstance(item, dict):
                        continue
                    domain = str(item.get("domain") or "").strip()
                    name = str(item.get("name") or "").strip()
                    value = str(item.get("value") or "")
                    if not domain or not name:
                        continue
                    include_sub = "TRUE" if domain.startswith(".") else "FALSE"
                    path = str(item.get("path") or "/")
                    secure = "TRUE" if item.get("secure") else "FALSE"
                    exp_raw = item.get("expirationDate", item.get("expiry", 0))
                    try:
                        expiry = int(float(exp_raw or 0))
                    except (TypeError, ValueError):
                        expiry = 0
                    lines.append(f"{domain}\t{include_sub}\t{path}\t{secure}\t{expiry}\t{name}\t{value}")
                if len(lines) > 2:
                    return "\n".join(lines) + "\n"
        except json.JSONDecodeError:
            pass

    # Ensure standard Netscape header exists if user pasted raw TSV cookie lines
    if not stripped.startswith("# Netscape") and not stripped.startswith("# HTTP Cookie"):
        return "# Netscape HTTP Cookie File\n" + stripped + "\n"
    return stripped + "\n"


def _write_temp_cookie_file(cookies_txt: str | None) -> tuple[Path | None, Path | None]:
    """Write uploaded cookies.txt (or JSON cookies) into a temporary directory if provided."""
    if not cookies_txt or not cookies_txt.strip():
        return None, None
    normalized = normalize_cookies_to_netscape(cookies_txt)
    if not normalized:
        return None, None
    tmp_dir = Path(tempfile.mkdtemp(prefix="mytool_cookie_"))
    cookie_path = tmp_dir / "cookies.txt"
    cookie_path.write_text(normalized, encoding="utf-8")
    return tmp_dir, cookie_path


def inspect_media(
    url: str,
    cookies_browser: str | None = None,
    cookies_txt: str | None = None,
) -> dict:
    """Fetch metadata for YouTube, Shorts, IG, TikTok, FB, X, Stories, etc."""
    valid_url = validate_url(url)
    effective_cookies_txt = cookies_txt if (cookies_txt and cookies_txt.strip()) else (
        None if cookies_browser else get_server_cookies_txt()
    )
    cookie_dir, cookie_file = _write_temp_cookie_file(effective_cookies_txt)
    strategies = _build_attempt_strategies(valid_url, cookies_browser, cookie_file)

    info = None
    first_exc: Exception | None = None
    cookie_attempt_exc: Exception | None = None
    cookie_read_exc: Exception | None = None
    try:
        for use_cookies, yt_clients in strategies:
            opts = _build_base_ydl_opts(
                valid_url,
                cookies_browser=cookies_browser,
                cookie_file=cookie_file,
                use_cookies=use_cookies,
                yt_clients=yt_clients,
            )
            opts["skip_download"] = True
            opts["format"] = "bv*+ba/b"
            try:
                with yt_dlp.YoutubeDL(opts) as ydl:
                    info = ydl.extract_info(valid_url, download=False)
                if info:
                    break
            except Exception as exc:
                if _is_cookie_read_error(exc):
                    cookie_read_exc = exc
                elif use_cookies and cookie_attempt_exc is None:
                    cookie_attempt_exc = exc
                elif first_exc is None:
                    first_exc = exc
                continue
        if not info:
            chosen_exc = cookie_read_exc or cookie_attempt_exc or first_exc
            if chosen_exc is not None:
                raise ValueError(_friendly_error(chosen_exc, valid_url)) from chosen_exc
    finally:
        if cookie_dir:
            shutil.rmtree(cookie_dir, ignore_errors=True)

    if not info:
        raise ValueError("Tidak ada informasi media yang ditemukan dari URL tersebut.")

    # Collect entries if link is a Story collection or multi-video carousel
    items: list[dict] = []
    if "entries" in info and info["entries"]:
        valid_entries = [e for e in info["entries"] if isinstance(e, dict)]
        for idx, entry in enumerate(valid_entries[:25], start=1):
            items.append(
                {
                    "index": idx,
                    "title": entry.get("title") or f"Item #{idx}",
                    "duration_string": _format_duration(entry.get("duration")),
                    "thumbnail": entry.get("thumbnail"),
                    "url": entry.get("webpage_url") or entry.get("url") or valid_url,
                }
            )
        primary = valid_entries[0] if valid_entries else info
    else:
        primary = info

    ffmpeg_ready = has_ffmpeg()
    deno_ready = has_deno()

    modes = [
        {
            "id": "video_best",
            "label": "Video Kualitas Terbaik (MP4)",
            "hint": "Resolusi tertinggi + audio jernih" if ffmpeg_ready else "MP4 terbaik langsung",
        },
        {
            "id": "video_1080",
            "label": "Video Full HD 1080p (MP4)",
            "hint": "Tajam untuk presentasi & materi kuliah",
        },
        {
            "id": "video_720",
            "label": "Video HD 720p (MP4 Hemat)",
            "hint": "Seimbang antara kualitas & ukuran file",
        },
        {
            "id": "video_480",
            "label": "Video 480p (Ukuran Kecil)",
            "hint": "Cepat diunduh & hemat penyimpanan",
        },
        {
            "id": "audio_best",
            "label": "Audio Saja (MP3 192kbps)" if ffmpeg_ready else "Audio Saja (M4A/WebM)",
            "hint": "Cocok untuk podcast, rekaman kuliah & musik",
        },
    ]

    return {
        "title": primary.get("title") or info.get("title") or "Untitled Media",
        "uploader": primary.get("uploader") or primary.get("channel") or info.get("uploader") or "Unknown",
        "duration": primary.get("duration"),
        "duration_string": _format_duration(primary.get("duration")),
        "thumbnail": primary.get("thumbnail") or info.get("thumbnail"),
        "platform": detect_platform(valid_url),
        "view_count": primary.get("view_count"),
        "webpage_url": primary.get("webpage_url") or valid_url,
        "has_ffmpeg": ffmpeg_ready,
        "has_deno": deno_ready,
        "items": items,
        "modes": modes,
    }


def download_media(
    url: str,
    mode: str = "video_best",
    cookies_browser: str | None = None,
    cookies_txt: str | None = None,
    item_index: int | None = None,
) -> tuple[Path, Path, str]:
    """Download video, short, reel, story, or audio into a temp folder.

    Returns (temp_dir, downloaded_file_path, safe_download_filename).
    Caller is responsible for cleaning up temp_dir.
    """
    valid_url = validate_url(url)
    ffmpeg_ready = has_ffmpeg()
    temp_dir = Path(tempfile.mkdtemp(prefix="mytool_media_"))
    cookie_file: Path | None = None

    effective_cookies_txt = cookies_txt if (cookies_txt and cookies_txt.strip()) else (
        None if cookies_browser else get_server_cookies_txt()
    )
    if effective_cookies_txt and effective_cookies_txt.strip():
        cookie_file = temp_dir / "_cookies.txt"
        cookie_file.write_text(normalize_cookies_to_netscape(effective_cookies_txt), encoding="utf-8")

    strategies = _build_attempt_strategies(valid_url, cookies_browser, cookie_file)

    def _configure_format(ydl_opts: dict) -> dict:
        ydl_opts["outtmpl"] = str(temp_dir / "media.%(ext)s")
        ydl_opts["restrictfilenames"] = True

        # If user picked a specific story/slide from a multi-item link
        if item_index and item_index >= 1:
            ydl_opts["playlist_items"] = str(item_index)
            ydl_opts.pop("noplaylist", None)
        elif is_story_url(valid_url):
            # Default to first story item so we return a clean single file
            ydl_opts["playlist_items"] = "1"

        if mode == "audio_best":
            ydl_opts["format"] = "bestaudio/best"
            if ffmpeg_ready:
                ydl_opts["postprocessors"] = [
                    {
                        "key": "FFmpegExtractAudio",
                        "preferredcodec": "mp3",
                        "preferredquality": "192",
                    }
                ]
        elif mode == "video_1080":
            if ffmpeg_ready:
                ydl_opts["format"] = (
                    "bestvideo[height<=1080][ext=mp4]+bestaudio[ext=m4a]/"
                    "bestvideo[height<=1080]+bestaudio/"
                    "best[height<=1080][ext=mp4]/best[height<=1080]/best"
                )
                ydl_opts["merge_output_format"] = "mp4"
            else:
                ydl_opts["format"] = "best[height<=1080][ext=mp4]/best[height<=1080]/best"
        elif mode == "video_720":
            if ffmpeg_ready:
                ydl_opts["format"] = (
                    "bestvideo[height<=720][ext=mp4]+bestaudio[ext=m4a]/"
                    "bestvideo[height<=720]+bestaudio/"
                    "best[height<=720][ext=mp4]/best[height<=720]/best"
                )
                ydl_opts["merge_output_format"] = "mp4"
            else:
                ydl_opts["format"] = "best[height<=720][ext=mp4]/best[height<=720]/best"
        elif mode == "video_480":
            if ffmpeg_ready:
                ydl_opts["format"] = (
                    "bestvideo[height<=480][ext=mp4]+bestaudio[ext=m4a]/"
                    "bestvideo[height<=480]+bestaudio/"
                    "best[height<=480][ext=mp4]/best[height<=480]/best"
                )
                ydl_opts["merge_output_format"] = "mp4"
            else:
                ydl_opts["format"] = "best[height<=480][ext=mp4]/best[height<=480]/best"
        else:  # video_best
            if ffmpeg_ready:
                ydl_opts["format"] = "bestvideo[ext=mp4]+bestaudio[ext=m4a]/bestvideo+bestaudio/best[ext=mp4]/best"
                ydl_opts["merge_output_format"] = "mp4"
            else:
                ydl_opts["format"] = "best[ext=mp4]/best"
        return ydl_opts

    title = "media"
    first_exc: Exception | None = None
    cookie_attempt_exc: Exception | None = None
    cookie_read_exc: Exception | None = None
    succeeded = False

    try:
        for use_cookies, yt_clients in strategies:
            ydl_opts = _configure_format(
                _build_base_ydl_opts(
                    valid_url,
                    cookies_browser=cookies_browser,
                    cookie_file=cookie_file,
                    use_cookies=use_cookies,
                    yt_clients=yt_clients,
                )
            )
            try:
                with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                    info = ydl.extract_info(valid_url, download=True)
                    if isinstance(info, dict) and "entries" in info and info["entries"]:
                        first = next((e for e in info["entries"] if isinstance(e, dict)), {})
                        title = first.get("title") or info.get("title") or "media"
                    elif isinstance(info, dict):
                        title = info.get("title") or "media"
                succeeded = True
                break
            except Exception as exc:
                if _is_cookie_read_error(exc):
                    cookie_read_exc = exc
                elif use_cookies and cookie_attempt_exc is None:
                    cookie_attempt_exc = exc
                elif first_exc is None:
                    first_exc = exc
                continue
        if not succeeded:
            chosen_exc = cookie_read_exc or cookie_attempt_exc or first_exc
            if chosen_exc is not None:
                shutil.rmtree(temp_dir, ignore_errors=True)
                raise ValueError(_friendly_error(chosen_exc, valid_url)) from chosen_exc
    finally:
        if cookie_file and cookie_file.exists():
            try:
                os.remove(cookie_file)
            except OSError:
                pass

    files = [
        p
        for p in temp_dir.iterdir()
        if p.is_file() and not p.name.endswith(".part") and not p.name.startswith("_cookies")
    ]
    if not files:
        shutil.rmtree(temp_dir, ignore_errors=True)
        raise ValueError("Unduhan selesai tetapi file hasil tidak ditemukan.")

    downloaded_file = max(files, key=lambda p: p.stat().st_size)
    ext = downloaded_file.suffix or ".mp4"
    safe_name = f"{sanitize_filename(title)}{ext}"
    return temp_dir, downloaded_file, safe_name
