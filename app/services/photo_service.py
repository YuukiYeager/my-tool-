"""Universal photo & image downloader for social media and web pages."""

from __future__ import annotations

import io
import ipaddress
import json
import re
import socket
import zipfile
from html.parser import HTMLParser
from urllib.parse import urljoin, urlparse

import requests
import yt_dlp
from PIL import Image

from app.services.media_service import (
    _build_base_ydl_opts,
    _write_temp_cookie_file,
    detect_platform,
    get_server_cookies_txt,
    sanitize_filename,
)

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/132.0.0.0 Safari/537.36"
)

IMAGE_EXTENSIONS = (".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".avif")
SKIP_IMG_KEYWORDS = (
    "favicon",
    "sprite",
    "logo-small",
    "1x1",
    "pixel",
    "blank.gif",
    "spacer",
    "tracking",
    "doubleclick",
    "analytics",
    "gravatar.com/avatar",
)


def _ensure_safe_public_url(url: str) -> str:
    """Validate HTTP(S) URL and block localhost / private network SSRF targets."""
    cleaned = url.strip()
    parsed = urlparse(cleaned)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValueError("URL tidak valid. Pastikan dimulai dengan https:// atau http://")

    hostname = (parsed.hostname or "").lower()
    if hostname in ("localhost", "127.0.0.1", "0.0.0.0", "::1") or hostname.endswith(".local"):
        raise ValueError("URL lokal/internal tidak diperbolehkan.")

    try:
        ip_obj = ipaddress.ip_address(hostname)
        if ip_obj.is_private or ip_obj.is_loopback or ip_obj.is_link_local or ip_obj.is_reserved:
            raise ValueError("Alamat IP privat/internal tidak diperbolehkan.")
    except ValueError as exc:
        if "privat" in str(exc) or "internal" in str(exc):
            raise
        # Hostname is a domain name — resolve safely
        try:
            infos = socket.getaddrinfo(hostname, None)
            for info in infos:
                addr = info[4][0]
                ip_obj = ipaddress.ip_address(addr)
                if ip_obj.is_private or ip_obj.is_loopback or ip_obj.is_link_local or ip_obj.is_reserved:
                    raise ValueError("Domain mengarah ke alamat internal yang tidak diizinkan.")
        except socket.gaierror:
            pass

    return cleaned


class _ImageHtmlParser(HTMLParser):
    """Extract meta og:image, twitter:image, JSON-LD images, and <img> tags."""

    def __init__(self, base_url: str) -> None:
        super().__init__()
        self.base_url = base_url
        self.title = ""
        self._in_title = False
        self._in_ld_json = False
        self._ld_chunks: list[str] = []
        self.meta_images: list[str] = []
        self.img_candidates: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attr_map = {k.lower(): (v or "") for k, v in attrs}
        t = tag.lower()

        if t == "title":
            self._in_title = True
        elif t == "script" and "ld+json" in attr_map.get("type", "").lower():
            self._in_ld_json = True
            self._ld_chunks = []
        elif t == "meta":
            prop = (attr_map.get("property") or attr_map.get("name") or "").lower()
            content = attr_map.get("content", "").strip()
            if content and prop in (
                "og:image",
                "og:image:secure_url",
                "og:image:url",
                "twitter:image",
                "twitter:image:src",
            ):
                self.meta_images.append(urljoin(self.base_url, content))
        elif t == "img":
            # Prefer highest-res candidate from srcset, data-src, or src
            srcset = attr_map.get("srcset") or attr_map.get("data-srcset") or ""
            best_from_srcset = _pick_largest_srcset(srcset, self.base_url)
            if best_from_srcset:
                self.img_candidates.append(best_from_srcset)
            for key in ("data-original", "data-full", "data-src", "src"):
                val = attr_map.get(key, "").strip()
                if val and not val.startswith("data:"):
                    self.img_candidates.append(urljoin(self.base_url, val))
                    break

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t == "title":
            self._in_title = False
        elif t == "script" and self._in_ld_json:
            self._in_ld_json = False
            raw = "".join(self._ld_chunks).strip()
            if raw:
                self._extract_ld_images(raw)

    def handle_data(self, data: str) -> None:
        if self._in_title:
            self.title += data
        elif self._in_ld_json:
            self._ld_chunks.append(data)

    def _extract_ld_images(self, raw_json: str) -> None:
        try:
            obj = json.loads(raw_json)
        except Exception:
            return

        def _walk(node) -> None:
            if isinstance(node, dict):
                for k, v in node.items():
                    if k.lower() in ("image", "contenturl", "thumbnailurl"):
                        if isinstance(v, str) and v.startswith(("http://", "https://")):
                            self.meta_images.append(v)
                        elif isinstance(v, list):
                            for item in v:
                                if isinstance(item, str) and item.startswith(("http://", "https://")):
                                    self.meta_images.append(item)
                                elif isinstance(item, dict) and isinstance(item.get("url"), str):
                                    self.meta_images.append(item["url"])
                        elif isinstance(v, dict) and isinstance(v.get("url"), str):
                            self.meta_images.append(v["url"])
                    else:
                        _walk(v)
            elif isinstance(node, list):
                for item in node:
                    _walk(item)

        _walk(obj)


def _pick_largest_srcset(srcset: str, base_url: str) -> str | None:
    if not srcset.strip():
        return None
    best_url = None
    best_score = -1.0
    for entry in srcset.split(","):
        parts = entry.strip().split()
        if not parts:
            continue
        url = urljoin(base_url, parts[0])
        score = 0.0
        if len(parts) > 1:
            desc = parts[1].lower()
            m = re.match(r"^(\d+(?:\.\d+)?)(w|x)$", desc)
            if m:
                val = float(m.group(1))
                score = val if m.group(2) == "w" else val * 500
        if score >= best_score:
            best_score = score
            best_url = url
    return best_url


def _extract_youtube_thumbnails(url: str) -> list[dict]:
    """Return high-resolution YouTube thumbnail URLs if URL is a YouTube video/short."""
    parsed = urlparse(url)
    host = (parsed.hostname or "").lower()
    vid = None
    if "youtu.be" in host:
        vid = parsed.path.strip("/").split("/")[0]
    elif "youtube.com" in host:
        if "/shorts/" in parsed.path:
            vid = parsed.path.split("/shorts/")[1].split("/")[0]
        else:
            m = re.search(r"[?&]v=([A-Za-z0-9_-]{11})", url)
            if m:
                vid = m.group(1)

    if not vid or len(vid) < 8:
        return []

    candidates = [
        (f"https://i.ytimg.com/vi/{vid}/maxresdefault.jpg", "YouTube Thumbnail (Full HD 1280x720)"),
        (f"https://i.ytimg.com/vi/{vid}/sddefault.jpg", "YouTube Thumbnail (SD 640x480)"),
        (f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg", "YouTube Thumbnail (HQ 480x360)"),
    ]
    found: list[dict] = []
    for thumb_url, label in candidates:
        try:
            r = requests.head(thumb_url, timeout=6, headers={"User-Agent": USER_AGENT})
            if r.status_code == 200:
                found.append({"url": thumb_url, "label": label, "source": "YouTube Thumbnail"})
        except Exception:
            continue
    return found


def _extract_social_images_via_ytdlp(
    url: str,
    cookies_browser: str | None = None,
    cookies_txt: str | None = None,
) -> tuple[str, list[dict]]:
    """Use yt-dlp metadata (thumbnails/images) for social posts (IG, TikTok, X, Reddit, FB)."""
    effective_cookies = cookies_txt if (cookies_txt and cookies_txt.strip()) else (
        None if cookies_browser else get_server_cookies_txt()
    )
    cookie_dir, cookie_file = _write_temp_cookie_file(effective_cookies)
    images: list[dict] = []
    title = ""
    try:
        opts = _build_base_ydl_opts(url, cookies_browser=cookies_browser, cookie_file=cookie_file)
        opts["skip_download"] = True
        opts["ignore_no_formats_error"] = True
        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(url, download=False)
        if not isinstance(info, dict):
            return "", []
        title = info.get("title") or ""
        entries = info.get("entries") if isinstance(info.get("entries"), list) else [info]
        for idx, entry in enumerate(entries[:25], start=1):
            if not isinstance(entry, dict):
                continue
            # Prefer highest-resolution thumbnail or direct image url
            entry_url = entry.get("url")
            if isinstance(entry_url, str) and any(ext in entry_url.lower() for ext in IMAGE_EXTENSIONS):
                images.append(
                    {
                        "url": entry_url,
                        "label": entry.get("title") or f"Foto #{idx}",
                        "source": detect_platform(url),
                    }
                )
            thumbs = entry.get("thumbnails") or []
            if isinstance(thumbs, list) and thumbs:
                sorted_thumbs = sorted(
                    [t for t in thumbs if isinstance(t, dict) and t.get("url")],
                    key=lambda t: (t.get("width") or 0) * (t.get("height") or 0),
                    reverse=True,
                )
                if sorted_thumbs:
                    best = sorted_thumbs[0]
                    w, h = best.get("width"), best.get("height")
                    dim = f" ({w}x{h})" if w and h else ""
                    images.append(
                        {
                            "url": best["url"],
                            "label": f"{entry.get('title') or f'Media #{idx}'}{dim}",
                            "source": detect_platform(url),
                        }
                    )
            elif entry.get("thumbnail"):
                images.append(
                    {
                        "url": entry["thumbnail"],
                        "label": entry.get("title") or f"Foto #{idx}",
                        "source": detect_platform(url),
                    }
                )
    except Exception:
        pass
    finally:
        if cookie_dir:
            import shutil

            shutil.rmtree(cookie_dir, ignore_errors=True)
    return title, images


def _is_likely_junk_image(img_url: str) -> bool:
    low = img_url.lower()
    if low.endswith(".svg") or ".svg?" in low or low.startswith("data:"):
        return True
    return any(k in low for k in SKIP_IMG_KEYWORDS)


def inspect_photos(
    url: str,
    cookies_browser: str | None = None,
    cookies_txt: str | None = None,
) -> dict:
    """Discover downloadable photos from a direct image URL, social media post, or web page."""
    valid_url = _ensure_safe_public_url(url)
    platform = detect_platform(valid_url)
    results: list[dict] = []
    seen_urls: set[str] = set()
    page_title = ""

    def _add(img_url: str, label: str, source: str) -> None:
        clean = img_url.strip()
        if not clean.startswith(("http://", "https://")):
            return
        if clean in seen_urls or _is_likely_junk_image(clean):
            return
        seen_urls.add(clean)
        results.append({"url": clean, "label": label[:80], "source": source})

    # 1. YouTube direct HD thumbnails
    if platform in ("YouTube", "YouTube Shorts", "YouTube Music"):
        for item in _extract_youtube_thumbnails(valid_url):
            _add(item["url"], item["label"], item["source"])

    # 2. Check if URL itself is a direct image or HTML webpage
    headers = {
        "User-Agent": USER_AGENT,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
        "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
    }

    try:
        resp = requests.get(valid_url, headers=headers, timeout=15, stream=True, allow_redirects=True)
        ctype = (resp.headers.get("Content-Type") or "").lower()

        if ctype.startswith("image/"):
            resp.close()
            name = urlparse(valid_url).path.rsplit("/", 1)[-1] or "image"
            _add(valid_url, name, "Gambar Langsung")
            return {
                "title": name,
                "platform": platform,
                "source_url": valid_url,
                "count": len(results),
                "images": results,
            }

        # Read up to 2MB of HTML
        raw_chunks = []
        total_read = 0
        for chunk in resp.iter_content(chunk_size=32768):
            raw_chunks.append(chunk)
            total_read += len(chunk)
            if total_read > 2 * 1024 * 1024:
                break
        resp.close()
        html_text = b"".join(raw_chunks).decode(resp.encoding or "utf-8", errors="ignore")

        parser = _ImageHtmlParser(resp.url or valid_url)
        parser.feed(html_text)
        page_title = re.sub(r"\s+", " ", parser.title).strip()

        # Priority 1: OpenGraph / Twitter Card / JSON-LD hero photos
        for idx, m_url in enumerate(parser.meta_images, start=1):
            _add(m_url, f"Foto Utama #{idx}", f"{platform} (HD)")

        # Priority 2: High-res Pinterest original upgrade (replace /236x/ or /736x/ with /originals/)
        if "pinterest" in platform.lower():
            for img_u in list(parser.meta_images) + parser.img_candidates:
                if "pinimg.com/" in img_u:
                    orig_u = re.sub(r"/(?:\d+x|736x|564x|474x|236x)/", "/originals/", img_u)
                    _add(orig_u, "Pinterest Original HD", "Pinterest Original")

        # Priority 3: Page <img> elements (cap at 30)
        for idx, c_url in enumerate(parser.img_candidates, start=1):
            if len(results) >= 30:
                break
            _add(c_url, f"Gambar #{idx}", platform)
    except Exception:
        pass

    # 3. For social media platforms (IG, TikTok, X, Reddit, FB), also enrich via yt-dlp metadata
    if platform in (
        "Instagram",
        "Instagram Reels",
        "Instagram Story",
        "TikTok",
        "Facebook",
        "Facebook Reels",
        "Facebook Story",
        "X / Twitter",
        "Reddit",
        "Pinterest",
        "Threads",
    ):
        yt_title, social_imgs = _extract_social_images_via_ytdlp(
            valid_url, cookies_browser=cookies_browser, cookies_txt=cookies_txt
        )
        if yt_title and not page_title:
            page_title = yt_title
        for item in social_imgs:
            _add(item["url"], item["label"], item["source"])

    if not results:
        raise ValueError(
            "Tidak ditemukan foto yang bisa diunduh dari URL tersebut. "
            "Jika ini postingan privat / Story IG atau FB, aktifkan file cookies.txt pada panel cookie."
        )

    return {
        "title": page_title or f"Foto dari {platform}",
        "platform": platform,
        "source_url": valid_url,
        "count": len(results),
        "images": results[:30],
    }


def fetch_single_photo(image_url: str, referer: str | None = None) -> tuple[bytes, str, str]:
    """Download a single image bytes safely and return (bytes, mime_type, filename)."""
    valid_url = _ensure_safe_public_url(image_url)
    headers = {"User-Agent": USER_AGENT, "Accept": "image/avif,image/webp,image/*,*/*;q=0.8"}
    if referer:
        headers["Referer"] = referer

    try:
        resp = requests.get(valid_url, headers=headers, timeout=20, allow_redirects=True)
        resp.raise_for_status()
        data = resp.content
    except Exception as exc:
        raise ValueError(f"Gagal mengunduh foto: {exc}") from exc

    if len(data) > 35 * 1024 * 1024:
        raise ValueError("Ukuran gambar melebihi batas 35 MB.")

    # Detect actual image format via Pillow so extension & MIME are always accurate
    ext = ".jpg"
    mime = "image/jpeg"
    try:
        with Image.open(io.BytesIO(data)) as img:
            fmt = (img.format or "JPEG").upper()
            fmt_info = {
                "JPEG": (".jpg", "image/jpeg"),
                "PNG": (".png", "image/png"),
                "WEBP": (".webp", "image/webp"),
                "GIF": (".gif", "image/gif"),
                "BMP": (".bmp", "image/bmp"),
            }
            ext, mime = fmt_info.get(fmt, (".jpg", "image/jpeg"))
    except Exception:
        ctype = (resp.headers.get("Content-Type") or "").lower()
        if "png" in ctype:
            ext, mime = ".png", "image/png"
        elif "webp" in ctype:
            ext, mime = ".webp", "image/webp"
        elif "gif" in ctype:
            ext, mime = ".gif", "image/gif"

    raw_stem = urlparse(valid_url).path.rsplit("/", 1)[-1].split(".")[0]
    safe_stem = sanitize_filename(raw_stem, fallback="photo-mytool")
    return data, mime, f"{safe_stem}{ext}"


def download_photos_zip(image_urls: list[str], referer: str | None = None) -> bytes:
    """Download multiple photos and bundle them into a single ZIP archive."""
    if not image_urls:
        raise ValueError("Tidak ada URL foto yang dipilih.")

    buf = io.BytesIO()
    added = 0
    with zipfile.ZipFile(buf, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
        for idx, u in enumerate(image_urls[:25], start=1):
            try:
                data, _, fname = fetch_single_photo(u, referer=referer)
                zf.writestr(f"{idx:02d}-{fname}", data)
                added += 1
            except Exception:
                continue

    if added == 0:
        raise ValueError("Gagal mengunduh foto dari URL yang diberikan.")
    return buf.getvalue()
