"""Unified Gemini AI integration service for MyTool using the official google-genai SDK.

Supports:
- Text generation via Interactions API (`gemini-3.5-flash-lite`, `gemini-4-hydrogen`, `gemini-4-neon`, `gemini-4-carbon`)
- Vision OCR for whiteboard/handwriting/Arabic/tables (`gemini-3.5-flash-lite` / `gemini-4-hydrogen`)
- High-accuracy Lecture Audio Transcription (`gemini-3.5-transcribe` on `v1beta`)
- Hybrid AI-detector critique & humanization coaching
- Automatic `.env` loading for local development (never committed to Git) and fast zero-stall model failover.
"""

from __future__ import annotations

import base64
import json
import os
import re
import time
from pathlib import Path
from typing import Any

from google import genai
from google.genai import types

from app.services.slang_bank import TRANSCRIBE_CUSTOM_VOCABULARY

BASE_DIR = Path(__file__).resolve().parent.parent.parent

# Fast failover model chains per user-selected tier.
# `fast` hits gemini-3.5-flash-lite first (fastest & works reliably on Free Tier).
# `balanced` prefers gemini-4-hydrogen and fails over in ~0.2s on 503 spikes.
# `pro` tries frontier Gemini 4 models first (unlocks automatically when API credits/billing are active).
GEMINI_TIER_MODELS: dict[str, tuple[str, ...]] = {
    "fast": ("gemini-3.5-flash-lite", "gemini-4-hydrogen", "gemini-3.1-flash-lite"),
    "balanced": ("gemini-4-hydrogen", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"),
    "pro": ("gemini-4-neon", "gemini-4-carbon", "gemini-4-hydrogen", "gemini-3.5-flash-lite"),
}

_ENV_LOADED = False


def load_local_dotenv() -> None:
    """Load key=value pairs from project `.env` once without overwriting existing OS environment variables."""
    global _ENV_LOADED
    if _ENV_LOADED:
        return
    _ENV_LOADED = True
    env_file = BASE_DIR / ".env"
    if not env_file.is_file():
        return
    try:
        for raw_line in env_file.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if key and key not in os.environ and val:
                os.environ[key] = val
    except OSError:
        pass


load_local_dotenv()


def resolve_gemini_key(user_key: str | None = None) -> str | None:
    """Resolve Gemini API key from explicit user input first, then server `.env` / environment."""
    load_local_dotenv()
    candidate = (user_key or "").strip() or os.environ.get("GEMINI_API_KEY", "").strip()
    return candidate if len(candidate) >= 16 else None


def has_server_gemini_key() -> bool:
    load_local_dotenv()
    return len(os.environ.get("GEMINI_API_KEY", "").strip()) >= 16


def _make_client(api_key: str, api_version: str | None = None, timeout_ms: int = 25_000) -> genai.Client:
    """Build a google-genai Client with strict timeout and single-attempt failover (prevents 503 stalls)."""
    opts_kwargs: dict[str, Any] = {
        "timeout": timeout_ms,
        "retry_options": types.HttpRetryOptions(attempts=1),
    }
    if api_version:
        opts_kwargs["api_version"] = api_version
    return genai.Client(api_key=api_key, http_options=types.HttpOptions(**opts_kwargs))


def gemini_generate_text(
    prompt: str,
    system_instruction: str | None = None,
    tier: str = "fast",
    api_key: str | None = None,
    timeout_ms: int = 28_000,
) -> tuple[str | None, str | None]:
    """Generate text using official Interactions API with automatic zero-stall failover.

    Returns (output_text, model_used) or (None, None) if unavailable.
    """
    key = resolve_gemini_key(api_key)
    if not key:
        return None, None

    tier_key = tier if tier in GEMINI_TIER_MODELS else "fast"
    client = _make_client(key, timeout_ms=timeout_ms)

    for model in GEMINI_TIER_MODELS[tier_key]:
        try:
            kwargs: dict[str, Any] = {
                "model": model,
                "input": prompt,
                "store": False,
            }
            if system_instruction:
                kwargs["system_instruction"] = system_instruction
            interaction = client.interactions.create(**kwargs)
            text = (interaction.output_text or "").strip()
            if text:
                return text, model
        except Exception:
            continue
    return None, None


def test_gemini_connection(api_key: str | None = None, tier: str = "fast") -> dict[str, Any]:
    """Verify live Gemini API connectivity and return active model & response latency."""
    key = resolve_gemini_key(api_key)
    if not key:
        raise ValueError("Gemini API Key belum dipasang. Masukkan API key terlebih dahulu.")

    tier_key = tier if tier in GEMINI_TIER_MODELS else "fast"
    client = _make_client(key, timeout_ms=15_000)
    errors: list[str] = []

    for model in GEMINI_TIER_MODELS[tier_key]:
        t0 = time.perf_counter()
        try:
            interaction = client.interactions.create(
                model=model,
                input="Balas tepat 2 kata: Koneksi berhasil.",
                store=False,
            )
            text = (interaction.output_text or "").strip()
            if text:
                latency_ms = round((time.perf_counter() - t0) * 1000)
                return {
                    "ok": True,
                    "model": model,
                    "tier": tier_key,
                    "latency_ms": latency_ms,
                    "reply": text,
                    "server_key_configured": has_server_gemini_key(),
                }
        except Exception as exc:
            errors.append(f"{model}: {str(exc)[:120]}")

    detail = errors[0] if errors else "Tidak dapat menghubungi Gemini API."
    raise ValueError(f"Gagal terhubung ke Gemini API ({detail})")


def gemini_ocr_image(
    image_bytes: bytes,
    mime_type: str = "image/png",
    language: str = "auto",
    api_key: str | None = None,
    tier: str = "fast",
) -> tuple[str, str]:
    """High-accuracy multimodal Vision OCR via Gemini (handles handwriting, whiteboards, Arabic, math, tables)."""
    if not image_bytes:
        raise ValueError("File gambar kosong.")
    if len(image_bytes) > 18 * 1024 * 1024:
        raise ValueError("Ukuran gambar maksimal 18 MB untuk Gemini OCR.")

    key = resolve_gemini_key(api_key)
    if not key:
        raise ValueError("Gemini API Key belum dikonfigurasi untuk mode Gemini Vision OCR.")

    safe_mime = mime_type if mime_type in {"image/png", "image/jpeg", "image/webp", "image/gif"} else "image/png"
    lang_hint = {
        "ind": "Bahasa Indonesia",
        "eng": "English",
        "ara": "Bahasa Arab (pertahankan urutan huruf & harakat asli dengan rapi)",
        "ind+eng": "Bahasa Indonesia dan English",
        "ara+ind": "Bahasa Arab dan Bahasa Indonesia",
    }.get(language, "otomatis sesuai bahasa asli pada gambar (Indonesia/Inggris/Arab)")

    prompt = (
        f"Ekstrak SELURUH teks yang terbaca jelas pada gambar ini secara verbatim dan akurat "
        f"(bahasa dominan: {lang_hint}). "
        f"Pertahankan struktur paragraf, daftar poin, rumus, dan tabel dengan rapi. "
        f"Abaikan logo dekoratif, watermark, atau coretan latar yang bukan teks. "
        f"Langsung tulis teks hasil ekstraksi saja tanpa kalimat pembuka, tanpa markdown fence, dan tanpa komentar tambahan."
    )

    b64_img = base64.b64encode(image_bytes).decode("utf-8")
    tier_key = tier if tier in GEMINI_TIER_MODELS else "fast"
    client = _make_client(key, timeout_ms=30_000)

    last_err = ""
    for model in GEMINI_TIER_MODELS[tier_key]:
        try:
            interaction = client.interactions.create(
                model=model,
                input=[
                    {"type": "text", "text": prompt},
                    {"type": "image", "data": b64_img, "mime_type": safe_mime},
                ],
                store=False,
            )
            text = (interaction.output_text or "").strip()
            if text:
                return text, model
        except Exception as exc:
            last_err = str(exc)[:140]
            continue

    raise ValueError(f"Gemini Vision OCR gagal memproses gambar ({last_err or 'layanan sedang sibuk'}).")


def _audio_mime_from_path(audio_path: Path) -> str:
    ext = audio_path.suffix.lower()
    return {
        ".wav": "audio/wav",
        ".mp3": "audio/mp3",
        ".m4a": "audio/mp4",
        ".ogg": "audio/ogg",
        ".webm": "audio/webm",
        ".flac": "audio/flac",
        ".aac": "audio/aac",
    }.get(ext, "audio/wav")


def gemini_transcribe_audio(
    audio_path: Path,
    language: str = "auto",
    api_key: str | None = None,
) -> tuple[str | None, str | None]:
    """Transcribe speech audio accurately via `gemini-3.5-transcribe` (v1beta) with auto-language & slang vocab.

    Uses `language_codes: []` (automatic 85+ language & code-switching detection for ID/EN/AR/campuran),
    `mode: "smart"` (clean punctuation & self-correction), and `custom_vocabulary` for everyday/slang/campus terms.
    """
    key = resolve_gemini_key(api_key)
    if not key or not audio_path.is_file():
        return None, None

    file_size = audio_path.stat().st_size
    if file_size <= 44 or file_size > 48 * 1024 * 1024:
        return None, None

    mime_type = _audio_mime_from_path(audio_path)
    lang_codes = [language] if (language and language != "auto" and "-" in language) else []

    # Primary: dedicated `gemini-3.5-transcribe` on v1beta with smart mode + slang/campus custom_vocabulary
    uploaded_file = None
    try:
        client_beta = _make_client(key, api_version="v1beta", timeout_ms=75_000)
        if file_size <= 10 * 1024 * 1024:
            ab64 = base64.b64encode(audio_path.read_bytes()).decode("utf-8")
            audio_input: list[Any] = [{"type": "audio", "data": ab64, "mime_type": mime_type}]
        else:
            uploaded_file = client_beta.files.upload(file=str(audio_path))
            audio_input = [{"type": "audio", "uri": uploaded_file.uri, "mime_type": mime_type}]

        # Try smart mode + custom vocabulary first; fall back cleanly to verbatim if needed
        configs_to_try = [
            {
                "transcription_config": {
                    "mode": "smart",
                    "language_codes": lang_codes,
                    "custom_vocabulary": TRANSCRIBE_CUSTOM_VOCABULARY,
                }
            },
            {
                "transcription_config": {
                    "language_codes": lang_codes,
                    "custom_vocabulary": TRANSCRIBE_CUSTOM_VOCABULARY,
                }
            },
        ]
        for gen_cfg in configs_to_try:
            try:
                res = client_beta.interactions.create(
                    model="gemini-3.5-transcribe",
                    input=audio_input,
                    generation_config=gen_cfg,
                    store=False,
                )
                text = (res.output_text or "").strip()
                return text, "gemini-3.5-transcribe"
            except Exception:
                continue
    except Exception:
        pass
    finally:
        if uploaded_file is not None and getattr(uploaded_file, "name", None):
            try:
                _make_client(key, api_version="v1beta", timeout_ms=10_000).files.delete(name=uploaded_file.name)
            except Exception:
                pass

    # Secondary fallback: multimodal audio understanding with gemini-3.5-flash-lite for <= 10 MB clips
    if file_size <= 10 * 1024 * 1024:
        try:
            client = _make_client(key, timeout_ms=60_000)
            ab64 = base64.b64encode(audio_path.read_bytes()).decode("utf-8")
            res = client.interactions.create(
                model="gemini-3.5-flash-lite",
                input=[
                    {
                        "type": "text",
                        "text": (
                            "Deteksi otomatis bahasa pembicara (Indonesia, Inggris, Arab, Melayu, atau campuran "
                            "termasuk bahasa sehari-hari, slang/gaul, istilah kuliah & ungkapan Arab). "
                            "Transkripsikan seluruh ucapan manusia secara akurat dengan tanda baca rapi. "
                            "Jika tidak ada suara manusia yang berbicara, balas kosong."
                        ),
                    },
                    {"type": "audio", "data": ab64, "mime_type": mime_type},
                ],
                store=False,
            )
            text = (res.output_text or "").strip()
            return text, "gemini-3.5-flash-lite"
        except Exception:
            pass

    return None, None


def gemini_review_ai_style(
    text: str,
    stylometry_ai_prob: int,
    language: str = "id",
    api_key: str | None = None,
    tier: str = "fast",
) -> tuple[dict[str, Any] | None, str | None]:
    """Use Gemini to perform a deep semantic critique for Hybrid AI Detection."""
    lang_name = "Bahasa Indonesia" if language != "en" else "English"
    prompt = (
        f"Kamu adalah editor akademik senior. Analisis apakah teks berikut berpola seperti tulisan AI (LLM) "
        f"atau tulisan manusia asli. Skor analisis stylometry awal adalah {stylometry_ai_prob}% indikasi AI.\n"
        f"Jawab HANYA dalam format JSON valid (tanpa markdown ```json) dengan struktur persis:\n"
        f'{{"ai_score": 0-100, "verdict_note": "1-2 kalimat analisis jujur dalam Bahasa Indonesia", '
        f'"tips": ["saran revisi konkret 1", "saran revisi konkret 2", "saran revisi konkret 3"]}}\n\n'
        f"Bahasa teks: {lang_name}.\nTEKS:\n{text[:12000]}"
    )
    raw_out, model = gemini_generate_text(prompt, tier=tier, api_key=api_key, timeout_ms=22_000)
    if not raw_out:
        return None, None

    cleaned = raw_out.strip()
    cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", cleaned, flags=re.IGNORECASE).strip()
    m = re.search(r"\{.*\}", cleaned, flags=re.DOTALL)
    if not m:
        return None, None
    try:
        parsed = json.loads(m.group(0))
        score = int(round(max(2, min(98, float(parsed.get("ai_score", stylometry_ai_prob))))))
        note = str(parsed.get("verdict_note", "")).strip()
        tips = [str(t).strip() for t in (parsed.get("tips") or []) if str(t).strip()][:4]
        return {"ai_score": score, "verdict_note": note, "tips": tips}, model
    except (ValueError, TypeError, json.JSONDecodeError):
        return None, None
