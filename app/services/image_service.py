"""Image compression, conversion, and QR code generation utilities."""

from __future__ import annotations

import io
import re

import qrcode
from PIL import Image, ImageOps


HEX_COLOR_RE = re.compile(r"^#[0-9A-Fa-f]{6}$")


def compress_image(
    img_bytes: bytes,
    output_format: str = "webp",
    quality: int = 75,
    max_width: int | None = None,
    target_kb: int | None = None,
) -> tuple[bytes, dict]:
    """Compress and/or convert an image to JPEG, WebP, or PNG (supports auto target_kb fitting)."""
    original_size = len(img_bytes)
    fmt_map = {
        "webp": ("WEBP", "image/webp", ".webp"),
        "jpeg": ("JPEG", "image/jpeg", ".jpg"),
        "jpg": ("JPEG", "image/jpeg", ".jpg"),
        "png": ("PNG", "image/png", ".png"),
    }
    fmt_key = output_format.lower().strip()
    if fmt_key not in fmt_map:
        raise ValueError("Format output harus salah satu dari: webp, jpeg, png.")

    pil_fmt, mime_type, ext = fmt_map[fmt_key]
    clamped_quality = max(10, min(95, int(quality)))
    target_bytes = int(target_kb) * 1024 if target_kb and int(target_kb) >= 20 else None
    target_met = True

    def _encode(im: Image.Image, q: int) -> bytes:
        buf = io.BytesIO()
        if pil_fmt == "PNG":
            im.save(buf, format="PNG", optimize=True, compress_level=9)
        elif pil_fmt == "JPEG":
            im.save(buf, format="JPEG", quality=q, optimize=True, progressive=True)
        else:
            im.save(buf, format="WEBP", quality=q, method=6)
        return buf.getvalue()

    try:
        with Image.open(io.BytesIO(img_bytes)) as raw:
            img = ImageOps.exif_transpose(raw)
            orig_w, orig_h = img.size

            if max_width and max_width > 0 and img.width > max_width:
                ratio = max_width / img.width
                new_h = max(1, int(img.height * ratio))
                img = img.resize((max_width, new_h), Image.Resampling.LANCZOS)

            if pil_fmt == "JPEG":
                if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
                    bg = Image.new("RGB", img.size, (255, 255, 255))
                    rgba = img.convert("RGBA")
                    bg.paste(rgba, mask=rgba.split()[3])
                    img = bg
                elif img.mode != "RGB":
                    img = img.convert("RGB")
            elif pil_fmt == "WEBP" and img.mode not in ("RGB", "RGBA"):
                img = img.convert("RGBA" if "A" in img.mode else "RGB")

            if target_bytes is not None:
                # Try highest quality via binary search; gently downscale dimensions if still larger than target
                working = img
                result_bytes = _encode(working, 88)
                target_met = len(result_bytes) <= target_bytes
                scale_attempts = 0
                while not target_met and scale_attempts < 4:
                    if pil_fmt in ("JPEG", "WEBP"):
                        lo, hi = 18, 88
                        best_under = None
                        for _ in range(6):
                            mid = (lo + hi) // 2
                            cand = _encode(working, mid)
                            if len(cand) <= target_bytes:
                                best_under = cand
                                lo = mid + 1
                            else:
                                hi = mid - 1
                        if best_under is not None:
                            result_bytes = best_under
                            target_met = True
                            break
                        result_bytes = _encode(working, 18)
                    # Downscale 25% and retry
                    scale_attempts += 1
                    nw = max(240, int(working.width * 0.75))
                    nh = max(240, int(working.height * 0.75))
                    if nw == working.width:
                        break
                    working = working.resize((nw, nh), Image.Resampling.LANCZOS)
                    result_bytes = _encode(working, 72 if pil_fmt != "PNG" else 90)
                    if len(result_bytes) <= target_bytes:
                        target_met = True
                        break
                new_w, new_h = working.size
            else:
                result_bytes = _encode(img, clamped_quality)
                new_w, new_h = img.size
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError(f"Gambar tidak dapat diproses: {exc}") from exc

    new_size = len(result_bytes)
    saved_bytes = original_size - new_size
    saved_percent = round((saved_bytes / original_size) * 100, 1) if original_size > 0 else 0.0

    stats = {
        "original_size": original_size,
        "compressed_size": new_size,
        "saved_percent": saved_percent,
        "original_dimensions": f"{orig_w}x{orig_h}",
        "new_dimensions": f"{new_w}x{new_h}",
        "mime_type": mime_type,
        "extension": ext,
        "target_kb": target_kb if target_bytes else None,
        "target_met": target_met,
    }
    return result_bytes, stats


CONVERT_FORMATS: dict[str, tuple[str, str, str, str]] = {
    # key: (PIL format, MIME type, extension, human label)
    "png": ("PNG", "image/png", ".png", "PNG"),
    "jpg": ("JPEG", "image/jpeg", ".jpg", "JPG / JPEG"),
    "webp": ("WEBP", "image/webp", ".webp", "WebP"),
    "bmp": ("BMP", "image/bmp", ".bmp", "BMP"),
    "gif": ("GIF", "image/gif", ".gif", "GIF"),
    "tiff": ("TIFF", "image/tiff", ".tiff", "TIFF"),
    "ico": ("ICO", "image/x-icon", ".ico", "ICO (Ikon)"),
    "pdf": ("PDF", "application/pdf", ".pdf", "PDF"),
    "avif": ("AVIF", "image/avif", ".avif", "AVIF"),
}
_FORMAT_ALIASES = {"jpeg": "jpg", "jpe": "jpg", "tif": "tiff", "icon": "ico"}


def supported_convert_formats() -> list[dict]:
    """List output formats this server can actually write (AVIF depends on Pillow build)."""
    from PIL import features

    result = []
    for key, (_pil, mime, ext, label) in CONVERT_FORMATS.items():
        if key == "avif" and not features.check("avif"):
            continue
        if key == "webp" and not features.check("webp"):
            continue
        result.append({"key": key, "label": label, "mime": mime, "ext": ext})
    return result


def _has_alpha(img: Image.Image) -> bool:
    return img.mode in ("RGBA", "LA", "PA") or (img.mode == "P" and "transparency" in img.info)


def _flatten_on_background(img: Image.Image, bg_hex: str) -> Image.Image:
    color = tuple(int(bg_hex[i : i + 2], 16) for i in (1, 3, 5))
    if _has_alpha(img):
        rgba = img.convert("RGBA")
        canvas = Image.new("RGB", rgba.size, color)
        canvas.paste(rgba, mask=rgba.split()[3])
        return canvas
    return img.convert("RGB")


def convert_image_format(
    img_bytes: bytes,
    target_format: str,
    quality: int = 90,
    max_width: int | None = None,
    background: str = "#FFFFFF",
) -> tuple[bytes, dict]:
    """Convert one image to another file format (PNG/JPG/WebP/BMP/GIF/TIFF/ICO/PDF/AVIF)."""
    key = target_format.lower().strip().lstrip(".")
    key = _FORMAT_ALIASES.get(key, key)
    available = {item["key"]: item for item in supported_convert_formats()}
    if key not in available:
        raise ValueError(f"Format output tidak didukung: {target_format}")

    pil_fmt, mime_type, ext, _label = CONVERT_FORMATS[key]
    clamped_quality = max(10, min(100, int(quality)))
    bg = background if HEX_COLOR_RE.match(background or "") else "#FFFFFF"

    try:
        with Image.open(io.BytesIO(img_bytes)) as raw:
            src_format = (raw.format or "").upper()
            n_frames = getattr(raw, "n_frames", 1)
            animated = n_frames > 1 and key in ("gif", "webp") and src_format in ("GIF", "WEBP", "PNG")

            if animated:
                frames = []
                durations = []
                for idx in range(min(n_frames, 300)):
                    raw.seek(idx)
                    frame = ImageOps.exif_transpose(raw.convert("RGBA"))
                    if max_width and max_width > 0 and frame.width > max_width:
                        new_h = max(1, int(frame.height * max_width / frame.width))
                        frame = frame.resize((max_width, new_h), Image.Resampling.LANCZOS)
                    frames.append(frame)
                    durations.append(raw.info.get("duration", 80))
                out = io.BytesIO()
                if key == "gif":
                    frames[0].save(
                        out, format="GIF", save_all=True, append_images=frames[1:],
                        duration=durations, loop=0, disposal=2,
                    )
                else:
                    frames[0].save(
                        out, format="WEBP", save_all=True, append_images=frames[1:],
                        duration=durations, loop=0, quality=clamped_quality,
                    )
                orig_w, orig_h = raw.size
                new_w, new_h = frames[0].size
                result_bytes = out.getvalue()
            else:
                raw.seek(0)
                img = ImageOps.exif_transpose(raw)
                orig_w, orig_h = img.size

                if max_width and max_width > 0 and img.width > max_width:
                    new_h = max(1, int(img.height * max_width / img.width))
                    img = img.resize((max_width, new_h), Image.Resampling.LANCZOS)

                out = io.BytesIO()
                if key in ("jpg", "bmp", "pdf"):
                    img = _flatten_on_background(img, bg)
                elif key == "ico":
                    img = img.convert("RGBA")
                    side = min(256, max(img.width, img.height))
                    img.thumbnail((side, side), Image.Resampling.LANCZOS)
                    square = Image.new("RGBA", (side, side), (0, 0, 0, 0))
                    square.paste(img, ((side - img.width) // 2, (side - img.height) // 2))
                    img = square
                elif img.mode not in ("RGB", "RGBA", "L", "LA"):
                    img = img.convert("RGBA" if _has_alpha(img) else "RGB")

                if key == "png":
                    img.save(out, format="PNG", optimize=True)
                elif key == "jpg":
                    img.save(out, format="JPEG", quality=clamped_quality, optimize=True, progressive=True)
                elif key == "webp":
                    img.save(out, format="WEBP", quality=clamped_quality, method=6)
                elif key == "avif":
                    img.save(out, format="AVIF", quality=clamped_quality)
                elif key == "bmp":
                    img.save(out, format="BMP")
                elif key == "gif":
                    img.save(out, format="GIF")
                elif key == "tiff":
                    img.save(out, format="TIFF", compression="tiff_deflate")
                elif key == "ico":
                    sizes = [(s, s) for s in (16, 32, 48, 64, 128, 256) if s <= img.width]
                    img.save(out, format="ICO", sizes=sizes or [(img.width, img.height)])
                else:  # pdf
                    img.save(out, format="PDF", resolution=100.0)

                new_w, new_h = img.size
                result_bytes = out.getvalue()
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError(f"Gambar tidak dapat diproses: {exc}") from exc

    return result_bytes, {
        "original_size": len(img_bytes),
        "converted_size": len(result_bytes),
        "original_dimensions": f"{orig_w}x{orig_h}",
        "new_dimensions": f"{new_w}x{new_h}",
        "source_format": src_format or "?",
        "mime_type": mime_type,
        "extension": ext,
    }


def generate_qr_code(
    text: str,
    box_size: int = 10,
    fill_color: str = "#111827",
    back_color: str = "#FFFFFF",
) -> bytes:
    """Generate a high-contrast PNG QR code for links, forms, or text."""
    content = text.strip()
    if not content:
        raise ValueError("Isi teks atau URL tidak boleh kosong.")
    if len(content) > 2000:
        raise ValueError("Teks QR terlalu panjang (maksimal 2000 karakter).")

    fg = fill_color if HEX_COLOR_RE.match(fill_color) else "#111827"
    bg = back_color if HEX_COLOR_RE.match(back_color) else "#FFFFFF"
    clamped_box = max(4, min(20, int(box_size)))

    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=clamped_box,
        border=3,
    )
    qr.add_data(content)
    qr.make(fit=True)
    img = qr.make_image(fill_color=fg, back_color=bg)

    out = io.BytesIO()
    img.save(out, format="PNG")
    return out.getvalue()
