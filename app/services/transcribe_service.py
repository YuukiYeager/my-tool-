"""Audio file transcription service with FFmpeg vocal amplification, denoising, and smart chunking."""

from __future__ import annotations

import math
import shutil
import struct
import subprocess
import tempfile
import wave
from pathlib import Path

import speech_recognition as sr

from app.services.media_service import get_ffmpeg_path
from app.services.pdf_service import clean_arabic_text

SUPPORTED_LANGUAGES = {
    "id-ID": "Bahasa Indonesia",
    "en-US": "English (US)",
    "ar-SA": "Bahasa Arab (العربية)",
    "ms-MY": "Bahasa Melayu",
}

VOCAL_BOOST_FILTERS = [
    # Primary: cut AC rumble & hiss, denoise gently, dynamically boost quiet voices up to 35x
    "highpass=f=85,lowpass=f=7500,afftdn=nf=-45:nr=12,dynaudnorm=f=150:g=11:p=0.92:m=35",
    # Fallback for FFmpeg builds without afftdn
    "highpass=f=85,lowpass=f=7500,dynaudnorm=f=150:g=11:p=0.92:m=35",
]


def _format_ts(seconds: int) -> str:
    h, rem = divmod(max(0, int(seconds)), 3600)
    m, s = divmod(rem, 60)
    if h > 0:
        return f"{h:02d}:{m:02d}:{s:02d}"
    return f"{m:02d}:{s:02d}"


def _convert_to_pcm_wav(src_path: Path, dst_wav: Path, boost_audio: bool = True) -> bool:
    """Convert audio to 16kHz mono PCM WAV with optional vocal boost & noise reduction.

    Returns True if vocal boost filter was applied.
    """
    ffmpeg_exe = get_ffmpeg_path()
    if ffmpeg_exe:
        if boost_audio:
            for af in VOCAL_BOOST_FILTERS:
                cmd = [
                    ffmpeg_exe,
                    "-y",
                    "-i",
                    str(src_path),
                    "-af",
                    af,
                    "-ac",
                    "1",
                    "-ar",
                    "16000",
                    "-sample_fmt",
                    "s16",
                    str(dst_wav),
                ]
                proc = subprocess.run(cmd, capture_output=True, text=True, timeout=90)
                if proc.returncode == 0 and dst_wav.exists() and dst_wav.stat().st_size > 44:
                    return True

        # Plain conversion fallback
        cmd = [
            ffmpeg_exe,
            "-y",
            "-i",
            str(src_path),
            "-ac",
            "1",
            "-ar",
            "16000",
            "-sample_fmt",
            "s16",
            str(dst_wav),
        ]
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=90)
        if proc.returncode == 0 and dst_wav.exists() and dst_wav.stat().st_size > 44:
            return False

    # Fallback: if file is already WAV readable by Python's wave module
    if src_path.suffix.lower() == ".wav":
        try:
            with wave.open(str(src_path), "rb"):
                shutil.copyfile(src_path, dst_wav)
                return False
        except Exception:
            pass

    raise ValueError(
        "Gagal mengonversi file audio. Pastikan formatnya MP3, WAV, M4A, OGG, atau WebM yang valid "
        "(dan FFmpeg tersedia di server)."
    )


def _audio_rms(raw_pcm: bytes) -> float:
    """Compute RMS amplitude of 16-bit mono PCM bytes to skip dead-silent chunks."""
    count = len(raw_pcm) // 2
    if count == 0:
        return 0.0
    samples = struct.unpack(f"<{count}h", raw_pcm[: count * 2])
    mean_sq = sum(s * s for s in samples) / count
    return math.sqrt(mean_sq)


AUDIO_COMPRESS_PRESETS = {
    "light": {"bitrate": "96k", "channels": "1", "rate": "44100", "label": "Jernih (96 kbps)"},
    "voice": {"bitrate": "48k", "channels": "1", "rate": "24000", "label": "Hemat Suara Kuliah (48 kbps)"},
    "tiny": {"bitrate": "24k", "channels": "1", "rate": "16000", "label": "Super Kecil (24 kbps)"},
}


def compress_audio_file(
    audio_bytes: bytes,
    filename: str = "recording.mp3",
    level: str = "voice",
    enhance_voice: bool = True,
) -> tuple[bytes, dict]:
    """Compress an audio recording into compact MP3 with optional vocal boost & noise reduction."""
    if not audio_bytes:
        raise ValueError("File audio kosong.")
    if len(audio_bytes) > 100 * 1024 * 1024:
        raise ValueError("Ukuran file audio maksimal 100 MB.")

    ffmpeg_exe = get_ffmpeg_path()
    if not ffmpeg_exe:
        raise ValueError("FFmpeg tidak tersedia di server untuk mengompresi audio.")

    preset_key = level if level in AUDIO_COMPRESS_PRESETS else "voice"
    preset = AUDIO_COMPRESS_PRESETS[preset_key]
    original_size = len(audio_bytes)
    tmp_dir = Path(tempfile.mkdtemp(prefix="mytool_acomp_"))

    try:
        ext = Path(filename).suffix.lower() or ".mp3"
        src_path = tmp_dir / f"input{ext}"
        src_path.write_bytes(audio_bytes)
        dst_path = tmp_dir / "compressed.mp3"

        success = False
        if enhance_voice:
            for af in VOCAL_BOOST_FILTERS:
                cmd = [
                    ffmpeg_exe,
                    "-y",
                    "-i",
                    str(src_path),
                    "-af",
                    af,
                    "-vn",
                    "-ac",
                    preset["channels"],
                    "-ar",
                    preset["rate"],
                    "-c:a",
                    "libmp3lame",
                    "-b:a",
                    preset["bitrate"],
                    str(dst_path),
                ]
                proc = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
                if proc.returncode == 0 and dst_path.exists() and dst_path.stat().st_size > 128:
                    success = True
                    break

        if not success:
            cmd = [
                ffmpeg_exe,
                "-y",
                "-i",
                str(src_path),
                "-vn",
                "-ac",
                preset["channels"],
                "-ar",
                preset["rate"],
                "-c:a",
                "libmp3lame",
                "-b:a",
                preset["bitrate"],
                str(dst_path),
            ]
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
            if proc.returncode != 0 or not dst_path.exists() or dst_path.stat().st_size <= 128:
                raise ValueError("Gagal mengompresi file audio. Pastikan format file valid (MP3/M4A/WAV/OGG/WebM).")

        compressed_bytes = dst_path.read_bytes()
        compressed_size = len(compressed_bytes)
        saved_bytes = max(0, original_size - compressed_size)
        saved_percent = round((saved_bytes / original_size) * 100, 1) if original_size > 0 else 0.0

        stats = {
            "original_size": original_size,
            "compressed_size": compressed_size,
            "saved_bytes": saved_bytes,
            "saved_percent": saved_percent,
            "level": preset_key,
            "bitrate": preset["bitrate"],
            "enhanced": enhance_voice,
        }
        return compressed_bytes, stats
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


def transcribe_audio_file(
    audio_bytes: bytes,
    filename: str = "recording.wav",
    language: str = "id-ID",
    chunk_seconds: int = 22,
    boost_audio: bool = True,
    timestamp_offset: int = 0,
    include_timestamps: bool = True,
) -> dict:
    """Transcribe an uploaded or live-recorded audio clip into clean text segments."""
    if not audio_bytes:
        raise ValueError("File audio kosong.")
    if len(audio_bytes) > 50 * 1024 * 1024:
        raise ValueError("Ukuran file audio maksimal 50 MB.")

    lang = language if language in SUPPORTED_LANGUAGES else "id-ID"
    tmp_dir = Path(tempfile.mkdtemp(prefix="mytool_stt_"))

    try:
        ext = Path(filename).suffix.lower() or ".wav"
        src_path = tmp_dir / f"input{ext}"
        src_path.write_bytes(audio_bytes)

        wav_path = tmp_dir / "normalized.wav"
        boost_applied = _convert_to_pcm_wav(src_path, wav_path, boost_audio=boost_audio)

        with wave.open(str(wav_path), "rb") as wf:
            frames = wf.getnframes()
            rate = wf.getframerate() or 16000
            total_duration = frames / float(rate)

        if total_duration <= 0.1:
            raise ValueError("Durasi audio terlalu pendek atau tidak terbaca.")

        recognizer = sr.Recognizer()
        segments: list[dict] = []
        transcript_lines: list[str] = []

        # Shorter 22s chunks prevent Google STT degradation on long lectures (~22 min cap per upload)
        max_chunks = 60
        offset = 0.0
        chunk_idx = 0

        with sr.AudioFile(str(wav_path)) as source:
            while offset < total_duration and chunk_idx < max_chunks:
                dur = min(float(chunk_seconds), total_duration - offset)
                if dur < 0.35:
                    break
                audio_data = recognizer.record(source, duration=dur)

                # Skip completely dead-silent chunks quickly
                if _audio_rms(audio_data.get_raw_data(convert_rate=16000, convert_width=2)) < 45.0:
                    offset += dur
                    chunk_idx += 1
                    continue

                abs_start = int(timestamp_offset + offset)
                abs_end = int(timestamp_offset + offset + dur)
                start_ts = _format_ts(abs_start)
                end_ts = _format_ts(abs_end)

                try:
                    text = recognizer.recognize_google(audio_data, language=lang)
                    text = (text or "").strip()
                    if text and lang.startswith("ar"):
                        text = clean_arabic_text(text)
                    if text:
                        segments.append({"start": start_ts, "end": end_ts, "text": text})
                        line = f"[{start_ts}] {text}" if include_timestamps else text
                        transcript_lines.append(line)
                except sr.UnknownValueError:
                    pass
                except sr.RequestError as exc:
                    raise ValueError(
                        f"Layanan transkripsi online sedang tidak dapat dijangkau: {exc}"
                    ) from exc

                offset += dur
                chunk_idx += 1

        full_text = "\n".join(transcript_lines)
        words = len(full_text.split()) if full_text.strip() else 0
        return {
            "language": lang,
            "duration_seconds": round(total_duration, 1),
            "duration_string": _format_ts(int(total_duration)),
            "boost_applied": boost_applied,
            "word_count": words,
            "segment_count": len(segments),
            "segments": segments,
            "full_text": full_text,
        }
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)
