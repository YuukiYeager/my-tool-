"""Student study & academic tools: Flashcards/Quiz generator, Academic Translator, and Paper/PPT Outline maker.

Each feature supports hybrid execution:
- Uses Gemini AI (via `gemini_generate_text`) when enabled and configured.
- Automatically falls back to deterministic built-in academic generators so every feature stays usable offline.
"""

from __future__ import annotations

import json
import math
import re
from typing import Any

from app.services.gemini_service import gemini_generate_text
from app.services.slang_bank import detect_language_info


def _extract_json_block(raw: str) -> Any | None:
    """Extract the first valid JSON object or array from an LLM response."""
    cleaned = raw.strip()
    fence = re.search(r"```(?:json)?\s*([\s\S]*?)```", cleaned, re.IGNORECASE)
    if fence:
        cleaned = fence.group(1).strip()
    for opener, closer in (("{", "}"), ("[", "]")):
        start = cleaned.find(opener)
        end = cleaned.rfind(closer)
        if start != -1 and end > start:
            try:
                return json.loads(cleaned[start : end + 1])
            except json.JSONDecodeError:
                continue
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        return None


def _split_sentences(text: str) -> list[str]:
    parts = re.split(r"(?<=[.!?؟])\s+|\n+", text.strip())
    return [re.sub(r"\s+", " ", p).strip(" -•*\t") for p in parts if len(p.strip()) >= 14]


# ==================== 1. FLASHCARD & QUIZ GENERATOR ====================

_DEF_PATTERN = re.compile(
    r"^([A-Za-z0-9\u0600-\u06FF\s()/-]{2,65}?)\s+"
    r"(adalah|merupakan|ialah|yaitu|berarti|merujuk pada|is|are|refers to|means|هو|هي|يعني)\s+(.{12,})$",
    re.IGNORECASE,
)
_COLON_PATTERN = re.compile(r"^([A-Za-z0-9\u0600-\u06FF\s()/-]{2,60}?)\s*[:–—-]\s+(.{12,})$")


def _build_offline_flashcards(text: str, count: int, lang_code: str) -> list[dict[str, Any]]:
    sentences = _split_sentences(text)
    if not sentences:
        raise ValueError("Masukkan minimal 1–2 kalimat materi agar bisa dibuat flashcard.")

    raw_cards: list[tuple[str, str, str]] = []  # (front, back, topic)
    seen_fronts: set[str] = set()

    for sent in sentences:
        if len(raw_cards) >= count:
            break
        m_def = _DEF_PATTERN.match(sent)
        if m_def:
            term = m_def.group(1).strip()
            desc = m_def.group(3).strip().rstrip(".")
            q = f"Apa yang dimaksud dengan {term}?" if lang_code != "en" else f"What is {term}?"
            key = q.lower()
            if key not in seen_fronts:
                seen_fronts.add(key)
                raw_cards.append((q, desc, term[:40]))
            continue

        m_col = _COLON_PATTERN.match(sent)
        if m_col:
            term = m_col.group(1).strip()
            desc = m_col.group(2).strip().rstrip(".")
            q = f"Jelaskan secara singkat tentang {term}!" if lang_code != "en" else f"Briefly explain {term}:"
            key = q.lower()
            if key not in seen_fronts:
                seen_fronts.add(key)
                raw_cards.append((q, desc, term[:40]))
            continue

    # Fill remaining slots using key-term cloze / comprehension prompts
    for sent in sentences:
        if len(raw_cards) >= count:
            break
        words = [w.strip(".,;:()\"'") for w in sent.split()]
        keywords = [w for w in words if len(w) >= 6 and w.isalpha()]
        if not keywords:
            continue
        target_word = max(keywords, key=len)
        masked = re.sub(rf"\b{re.escape(target_word)}\b", "______", sent, count=1)
        q = f"Lengkapi pernyataan berikut:\n{masked}" if lang_code != "en" else f"Fill in the blank:\n{masked}"
        key = q.lower()
        if key not in seen_fronts:
            seen_fronts.add(key)
            raw_cards.append((q, target_word, target_word[:40]))

    if not raw_cards:
        first = sentences[0]
        raw_cards.append(
            (
                "Apa inti utama dari materi yang dipelajari?" if lang_code != "en" else "What is the main point of this note?",
                first,
                "Ringkasan",
            )
        )

    # Build 4-option quiz choices deterministically using other card answers + sensible fallbacks
    fallback_distractors = (
        [
            "Proses pencatatan administrasi yang tidak berkaitan dengan konsep utama",
            "Pendekatan sementara yang hanya berlaku di luar konteks materi",
            "Metode pengukuran manual tanpa analisis sistematis",
            "Faktor eksternal yang tidak memengaruhi hasil utama",
        ]
        if lang_code != "en"
        else [
            "An unrelated administrative procedure outside the core concept",
            "A temporary workaround unrelated to the primary mechanism",
            "A manual estimation step without systematic analysis",
            "An external factor with no direct impact on the outcome",
        ]
    )

    all_answers = [c[1] for c in raw_cards]
    cards: list[dict[str, Any]] = []
    for idx, (front, back, topic) in enumerate(raw_cards):
        others = [ans for j, ans in enumerate(all_answers) if j != idx and ans.lower() != back.lower()]
        distractors: list[str] = []
        for cand in others + fallback_distractors:
            short = cand if len(cand) <= 130 else cand[:127].rstrip() + "..."
            if short.lower() != back.lower() and short not in distractors:
                distractors.append(short)
            if len(distractors) == 3:
                break
        correct_short = back if len(back) <= 130 else back[:127].rstrip() + "..."
        choices = distractors[:3]
        answer_index = idx % (len(choices) + 1)
        choices.insert(answer_index, correct_short)
        cards.append(
            {
                "front": front,
                "back": back,
                "topic": topic,
                "choices": choices,
                "answer_index": answer_index,
            }
        )
    return cards


def _split_chunks(text: str, chunk_size: int = 7500, max_chunks: int = 5) -> list[str]:
    """Split long documents cleanly at paragraph/sentence boundaries for thorough flashcard coverage."""
    if len(text) <= chunk_size:
        return [text]
    chunks: list[str] = []
    pos = 0
    n = len(text)
    while pos < n and len(chunks) < max_chunks:
        end = min(n, pos + chunk_size)
        if end < n:
            cut = text.rfind("\n\n", pos + int(chunk_size * 0.6), end)
            if cut == -1:
                cut = text.rfind(". ", pos + int(chunk_size * 0.6), end)
            if cut != -1:
                end = cut + 1
        chunk = text[pos:end].strip()
        if chunk:
            chunks.append(chunk)
        pos = end
    return chunks or [text[:chunk_size]]


def generate_flashcards(
    text: str,
    count: int = 0,
    use_gemini: bool = False,
    gemini_api_key: str | None = None,
    gemini_tier: str = "fast",
) -> dict[str, Any]:
    """Generate study flashcards + multiple-choice quiz questions from notes/PDF/material.

    Pass `count=0` (auto/unlimited mode) to extract as many unique cards as the material supports.
    """
    cleaned = (text or "").strip()
    if len(cleaned) < 20:
        raise ValueError("Masukkan materi catatan minimal 20 karakter untuk membuat flashcard.")

    is_auto = int(count) <= 0
    requested = 0 if is_auto else max(2, min(80, int(count)))
    lang_info = detect_language_info(cleaned)
    lang_code = str(lang_info["code"])
    lang_label = str(lang_info["label"])

    if use_gemini:
        chunks = _split_chunks(cleaned, chunk_size=7500, max_chunks=5)
        per_chunk_target = 0 if is_auto else max(2, math.ceil(requested / len(chunks)))
        all_valid: list[dict[str, Any]] = []
        seen_fronts: set[str] = set()
        used_model: str | None = None

        for chunk in chunks:
            if requested and len(all_valid) >= requested:
                break
            qty_instruction = (
                "Buat SEBANYAK MUNGKIN flashcard unik (idealnya 8–20 kartu bila materinya kaya) mencakup seluruh definisi, konsep penting, rumus, dan poin ujian"
                if is_auto
                else f"Buat tepat {per_chunk_target} flashcard belajar dan soal pilihan ganda"
            )
            prompt = (
                f"{qty_instruction} dari materi berikut (gunakan bahasa yang sama dengan materi: {lang_label}).\n"
                f"Kembalikan HANYA JSON array valid tanpa markdown atau teks tambahan dengan format:\n"
                f'[{{"front": "Pertanyaan singkat & jelas", "back": "Jawaban ringkas & akurat", '
                f'"topic": "Topik 1-3 kata", "choices": ["Opsi A", "Opsi B", "Opsi C", "Opsi D"], "answer_index": 0}}]\n'
                f"Pastikan `choices` berisi tepat 4 pilihan yang masuk akal dan `choices[answer_index]` sesuai dengan `back`.\n\n"
                f"MATERI:\n{chunk}"
            )
            raw, model = gemini_generate_text(
                prompt=prompt,
                system_instruction="Kamu adalah asisten belajar mahasiswa. Balas hanya dengan JSON array valid.",
                tier=gemini_tier,
                api_key=gemini_api_key,
            )
            if not raw:
                continue
            used_model = used_model or model
            parsed = _extract_json_block(raw)
            if not isinstance(parsed, list):
                continue
            for item in parsed:
                if requested and len(all_valid) >= requested:
                    break
                if not isinstance(item, dict):
                    continue
                front = str(item.get("front", "")).strip()
                back = str(item.get("back", "")).strip()
                if not front or not back:
                    continue
                fkey = front.lower()
                if fkey in seen_fronts:
                    continue
                seen_fronts.add(fkey)
                choices = [str(c).strip() for c in (item.get("choices") or []) if str(c).strip()]
                try:
                    ans_idx = int(item.get("answer_index", 0))
                except (TypeError, ValueError):
                    ans_idx = 0
                if len(choices) < 2 or not (0 <= ans_idx < len(choices)):
                    choices = [back, "Konsep lain yang tidak tepat", "Pernyataan berlawanan", "Tidak termasuk dalam materi"]
                    ans_idx = 0
                all_valid.append(
                    {
                        "front": front,
                        "back": back,
                        "topic": str(item.get("topic") or "Konsep").strip()[:40],
                        "choices": choices[:4],
                        "answer_index": ans_idx,
                    }
                )

        if all_valid:
            return {
                "cards": all_valid,
                "count": len(all_valid),
                "engine": "gemini",
                "model": used_model,
                "language": lang_code,
                "language_label": lang_label,
            }

    offline_limit = 60 if is_auto else requested
    cards = _build_offline_flashcards(cleaned, offline_limit, lang_code)
    return {
        "cards": cards,
        "count": len(cards),
        "engine": "builtin",
        "model": "builtin-study-extractor",
        "language": lang_code,
        "language_label": lang_label,
    }


# ==================== 2. ACADEMIC TRANSLATOR (ID <-> EN <-> AR) ====================

_TARGET_LANG_LABELS = {
    "id": "Bahasa Indonesia",
    "en": "English (Bahasa Inggris)",
    "ar": "العربية (Bahasa Arab)",
}

_STYLE_DESC = {
    "academic": "akademik & formal (pertahankan istilah ilmiah, sitasi, dan struktur paragraf)",
    "natural": "natural, luwes, dan mudah dipahami sehari-hari",
    "simple": "sederhana, ringkas, dan jelas untuk bahan belajar cepat",
}

# Built-in academic phrase glossary for offline fallback when Gemini is disabled/unavailable
_OFFLINE_GLOSSARY: dict[tuple[str, str], list[tuple[str, str]]] = {
    ("id", "en"): [
        ("penelitian ini bertujuan untuk", "this study aims to"),
        ("berdasarkan hasil penelitian", "based on the research findings"),
        ("kesimpulan", "conclusion"),
        ("pendahuluan", "introduction"),
        ("metodologi penelitian", "research methodology"),
        ("tinjauan pustaka", "literature review"),
        ("latar belakang", "background"),
        ("rumusan masalah", "problem statement"),
        ("daftar pustaka", "references"),
        ("mahasiswa", "students"),
        ("pembelajaran", "learning"),
        ("pengaruh", "influence"),
        ("analisis data", "data analysis"),
        ("hasil dan pembahasan", "results and discussion"),
        ("secara signifikan", "significantly"),
        ("oleh karena itu", "therefore"),
        ("selain itu", "in addition"),
    ],
    ("en", "id"): [
        ("this study aims to", "penelitian ini bertujuan untuk"),
        ("based on the results", "berdasarkan hasil"),
        ("literature review", "tinjauan pustaka"),
        ("research methodology", "metodologi penelitian"),
        ("results and discussion", "hasil dan pembahasan"),
        ("problem statement", "rumusan masalah"),
        ("data analysis", "analisis data"),
        ("in conclusion", "sebagai kesimpulan"),
        ("conclusion", "kesimpulan"),
        ("introduction", "pendahuluan"),
        ("background", "latar belakang"),
        ("references", "daftar pustaka"),
        ("significantly", "secara signifikan"),
        ("therefore", "oleh karena itu"),
        ("in addition", "selain itu"),
        ("furthermore", "lebih lanjut"),
        ("students", "mahasiswa"),
        ("learning", "pembelajaran"),
    ],
    ("id", "ar"): [
        ("pendahuluan", "المقدمة"),
        ("latar belakang", "خلفية البحث"),
        ("rumusan masalah", "مشكلة البحث"),
        ("tinjauan pustaka", "الدراسات السابقة"),
        ("metodologi penelitian", "منهجية البحث"),
        ("hasil dan pembahasan", "النتائج والمناقشة"),
        ("kesimpulan", "الخاتمة"),
        ("daftar pustaka", "المراجع"),
        ("mahasiswa", "الطلاب"),
        ("penelitian", "البحث"),
    ],
    ("en", "ar"): [
        ("introduction", "المقدمة"),
        ("literature review", "الدراسات السابقة"),
        ("methodology", "منهجية البحث"),
        ("results and discussion", "النتائج والمناقشة"),
        ("conclusion", "الخاتمة"),
        ("references", "المراجع"),
        ("students", "الطلاب"),
        ("research", "البحث"),
    ],
    ("ar", "id"): [
        ("المقدمة", "Pendahuluan"),
        ("الدراسات السابقة", "Tinjauan Pustaka"),
        ("منهجية البحث", "Metodologi Penelitian"),
        ("النتائج والمناقشة", "Hasil dan Pembahasan"),
        ("الخاتمة", "Kesimpulan"),
        ("المراجع", "Daftar Pustaka"),
        ("البحث", "penelitian"),
        ("الطلاب", "mahasiswa"),
    ],
    ("ar", "en"): [
        ("المقدمة", "Introduction"),
        ("الدراسات السابقة", "Literature Review"),
        ("منهجية البحث", "Research Methodology"),
        ("النتائج والمناقشة", "Results and Discussion"),
        ("الخاتمة", "Conclusion"),
        ("المراجع", "References"),
        ("البحث", "research"),
        ("الطلاب", "students"),
    ],
}


def translate_academic_text(
    text: str,
    target_lang: str = "en",
    style: str = "academic",
    use_gemini: bool = False,
    gemini_api_key: str | None = None,
    gemini_tier: str = "fast",
) -> dict[str, Any]:
    """Translate text across Indonesian, English, and Arabic with auto source detection."""
    cleaned = (text or "").strip()
    if not cleaned:
        raise ValueError("Masukkan teks yang ingin diterjemahkan.")
    if len(cleaned) > 15000:
        raise ValueError("Teks terlalu panjang (maksimal 15.000 karakter per terjemahan).")

    tgt = target_lang.lower().strip()
    if tgt not in _TARGET_LANG_LABELS:
        raise ValueError("Bahasa tujuan harus salah satu dari: id, en, ar.")
    style_key = style if style in _STYLE_DESC else "academic"

    src_info = detect_language_info(cleaned)
    src_code = str(src_info["code"])
    src_label = str(src_info["label"])

    if use_gemini:
        prompt = (
            f"Terjemahkan teks berikut dari {src_label} ke {_TARGET_LANG_LABELS[tgt]} "
            f"dengan gaya {_STYLE_DESC[style_key]}.\n"
            f"Pertahankan format paragraf, poin, angka, nama tokoh, dan sitasi akademik (seperti '(Sugiyono, 2022)').\n"
            f"Tulis HANYA hasil terjemahan tanpa kalimat pengantar atau komentar tambahan.\n\n"
            f"{cleaned}"
        )
        translated, model = gemini_generate_text(
            prompt=prompt,
            system_instruction="Kamu adalah penerjemah akademik profesional Indonesia, Inggris, dan Arab.",
            tier=gemini_tier,
            api_key=gemini_api_key,
        )
        if translated:
            return {
                "translated_text": translated,
                "source_lang": src_code,
                "source_label": src_label,
                "target_lang": tgt,
                "target_label": _TARGET_LANG_LABELS[tgt],
                "style": style_key,
                "engine": "gemini",
                "model": model,
                "note": None,
            }

    # Offline glossary fallback
    result = cleaned
    pairs = _OFFLINE_GLOSSARY.get((src_code, tgt), [])
    replaced_count = 0
    for src_term, dst_term in pairs:
        pattern = re.compile(re.escape(src_term), re.IGNORECASE)
        if pattern.search(result):
            result = pattern.sub(dst_term, result)
            replaced_count += 1

    note = (
        "Mode offline: hanya istilah akademik umum yang diterjemahkan. "
        "Aktifkan Gemini AI di pojok kanan atas untuk terjemahan penuh kalimat demi kalimat."
    )
    return {
        "translated_text": result,
        "source_lang": src_code,
        "source_label": src_label,
        "target_lang": tgt,
        "target_label": _TARGET_LANG_LABELS[tgt],
        "style": style_key,
        "engine": "builtin",
        "model": "builtin-glossary",
        "terms_translated": replaced_count,
        "note": note,
    }


# ==================== 3. PAPER / PPT OUTLINE & SCHOLAR QUERY MAKER ====================

_DOC_TYPES = {
    "makalah": "Makalah Kuliah",
    "skripsi": "Proposal / Skripsi",
    "presentasi": "Slide Presentasi (PPT)",
    "esai": "Esai Kritis / Opini Ilmiah",
}


def _build_offline_outline(topic: str, doc_type: str, detail_level: str) -> dict[str, Any]:
    clean_topic = topic.strip()
    short_topic = clean_topic[:90]
    keywords = [w for w in re.findall(r"[A-Za-z\u0600-\u06FF]{4,}", clean_topic) if w.lower() not in {"yang", "untuk", "dalam", "pada", "terhadap", "dengan", "tentang", "analisis", "pengaruh"}]
    kw_pair = " ".join(keywords[:3]) if keywords else short_topic

    titles = [
        f"Analisis {short_topic}: Tinjauan Teoretis dan Implementasi Praktis",
        f"Pengaruh dan Tantangan {short_topic} dalam Konteks Kontemporer",
        f"Studi Literatur tentang {short_topic}: Peluang dan Rekomendasi",
    ]

    if doc_type == "skripsi":
        sections = [
            {
                "heading": "BAB I — Pendahuluan",
                "points": [
                    f"Latar belakang fenomena dan urgensi {short_topic}",
                    "Rumusan masalah & pertanyaan penelitian",
                    "Tujuan penelitian dan manfaat (teoretis & praktis)",
                    "Batasan masalah dan sistematika penulisan",
                ],
            },
            {
                "heading": "BAB II — Tinjauan Pustaka & Kerangka Pemikiran",
                "points": [
                    f"Landasan teori utama terkait {short_topic}",
                    "Review minimal 5–10 penelitian terdahulu (5 tahun terakhir)",
                    "Research gap (celah penelitian yang belum dijawab studi sebelumnya)",
                    "Kerangka konseptual & hipotesis (jika kuantitatif)",
                ],
            },
            {
                "heading": "BAB III — Metodologi Penelitian",
                "points": [
                    "Desain penelitian (kualitatif / kuantitatif / mixed-methods)",
                    "Populasi, sampel, dan teknik pengumpulan data",
                    "Instrumen penelitian & uji validitas/reliabilitas",
                    "Teknik analisis data",
                ],
            },
            {
                "heading": "BAB IV — Hasil & Pembahasan",
                "points": [
                    "Deskripsi data & temuan lapangan",
                    "Analisis temuan dibandingkan dengan teori & jurnal terdahulu",
                    "Implikasi praktis dan keterbatasan penelitian",
                ],
            },
            {
                "heading": "BAB V — Penutup",
                "points": [
                    "Kesimpulan yang menjawab langsung setiap rumusan masalah",
                    "Saran untuk praktisi dan penelitian selanjutnya",
                ],
            },
        ]
    elif doc_type == "presentasi":
        sections = [
            {"heading": "Slide 1 — Judul & Identitas", "points": [f"Judul: {short_topic}", "Nama, NIM, Mata Kuliah, dan Tanggal"]},
            {"heading": "Slide 2 — Hook & Latar Belakang", "points": ["Fakta / data singkat kenapa topik ini penting sekarang", "Masalah utama yang ingin dijawab"]},
            {"heading": "Slide 3 — Konsep & Teori Utama", "points": [f"Definisi inti {short_topic}", "Diagram / 3 poin kunci (hindari paragraf panjang)"]},
            {"heading": "Slide 4 — Studi Kasus / Bukti Data", "points": ["Contoh nyata atau data grafik pendukung", "Perbandingan sebelum & sesudah / pro & kontra"]},
            {"heading": "Slide 5 — Pembahasan & Solusi", "points": ["Analisis akar masalah", "Rekomendasi langkah konkret yang bisa diterapkan"]},
            {"heading": "Slide 6 — Kesimpulan & Tanya Jawab", "points": ["3 takeaway utama yang mudah diingat audiens", "Referensi utama + sesi diskusi Q&A"]},
        ]
    elif doc_type == "esai":
        sections = [
            {"heading": "1. Pengantar & Pernyataan Tesis", "points": [f"Konteks singkat mengenai {short_topic}", "Tesis utama (posisi argumen penulis secara jelas)"]},
            {"heading": "2. Argumen Utama Pertama + Bukti", "points": ["Klaim pendukung pertama", "Data, contoh nyata, atau kutipan akademis"]},
            {"heading": "3. Argumen Utama Kedua + Kontra-Argumen", "points": ["Perspektif pembanding atau kritik terhadap pandangan lain", "Bantahan logis berbasis bukti"]},
            {"heading": "4. Penutup & Refleksi", "points": ["Sintesis ulang tesis tanpa sekadar mengulang kalimat", "Implikasi ke depan bagi masyarakat / bidang ilmu"]},
        ]
    else:  # makalah
        sections = [
            {"heading": "BAB I — Pendahuluan", "points": [f"Latar belakang pentingnya {short_topic}", "Rumusan masalah (2–3 pertanyaan fokus)", "Tujuan penulisan makalah"]},
            {"heading": "BAB II — Kajian Teori", "points": [f"Definisi dan ruang lingkup {short_topic}", "Teori atau kerangka analisis yang relevan"]},
            {"heading": "BAB III — Pembahasan", "points": [f"Analisis mendalam terhadap permasalahan {short_topic}", "Contoh kasus nyata / temuan jurnal terbaru", "Faktor pendukung, hambatan, dan alternatif solusi"]},
            {"heading": "BAB IV — Penutup", "points": ["Kesimpulan ringkas menjawab rumusan masalah", "Saran aplikatif", "Daftar Pustaka (APA 7 / IEEE)"]},
        ]

    if detail_level == "ringkas":
        for sec in sections:
            sec["points"] = sec["points"][:2]

    scholar_queries = [
        f'"{kw_pair}" penelitian terbaru',
        f'"{kw_pair}" literature review OR systematic review',
        f'{kw_pair} analisis pengaruh 2022..2026',
        f'"{short_topic}" filetype:pdf',
    ]

    md_lines = [f"# Kerangka {_DOC_TYPES.get(doc_type, 'Makalah')}: {short_topic}", "", "## Rekomendasi Judul"]
    for t in titles:
        md_lines.append(f"- {t}")
    md_lines.append("")
    for sec in sections:
        md_lines.append(f"## {sec['heading']}")
        for p in sec["points"]:
            md_lines.append(f"- [ ] {p}")
        md_lines.append("")
    md_lines.append("## Kata Kunci Pencarian Jurnal (Google Scholar)")
    for q in scholar_queries:
        md_lines.append(f"- `{q}`")

    return {
        "topic": clean_topic,
        "doc_type": doc_type,
        "doc_type_label": _DOC_TYPES.get(doc_type, "Makalah Kuliah"),
        "title_suggestions": titles,
        "sections": sections,
        "scholar_queries": scholar_queries,
        "markdown": "\n".join(md_lines),
        "engine": "builtin",
        "model": "builtin-academic-template",
    }


def generate_academic_outline(
    topic: str,
    doc_type: str = "makalah",
    detail_level: str = "lengkap",
    use_gemini: bool = False,
    gemini_api_key: str | None = None,
    gemini_tier: str = "fast",
) -> dict[str, Any]:
    """Generate a structured paper/thesis/presentation outline + Google Scholar search queries."""
    cleaned = (topic or "").strip()
    if len(cleaned) < 4:
        raise ValueError("Masukkan topik atau judul minimal 4 karakter.")

    dtype = doc_type.lower().strip()
    if dtype not in _DOC_TYPES:
        dtype = "makalah"
    dlevel = "ringkas" if detail_level == "ringkas" else "lengkap"

    if use_gemini:
        prompt = (
            f"Buatkan kerangka {_DOC_TYPES[dtype]} ({dlevel}) untuk topik: \"{cleaned}\".\n"
            f"Kembalikan HANYA JSON objek valid tanpa teks tambahan dengan struktur:\n"
            f'{{"title_suggestions": ["Judul 1", "Judul 2", "Judul 3"], '
            f'"sections": [{{"heading": "BAB I — ...", "points": ["Poin 1", "Poin 2"]}}], '
            f'"scholar_queries": ["query google scholar 1", "query 2", "query 3", "query 4"]}}\n'
            f"Gunakan bahasa yang sama dengan topik input."
        )
        raw, model = gemini_generate_text(
            prompt=prompt,
            system_instruction="Kamu adalah dosen pembimbing akademik. Balas hanya dengan JSON valid.",
            tier=gemini_tier,
            api_key=gemini_api_key,
        )
        if raw:
            parsed = _extract_json_block(raw)
            if isinstance(parsed, dict) and isinstance(parsed.get("sections"), list) and parsed["sections"]:
                titles = [str(t).strip() for t in (parsed.get("title_suggestions") or []) if str(t).strip()][:4]
                sections: list[dict[str, Any]] = []
                for sec in parsed["sections"][:12]:
                    if not isinstance(sec, dict):
                        continue
                    heading = str(sec.get("heading") or "").strip()
                    pts = [str(p).strip() for p in (sec.get("points") or []) if str(p).strip()]
                    if heading and pts:
                        sections.append({"heading": heading, "points": pts[:8]})
                queries = [str(q).strip() for q in (parsed.get("scholar_queries") or []) if str(q).strip()][:5]
                if sections:
                    md_lines = [f"# Kerangka {_DOC_TYPES[dtype]}: {cleaned}", ""]
                    if titles:
                        md_lines.append("## Rekomendasi Judul")
                        md_lines.extend(f"- {t}" for t in titles)
                        md_lines.append("")
                    for sec in sections:
                        md_lines.append(f"## {sec['heading']}")
                        md_lines.extend(f"- [ ] {p}" for p in sec["points"])
                        md_lines.append("")
                    if queries:
                        md_lines.append("## Kata Kunci Pencarian Jurnal")
                        md_lines.extend(f"- `{q}`" for q in queries)
                    return {
                        "topic": cleaned,
                        "doc_type": dtype,
                        "doc_type_label": _DOC_TYPES[dtype],
                        "title_suggestions": titles,
                        "sections": sections,
                        "scholar_queries": queries,
                        "markdown": "\n".join(md_lines),
                        "engine": "gemini",
                        "model": model,
                    }

    return _build_offline_outline(cleaned, dtype, dlevel)


# ==================== 4. MERMAID DIAGRAM & MIND MAP GENERATOR ====================

def _sanitize_mermaid_label(text: str) -> str:
    return re.sub(r'["`\[\](){}<>]', "", text).replace("\n", " ").strip()[:65]


def _build_offline_diagram(text: str, diagram_type: str) -> str:
    raw_lines = [re.sub(r"^[\s\-*•\d.)#]+", "", ln).strip() for ln in text.splitlines() if ln.strip()]
    if len(raw_lines) < 2:
        raw_lines = [s.strip() for s in re.split(r"(?<=[.!?])\s+|[,;]\s+", text.strip()) if len(s.strip()) >= 3]
    nodes = [_sanitize_mermaid_label(x) for x in raw_lines if _sanitize_mermaid_label(x)][:12]
    if not nodes:
        nodes = ["Topik Utama", "Tahap 1", "Tahap 2", "Hasil"]

    if diagram_type == "mindmap":
        root = nodes[0]
        children = nodes[1:] or ["Konsep Inti", "Contoh", "Kesimpulan"]
        lines = ["mindmap", f"  root(({root}))"]
        for ch in children:
            lines.append(f"    {ch}")
        return "\n".join(lines)

    if diagram_type == "sequence":
        lines = ["sequenceDiagram", "  participant A as Pengguna", "  participant B as Sistem"]
        for idx, step in enumerate(nodes[:8]):
            if idx % 2 == 0:
                lines.append(f"  A->>B: {step}")
            else:
                lines.append(f"  B-->>A: {step}")
        return "\n".join(lines)

    # Default: flowchart TD
    lines = ["flowchart TD"]
    for idx, label in enumerate(nodes):
        nid = f"N{idx}"
        shape = f'{nid}(["{label}"])' if idx in (0, len(nodes) - 1) else f'{nid}["{label}"]'
        lines.append(f"  {shape}")
        if idx > 0:
            lines.append(f"  N{idx - 1} --> {nid}")
    return "\n".join(lines)


def generate_diagram_code(
    text: str,
    diagram_type: str = "flowchart",
    use_gemini: bool = False,
    gemini_api_key: str | None = None,
    gemini_tier: str = "fast",
) -> dict[str, Any]:
    """Generate clean Mermaid diagram code (flowchart, mindmap, sequence) from notes or a topic."""
    cleaned = (text or "").strip()
    if len(cleaned) < 4:
        raise ValueError("Masukkan topik atau daftar poin minimal 4 karakter.")

    dtype = diagram_type.lower().strip()
    if dtype not in {"flowchart", "mindmap", "sequence"}:
        dtype = "flowchart"

    if use_gemini:
        header_hint = {
            "flowchart": "flowchart TD (gunakan label dalam tanda kutip ganda seperti A[\"Label\"])",
            "mindmap": "mindmap (gunakan root((Topik Utama)) dan indentasi 2 spasi untuk cabang)",
            "sequence": "sequenceDiagram (gunakan participant dan panah ->> / -->>)",
        }[dtype]
        prompt = (
            f"Ubah teks/topik berikut menjadi kode Mermaid `{header_hint}` yang rapi, ringkas, dan bebas syntax error.\n"
            f"Aturan PENTING:\n"
            f"- Hindari tanda kurung atau tanda kutip ganda di dalam teks label.\n"
            f"- Maksimal 12 simpul agar enak dibaca di PowerPoint.\n"
            f"- Kembalikan HANYA kode Mermaid mentah tanpa kalimat pengantar dan tanpa pagar ```.\n\n"
            f"TEKS:\n{cleaned[:5000]}"
        )
        raw, model = gemini_generate_text(
            prompt=prompt,
            system_instruction="Kamu ahli visualisasi diagram Mermaid. Balas hanya dengan kode Mermaid valid.",
            tier=gemini_tier,
            api_key=gemini_api_key,
        )
        if raw:
            code = re.sub(r"^```(?:mermaid)?\s*|\s*```$", "", raw.strip(), flags=re.IGNORECASE).strip()
            valid_starts = ("flowchart", "graph", "mindmap", "sequenceDiagram")
            if any(code.startswith(p) for p in valid_starts):
                return {"mermaid_code": code, "diagram_type": dtype, "engine": "gemini", "model": model}

    return {
        "mermaid_code": _build_offline_diagram(cleaned, dtype),
        "diagram_type": dtype,
        "engine": "builtin",
        "model": "builtin-diagram-builder",
    }


def answer_pdf_question(
    document_text: str,
    question: str,
    history: list[dict[str, str]] | None = None,
    use_gemini: bool = False,
    gemini_api_key: str | None = None,
    gemini_tier: str = "fast",
) -> dict[str, Any]:
    """Answer questions or analyze an uploaded PDF document using Gemini AI with offline retrieval fallback."""
    doc = (document_text or "").strip()
    q = (question or "").strip()
    if len(doc) < 20:
        raise ValueError("Teks dokumen PDF terlalu pendek atau belum dimuat.")
    if len(q) < 2:
        raise ValueError("Masukkan pertanyaan atau perintah analisis terlebih dahulu.")

    # Extract page-delimited chunks if present (format: --- Halaman N ---)
    page_blocks: list[tuple[int, str]] = []
    parts = re.split(r"(?:^|\n)---\s*Halaman\s*(\d+)\s*---\s*\n?", doc)
    if len(parts) >= 3:
        for i in range(1, len(parts) - 1, 2):
            pno = int(parts[i])
            txt = parts[i + 1].strip()
            if txt:
                page_blocks.append((pno, txt))
    if not page_blocks:
        page_blocks = [(1, doc)]

    # Rank relevant excerpts for long PDFs (>24k chars) so Gemini gets the most relevant pages + intro
    q_terms = {
        w.lower()
        for w in re.findall(r"[A-Za-z0-9\u0600-\u06FF]{3,}", q)
        if w.lower() not in {"apa", "yang", "dari", "dan", "untuk", "dengan", "pada", "dalam", "ini", "itu", "bagaimana", "jelaskan", "ringkas", "the", "and", "for", "what", "how"}
    }

    scored_pages: list[tuple[int, int, str]] = []
    for pno, txt in page_blocks:
        low = txt.lower()
        score = sum(low.count(t) for t in q_terms) if q_terms else 0
        scored_pages.append((score, pno, txt))

    if len(doc) <= 24000:
        context_for_ai = doc
    else:
        # Include first 2 pages (abstract/intro) + top scoring pages up to ~24k chars
        selected_nums: list[int] = []
        for pno, _ in page_blocks[:2]:
            selected_nums.append(pno)
        for _sc, pno, _ in sorted(scored_pages, key=lambda x: (-x[0], x[1])):
            if pno not in selected_nums:
                selected_nums.append(pno)
        buf_parts: list[str] = []
        total_len = 0
        page_map = {pno: txt for pno, txt in page_blocks}
        for pno in selected_nums:
            chunk = f"--- Halaman {pno} ---\n{page_map[pno]}"
            if total_len + len(chunk) > 24000 and buf_parts:
                continue
            buf_parts.append(chunk[:12000])
            total_len += len(chunk)
            if total_len >= 23000:
                break
        context_for_ai = "\n\n".join(buf_parts)

    if use_gemini:
        hist_lines: list[str] = []
        for item in (history or [])[-6:]:
            role = "Pengguna" if item.get("role") == "user" else "Asisten"
            content = str(item.get("content") or "").strip()[:500]
            if content:
                hist_lines.append(f"{role}: {content}")
        hist_block = ("\nRiwayat percakapan singkat:\n" + "\n".join(hist_lines) + "\n") if hist_lines else ""

        prompt = (
            "Kamu adalah asisten peneliti akademik yang membaca isi dokumen PDF mahasiswa.\n"
            "Jawab pertanyaan pengguna BERDASARKAN dokumen di bawah secara akurat, jelas, terstruktur (gunakan poin bila membantu), "
            "dan sertakan rujukan halaman seperti [Hal. 2] bila informasinya berasal dari halaman tertentu.\n"
            "Jika informasi tidak ditemukan di dalam dokumen, katakan secara jujur.\n"
            f"{hist_block}\n"
            f"DOKUMEN PDF:\n{context_for_ai}\n\n"
            f"PERTANYAAN PENGGUNA:\n{q}"
        )
        ans, model = gemini_generate_text(
            prompt=prompt,
            system_instruction="Jawab dalam Bahasa Indonesia yang rapi dan mudah dipahami (kecuali diminta bahasa lain). Selalu jujur merujuk teks dokumen.",
            tier=gemini_tier,
            api_key=gemini_api_key,
        )
        if ans and ans.strip():
            matched_pages = sorted({int(m) for m in re.findall(r"\[Hal\.\s*(\d+)\]", ans)})
            return {
                "answer": ans.strip(),
                "matched_pages": matched_pages,
                "engine": "gemini",
                "model": model,
            }

    # Offline smart extractive search fallback
    candidates: list[tuple[int, int, str]] = []
    for pno, txt in page_blocks:
        sents = re.split(r"(?<=[.!?])\s+|\n+", txt)
        for s in sents:
            clean_s = s.strip()
            if len(clean_s) < 25:
                continue
            low = clean_s.lower()
            hits = sum(2 if re.search(rf"\b{re.escape(t)}\b", low) else (1 if t in low else 0) for t in q_terms)
            if hits > 0 or not q_terms:
                candidates.append((hits, pno, clean_s))

    candidates.sort(key=lambda x: (-x[0], x[1]))
    top = candidates[:6]
    if not top:
        fallback_text = (
            "Tidak ditemukan kalimat yang cocok langsung dengan kata kunci pertanyaan dalam mode offline.\n"
            "💡 Tips: Aktifkan **Gemini AI** di bagian atas halaman agar AI dapat memahami konteks dan menjawab pertanyaan secara mendalam."
        )
        return {"answer": fallback_text, "matched_pages": [], "engine": "builtin", "model": "builtin-pdf-search"}

    lines = ["🔎 **Kutipan paling relevan yang ditemukan dari dokumen (Mode Offline):**", ""]
    matched_p: list[int] = []
    for _score, pno, sent in top:
        if pno not in matched_p:
            matched_p.append(pno)
        lines.append(f"• **[Hal. {pno}]** {sent}")
    lines.append("")
    lines.append("💡 Aktifkan **Gemini AI** untuk penjelasan analitis, ringkasan mendalam, atau perbandingan teori.")
    return {
        "answer": "\n".join(lines),
        "matched_pages": sorted(matched_p),
        "engine": "builtin",
        "model": "builtin-pdf-search",
    }
