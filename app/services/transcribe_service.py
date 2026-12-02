"""Audio file transcription service (converts MP3/M4A/WAV/WebM/OGG via FFmpeg and transcribes in chunks)."""

from __future__ import annotations

import shutil
import subprocess
import tempfile
import wave
from pathlib import Path

import speech_recognition as sr

from app.services.media_service import get_ffmpeg_path

SUPPORTED_LANGUAGES = {
    "id-ID": "Bahasa Indonesia",
    "en-US": "English (US)",
    "ar-SA": "Bahasa Arab (العربية)",
    "ms-MY": "Bahasa Melayu",
}


def _format_ts(seconds: int) -> str:
    h, rem = divmod(max(0, int(seconds)), 3600)
    m, s = divmod(rem, 60)
    if h > 0:
        return f"{h:02d}:{m:02d}:{s:02d}"
    return f"{m:02d}:{s:02d}"


def _convert_to_pcm_wav(src_path: Path, dst_wav: Path) -> None:
    """Convert any audio format (mp3, m4a, ogg, webm, wav) into 16kHz mono 16-bit PCM WAV."""
    # If already a valid 16-bit PCM WAV, we can still normalize via ffmpeg if available
    ffmpeg_exe = get_ffmpeg_path()
    if ffmpeg_exe:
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
            return

    # Fallback: if file is already WAV and readable by Python's wave module
    if src_path.suffix.lower() == ".wav":
        try:
            with wave.open(str(src_path), "rb"):
                shutil.copyfile(src_path, dst_wav)
                return
        except Exception:
            pass

    raise ValueError(
        "Gagal mengonversi file audio. Pastikan formatnya MP3, WAV, M4A, OGG, atau WebM yang valid "
        "(dan FFmpeg tersedia di server)."
    )


def transcribe_audio_file(
    audio_bytes: bytes,
    filename: str = "recording.wav",
    language: str = "id-ID",
    chunk_seconds: int = 40,
) -> dict:
    """Transcribe an uploaded lecture audio file into timestamped text segments."""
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
        _convert_to_pcm_wav(src_path, wav_path)

        with wave.open(str(wav_path), "rb") as wf:
            frames = wf.getnframes()
            rate = wf.getframerate() or 16000
            total_duration = frames / float(rate)

        if total_duration <= 0.1:
            raise ValueError("Durasi audio terlalu pendek atau tidak terbaca.")

        recognizer = sr.Recognizer()
        segments: list[dict] = []
        transcript_lines: list[str] = []

        # Cap chunks to keep serverless/cloud requests responsive (~20 min max per file)
        max_chunks = 30
        offset = 0.0
        chunk_idx = 0

        with sr.AudioFile(str(wav_path)) as source:
            while offset < total_duration and chunk_idx < max_chunks:
                dur = min(float(chunk_seconds), total_duration - offset)
                if dur < 0.3:
                    break
                audio_data = recognizer.record(source, duration=dur)
                start_ts = _format_ts(int(offset))
                end_ts = _format_ts(int(offset + dur))
                try:
                    text = recognizer.recognize_google(audio_data, language=lang)
                    text = (text or "").strip()
                    if text:
                        segments.append({"start": start_ts, "end": end_ts, "text": text})
                        transcript_lines.append(f"[{start_ts}] {text}")
                except sr.UnknownValueError:
                    # Silence or unclear segment — skip cleanly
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
            "word_count": words,
            "segment_count": len(segments),
            "segments": segments,
            "full_text": full_text,
        }
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)
