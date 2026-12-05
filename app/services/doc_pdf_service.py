"""Pure-Python crisp vector PDF generator for Student ATS CVs and Official Campus Letters."""

from __future__ import annotations

import io
import textwrap
from datetime import date
from typing import Any

from pypdf import PdfWriter
from pypdf.generic import (
    DecodedStreamObject,
    DictionaryObject,
    NameObject,
    NumberObject,
)

# A4 dimensions in PDF points (72 pt = 1 inch)
A4_W = 595.28
A4_H = 841.89
MARGIN_X = 52.0
MARGIN_TOP = 54.0
MARGIN_BOTTOM = 52.0


def _sanitize_latin1(text: str) -> str:
    """Map common Unicode punctuation to clean WinAnsi/Latin-1 equivalents for standard PDF Type1 fonts."""
    repl = {
        "\u2013": "-",
        "\u2014": "--",
        "\u2018": "'",
        "\u2019": "'",
        "\u201c": '"',
        "\u201d": '"',
        "\u2022": "-",
        "\u25cf": "-",
        "\u00a0": " ",
        "\u2026": "...",
    }
    out = text or ""
    for k, v in repl.items():
        out = out.replace(k, v)
    return out.encode("latin-1", errors="ignore").decode("latin-1")


def _pdf_escape(text: str) -> str:
    return _sanitize_latin1(text).replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


class _SimplePdfDoc:
    """Lightweight multi-page A4 vector PDF builder using standard Helvetica / Helvetica-Bold fonts."""

    def __init__(self) -> None:
        self.pages_cmds: list[list[str]] = [[]]
        self.y = A4_H - MARGIN_TOP

    @property
    def _cmds(self) -> list[str]:
        return self.pages_cmds[-1]

    def ensure_space(self, needed_pt: float) -> None:
        if self.y - needed_pt < MARGIN_BOTTOM:
            self.pages_cmds.append([])
            self.y = A4_H - MARGIN_TOP

    def draw_text(
        self,
        text: str,
        x: float,
        y: float,
        size: float = 10.5,
        bold: bool = False,
        rgb: tuple[float, float, float] = (0.08, 0.1, 0.14),
    ) -> None:
        font = "/F2" if bold else "/F1"
        r, g, b = rgb
        self._cmds.append(
            f"BT {font} {size:.1f} Tf {r:.3f} {g:.3f} {b:.3f} rg 1 0 0 1 {x:.2f} {y:.2f} Tm ({_pdf_escape(text)}) Tj ET"
        )

    def draw_line(self, x1: float, y1: float, x2: float, y2: float, width: float = 0.8, rgb=(0.2, 0.25, 0.35)) -> None:
        r, g, b = rgb
        self._cmds.append(f"q {r:.3f} {g:.3f} {b:.3f} RG {width:.2f} w {x1:.2f} {y1:.2f} m {x2:.2f} {y2:.2f} l S Q")

    def add_wrapped(
        self,
        text: str,
        size: float = 10.5,
        bold: bool = False,
        indent: float = 0.0,
        leading: float = 14.5,
        rgb: tuple[float, float, float] = (0.1, 0.12, 0.16),
        bullet: bool = False,
    ) -> None:
        usable_w = A4_W - 2 * MARGIN_X - indent - (12.0 if bullet else 0.0)
        # Helvetica average char width is ~0.52 * font_size
        max_chars = max(24, int(usable_w / (size * 0.52)))
        raw_lines = (text or "").splitlines() or [""]
        for idx, para in enumerate(raw_lines):
            stripped = para.strip()
            if not stripped:
                self.y -= leading * 0.55
                continue
            wrapped = textwrap.wrap(stripped, width=max_chars, break_long_words=True) or [stripped]
            for w_idx, line in enumerate(wrapped):
                self.ensure_space(leading + 2)
                draw_x = MARGIN_X + indent
                if bullet:
                    if idx == 0 and w_idx == 0:
                        self.draw_text("-", draw_x, self.y, size=size, bold=True, rgb=rgb)
                    draw_x += 11.0
                self.draw_text(line, draw_x, self.y, size=size, bold=bold, rgb=rgb)
                self.y -= leading

    def add_section_heading(self, title: str, accent_rgb=(0.15, 0.27, 0.65)) -> None:
        self.ensure_space(28)
        self.y -= 6
        self.draw_text(title.upper(), MARGIN_X, self.y, size=10.5, bold=True, rgb=accent_rgb)
        self.y -= 5
        self.draw_line(MARGIN_X, self.y, A4_W - MARGIN_X, self.y, width=0.9, rgb=accent_rgb)
        self.y -= 13

    def to_bytes(self) -> bytes:
        writer = PdfWriter()
        f1 = DictionaryObject(
            {
                NameObject("/Type"): NameObject("/Font"),
                NameObject("/Subtype"): NameObject("/Type1"),
                NameObject("/BaseFont"): NameObject("/Helvetica"),
                NameObject("/Encoding"): NameObject("/WinAnsiEncoding"),
            }
        )
        f2 = DictionaryObject(
            {
                NameObject("/Type"): NameObject("/Font"),
                NameObject("/Subtype"): NameObject("/Type1"),
                NameObject("/BaseFont"): NameObject("/Helvetica-Bold"),
                NameObject("/Encoding"): NameObject("/WinAnsiEncoding"),
            }
        )
        f1_ref = writer._add_object(f1)
        f2_ref = writer._add_object(f2)

        for cmds in self.pages_cmds:
            page = writer.add_blank_page(width=A4_W, height=A4_H)
            stream = DecodedStreamObject()
            stream.set_data("\n".join(cmds).encode("latin-1", errors="ignore"))
            page[NameObject("/Resources")] = DictionaryObject(
                {NameObject("/Font"): DictionaryObject({NameObject("/F1"): f1_ref, NameObject("/F2"): f2_ref})}
            )
            page[NameObject("/Contents")] = writer._add_object(stream)

        out = io.BytesIO()
        writer.write(out)
        return out.getvalue()


def render_cv_ats_pdf(data: dict[str, Any]) -> bytes:
    """Render a crisp, ATS-readable student CV to an A4 PDF."""
    full_name = str(data.get("full_name") or "").strip()
    if not full_name:
        raise ValueError("Nama lengkap wajib diisi untuk membuat CV.")

    doc = _SimplePdfDoc()
    headline = str(data.get("headline") or "").strip()
    contact_parts = [
        str(data.get("email") or "").strip(),
        str(data.get("phone") or "").strip(),
        str(data.get("location") or "").strip(),
        str(data.get("linkedin") or "").strip(),
    ]
    contact_line = "  |  ".join([p for p in contact_parts if p])

    # Header block
    doc.draw_text(full_name.upper(), MARGIN_X, doc.y, size=18.0, bold=True, rgb=(0.06, 0.09, 0.16))
    doc.y -= 18
    if headline:
        doc.draw_text(headline, MARGIN_X, doc.y, size=11.0, bold=False, rgb=(0.24, 0.30, 0.42))
        doc.y -= 15
    if contact_line:
        doc.add_wrapped(contact_line, size=9.2, leading=13.0, rgb=(0.28, 0.33, 0.41))
    doc.y -= 2
    doc.draw_line(MARGIN_X, doc.y, A4_W - MARGIN_X, doc.y, width=1.4, rgb=(0.15, 0.27, 0.65))
    doc.y -= 12

    summary = str(data.get("summary") or "").strip()
    if summary:
        doc.add_section_heading("Ringkasan Profil")
        doc.add_wrapped(summary, size=10.0, leading=14.0)

    def _add_list_section(sec_title: str, raw_text: str) -> None:
        cleaned = (raw_text or "").strip()
        if not cleaned:
            return
        doc.add_section_heading(sec_title)
        for line in cleaned.splitlines():
            s = line.strip()
            if not s:
                doc.y -= 4
                continue
            if s.startswith(("-", "*", "•")):
                doc.add_wrapped(s.lstrip("-*• ").strip(), size=9.8, indent=6.0, leading=13.6, bullet=True)
            elif "|" in s:
                doc.add_wrapped(s, size=10.2, bold=True, leading=14.0, rgb=(0.07, 0.1, 0.17))
            else:
                doc.add_wrapped(s, size=9.8, leading=13.8)

    _add_list_section("Pendidikan", str(data.get("education") or ""))
    _add_list_section("Pengalaman & Proyek", str(data.get("experience") or ""))
    _add_list_section("Organisasi & Prestasi", str(data.get("organizations") or ""))

    skills = str(data.get("skills") or "").strip()
    if skills:
        doc.add_section_heading("Keahlian & Tools")
        doc.add_wrapped(skills, size=10.0, leading=14.0)

    return doc.to_bytes()


def render_campus_letter_pdf(data: dict[str, Any]) -> bytes:
    """Render an official Indonesian student letter (izin kuliah, magang, pinjam ruangan) as A4 PDF."""
    subject = str(data.get("subject") or "").strip()
    body = str(data.get("body") or "").strip()
    sender_name = str(data.get("sender_name") or "").strip()
    if not subject or not body:
        raise ValueError("Perihal dan isi surat wajib diisi.")

    doc = _SimplePdfDoc()
    city = str(data.get("city") or "Indonesia").strip()
    date_str = str(data.get("date_str") or date.today().strftime("%d %B %Y")).strip()
    recipient = str(data.get("recipient") or "Yth. Bapak/Ibu Dosen").strip()
    sender_nim = str(data.get("sender_nim") or "").strip()
    sender_program = str(data.get("sender_program") or "").strip()
    letter_no = str(data.get("letter_no") or "").strip()

    # Right-aligned date line
    date_line = f"{city}, {date_str}"
    est_w = len(date_line) * 5.6
    doc.draw_text(date_line, max(MARGIN_X, A4_W - MARGIN_X - est_w), doc.y, size=10.5)
    doc.y -= 24

    if letter_no:
        doc.draw_text(f"Nomor    : {letter_no}", MARGIN_X, doc.y, size=10.5)
        doc.y -= 15
    doc.draw_text("Lampiran : -", MARGIN_X, doc.y, size=10.5)
    doc.y -= 15
    doc.add_wrapped(f"Perihal  : {subject}", size=10.5, bold=True, leading=15.0)
    doc.y -= 10

    # Recipient block
    for r_line in recipient.splitlines():
        if r_line.strip():
            doc.add_wrapped(r_line.strip(), size=10.5, leading=14.5)
    doc.y -= 12

    # Body paragraphs
    for para in body.split("\n\n"):
        cleaned = para.strip()
        if not cleaned:
            continue
        doc.add_wrapped(cleaned, size=10.5, leading=15.5)
        doc.y -= 8

    # Signature block on right side
    doc.ensure_space(105)
    doc.y -= 16
    sig_x = A4_W - MARGIN_X - 185.0
    doc.draw_text("Hormat saya,", sig_x, doc.y, size=10.5)
    doc.y -= 56
    doc.draw_text(sender_name or "Mahasiswa", sig_x, doc.y, size=10.8, bold=True)
    doc.y -= 14
    if sender_nim:
        doc.draw_text(f"NIM: {sender_nim}", sig_x, doc.y, size=9.8, rgb=(0.25, 0.3, 0.38))
        doc.y -= 13
    if sender_program:
        doc.draw_text(sender_program, sig_x, doc.y, size=9.5, rgb=(0.32, 0.36, 0.44))

    return doc.to_bytes()
