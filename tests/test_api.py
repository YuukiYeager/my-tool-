"""Automated tests for MyTool Student Utility Hub endpoints."""

from __future__ import annotations

import asyncio
import io

import httpx
from PIL import Image, ImageDraw
from pypdf import PdfReader, PdfWriter

from app.main import app
from app.services.media_service import (
    detect_platform,
    get_server_cookies_txt,
    is_story_url,
    normalize_cookies_to_netscape,
)


def _request(method: str, url: str, **kwargs) -> httpx.Response:
    async def _call() -> httpx.Response:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            return await client.request(method, url, **kwargs)

    return asyncio.run(_call())


def _make_blank_pdf(num_pages: int = 1) -> bytes:
    writer = PdfWriter()
    for _ in range(num_pages):
        writer.add_blank_page(width=595, height=842)
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


def _make_sample_image(width: int = 1600, height: int = 1200, fmt: str = "PNG") -> bytes:
    img = Image.new("RGB", (width, height), color=(45, 70, 140))
    draw = ImageDraw.Draw(img)
    for i in range(0, width, 40):
        draw.line([(i, 0), (width - i, height)], fill=(220, 180, 90), width=4)
    buf = io.BytesIO()
    img.save(buf, format=fmt)
    return buf.getvalue()


def test_health_and_homepage() -> None:
    res = _request("GET", "/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["ffmpeg_available"] is True
    assert body["deno_available"] is True

    home = _request("GET", "/")
    assert home.status_code == 200
    assert "MyToolz" in home.text


def test_platform_and_story_detection() -> None:
    assert detect_platform("https://www.youtube.com/watch?v=jNQXAC9IVRw") == "YouTube"
    assert detect_platform("https://www.youtube.com/shorts/abc123") == "YouTube Shorts"
    assert detect_platform("https://www.facebook.com/reel/123456") == "Facebook Reels"
    assert detect_platform("https://www.facebook.com/stories/123456") == "Facebook Story"
    assert detect_platform("https://www.instagram.com/stories/user/123456/") == "Instagram Story"
    assert detect_platform("https://x.com/user/status/12345") == "X / Twitter"
    assert detect_platform("https://pin.it/abc123") == "Pinterest"
    assert detect_platform("https://www.reddit.com/r/python/comments/abc/") == "Reddit"
    assert is_story_url("https://www.instagram.com/stories/user/123/") is True
    assert is_story_url("https://www.youtube.com/shorts/abc123") is False


def test_pdf_merge() -> None:
    pdf1 = _make_blank_pdf(2)
    pdf2 = _make_blank_pdf(3)

    res = _request(
        "POST",
        "/api/pdf/merge",
        files=[
            ("files", ("part1.pdf", pdf1, "application/pdf")),
            ("files", ("part2.pdf", pdf2, "application/pdf")),
        ],
    )
    assert res.status_code == 200
    assert res.headers["content-type"] == "application/pdf"
    reader = PdfReader(io.BytesIO(res.content))
    assert len(reader.pages) == 5


def test_pdf_merge_requires_two_files() -> None:
    pdf1 = _make_blank_pdf(1)
    res = _request(
        "POST",
        "/api/pdf/merge",
        files=[("files", ("only1.pdf", pdf1, "application/pdf"))],
    )
    assert res.status_code == 400


def test_pdf_split() -> None:
    pdf = _make_blank_pdf(6)
    res = _request(
        "POST",
        "/api/pdf/split",
        files={"file": ("doc.pdf", pdf, "application/pdf")},
        data={"pages": "1-2, 5-6"},
    )
    assert res.status_code == 200
    assert res.headers["x-extracted-pages"] == "4"
    reader = PdfReader(io.BytesIO(res.content))
    assert len(reader.pages) == 4


def test_images_to_pdf_and_compress_pdf() -> None:
    img1 = _make_sample_image(1800, 1400, "PNG")
    img2 = _make_sample_image(1800, 1400, "PNG")

    res_pdf = _request(
        "POST",
        "/api/pdf/from-images",
        files=[
            ("files", ("note1.png", img1, "image/png")),
            ("files", ("note2.png", img2, "image/png")),
        ],
        data={"page_size": "a4"},
    )
    assert res_pdf.status_code == 200
    pdf_bytes = res_pdf.content
    assert len(PdfReader(io.BytesIO(pdf_bytes)).pages) == 2

    res_comp = _request(
        "POST",
        "/api/pdf/compress",
        files={"file": ("notes.pdf", pdf_bytes, "application/pdf")},
        data={"level": "extreme"},
    )
    assert res_comp.status_code == 200
    assert int(res_comp.headers["x-page-count"]) == 2
    assert len(res_comp.content) <= len(pdf_bytes)


def test_image_compress_and_convert() -> None:
    img_png = _make_sample_image(1600, 1200, "PNG")
    res = _request(
        "POST",
        "/api/image/compress",
        files={"file": ("photo.png", img_png, "image/png")},
        data={"output_format": "webp", "quality": "70", "max_width": "800"},
    )
    assert res.status_code == 200
    assert res.headers["content-type"] == "image/webp"
    with Image.open(io.BytesIO(res.content)) as out:
        assert out.width == 800
        assert out.height == 600


def test_qr_generate() -> None:
    res = _request(
        "POST",
        "/api/qr/generate",
        json={"text": "https://github.com/YuukiYeager/my-tool-", "box_size": 8},
    )
    assert res.status_code == 200
    assert res.headers["content-type"] == "image/png"
    with Image.open(io.BytesIO(res.content)) as qr_img:
        assert qr_img.width > 100


def test_media_inspect_rejects_invalid_url() -> None:
    res = _request("POST", "/api/media/inspect", json={"url": "not-a-valid-url"})
    assert res.status_code == 400


def test_normalize_json_cookies_to_netscape() -> None:
    sample_json = '[{"domain": ".instagram.com", "path": "/", "secure": true, "expirationDate": 1900000000, "name": "sessionid", "value": "abc123"}]'
    netscape = normalize_cookies_to_netscape(sample_json)
    assert netscape.startswith("# Netscape HTTP Cookie File")
    assert ".instagram.com\tTRUE\t/\tTRUE\t1900000000\tsessionid\tabc123" in netscape


def test_server_cookies_from_env_base64(monkeypatch) -> None:
    import base64

    raw = "# Netscape HTTP Cookie File\n.youtube.com\tTRUE\t/\tTRUE\t2000000000\tSID\ttest123\n"
    b64 = base64.b64encode(raw.encode("utf-8")).decode("ascii")
    monkeypatch.delenv("MYTOOL_COOKIES_FILE", raising=False)
    monkeypatch.delenv("MYTOOL_COOKIES_TXT", raising=False)
    monkeypatch.setenv("MYTOOL_COOKIES_B64", b64)
    loaded = get_server_cookies_txt()
    assert loaded is not None
    assert "SID\ttest123" in loaded


def test_pdf_extract_text_and_images_zip() -> None:
    img = _make_sample_image(640, 480, "PNG")
    res_pdf = _request(
        "POST",
        "/api/pdf/from-images",
        files=[("files", ("slide1.png", img, "image/png"))],
        data={"page_size": "fit"},
    )
    assert res_pdf.status_code == 200
    pdf_bytes = res_pdf.content

    res_txt = _request(
        "POST",
        "/api/pdf/extract-text",
        files={"file": ("slide.pdf", pdf_bytes, "application/pdf")},
    )
    assert res_txt.status_code == 200
    assert res_txt.json()["page_count"] == 1

    res_imgs = _request(
        "POST",
        "/api/pdf/extract-images",
        files={"file": ("slide.pdf", pdf_bytes, "application/pdf")},
    )
    assert res_imgs.status_code == 200
    assert res_imgs.headers["content-type"] == "application/zip"
    assert int(res_imgs.headers["x-image-count"]) >= 1


def test_photo_inspect_blocks_local_ssrf() -> None:
    res = _request("POST", "/api/photo/inspect", json={"url": "http://127.0.0.1:8000/"})
    assert res.status_code == 400
    res2 = _request("POST", "/api/photo/inspect", json={"url": "not-a-url"})
    assert res2.status_code == 400


def test_arabic_text_optimization_and_pdf_image_preview() -> None:
    # Presentation forms + messy punctuation spacing
    messy = "السَّلَامُ عَلَيْكُمْ ، كَيْفَ حَالُكُمْ ؟ ( مَرْحَبًا )"
    res = _request("POST", "/api/text/optimize-arabic", json={"text": messy, "reverse_visual": False})
    assert res.status_code == 200
    cleaned = res.json()["text"]
    assert "عَلَيْكُمْ، كَيْفَ" in cleaned
    assert "حَالُكُمْ؟" in cleaned
    assert "(مَرْحَبًا)" in cleaned

    # Reversed visual Arabic from PDF
    rev_res = _request("POST", "/api/text/optimize-arabic", json={"text": "ةيبرعلا", "reverse_visual": True})
    assert rev_res.status_code == 200
    assert rev_res.json()["text"] == "العربية"

    # PDF image preview endpoint
    img = _make_sample_image(300, 200, "PNG")
    res_pdf = _request(
        "POST",
        "/api/pdf/from-images",
        files=[("files", ("p.png", img, "image/png"))],
        data={"page_size": "fit"},
    )
    prev = _request(
        "POST",
        "/api/pdf/extract-images-preview",
        files={"file": ("p.pdf", res_pdf.content, "application/pdf")},
    )
    assert prev.status_code == 200
    body = prev.json()
    assert body["count"] >= 1
    assert body["images"][0]["data_url"].startswith("data:image/png;base64,")


def test_vercel_config_targets_app_main() -> None:
    import json
    from pathlib import Path

    cfg = json.loads((Path(__file__).resolve().parent.parent / "vercel.json").read_text(encoding="utf-8"))
    assert "app/main.py" in cfg.get("functions", {})
    assert "rewrites" not in cfg


def test_transcribe_audio_rejects_empty_and_handles_silent_wav() -> None:
    import wave

    res_empty = _request(
        "POST",
        "/api/transcribe/audio",
        files={"file": ("empty.wav", b"", "audio/wav")},
        data={"language": "id-ID"},
    )
    assert res_empty.status_code == 400

    # Create a valid 1-second silent PCM WAV to verify FFmpeg normalization & SpeechRecognition pipeline
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(16000)
        wf.writeframes(b"\x00\x00" * 16000)

    res_silent = _request(
        "POST",
        "/api/transcribe/audio",
        files={"file": ("silent.wav", buf.getvalue(), "audio/wav")},
        data={"language": "id-ID"},
    )
    assert res_silent.status_code == 200
    body = res_silent.json()
    assert body["language"] == "id-ID"
    assert body["duration_seconds"] >= 0.9
    assert body["full_text"] == ""


def test_audio_compress_reduces_wav_to_compact_mp3() -> None:
    import math
    import struct
    import wave

    # Generate a 3-second PCM WAV (~96 KB uncompressed)
    buf = io.BytesIO()
    sr_rate = 16000
    samples = [int(6000 * math.sin(2 * math.pi * 440 * i / sr_rate)) for i in range(sr_rate * 3)]
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr_rate)
        wf.writeframes(struct.pack("<" + "h" * len(samples), *samples))
    wav_bytes = buf.getvalue()

    res = _request(
        "POST",
        "/api/audio/compress",
        files={"file": ("kuliah.wav", wav_bytes, "audio/wav")},
        data={"level": "voice", "enhance_voice": "true"},
    )
    assert res.status_code == 200
    assert res.headers["content-type"] == "audio/mpeg"
    assert len(res.content) < len(wav_bytes)
    assert float(res.headers["x-saved-percent"]) > 50.0


def test_smart_speech_splitter_splits_at_natural_pause() -> None:
    import math
    import struct
    import tempfile
    import wave
    from pathlib import Path
    from app.services.transcribe_service import _find_smart_speech_segments

    sr_rate = 16000
    # 12s tone (speech #1) + 0.8s silence pause + 8s tone (speech #2)
    s1 = [int(8000 * math.sin(2 * math.pi * 440 * i / sr_rate)) for i in range(sr_rate * 12)]
    gap = [0] * int(sr_rate * 0.8)
    s2 = [int(8000 * math.sin(2 * math.pi * 520 * i / sr_rate)) for i in range(sr_rate * 8)]
    all_samples = s1 + gap + s2

    tmp = Path(tempfile.mktemp(suffix=".wav"))
    try:
        with wave.open(str(tmp), "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(sr_rate)
            wf.writeframes(struct.pack("<" + "h" * len(all_samples), *all_samples))
        dur, _, _, spans = _find_smart_speech_segments(tmp, min_chunk_sec=8.0, target_chunk_sec=11.0, max_chunk_sec=15.0)
        assert dur >= 20.5
        assert len(spans) == 2
        # First span should end right around the 12s pause (not mid-sentence!)
        assert 11.8 <= spans[0][1] <= 12.8
    finally:
        tmp.unlink(missing_ok=True)


def test_audio_compress_stereo_and_timeout_fallback(monkeypatch) -> None:
    import math
    import struct
    import subprocess
    import wave
    from app.services import transcribe_service

    # Generate a 3-second STEREO 44.1kHz WAV (~529 KB) and compress fast into compact MP3
    buf = io.BytesIO()
    sr_rate = 44100
    one_sec = struct.pack(
        "<" + "hh" * sr_rate,
        *(
            val
            for i in range(sr_rate)
            for val in (int(7000 * math.sin(2 * math.pi * 320 * i / sr_rate)),) * 2
        ),
    )
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr_rate)
        for _ in range(3):
            wf.writeframes(one_sec)
    stereo_wav = buf.getvalue()

    res = _request(
        "POST",
        "/api/audio/compress",
        files={"file": ("stereo_lecture.wav", stereo_wav, "audio/wav")},
        data={"level": "voice", "enhance_voice": "true"},
    )
    assert res.status_code == 200
    assert res.headers["content-type"] == "audio/mpeg"
    assert float(res.headers["x-saved-percent"]) > 80.0

    # Verify _run_ffmpeg handles TimeoutExpired gracefully instead of raising HTTP 500
    real_run = subprocess.run
    calls = {"count": 0}

    def flaky_run(cmd, *args, **kwargs):
        # Simulate timeout on the very first filter attempt (not the duration probe!)
        if "-af" in cmd and calls["count"] == 0:
            calls["count"] += 1
            raise subprocess.TimeoutExpired(cmd=cmd, timeout=1)
        return real_run(cmd, *args, **kwargs)

    monkeypatch.setattr(transcribe_service.subprocess, "run", flaky_run)
    compressed, stats = transcribe_service.compress_audio_file(
        stereo_wav, filename="stereo_lecture.wav", level="voice", enhance_voice=True
    )
    assert calls["count"] == 1
    assert len(compressed) > 128
    assert stats["enhanced"] is True


def test_transcribe_parallel_preserves_chronological_order(monkeypatch) -> None:
    import math
    import struct
    import time
    import wave
    from app.services import transcribe_service

    # Build 26s mono WAV with two clear speech blocks separated by 1s silence -> 2 parallel chunks
    sr_rate = 16000
    s1 = [int(9000 * math.sin(2 * math.pi * 300 * i / sr_rate)) for i in range(sr_rate * 12)]
    gap = [0] * sr_rate
    s2 = [int(9000 * math.sin(2 * math.pi * 420 * i / sr_rate)) for i in range(sr_rate * 12)]
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr_rate)
        wf.writeframes(struct.pack("<" + "h" * len(s1 + gap + s2), *(s1 + gap + s2)))

    # Make chunk 0 sleep slightly longer than chunk 1 to prove sorting preserves exact order!
    def fake_recognize(idx, seg_start, seg_end, pcm_slice, rate, lang, timestamp_offset):
        if idx == 0:
            time.sleep(0.08)
        return idx, {"start_sec": int(seg_start), "start": "00:00", "end": "00:12", "text": f"Kalimat bagian {idx + 1}"}, None

    monkeypatch.setattr(transcribe_service, "_recognize_single_chunk", fake_recognize)
    result = transcribe_service.transcribe_audio_file(
        buf.getvalue(),
        filename="two_parts.wav",
        language="id-ID",
        chunk_seconds=11,
        boost_audio=False,
        include_timestamps=False,
    )
    assert result["segment_count"] == 2
    assert result["full_text"] == "Kalimat bagian 1\nKalimat bagian 2"


def test_writing_summarize_endpoint() -> None:
    article = (
        "Perkembangan teknologi pembelajaran digital telah mengubah cara mahasiswa mengakses materi kuliah. "
        "Penelitian pada 120 mahasiswa menunjukkan bahwa catatan terstruktur meningkatkan daya ingat hingga 38 persen. "
        "Selain itu, metode belajar aktif seperti merangkum sendiri membantu mengurangi stres menjelang ujian akhir. "
        "Namun tantangan terbesar mahasiswa adalah distraksi notifikasi media sosial setiap beberapa menit. "
        "Oleh karena itu, teknik Pomodoro sangat direkomendasikan untuk menjaga fokus belajar harian. "
        "Kesimpulannya, kombinasi catatan ringkas dan disiplin waktu adalah kunci utama prestasi akademik."
    )
    res = _request(
        "POST",
        "/api/writing/summarize",
        json={"text": article, "length": "short", "style": "bullets"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["language"] == "id"
    assert body["engine"] == "builtin"
    assert body["stats"]["summary_words"] < body["stats"]["original_words"]
    assert body["stats"]["reduction_percent"] > 20.0
    assert len(body["keywords"]) >= 3
    assert "• " in body["summary"]

    # Reject too-short text cleanly with HTTP 400
    res_short = _request("POST", "/api/writing/summarize", json={"text": "Terlalu pendek."})
    assert res_short.status_code == 400


def test_writing_paraphrase_preserves_citations_and_quotes() -> None:
    sample = (
        'Karena penggunaan media sosial sangat banyak di kalangan mahasiswa, hal ini memiliki pengaruh yang besar '
        'terhadap cara belajar mereka (Sugiyono, 2022). Selain itu, mahasiswa bisa menggunakan internet untuk '
        '"mencari referensi ilmiah" dengan cepat. Oleh karena itu, sangat penting untuk mengatur waktu belajar.'
    )
    res1 = _request(
        "POST",
        "/api/writing/paraphrase",
        json={"text": sample, "mode": "academic", "strength": "medium", "variation": 0},
    )
    assert res1.status_code == 200
    b1 = res1.json()
    assert "(Sugiyono, 2022)" in b1["paraphrased"]
    assert '"mencari referensi ilmiah"' in b1["paraphrased"]
    assert b1["stats"]["change_percent"] > 15.0
    assert len(b1["diff_segments"]) > 0

    res2 = _request(
        "POST",
        "/api/writing/paraphrase",
        json={"text": sample, "mode": "academic", "strength": "medium", "variation": 1},
    )
    assert res2.status_code == 200
    assert res2.json()["paraphrased"] != b1["paraphrased"]


def test_writing_ai_detector_distinguishes_ai_vs_human() -> None:
    ai_essay = (
        "Dalam era digital saat ini, tidak dapat dipungkiri bahwa kecerdasan buatan memainkan peran yang sangat penting "
        "dalam berbagai aspek kehidupan manusia. Selain itu, teknologi ini memberikan dampak yang signifikan terhadap "
        "dunia pendidikan tinggi secara komprehensif. Di satu sisi, mahasiswa dapat mengakses informasi secara optimal "
        "dan meningkatkan produktivitas belajar secara efektif dan efisien. Di sisi lain, muncul tantangan dan peluang "
        "baru terkait etika akademik. Oleh karena itu, penting bagi perguruan tinggi untuk menerapkan langkah strategis "
        "yang berkelanjutan guna menavigasi kompleksitas transformasi digital ini. Kesimpulannya, sinergi antara "
        "pendidik dan teknologi menjadi kunci utama."
    )
    human_story = (
        "Minggu lalu waktu aku ngerjain tugas akhir bareng teman di perpustakaan kampus, kami sempat bingung soal data "
        "responden yang ternyata banyak kosongnya. Awalnya aku kira kuesionernya rusak, eh pas dicek ulang, Google "
        "Form-nya lupa dicentang wajib isi di nomor 7 sampai 12! Ya sudah, akhirnya kami keliling lagi ke kantin buat "
        "cari 18 mahasiswa tambahan. Capek sih, jujur, apalagi hujan deras banget sore itu. Untungnya dosen pembimbing "
        "mau kasih perpanjangan dua hari sebelum presentasi hari Jumat."
    )

    res_ai = _request("POST", "/api/writing/ai-check", json={"text": ai_essay})
    assert res_ai.status_code == 200
    b_ai = res_ai.json()
    assert b_ai["ai_probability"] >= 70
    assert b_ai["verdict_level"] == "ai"
    assert len(b_ai["indicators"]) == 5
    assert len(b_ai["sentences"]) >= 5
    assert len(b_ai["matched_phrases"]) >= 3

    res_human = _request("POST", "/api/writing/ai-check", json={"text": human_story})
    assert res_human.status_code == 200
    b_hum = res_human.json()
    assert b_hum["ai_probability"] <= 35
    assert b_hum["verdict_level"] == "human"
    assert b_hum["human_probability"] == 100 - b_hum["ai_probability"]

    # Reject too-short text cleanly with HTTP 400
    res_tiny = _request("POST", "/api/writing/ai-check", json={"text": "Halo ini pendek sekali."})
    assert res_tiny.status_code == 400


def test_gemini_endpoints_and_hybrid_integration(monkeypatch) -> None:
    from app import main as app_main
    from app.services import writing_service

    # Mock Gemini test endpoint (no network dependency in pytest)
    monkeypatch.setattr(
        app_main,
        "test_gemini_connection",
        lambda api_key=None, tier="fast": {
            "ok": True,
            "model": "gemini-3.5-flash-lite",
            "tier": tier,
            "latency_ms": 120,
            "reply": "Koneksi berhasil.",
            "server_key_configured": True,
        },
    )
    res_test = _request("POST", "/api/gemini/test", json={"tier": "fast"})
    assert res_test.status_code == 200
    assert res_test.json()["ok"] is True
    assert res_test.json()["model"] == "gemini-3.5-flash-lite"

    # Mock Gemini Vision OCR endpoint
    monkeypatch.setattr(
        app_main,
        "gemini_ocr_image",
        lambda image_bytes, mime, lang, api_key, tier: ("Catatan Kuliah Algoritma", "gemini-3.5-flash-lite"),
    )
    sample_png = _make_sample_image(200, 80, "PNG")
    res_ocr = _request(
        "POST",
        "/api/ocr/gemini",
        files={"file": ("board.png", sample_png, "image/png")},
        data={"language": "ind", "gemini_tier": "fast"},
    )
    assert res_ocr.status_code == 200
    assert res_ocr.json()["text"] == "Catatan Kuliah Algoritma"
    assert res_ocr.json()["engine"] == "gemini"

    # Mock Gemini Hybrid AI Check blending
    monkeypatch.setattr(writing_service, "resolve_gemini_key", lambda k=None: "AQ.mock_key_1234567890")
    monkeypatch.setattr(
        writing_service,
        "gemini_review_ai_style",
        lambda text, prob, language="id", api_key=None, tier="fast": (
            {
                "ai_score": 88,
                "verdict_note": "Struktur kalimat sangat simetris dan penuh frasa klise AI.",
                "tips": ["Ganti frasa klise pembuka dengan data spesifik."],
            },
            "gemini-3.5-flash-lite",
        ),
    )
    ai_sample = (
        "Dalam era digital saat ini, tidak dapat dipungkiri bahwa teknologi memainkan peran penting dalam "
        "kehidupan sehari-hari mahasiswa di kampus. Selain itu, banyak dampak signifikan yang dirasakan secara "
        "komprehensif oleh berbagai pihak di lingkungan pendidikan tinggi."
    )
    res_hybrid = _request(
        "POST",
        "/api/writing/ai-check",
        json={"text": ai_sample, "use_gemini": True, "gemini_tier": "fast"},
    )
    assert res_hybrid.status_code == 200
    hb = res_hybrid.json()
    assert hb["engine"] == "gemini-hybrid"
    assert hb["model"] == "gemini-3.5-flash-lite"
    assert "simetris" in (hb["gemini_note"] or "")


def test_auto_language_slang_bank_and_mobile_access() -> None:
    from app.services.slang_bank import detect_language_info, normalize_spoken_transcript

    # Auto language detection (Arabic, English slang, Indonesian slang, Mixed)
    assert detect_language_info("السلام عليكم ورحمة الله وبركاته هذا نص عربي")["code"] == "ar"
    assert detect_language_info("tbh I kinda wanna cram for the stats exam tonight")["code"] == "en"
    assert detect_language_info("jujurly aku mager bgt nugas matkul ini soalnya ribet")["code"] == "id"
    mixed = detect_language_info("Assalamualaikum teman-teman, hari ini kita bahas السلام عليكم di kelas")
    assert mixed["is_mixed"] is True

    # Spoken transcript cleanup preserves meaning while tidying campus/Islamic terms
    spoken = "assalamu alaikum teman teman, hari ini kita bahas mat kul dan dos bing sebelum u t s serta dead line p d f"
    cleaned_spoken = normalize_spoken_transcript(spoken)
    assert "Assalamualaikum" in cleaned_spoken
    assert "matkul" in cleaned_spoken
    assert "dosbing" in cleaned_spoken
    assert "UTS" in cleaned_spoken
    assert "PDF" in cleaned_spoken

    # Paraphraser upgrades Indonesian everyday/slang into formal academic Indonesian automatically!
    slang_text = "aku ngerasa matkul ini ribet bgt, soalnya dosennya ngomong cepet dan ga bisa diikuti."
    res_para = _request(
        "POST",
        "/api/writing/paraphrase",
        json={"text": slang_text, "mode": "academic", "strength": "strong", "language": "auto"},
    )
    assert res_para.status_code == 200
    pb = res_para.json()
    assert pb["language"] == "id"
    assert pb["language_label"] == "Indonesia"
    assert "mata kuliah" in pb["paraphrased"].lower()
    assert any(p in pb["paraphrased"].lower() for p in ("tidak dapat", "belum mampu"))
    assert "merasa" in pb["paraphrased"].lower() or "menilai" in pb["paraphrased"].lower()

    # Mobile access QR endpoint returns valid PNG data URLs
    res_mob = _request("GET", "/api/network/mobile-access")
    assert res_mob.status_code == 200
    mb = res_mob.json()
    assert mb["render_url"].startswith("https://")
    assert mb["render_qr"].startswith("data:image/png;base64,")
    assert mb["vercel_qr"].startswith("data:image/png;base64,")


def test_image_convert_single_formats_and_batch_zip() -> None:
    import zipfile

    png_rgba = io.BytesIO()
    Image.new("RGBA", (64, 40), (255, 0, 0, 0)).save(png_rgba, format="PNG")
    png_bytes = png_rgba.getvalue()

    fmts = _request("GET", "/api/image/formats").json()["formats"]
    keys = {f["key"] for f in fmts}
    assert {"png", "jpg", "webp", "bmp", "gif", "tiff", "ico", "pdf"} <= keys

    expected = {
        "jpg": "JPEG",
        "webp": "WEBP",
        "bmp": "BMP",
        "gif": "GIF",
        "tiff": "TIFF",
        "ico": "ICO",
        "png": "PNG",
    }
    for key, pil_name in expected.items():
        res = _request(
            "POST",
            "/api/image/convert",
            files=[("files", ("foto.png", png_bytes, "image/png"))],
            data={"target_format": key, "quality": "85"},
        )
        assert res.status_code == 200, (key, res.text)
        assert Image.open(io.BytesIO(res.content)).format == pil_name
        assert f".{key}" in res.headers["content-disposition"]

    # Transparent PNG -> JPG must flatten onto the chosen background color (red here)
    res = _request(
        "POST",
        "/api/image/convert",
        files=[("files", ("a.png", png_bytes, "image/png"))],
        data={"target_format": "jpg", "background": "#00FF00"},
    )
    px = Image.open(io.BytesIO(res.content)).convert("RGB").getpixel((5, 5))
    assert px[1] > 200 and px[0] < 60

    pdf_res = _request(
        "POST",
        "/api/image/convert",
        files=[("files", ("a.png", png_bytes, "image/png"))],
        data={"target_format": "pdf"},
    )
    assert pdf_res.content.startswith(b"%PDF")

    # Batch of two (+ one invalid file) -> ZIP with unique names
    res = _request(
        "POST",
        "/api/image/convert",
        files=[
            ("files", ("dup.png", png_bytes, "image/png")),
            ("files", ("dup.jpg", _make_sample_image(120, 80, "JPEG"), "image/jpeg")),
            ("files", ("rusak.png", b"not an image", "image/png")),
        ],
        data={"target_format": "webp", "max_width": "50"},
    )
    assert res.status_code == 200
    assert res.headers["content-type"] == "application/zip"
    assert res.headers["x-converted-count"] == "2"
    assert res.headers["x-failed-count"] == "1"
    with zipfile.ZipFile(io.BytesIO(res.content)) as zf:
        assert sorted(zf.namelist()) == ["dup-2.webp", "dup.webp"]
        assert Image.open(io.BytesIO(zf.read("dup.webp"))).width <= 50

    bad = _request(
        "POST",
        "/api/image/convert",
        files=[("files", ("x.png", png_bytes, "image/png"))],
        data={"target_format": "exe"},
    )
    assert bad.status_code == 400


def test_pdf_organize_reorder_rotate_and_delete() -> None:
    import json

    pdf_bytes = _make_blank_pdf(num_pages=4)
    # Keep page 3 rotated 90 deg, then page 1 rotated 180 deg (deleting pages 2 & 4)
    plan = [{"page": 3, "rotate": 90}, {"page": 1, "rotate": 180}]
    res = _request(
        "POST",
        "/api/pdf/organize",
        files=[("file", ("materi.pdf", pdf_bytes, "application/pdf"))],
        data={"plan_json": json.dumps(plan)},
    )
    assert res.status_code == 200, res.text
    assert res.headers["x-page-count"] == "2"
    reader = PdfReader(io.BytesIO(res.content))
    assert len(reader.pages) == 2
    assert reader.pages[0].rotation == 90
    assert reader.pages[1].rotation == 180

    bad = _request(
        "POST",
        "/api/pdf/organize",
        files=[("file", ("materi.pdf", pdf_bytes, "application/pdf"))],
        data={"plan_json": "[]"},
    )
    assert bad.status_code == 400


def test_study_flashcards_translate_and_outline_builtin() -> None:
    material = (
        "Fotosintesis adalah proses tumbuhan mengubah energi cahaya matahari menjadi energi kimia glukosa. "
        "Klorofil merupakan pigmen hijau pada daun yang menyerap cahaya matahari. "
        "Mitokondria: organel sel yang berfungsi menghasilkan energi ATP melalui respirasi seluler. "
        "Osmosis adalah perpindahan molekul pelarut melalui membran semipermeabel dari konsentrasi rendah ke tinggi."
    )
    fc = _request(
        "POST",
        "/api/study/flashcards",
        json={"text": material, "count": 4, "use_gemini": False},
    )
    assert fc.status_code == 200, fc.text
    fc_data = fc.json()
    assert fc_data["engine"] == "builtin"
    assert len(fc_data["cards"]) >= 3
    for card in fc_data["cards"]:
        assert card["front"] and card["back"]
        assert len(card["choices"]) == 4
        assert 0 <= card["answer_index"] < 4

    tr = _request(
        "POST",
        "/api/study/translate",
        json={"text": "Pendahuluan dan metodologi penelitian untuk mahasiswa.", "target_lang": "en", "style": "academic", "use_gemini": False},
    )
    assert tr.status_code == 200, tr.text
    tr_data = tr.json()
    assert tr_data["target_lang"] == "en"
    assert "introduction" in tr_data["translated_text"].lower()
    assert "research methodology" in tr_data["translated_text"].lower()

    ol = _request(
        "POST",
        "/api/study/outline",
        json={"topic": "Penerapan Kecerdasan Buatan dalam Pendidikan Tinggi", "doc_type": "skripsi", "use_gemini": False},
    )
    assert ol.status_code == 200, ol.text
    ol_data = ol.json()
    assert ol_data["doc_type"] == "skripsi"
    assert len(ol_data["title_suggestions"]) == 3
    assert len(ol_data["sections"]) >= 5
    assert len(ol_data["scholar_queries"]) >= 3
    assert "# Kerangka" in ol_data["markdown"]


def test_pdf_annotate_protect_unlock_and_zip_batch() -> None:
    import json
    import zipfile

    pdf_bytes = _make_blank_pdf(num_pages=2)
    sig_buf = io.BytesIO()
    Image.new("RGBA", (180, 60), (20, 40, 180, 180)).save(sig_buf, format="PNG")
    sig_bytes = sig_buf.getvalue()

    ann = _request(
        "POST",
        "/api/pdf/annotate",
        files=[
            ("file", ("surat.pdf", pdf_bytes, "application/pdf")),
            ("signature", ("ttd.png", sig_bytes, "image/png")),
        ],
        data={
            "sig_pages": "last",
            "sig_pos": "bottom-right",
            "watermark_text": "NIM 2025001",
            "add_page_numbers": "true",
            "page_num_format": "Hal {n}/{total}",
        },
    )
    assert ann.status_code == 200, ann.text
    assert ann.headers["x-page-count"] == "2"
    r_ann = PdfReader(io.BytesIO(ann.content))
    assert len(r_ann.pages) == 2
    assert "Hal 1/2" in (r_ann.pages[0].extract_text() or "")
    assert "NIM 2025001" in (r_ann.pages[1].extract_text() or "")

    # Protect then unlock
    locked = _request(
        "POST",
        "/api/pdf/protect",
        files=[("file", ("khs.pdf", pdf_bytes, "application/pdf"))],
        data={"password": "kampus2026"},
    )
    assert locked.status_code == 200, locked.text
    assert PdfReader(io.BytesIO(locked.content)).is_encrypted

    wrong = _request(
        "POST",
        "/api/pdf/unlock",
        files=[("file", ("khs.pdf", locked.content, "application/pdf"))],
        data={"password": "salah"},
    )
    assert wrong.status_code == 400

    unlocked = _request(
        "POST",
        "/api/pdf/unlock",
        files=[("file", ("khs.pdf", locked.content, "application/pdf"))],
        data={"password": "kampus2026"},
    )
    assert unlocked.status_code == 200, unlocked.text
    assert not PdfReader(io.BytesIO(unlocked.content)).is_encrypted

    # Batch rename + ZIP
    zb = _request(
        "POST",
        "/api/files/zip-batch",
        files=[
            ("files", ("a.txt", b"isi satu", "text/plain")),
            ("files", ("b.txt", b"isi dua", "text/plain")),
        ],
        data={"names_json": json.dumps(["Lampiran_01.txt", "Lampiran_02.txt"]), "zip_name": "tugas.zip"},
    )
    assert zb.status_code == 200, zb.text
    with zipfile.ZipFile(io.BytesIO(zb.content)) as zf:
        assert sorted(zf.namelist()) == ["Lampiran_01.txt", "Lampiran_02.txt"]


def test_flashcards_from_file_unlimited_and_diagram() -> None:
    txt_content = (
        "Algoritma adalah urutan langkah logis untuk menyelesaikan masalah komputasi.\n"
        "Kompleksitas Waktu merupakan ukuran jumlah operasi yang dibutuhkan algoritma terhadap ukuran input.\n"
        "Stack adalah struktur data linear dengan prinsip Last In First Out (LIFO).\n"
        "Queue merupakan struktur data linear dengan prinsip First In First Out (FIFO).\n"
        "Binary Search adalah teknik pencarian pada array terurut dengan membagi ruang pencarian menjadi dua.\n"
        "Hash Table: struktur data yang memetakan kunci ke nilai menggunakan fungsi hash untuk akses cepat."
    ).encode("utf-8")

    fc_file = _request(
        "POST",
        "/api/study/flashcards-from-file",
        files=[("file", ("materi-algo.txt", txt_content, "text/plain"))],
        data={"count": "0", "use_gemini": "false"},
    )
    assert fc_file.status_code == 200, fc_file.text
    data = fc_file.json()
    assert data["source_file"] == "materi-algo.txt"
    assert len(data["cards"]) >= 5

    # Also verify real PDF file upload into flashcards-from-file
    from app.services.doc_pdf_service import render_campus_letter_pdf

    pdf_study = render_campus_letter_pdf(
        {
            "city": "Bandung",
            "subject": "Ringkasan Basis Data",
            "recipient": "Mahasiswa",
            "body": (
                "Normalisasi Basis Data adalah proses mengorganisasi tabel untuk mengurangi redundansi data.\n\n"
                "Primary Key merupakan kolom unik yang mengidentifikasi setiap baris dalam tabel relasional.\n\n"
                "Foreign Key adalah atribut yang menghubungkan satu tabel dengan primary key tabel lainnya."
            ),
            "sender_name": "Dosen",
        }
    )
    fc_pdf = _request(
        "POST",
        "/api/study/flashcards-from-file",
        files=[("file", ("basis-data.pdf", pdf_study, "application/pdf"))],
        data={"count": "0", "use_gemini": "false"},
    )
    assert fc_pdf.status_code == 200, fc_pdf.text
    assert fc_pdf.json()["source_kind"] == "pdf"
    assert len(fc_pdf.json()["cards"]) >= 2

    diag = _request(
        "POST",
        "/api/study/diagram",
        json={"text": "Mulai\nAmbil Data\nAnalisis Statistik\nKesimpulan", "diagram_type": "mindmap", "use_gemini": False},
    )
    assert diag.status_code == 200, diag.text
    assert diag.json()["mermaid_code"].startswith("mindmap")


def test_pdf_annotate_pages_qa_docs_and_perf_headers() -> None:
    import json

    # 1. Per-page transparent PNG annotation overlay
    pdf_bytes = _make_blank_pdf(num_pages=3)
    ov_img = Image.new("RGBA", (300, 420), (0, 0, 0, 0))
    for x in range(40, 220):
        for y in range(60, 82):
            ov_img.putpixel((x, y), (250, 204, 21, 130))
    ov_buf = io.BytesIO()
    ov_img.save(ov_buf, format="PNG")

    res_ov = _request(
        "POST",
        "/api/pdf/annotate-pages",
        files=[
            ("file", ("slide-kuliah.pdf", pdf_bytes, "application/pdf")),
            ("overlays", ("page-2.png", ov_buf.getvalue(), "image/png")),
        ],
        data={"overlay_pages_json": json.dumps([2])},
    )
    assert res_ov.status_code == 200, res_ov.text
    assert res_ov.headers.get("X-Annotated-Pages") == "1"
    reader = PdfReader(io.BytesIO(res_ov.content))
    assert len(reader.pages) == 3

    # 2. PDF AI Chat Q&A (offline retrieval fallback with page citation)
    doc_text = (
        "--- Halaman 1 ---\n"
        "Penelitian ini membahas pengaruh metode belajar aktif terhadap prestasi mahasiswa informatika.\n"
        "--- Halaman 2 ---\n"
        "Metodologi penelitian menggunakan pendekatan kuantitatif eksperimental dengan sampel 120 mahasiswa semester empat.\n"
        "--- Halaman 3 ---\n"
        "Hasil analisis menunjukkan peningkatan nilai rata-rata sebesar 18 persen pada kelas eksperimen."
    )
    qa = _request(
        "POST",
        "/api/study/pdf-qa",
        json={
            "document_text": doc_text,
            "question": "Apa metodologi dan jumlah sampel penelitian ini?",
            "use_gemini": False,
        },
    )
    assert qa.status_code == 200, qa.text
    qa_data = qa.json()
    assert 2 in qa_data["matched_pages"]
    assert "120" in qa_data["answer"]

    # 3. ATS CV PDF & Official Campus Letter PDF
    cv_res = _request(
        "POST",
        "/api/docs/render-pdf",
        json={
            "doc_type": "cv",
            "filename": "cv-budi.pdf",
            "payload": {
                "full_name": "Budi Santoso",
                "headline": "Mahasiswa Teknik Informatika Semester 6",
                "email": "budi@kampus.ac.id",
                "phone": "08123456789",
                "summary": "Fokus pada pengembangan web FastAPI dan analisis data.",
                "education": "S1 Teknik Informatika - Universitas Contoh (2023 - Sekarang)\n- IPK: 3.85 / 4.00",
                "experience": "Asisten Lab Basis Data | 2025\n- Membimbing 40 mahasiswa praktikum SQL.",
                "skills": "Python, FastAPI, JavaScript, SQL, Git",
            },
        },
    )
    assert cv_res.status_code == 200, cv_res.text
    cv_reader = PdfReader(io.BytesIO(cv_res.content))
    assert len(cv_reader.pages) >= 1
    assert "BUDI SANTOSO" in (cv_reader.pages[0].extract_text() or "").upper()

    ltr_res = _request(
        "POST",
        "/api/docs/render-pdf",
        json={
            "doc_type": "letter",
            "filename": "surat-izin.pdf",
            "payload": {
                "city": "Bandung",
                "date_str": "5 Desember 2026",
                "subject": "Permohonan Izin Tidak Mengikuti Perkuliahan",
                "recipient": "Yth. Bapak/Ibu Dosen Pengampu Mata Kuliah Algoritma",
                "body": "Dengan hormat,\n\nSaya yang bertanda tangan di bawah ini memohon izin tidak dapat menghadiri perkuliahan dikarenakan sakit.",
                "sender_name": "Budi Santoso",
                "sender_nim": "230101234",
                "sender_program": "S1 Teknik Informatika",
            },
        },
    )
    assert ltr_res.status_code == 200, ltr_res.text
    ltr_reader = PdfReader(io.BytesIO(ltr_res.content))
    assert len(ltr_reader.pages) >= 1
    assert "Permohonan Izin" in (ltr_reader.pages[0].extract_text() or "")

    # 4. Performance headers: Service Worker + immutable versioned static cache
    sw = _request("GET", "/sw.js")
    assert sw.status_code == 200
    assert sw.headers.get("Service-Worker-Allowed") == "/"

    css_res = _request("GET", "/static/styles.css?v=6.0.0", headers={"Accept-Encoding": "gzip"})
    assert css_res.status_code == 200
    assert "immutable" in (css_res.headers.get("Cache-Control") or "")
    assert css_res.headers.get("Content-Encoding") == "gzip"


def test_docx_pptx_proofreader_target_kb_and_lan_relay() -> None:
    import zipfile

    # 1. Build minimal valid .docx in memory & test /api/docs/extract-docx + flashcards-from-file
    docx_buf = io.BytesIO()
    doc_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'
        "<w:p><w:r><w:t>Algoritma adalah urutan langkah logis dalam pemrograman komputer.</w:t></w:r></w:p>"
        "<w:p><w:r><w:t>Basis Data adalah kumpulan data terstruktur yang dikelola oleh DBMS.</w:t></w:r></w:p>"
        "</w:body></w:document>"
    )
    with zipfile.ZipFile(docx_buf, "w") as zf:
        zf.writestr("word/document.xml", doc_xml)
    docx_bytes = docx_buf.getvalue()

    ex = _request(
        "POST",
        "/api/docs/extract-docx",
        files=[("file", ("makalah.docx", docx_bytes, "application/vnd.openxmlformats-officedocument.wordprocessingml.document"))],
    )
    assert ex.status_code == 200, ex.text
    assert "Algoritma adalah" in ex.json()["text"]
    assert ex.json()["paragraph_count"] == 2

    fc_docx = _request(
        "POST",
        "/api/study/flashcards-from-file",
        files=[("file", ("makalah.docx", docx_bytes, "application/vnd.openxmlformats-officedocument.wordprocessingml.document"))],
        data={"count": "0", "use_gemini": "false"},
    )
    assert fc_docx.status_code == 200, fc_docx.text
    assert fc_docx.json()["source_kind"] == "docx"
    assert len(fc_docx.json()["cards"]) >= 2

    # 2. Export .PPTX from outline
    pptx_res = _request(
        "POST",
        "/api/study/outline-pptx",
        json={
            "topic": "Penerapan AI di Pendidikan Tinggi",
            "sections": [
                {"heading": "Latar Belakang", "points": ["Transformasi digital kampus", "Kebutuhan personalisasi belajar"]},
                {"heading": "Kesimpulan", "points": ["AI meningkatkan efisiensi riset mahasiswa"]},
            ],
            "theme": "indigo",
        },
    )
    assert pptx_res.status_code == 200, pptx_res.text
    with zipfile.ZipFile(io.BytesIO(pptx_res.content)) as pzf:
        names = set(pzf.namelist())
        assert "ppt/presentation.xml" in names
        assert "ppt/slides/slide1.xml" in names
        assert "ppt/slides/slide3.xml" in names

    # 3. Proofreader (offline Indonesian EYD V + spacing)
    pr = _request(
        "POST",
        "/api/writing/proofread",
        json={
            "text": "hasil analisa praktek ini menunjukkan aktifitas mahasiswa  yg tinggi,sehingga resiko gagal berkurang.",
            "use_gemini": False,
        },
    )
    assert pr.status_code == 200, pr.text
    pr_data = pr.json()
    assert pr_data["issue_count"] >= 4
    assert "analisis" in pr_data["corrected_text"]
    assert "praktik" in pr_data["corrected_text"]
    assert "aktivitas" in pr_data["corrected_text"]
    assert "risiko" in pr_data["corrected_text"]
    assert pr_data["corrected_text"].startswith("Hasil")

    # 4. Target KB auto-compression (Image & PDF)
    big_img = _make_sample_image(1200, 900, "PNG")
    img_res = _request(
        "POST",
        "/api/image/compress",
        files=[("file", ("foto.png", big_img, "image/png"))],
        data={"output_format": "jpeg", "quality": "85", "target_kb": "50"},
    )
    assert img_res.status_code == 200, img_res.text
    assert len(img_res.content) <= 50 * 1024
    assert img_res.headers.get("X-Target-Met") == "1"

    pdf_bytes = _make_blank_pdf(num_pages=2)
    pdf_res = _request(
        "POST",
        "/api/pdf/compress",
        files=[("file", ("tugas.pdf", pdf_bytes, "application/pdf"))],
        data={"level": "medium", "target_kb": "500"},
    )
    assert pdf_res.status_code == 200, pdf_res.text
    assert pdf_res.headers.get("X-Target-Met") == "1"

    # 5. LAN Quick Transfer & Sync Relay
    post_clip = _request(
        "POST",
        "/api/lan/clips",
        json={"pin": "test99", "sender": "iPad", "kind": "text", "title": "Link Jurnal", "content": "https://scholar.google.com"},
    )
    assert post_clip.status_code == 200, post_clip.text
    clip_id = post_clip.json()["item"]["id"]

    get_clips = _request("GET", "/api/lan/clips", params={"pin": "test99"})
    assert get_clips.status_code == 200
    assert any(it["id"] == clip_id for it in get_clips.json()["items"])

    del_clip = _request("DELETE", f"/api/lan/clips/{clip_id}", params={"pin": "test99"})
    assert del_clip.status_code == 200
    assert del_clip.json()["count"] == 0


