"""PDF processing utilities: merge, compress, split, and images-to-PDF."""

from __future__ import annotations

import base64
import io
import re
import unicodedata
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


def organize_pdf(pdf_bytes: bytes, operations: list[dict]) -> tuple[bytes, int]:
    """Reorder, rotate (90/180/270), and/or remove pages of a PDF according to operations list.

    Each operation is `{"page": <1-based page number>, "rotate": <0|90|180|270>}`.
    """
    if not operations:
        raise ValueError("Minimal sisakan 1 halaman pada PDF.")

    try:
        reader = PdfReader(io.BytesIO(pdf_bytes))
        if reader.is_encrypted:
            raise ValueError("File PDF terkunci password.")
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError(f"File bukan PDF yang valid: {exc}") from exc

    total_pages = len(reader.pages)
    if total_pages == 0:
        raise ValueError("File PDF tidak memiliki halaman.")

    writer = PdfWriter()
    for op in operations:
        try:
            page_num = int(op.get("page", 0))
            rot = int(op.get("rotate", 0)) % 360
        except (TypeError, ValueError) as exc:
            raise ValueError("Format instruksi halaman PDF tidak valid.") from exc

        if page_num < 1 or page_num > total_pages:
            raise ValueError(f"Nomor halaman {page_num} di luar batas (total {total_pages} halaman).")
        if rot not in (0, 90, 180, 270):
            rot = (round(rot / 90) * 90) % 360

        added = writer.add_page(reader.pages[page_num - 1])
        if rot:
            added.rotate(rot)

    output = io.BytesIO()
    writer.write(output)
    return output.getvalue(), len(operations)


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


ARABIC_CHAR_RE = re.compile(r"[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]")
ARABIC_PRES_FORM_RE = re.compile(r"[\uFB50-\uFDFF\uFE70-\uFEFF]")
ARABIC_HARAKAT_RE = re.compile(r"[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]")
ARABIC_RUN_RE = re.compile(r"([\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]+(?:[\s\u0640\u060C\u061B\u061F]+[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]+)*)")

MIRROR_BRACKETS = str.maketrans("()[]{}<>«»", ")(][}{><»«")


def _reverse_arabic_visual_run(run: str) -> str:
    """Reverse a visually-ordered Arabic run while keeping combining harakat attached to their base letters."""
    # Group each base character with its trailing combining marks first
    clusters: list[str] = []
    for ch in run:
        if clusters and unicodedata.combining(ch):
            clusters[-1] += ch
        else:
            clusters.append(ch)
    clusters.reverse()
    return "".join(clusters)


def clean_arabic_text(text: str, reverse_visual: bool = False) -> str:
    """Normalize Arabic PDF text: fix Presentation Forms, harakat, spacing, and punctuation."""
    if not text:
        return ""

    # 1. Remove zero-width/BiDi control artifacts that cause broken cursor & punctuation placement
    cleaned = re.sub(r"[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]", "", text)

    # 2. Detect if raw text relies heavily on Arabic Presentation Forms (classic visual-order PDF sign)
    pres_count = len(ARABIC_PRES_FORM_RE.findall(cleaned))
    arabic_total = len(ARABIC_CHAR_RE.findall(cleaned))
    auto_visual = reverse_visual or (arabic_total >= 4 and pres_count >= max(3, int(arabic_total * 0.45)))

    # 3. Convert Arabic Presentation Forms A/B (e.g. ﻻ, ﺏ, ﺕ) to canonical logical Arabic letters
    #    Use NFKC per-character only on presentation forms so Latin superscripts/fractions stay intact
    out_chars: list[str] = []
    for ch in cleaned:
        code = ord(ch)
        if (0xFB50 <= code <= 0xFDFF) or (0xFE70 <= code <= 0xFEFF):
            out_chars.append(unicodedata.normalize("NFKC", ch))
        else:
            out_chars.append(ch)
    cleaned = "".join(out_chars)

    # 4. If visual-order Arabic from PDF was detected, reverse Arabic runs to logical order
    if auto_visual:
        fixed_lines: list[str] = []
        for line in cleaned.splitlines():
            if ARABIC_CHAR_RE.search(line):
                # If the whole line is primarily Arabic, reverse word/char visual order cleanly
                latin_chars = len(re.findall(r"[A-Za-z]", line))
                ar_chars = len(ARABIC_CHAR_RE.findall(line))
                if ar_chars > latin_chars * 2:
                    rev_line = _reverse_arabic_visual_run(line).translate(MIRROR_BRACKETS)
                    # Keep multi-digit numbers in logical left-to-right digit order
                    rev_line = re.sub(r"\d+(?:[.,:/-]\d+)*", lambda m: m.group(0)[::-1], rev_line)
                    fixed_lines.append(rev_line)
                else:
                    fixed_lines.append(
                        ARABIC_RUN_RE.sub(lambda m: _reverse_arabic_visual_run(m.group(0)), line)
                    )
            else:
                fixed_lines.append(line)
        cleaned = "\n".join(fixed_lines)

    # 5. Fix stray spaces around Arabic & standard punctuation
    #    - Remove space BEFORE punctuation: "كلمة ،" -> "كلمة،"
    cleaned = re.sub(r"[ \t]+([،؛؟.,:!])", r"\1", cleaned)
    #    - Ensure single space AFTER Arabic punctuation when followed by a word
    cleaned = re.sub(r"([،؛؟])([^\s\d\"')\]»])", r"\1 \2", cleaned)
    #    - Fix spaces inside parentheses/brackets: "( كلمة )" -> "(كلمة)"
    cleaned = re.sub(r"\([ \t]+", "(", cleaned)
    cleaned = re.sub(r"[ \t]+\)", ")", cleaned)
    #    - Fix standalone spaces between an Arabic letter and a combining harakat
    cleaned = re.sub(r"([\u0621-\u064A])[ \t]+([\u064B-\u065F\u0670])", r"\1\2", cleaned)
    #    - Collapse excess horizontal whitespace
    cleaned = re.sub(r"[ \t]{2,}", " ", cleaned)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)

    return cleaned.strip()


def extract_pdf_text(pdf_bytes: bytes, optimize_arabic: bool = True) -> dict:
    """Extract clean text page-by-page from a PDF, with Arabic normalization & BiDi optimization."""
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
    has_arabic = False
    for idx, page in enumerate(reader.pages, start=1):
        raw_txt = (page.extract_text() or "").strip()
        if ARABIC_CHAR_RE.search(raw_txt):
            has_arabic = True
            txt = clean_arabic_text(raw_txt) if optimize_arabic else raw_txt
        else:
            txt = raw_txt
        pages_text.append({"page": idx, "text": txt})
        if txt:
            full_parts.append(f"--- Halaman {idx} ---\n{txt}")

    full_text = "\n\n".join(full_parts)
    words = len(full_text.split()) if full_text.strip() else 0
    return {
        "page_count": len(reader.pages),
        "word_count": words,
        "has_arabic": has_arabic,
        "full_text": full_text,
        "pages": pages_text,
    }


def extract_pdf_images_preview(pdf_bytes: bytes, limit: int = 20) -> list[dict]:
    """Extract embedded images from a PDF as base64 PNG data URLs for in-browser preview & clipboard copy."""
    try:
        reader = PdfReader(io.BytesIO(pdf_bytes))
        if reader.is_encrypted:
            raise ValueError("File PDF terkunci password.")
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError(f"File bukan PDF yang valid: {exc}") from exc

    previews: list[dict] = []
    for p_idx, page in enumerate(reader.pages, start=1):
        try:
            for i_idx, img_obj in enumerate(page.images, start=1):
                if len(previews) >= limit:
                    return previews
                try:
                    with Image.open(io.BytesIO(img_obj.data)) as pil_img:
                        w, h = pil_img.size
                        out = io.BytesIO()
                        # Keep preview reasonable while crisp for copy/download
                        copy_img = pil_img.copy()
                        if max(copy_img.size) > 1600:
                            copy_img.thumbnail((1600, 1600), Image.Resampling.LANCZOS)
                        if copy_img.mode not in ("RGB", "RGBA"):
                            copy_img = copy_img.convert("RGB")
                        copy_img.save(out, format="PNG")
                        b64 = base64.b64encode(out.getvalue()).decode("ascii")
                        previews.append(
                            {
                                "page": p_idx,
                                "name": f"hal{p_idx}_gambar{i_idx}.png",
                                "dimensions": f"{w}x{h}",
                                "data_url": f"data:image/png;base64,{b64}",
                            }
                        )
                except Exception:
                    continue
        except Exception:
            continue
    return previews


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
