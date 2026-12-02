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
) -> tuple[bytes, dict]:
    """Compress and/or convert an image to JPEG, WebP, or PNG."""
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

            out = io.BytesIO()
            if pil_fmt == "PNG":
                img.save(out, format="PNG", optimize=True, compress_level=9)
            elif pil_fmt == "JPEG":
                img.save(out, format="JPEG", quality=clamped_quality, optimize=True, progressive=True)
            else:
                img.save(out, format="WEBP", quality=clamped_quality, method=6)

            result_bytes = out.getvalue()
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
    }
    return result_bytes, stats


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
