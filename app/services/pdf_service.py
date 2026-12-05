"""PDF processing utilities: merge, compress, split, and images-to-PDF."""

from __future__ import annotations

import base64
import io
import math
import re
import unicodedata
import zipfile
import zlib
from typing import Iterable

from PIL import Image, ImageOps
from pypdf import PdfReader, PdfWriter
from pypdf.generic import (
    DecodedStreamObject,
    DictionaryObject,
    FloatObject,
    NameObject,
    NumberObject,
)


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


def _compress_pdf_pass(pdf_bytes: bytes, max_dim: int, quality: int, strip_metadata: bool) -> tuple[bytes, int]:
    reader = PdfReader(io.BytesIO(pdf_bytes))
    if reader.is_encrypted:
        raise ValueError("File PDF terkunci password dan tidak bisa dikompresi.")
    writer = PdfWriter()
    writer.append(reader)

    for page in writer.pages:
        try:
            for img_file in page.images:
                try:
                    pil_img = img_file.image
                    if pil_img is None:
                        continue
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
                    continue
        except Exception:
            pass
        try:
            page.compress_content_streams(level=9)
        except Exception:
            pass

    if strip_metadata:
        writer.add_metadata({})
    try:
        writer.compress_identical_objects(remove_identicals=True, remove_orphans=True)
    except Exception:
        pass

    output = io.BytesIO()
    writer.write(output)
    return output.getvalue(), len(reader.pages)


def compress_pdf(
    pdf_bytes: bytes,
    level: str = "medium",
    target_kb: int | None = None,
) -> tuple[bytes, dict]:
    """Compress a PDF by recompressing embedded images and optimizing streams (supports optional target_kb)."""
    preset = COMPRESSION_PRESETS.get(level, COMPRESSION_PRESETS["medium"])
    original_size = len(pdf_bytes)

    try:
        probe = PdfReader(io.BytesIO(pdf_bytes))
        if probe.is_encrypted:
            raise ValueError("File PDF terkunci password dan tidak bisa dikompresi.")
        page_count = len(probe.pages)
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError(f"File bukan PDF yang valid: {exc}") from exc

    target_bytes = int(target_kb) * 1024 if target_kb and int(target_kb) >= 50 else None
    target_met = True

    if target_bytes is not None:
        if original_size <= target_bytes:
            # Already within target; run one clean lossless/light pass
            cand, page_count = _compress_pdf_pass(pdf_bytes, 1800, 82, False)
            compressed_bytes = cand if len(cand) < original_size else pdf_bytes
            target_met = len(compressed_bytes) <= target_bytes
        else:
            # Progressive quality/dimension ladder to hit target_bytes with highest quality possible
            ladder = [
                (1600, 75, True),
                (1300, 62, True),
                (1050, 48, True),
                (850, 36, True),
                (680, 26, True),
            ]
            best_bytes = pdf_bytes
            target_met = False
            for dim, q, strip in ladder:
                cand, page_count = _compress_pdf_pass(pdf_bytes, dim, q, strip)
                if len(cand) < len(best_bytes):
                    best_bytes = cand
                if len(cand) <= target_bytes:
                    best_bytes = cand
                    target_met = True
                    break
            compressed_bytes = best_bytes
    else:
        compressed_bytes, page_count = _compress_pdf_pass(
            pdf_bytes, preset["max_dim"], preset["quality"], preset["strip_metadata"]
        )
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
        "page_count": page_count,
        "level": f"target-{target_kb}kb" if target_bytes else (level if level in COMPRESSION_PRESETS else "medium"),
        "target_kb": target_kb if target_bytes else None,
        "target_met": target_met,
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


def _pdf_escape_text(text: str) -> str:
    """Escape ASCII text for safe PDF Type1 Helvetica string literal."""
    safe = text.encode("latin-1", errors="ignore").decode("latin-1")
    return safe.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def _make_overlay_page(
    width: float,
    height: float,
    watermark_text: str = "",
    page_num_text: str = "",
    page_num_pos: str = "bottom-center",
    sig_rgba: Image.Image | None = None,
    sig_pos: str = "bottom-right",
    sig_width_pt: float = 150.0,
) -> PdfReader:
    """Build a single transparent vector+alpha-image PDF page overlay using pure pypdf."""
    writer = PdfWriter()
    page = writer.add_blank_page(width=width, height=height)

    resources = DictionaryObject()
    fonts = DictionaryObject(
        {
            NameObject("/F1"): DictionaryObject(
                {
                    NameObject("/Type"): NameObject("/Font"),
                    NameObject("/Subtype"): NameObject("/Type1"),
                    NameObject("/BaseFont"): NameObject("/Helvetica"),
                }
            )
        }
    )
    resources[NameObject("/Font")] = fonts
    extgstate = DictionaryObject(
        {
            NameObject("/GSWM"): DictionaryObject(
                {
                    NameObject("/Type"): NameObject("/ExtGState"),
                    NameObject("/ca"): FloatObject(0.18),
                    NameObject("/CA"): FloatObject(0.18),
                }
            ),
            NameObject("/GS1"): DictionaryObject(
                {
                    NameObject("/Type"): NameObject("/ExtGState"),
                    NameObject("/ca"): FloatObject(1.0),
                    NameObject("/CA"): FloatObject(1.0),
                }
            ),
        }
    )
    resources[NameObject("/ExtGState")] = extgstate

    cmds: list[str] = []

    if watermark_text.strip():
        wm = _pdf_escape_text(watermark_text.strip()[:80])
        font_size = max(18.0, min(46.0, width / max(10, len(wm) * 0.65)))
        ang = math.radians(35)
        cos_a, sin_a = math.cos(ang), math.sin(ang)
        est_w = len(wm) * font_size * 0.52
        cx = width / 2.0 - (est_w * cos_a) / 2.0
        cy = height / 2.0 - (est_w * sin_a) / 2.0
        cmds.append(
            f"q /GSWM gs 0.35 0.40 0.52 rg BT /F1 {font_size:.1f} Tf "
            f"{cos_a:.4f} {sin_a:.4f} {-sin_a:.4f} {cos_a:.4f} {cx:.1f} {cy:.1f} Tm ({wm}) Tj ET Q"
        )

    if page_num_text.strip():
        pn = _pdf_escape_text(page_num_text.strip())
        p_size = 10.5
        est_pw = len(pn) * p_size * 0.52
        if page_num_pos == "bottom-right":
            px, py = max(24.0, width - est_pw - 32.0), 22.0
        elif page_num_pos == "top-right":
            px, py = max(24.0, width - est_pw - 32.0), height - 28.0
        else:
            px, py = max(24.0, (width - est_pw) / 2.0), 22.0
        cmds.append(f"q /GS1 gs 0.25 0.28 0.34 rg BT /F1 {p_size:.1f} Tf 1 0 0 1 {px:.1f} {py:.1f} Tm ({pn}) Tj ET Q")

    if sig_rgba is not None:
        rgba = sig_rgba.convert("RGBA")
        if max(rgba.width, rgba.height) > 900:
            rgba.thumbnail((900, 900), Image.Resampling.LANCZOS)
        iw, ih = rgba.size
        rgb_bytes = rgba.convert("RGB").tobytes()
        alpha_bytes = rgba.split()[3].tobytes()

        smask = DecodedStreamObject()
        smask.set_data(alpha_bytes)
        smask.update(
            {
                NameObject("/Type"): NameObject("/XObject"),
                NameObject("/Subtype"): NameObject("/Image"),
                NameObject("/Width"): NumberObject(iw),
                NameObject("/Height"): NumberObject(ih),
                NameObject("/ColorSpace"): NameObject("/DeviceGray"),
                NameObject("/BitsPerComponent"): NumberObject(8),
            }
        )
        smask_ref = writer._add_object(smask)

        xobj = DecodedStreamObject()
        xobj.set_data(rgb_bytes)
        xobj.update(
            {
                NameObject("/Type"): NameObject("/XObject"),
                NameObject("/Subtype"): NameObject("/Image"),
                NameObject("/Width"): NumberObject(iw),
                NameObject("/Height"): NumberObject(ih),
                NameObject("/ColorSpace"): NameObject("/DeviceRGB"),
                NameObject("/BitsPerComponent"): NumberObject(8),
                NameObject("/SMask"): smask_ref,
            }
        )
        xobj_ref = writer._add_object(xobj)
        resources[NameObject("/XObject")] = DictionaryObject({NameObject("/SIG1"): xobj_ref})

        draw_w = max(60.0, min(width * 0.65, float(sig_width_pt)))
        draw_h = draw_w * (ih / max(iw, 1))
        margin = 36.0
        if sig_pos == "bottom-left":
            sx, sy = margin, margin + 12.0
        elif sig_pos == "bottom-center":
            sx, sy = (width - draw_w) / 2.0, margin + 12.0
        elif sig_pos == "top-right":
            sx, sy = width - draw_w - margin, height - draw_h - margin
        else:  # bottom-right
            sx, sy = width - draw_w - margin, margin + 12.0
        cmds.append(f"q /GS1 gs {draw_w:.1f} 0 0 {draw_h:.1f} {sx:.1f} {sy:.1f} cm /SIG1 Do Q")

    stream = DecodedStreamObject()
    stream.set_data("\n".join(cmds).encode("latin-1", errors="ignore"))
    page[NameObject("/Resources")] = resources
    page[NameObject("/Contents")] = writer._add_object(stream)

    out = io.BytesIO()
    writer.write(out)
    return PdfReader(io.BytesIO(out.getvalue()))


def annotate_pdf(
    pdf_bytes: bytes,
    signature_png: bytes | None = None,
    sig_pages: str = "last",
    sig_pos: str = "bottom-right",
    sig_width_pt: float = 150.0,
    watermark_text: str = "",
    add_page_numbers: bool = False,
    page_num_format: str = "Halaman {n} dari {total}",
    page_num_pos: str = "bottom-center",
) -> tuple[bytes, int]:
    """Stamp transparent PNG signature, diagonal watermark, and/or page numbers onto a PDF."""
    if not signature_png and not watermark_text.strip() and not add_page_numbers:
        raise ValueError("Pilih minimal 1 elemen: tanda tangan, watermark, atau nomor halaman.")

    try:
        reader = PdfReader(io.BytesIO(pdf_bytes))
        if reader.is_encrypted:
            raise ValueError("File PDF terkunci password. Buka kunci dulu di menu Kunci/Buka PDF.")
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError(f"File bukan PDF yang valid: {exc}") from exc

    total = len(reader.pages)
    if total == 0:
        raise ValueError("PDF tidak memiliki halaman.")

    sig_img: Image.Image | None = None
    if signature_png:
        try:
            with Image.open(io.BytesIO(signature_png)) as opened:
                sig_img = opened.convert("RGBA").copy()
        except Exception as exc:
            raise ValueError(f"Gambar tanda tangan tidak valid: {exc}") from exc

    sig_page_set: set[int] = set()
    if sig_img is not None:
        sp = (sig_pages or "last").strip().lower()
        if sp == "all":
            sig_page_set = set(range(1, total + 1))
        elif sp == "first":
            sig_page_set = {1}
        elif sp == "last":
            sig_page_set = {total}
        else:
            sig_page_set = {idx + 1 for idx in parse_page_ranges(sp, total)}

    writer = PdfWriter()
    for p_idx, page in enumerate(reader.pages, start=1):
        w = float(page.mediabox.width)
        h = float(page.mediabox.height)
        p_sig = sig_img if p_idx in sig_page_set else None
        p_num = ""
        if add_page_numbers:
            fmt = page_num_format or "{n} / {total}"
            p_num = fmt.replace("{n}", str(p_idx)).replace("{total}", str(total))

        added = writer.add_page(page)
        if p_sig is not None or watermark_text.strip() or p_num:
            overlay_reader = _make_overlay_page(
                width=w,
                height=h,
                watermark_text=watermark_text,
                page_num_text=p_num,
                page_num_pos=page_num_pos,
                sig_rgba=p_sig,
                sig_pos=sig_pos,
                sig_width_pt=sig_width_pt,
            )
            added.merge_page(overlay_reader.pages[0])

    out = io.BytesIO()
    writer.write(out)
    return out.getvalue(), total


def protect_pdf(pdf_bytes: bytes, password: str) -> bytes:
    """Encrypt a PDF file with a user password."""
    pw = (password or "").strip()
    if len(pw) < 3:
        raise ValueError("Password PDF minimal 3 karakter.")
    try:
        reader = PdfReader(io.BytesIO(pdf_bytes))
        if reader.is_encrypted:
            raise ValueError("PDF ini sudah terkunci password.")
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError(f"File bukan PDF yang valid: {exc}") from exc

    writer = PdfWriter()
    for page in reader.pages:
        writer.add_page(page)
    writer.encrypt(user_password=pw)
    out = io.BytesIO()
    writer.write(out)
    return out.getvalue()


def unlock_pdf(pdf_bytes: bytes, password: str) -> bytes:
    """Decrypt a password-protected PDF using the owner/user password."""
    pw = password or ""
    if not pw:
        raise ValueError("Masukkan password PDF terlebih dahulu.")
    try:
        reader = PdfReader(io.BytesIO(pdf_bytes))
        if not reader.is_encrypted:
            raise ValueError("PDF ini tidak terkunci password.")
        status = reader.decrypt(pw)
        if status == 0:
            raise ValueError("Password salah — gagal membuka kunci PDF.")
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError(f"File PDF tidak dapat dibuka: {exc}") from exc

    writer = PdfWriter()
    for page in reader.pages:
        writer.add_page(page)
    out = io.BytesIO()
    writer.write(out)
    return out.getvalue()


def annotate_pdf_pages(
    pdf_bytes: bytes,
    page_overlays: dict[int, bytes],
) -> tuple[bytes, int]:
    """Composite full-page transparent PNG annotations (Apple Pencil/highlighter) over original PDF pages."""
    if not page_overlays:
        raise ValueError("Belum ada coretan atau stabilo pada halaman PDF mana pun.")

    try:
        reader = PdfReader(io.BytesIO(pdf_bytes))
        if reader.is_encrypted:
            raise ValueError("File PDF terkunci password. Buka kunci dulu di tab Kunci & Buka PDF.")
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError(f"File bukan PDF yang valid: {exc}") from exc

    total = len(reader.pages)
    if total == 0:
        raise ValueError("PDF tidak memiliki halaman.")

    writer = PdfWriter()
    annotated_count = 0

    for p_idx, page in enumerate(reader.pages, start=1):
        added = writer.add_page(page)
        png_bytes = page_overlays.get(p_idx)
        if not png_bytes:
            continue

        try:
            with Image.open(io.BytesIO(png_bytes)) as opened:
                rgba = opened.convert("RGBA").copy()
        except Exception as exc:
            raise ValueError(f"Overlay coretan halaman {p_idx} tidak valid: {exc}") from exc

        # Downscale huge overlays mildly to keep resulting PDF fast & compact
        max_dim = 1800
        if rgba.width > max_dim or rgba.height > max_dim:
            rgba.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)

        w = float(added.mediabox.width)
        h = float(added.mediabox.height)
        iw, ih = rgba.size

        ov_writer = PdfWriter()
        ov_page = ov_writer.add_blank_page(width=w, height=h)

        smask = DecodedStreamObject()
        smask.set_data(rgba.split()[3].tobytes())
        smask.update(
            {
                NameObject("/Type"): NameObject("/XObject"),
                NameObject("/Subtype"): NameObject("/Image"),
                NameObject("/Width"): NumberObject(iw),
                NameObject("/Height"): NumberObject(ih),
                NameObject("/ColorSpace"): NameObject("/DeviceGray"),
                NameObject("/BitsPerComponent"): NumberObject(8),
            }
        )
        smask_ref = ov_writer._add_object(smask)

        xobj = DecodedStreamObject()
        xobj.set_data(rgba.convert("RGB").tobytes())
        xobj.update(
            {
                NameObject("/Type"): NameObject("/XObject"),
                NameObject("/Subtype"): NameObject("/Image"),
                NameObject("/Width"): NumberObject(iw),
                NameObject("/Height"): NumberObject(ih),
                NameObject("/ColorSpace"): NameObject("/DeviceRGB"),
                NameObject("/BitsPerComponent"): NumberObject(8),
                NameObject("/SMask"): smask_ref,
            }
        )
        xobj_ref = ov_writer._add_object(xobj)

        stream = DecodedStreamObject()
        stream.set_data(f"q {w:.2f} 0 0 {h:.2f} 0 0 cm /OV1 Do Q".encode("latin-1"))
        ov_page[NameObject("/Resources")] = DictionaryObject(
            {NameObject("/XObject"): DictionaryObject({NameObject("/OV1"): xobj_ref})}
        )
        ov_page[NameObject("/Contents")] = ov_writer._add_object(stream)

        ov_buf = io.BytesIO()
        ov_writer.write(ov_buf)
        ov_reader = PdfReader(io.BytesIO(ov_buf.getvalue()))
        added.merge_page(ov_reader.pages[0])
        annotated_count += 1

    if annotated_count == 0:
        raise ValueError("Nomor halaman coretan tidak cocok dengan halaman PDF.")

    out = io.BytesIO()
    writer.write(out)
    return out.getvalue(), annotated_count
