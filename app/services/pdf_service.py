"""PDF processing utilities: merge, compress, split, and images-to-PDF."""

from __future__ import annotations

import io
import zipfile
from typing import Iterable

from PIL import Image, ImageOps
from pypdf import PdfReader, PdfWriter


COMPRESSION_PRESETS = {
    "light": {"quality": 82, "max_dim": 2000, "strip_metadata": False},
    "medium": {"quality": 60, "max_dim": 1400, "strip_metadata": True},
    "extreme": {"quality": 35, "max_dim": 950, "strip_metadata": True},
}


def merge_pdfs(files: list[tuple[str, bytes]]) -> bytes:
    """Merge multiple PDF files into a single PDF in the given order."""
    if len(files) < 2:
        raise ValueError("Minimal unggah 2 file PDF untuk digabungkan.")

    writer = PdfWriter()
    for filename, data in files:
        try:
            reader = PdfReader(io.BytesIO(data))
            if reader.is_encrypted:
                raise ValueError(f"File '{filename}' terkunci password dan tidak bisa diproses.")
            for page in reader.pages:
                writer.add_page(page)
        except ValueError:
            raise
        except Exception as exc:
            raise ValueError(f"File '{filename}' bukan PDF yang valid: {exc}") from exc

    output = io.BytesIO()
    writer.write(output)
    return output.getvalue()


def compress_pdf(pdf_bytes: bytes, level: str = "medium") -> tuple[bytes, dict]:
    """Compress a PDF by recompressing embedded images and optimizing streams."""
    preset = COMPRESSION_PRESETS.get(level, COMPRESSION_PRESETS["medium"])
    original_size = len(pdf_bytes)

    try:
        reader = PdfReader(io.BytesIO(pdf_bytes))
        if reader.is_encrypted:
            raise ValueError("File PDF terkunci password dan tidak bisa dikompresi.")
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError(f"File bukan PDF yang valid: {exc}") from exc

    writer = PdfWriter()
    writer.append(reader)

    max_dim = preset["max_dim"]
    quality = preset["quality"]

    for page in writer.pages:
        # Recompress embedded raster images safely
        try:
            for img_file in page.images:
                try:
                    pil_img = img_file.image
                    if pil_img is None:
                        continue
                    # Skip images with transparency/alpha to avoid visual artifacts
                    if pil_img.mode in ("RGBA", "LA") or (
                        pil_img.mode == "P" and "transparency" in pil_img.info
                    ):
                        continue

                    if pil_img.mode not in ("RGB", "L"):
                        pil_img = pil_img.convert("RGB")

                    if max(pil_img.width, pil_img.height) > max_dim:
                        pil_img.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)

                    img_file.replace(pil_img, quality=quality)
                except Exception:
                    # Keep original image if this embedded object cannot be replaced cleanly
                    continue
        except Exception:
            pass

        try:
            page.compress_content_streams(level=9)
        except Exception:
            pass

    if preset["strip_metadata"]:
        writer.add_metadata({})

    try:
        writer.compress_identical_objects(remove_identicals=True, remove_orphans=True)
    except Exception:
        pass

    output = io.BytesIO()
    writer.write(output)
    compressed_bytes = output.getvalue()

    # Never return a larger file than the original
    if len(compressed_bytes) > original_size:
        compressed_bytes = pdf_bytes

    compressed_size = len(compressed_bytes)
    saved_bytes = max(0, original_size - compressed_size)
    saved_percent = round((saved_bytes / original_size) * 100, 1) if original_size > 0 else 0.0

    stats = {
        "original_size": original_size,
        "compressed_size": compressed_size,
        "saved_bytes": saved_bytes,
        "saved_percent": saved_percent,
        "page_count": len(reader.pages),
        "level": level if level in COMPRESSION_PRESETS else "medium",
    }
    return compressed_bytes, stats


def parse_page_ranges(range_expr: str, total_pages: int) -> list[int]:
    """Parse 1-indexed page ranges like '1-3, 5, 8-10' into 0-indexed page indices."""
    cleaned = range_expr.strip()
    if not cleaned:
        raise ValueError("Masukkan rentang halaman, contoh: 1-3, 5, 7-9")

    indices: list[int] = []
    for part in cleaned.split(","):
        token = part.strip()
        if not token:
            continue
        if "-" in token:
            pieces = token.split("-", 1)
            if len(pieces) != 2 or not pieces[0].strip().isdigit() or not pieces[1].strip().isdigit():
                raise ValueError(f"Format rentang halaman tidak valid: '{token}'")
            start, end = int(pieces[0].strip()), int(pieces[1].strip())
            if start < 1 or end < 1 or start > total_pages or end > total_pages:
                raise ValueError(f"Halaman '{token}' di luar batas (total {total_pages} halaman).")
            if start > end:
                raise ValueError(f"Rentang halaman terbalik: '{token}'")
            indices.extend(range(start - 1, end))
        else:
            if not token.isdigit():
                raise ValueError(f"Nomor halaman tidak valid: '{token}'")
            page_num = int(token)
            if page_num < 1 or page_num > total_pages:
                raise ValueError(f"Halaman {page_num} di luar batas (total {total_pages} halaman).")
            indices.append(page_num - 1)

    if not indices:
        raise ValueError("Tidak ada halaman valid yang dipilih.")
    return indices


def split_pdf(pdf_bytes: bytes, page_ranges: str) -> tuple[bytes, int]:
    """Extract specified page ranges from a PDF into a new PDF."""
    try:
        reader = PdfReader(io.BytesIO(pdf_bytes))
        if reader.is_encrypted:
            raise ValueError("File PDF terkunci password.")
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError(f"File bukan PDF yang valid: {exc}") from exc

    indices = parse_page_ranges(page_ranges, len(reader.pages))
    writer = PdfWriter()
    for idx in indices:
        writer.add_page(reader.pages[idx])

    output = io.BytesIO()
    writer.write(output)
    return output.getvalue(), len(indices)


def images_to_pdf(files: Iterable[tuple[str, bytes]], page_size: str = "fit") -> bytes:
    """Convert one or more images (JPG/PNG/WebP/BMP) into a single PDF."""
    file_list = list(files)
    if not file_list:
        raise ValueError("Minimal unggah 1 gambar untuk dikonversi ke PDF.")

    pages: list[Image.Image] = []
    # A4 at 150 DPI = 1240 x 1754 px
    a4_w, a4_h = 1240, 1754
    margin = 60

    for filename, data in file_list:
        try:
            with Image.open(io.BytesIO(data)) as raw_img:
                img = ImageOps.exif_transpose(raw_img)
                if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
                    bg = Image.new("RGB", img.size, (255, 255, 255))
                    rgba = img.convert("RGBA")
                    bg.paste(rgba, mask=rgba.split()[3])
                    img = bg
                elif img.mode != "RGB":
                    img = img.convert("RGB")
                else:
                    img = img.copy()

                if page_size == "a4":
                    canvas = Image.new("RGB", (a4_w, a4_h), (255, 255, 255))
                    usable_w, usable_h = a4_w - 2 * margin, a4_h - 2 * margin
                    img.thumbnail((usable_w, usable_h), Image.Resampling.LANCZOS)
                    offset_x = (a4_w - img.width) // 2
                    offset_y = (a4_h - img.height) // 2
                    canvas.paste(img, (offset_x, offset_y))
                    pages.append(canvas)
                else:
                    pages.append(img)
        except Exception as exc:
            raise ValueError(f"Gambar '{filename}' tidak dapat dibaca: {exc}") from exc

    output = io.BytesIO()
    first, rest = pages[0], pages[1:]
    first.save(output, format="PDF", resolution=150.0, save_all=True, append_images=rest)
    return output.getvalue()


def extract_pdf_text(pdf_bytes: bytes) -> dict:
    """Extract clean text page-by-page from a PDF."""
    try:
        reader = PdfReader(io.BytesIO(pdf_bytes))
        if reader.is_encrypted:
            raise ValueError("File PDF terkunci password.")
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError(f"File bukan PDF yang valid: {exc}") from exc

    pages_text: list[dict] = []
    full_parts: list[str] = []
    for idx, page in enumerate(reader.pages, start=1):
        txt = (page.extract_text() or "").strip()
        pages_text.append({"page": idx, "text": txt})
        if txt:
            full_parts.append(f"--- Halaman {idx} ---\n{txt}")

    full_text = "\n\n".join(full_parts)
    words = len(full_text.split()) if full_text.strip() else 0
    return {
        "page_count": len(reader.pages),
        "word_count": words,
        "full_text": full_text,
        "pages": pages_text,
    }


def extract_pdf_images_zip(pdf_bytes: bytes) -> tuple[bytes, int]:
    """Extract all embedded images from a PDF and bundle them into a ZIP archive."""
    try:
        reader = PdfReader(io.BytesIO(pdf_bytes))
        if reader.is_encrypted:
            raise ValueError("File PDF terkunci password.")
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError(f"File bukan PDF yang valid: {exc}") from exc

    buf = io.BytesIO()
    count = 0
    with zipfile.ZipFile(buf, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
        for p_idx, page in enumerate(reader.pages, start=1):
            try:
                for i_idx, img_obj in enumerate(page.images, start=1):
                    try:
                        raw_data = img_obj.data
                        name = img_obj.name or f"page{p_idx}_img{i_idx}.png"
                        zf.writestr(f"p{p_idx:02d}_{i_idx:02d}_{name}", raw_data)
                        count += 1
                    except Exception:
                        continue
            except Exception:
                continue

    if count == 0:
        raise ValueError("Tidak ditemukan gambar tertanam di dalam file PDF ini.")
    return buf.getvalue(), count
