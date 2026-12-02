"""Audio voice-isolation (RNNoise), natural-pause transcription, and MP3 compression service."""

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

RNNOISE_MODEL_PATH = Path(__file__).resolve().parent.parent / "assets" / "rnnoise_speech.rnnn"

AUDIO_COMPRESS_PRESETS = {
    "light": {"bitrate": "96k", "channels": "1", "rate": "44100", "label": "Jernih (96 kbps)"},
    "voice": {"bitrate": "48k", "channels": "1", "rate": "24000", "label": "Hemat Suara Kuliah (48 kbps)"},
    "tiny": {"bitrate": "24k", "channels": "1", "rate": "16000", "label": "Super Kecil (24 kbps)"},
}


def _escape_ffmpeg_filter_path(path: Path) -> str:
    """Escape file paths safely for FFmpeg filtergraph arguments on Windows & Linux."""
    return str(path.resolve()).replace("\\", "/").replace(":", "\\:").replace("'", "\\'")


def _build_voice_isolation_filters() -> list[str]:
    """Return ordered FFmpeg filter chains that remove noise FIRST and leave ONLY clean human speech."""
    filters: list[str] = []
    if RNNOISE_MODEL_PATH.is_file():
        m_esc = _escape_ffmpeg_filter_path(RNNOISE_MODEL_PATH)
        # Stage 1: remove clicks & non-vocal rumble/hiss -> Stage 2: 48kHz RNNoise neural speech isolation
        # -> Stage 3: gentle residual noise tracking -> Stage 4: natural speech-only normalizer (no noise pumping!)
        filters.append(
            f"adeclick,highpass=f=100,lowpass=f=4800,aresample=48000,"
            f"arnndn=m='{m_esc}':mix=1.0,afftdn=nr=12:nf=-35:tn=1,"
            f"speechnorm=e=5:r=0.0005:l=1"
        )
        filters.append(
            f"highpass=f=100,lowpass=f=4800,aresample=48000,"
            f"arnndn=m='{m_esc}':mix=1.0,speechnorm=e=5:r=0.0005:l=1"
        )

    # Clean non-neural fallbacks if FFmpeg build lacks arnndn
    filters.append(
        "adeclick,highpass=f=100,lowpass=f=4800,afftdn=nr=16:nf=-30:tn=1,speechnorm=e=5:r=0.0005:l=1"
    )
    filters.append("highpass=f=100,lowpass=f=4800,speechnorm=e=5:r=0.0005:l=1")
    return filters


def _format_ts(seconds: int) -> str:
    h, rem = divmod(max(0, int(seconds)), 3600)
    m, s = divmod(rem, 60)
    if h > 0:
        return f"{h:02d}:{m:02d}:{s:02d}"
    return f"{m:02d}:{s:02d}"


def _convert_to_clean_speech_wav(src_path: Path, dst_wav: Path, isolate_voice: bool = True) -> bool:
    """Remove background noise and isolate clean speech into 16kHz mono 16-bit PCM WAV.

    Returns True if voice-isolation / denoising filter chain was applied.
    """
    ffmpeg_exe = get_ffmpeg_path()
    if ffmpeg_exe:
        if isolate_voice:
            for af in _build_voice_isolation_filters():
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
                proc = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
                if proc.returncode == 0 and dst_wav.exists() and dst_wav.stat().st_size > 44:
                    return True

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

    if src_path.suffix.lower() == ".wav":
        try:
            with wave.open(str(src_path), "rb"):
                shutil.copyfile(src_path, dst_wav)
                return False
        except Exception:
            pass

    raise ValueError(
        "Gagal memproses file audio. Pastikan formatnya MP3, WAV, M4A, OGG, atau WebM yang valid "
        "(dan FFmpeg tersedia di server)."
    )


def _frame_rms(pcm_slice: bytes) -> float:
    count = len(pcm_slice) // 2
    if count == 0:
        return 0.0
    samples = struct.unpack(f"<{count}h", pcm_slice[: count * 2])
    return math.sqrt(sum(s * s for s in samples) / count)


def _find_smart_speech_segments(
    wav_path: Path,
    min_chunk_sec: float = 7.0,
    target_chunk_sec: float = 14.0,
    max_chunk_sec: float = 19.0,
) -> tuple[float, int, bytes, list[tuple[float, float]]]:
    """Split noise-cleaned speech WAV cleanly at natural pauses with generous padding so zero words are lost."""
    with wave.open(str(wav_path), "rb") as wf:
        rate = wf.getframerate() or 16000
        sampwidth = wf.getsampwidth()
        channels = wf.getnchannels()
        nframes = wf.getnframes()
        raw_pcm = wf.readframes(nframes)

    total_duration = nframes / float(rate)
    if total_duration <= 0.1 or sampwidth != 2 or channels != 1:
        return total_duration, rate, raw_pcm, [(0.0, total_duration)]

    # 100ms RMS energy profile
    win_sec = 0.1
    win_bytes = int(rate * win_sec) * 2
    energies: list[float] = []
    for pos in range(0, len(raw_pcm), win_bytes):
        chunk = raw_pcm[pos : pos + win_bytes]
        if len(chunk) >= 4:
            energies.append(_frame_rms(chunk))

    if not energies:
        return total_duration, rate, raw_pcm, []

    # Entire clip is truly silent after denoising
    peak_rms = max(energies)
    if peak_rms < 75.0:
        return total_duration, rate, raw_pcm, []

    # After RNNoise, room silence sits very low (~20-90 RMS) while speech sits high (~1500-12000 RMS).
    # Keep silence threshold conservative and strictly capped below 28% of speech so quiet words are NEVER dropped!
    sorted_e = sorted(energies)
    noise_floor = sorted_e[max(0, int(len(sorted_e) * 0.05))]
    speech_ref = sorted_e[min(len(sorted_e) - 1, int(len(sorted_e) * 0.85))]
    raw_thresh = max(75.0, noise_floor * 1.35, speech_ref * 0.12)
    silence_thresh = min(raw_thresh, max(75.0, speech_ref * 0.28))

    n = len(energies)
    segments: list[tuple[float, float]] = []
    cur = 0

    while cur < n:
        # Skip pure silence before speech starts
        while cur < n and energies[cur] < silence_thresh:
            cur += 1
        if cur >= n:
            break

        seg_start = max(0, cur - 3)  # 0.3s pre-roll padding so first syllable is intact
        min_idx = min(n, cur + int(min_chunk_sec / win_sec))
        target_idx = min(n, cur + int(target_chunk_sec / win_sec))
        max_idx = min(n, cur + int(max_chunk_sec / win_sec))

        if max_idx >= n:
            end_i = n
            while end_i > cur + 3 and energies[end_i - 1] < silence_thresh:
                end_i -= 1
            seg_end = min(n, end_i + 3)
            segments.append((seg_start * win_sec, min(total_duration, seg_end * win_sec)))
            break

        # Look for a clean natural pause (>= 0.3s) between target_idx and max_idx
        cut_idx: int | None = None
        for i in range(target_idx, max_idx - 2):
            if (
                energies[i] < silence_thresh
                and energies[i + 1] < silence_thresh
                and energies[i + 2] < silence_thresh
            ):
                cut_idx = i + 1
                break

        # Or slightly earlier (>= 0.4s pause) between min_idx and target_idx
        if cut_idx is None:
            for i in range(target_idx - 1, min_idx, -1):
                if all(energies[j] < silence_thresh for j in range(i, min(n, i + 4))):
                    cut_idx = i + 2
                    break

        # Nonstop fast speaker: pick the quietest dip & give 0.4s overlap padding so no word is lost
        if cut_idx is None:
            search_lo = min(max_idx - 1, min_idx + 30)
            best_i = search_lo
            best_val = energies[search_lo]
            for i in range(search_lo, max_idx):
                if energies[i] < best_val:
                    best_val = energies[i]
                    best_i = i
            cut_idx = best_i

        seg_end = min(n, cut_idx + 4)  # 0.4s safety post-roll overlap
        segments.append((seg_start * win_sec, min(total_duration, seg_end * win_sec)))
        cur = max(cur + 1, cut_idx)

    return total_duration, rate, raw_pcm, segments


def compress_audio_file(
    audio_bytes: bytes,
    filename: str = "recording.mp3",
    level: str = "voice",
    enhance_voice: bool = True,
) -> tuple[bytes, dict]:
    """Compress audio into compact MP3, optionally isolating speech & removing background noise via RNNoise."""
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
            for af in _build_voice_isolation_filters():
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
                proc = subprocess.run(cmd, capture_output=True, text=True, timeout=150)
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
    chunk_seconds: int = 14,
    boost_audio: bool = True,
    timestamp_offset: int = 0,
    include_timestamps: bool = True,
) -> dict:
    """Clean background noise via RNNoise first, isolate human speech, and transcribe every sentence."""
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

        wav_path = tmp_dir / "clean_speech.wav"
        noise_cleaned = _convert_to_clean_speech_wav(src_path, wav_path, isolate_voice=boost_audio)

        total_duration, rate, raw_pcm, speech_spans = _find_smart_speech_segments(
            wav_path,
            min_chunk_sec=max(6.0, chunk_seconds * 0.5),
            target_chunk_sec=float(chunk_seconds),
            max_chunk_sec=float(chunk_seconds) + 5.0,
        )

        if total_duration <= 0.1:
            raise ValueError("Durasi audio terlalu pendek atau tidak terbaca.")

        recognizer = sr.Recognizer()
        segments: list[dict] = []
        transcript_lines: list[str] = []

        for seg_start, seg_end in speech_spans[:100]:
            if seg_end - seg_start < 0.3:
                continue
            b_start = int(seg_start * rate) * 2
            b_end = min(len(raw_pcm), int(seg_end * rate) * 2)
            pcm_slice = raw_pcm[b_start:b_end]
            if len(pcm_slice) < 320:
                continue

            audio_data = sr.AudioData(pcm_slice, rate, 2)
            abs_start = int(timestamp_offset + seg_start)
            abs_end = int(timestamp_offset + seg_end)
            start_ts = _format_ts(abs_start)
            end_ts = _format_ts(abs_end)

            try:
                text = recognizer.recognize_google(audio_data, language=lang)
                text = (text or "").strip()
                if text and lang.startswith("ar"):
                    text = clean_arabic_text(text)
                if text:
                    segments.append(
                        {
                            "start_sec": abs_start,
                            "start": start_ts,
                            "end": end_ts,
                            "text": text,
                        }
                    )
                    line = f"[{start_ts}] {text}" if include_timestamps else text
                    transcript_lines.append(line)
            except sr.UnknownValueError:
                pass
            except sr.RequestError as exc:
                raise ValueError(
                    f"Layanan transkripsi online sedang tidak dapat dijangkau: {exc}"
                ) from exc

        full_text = "\n".join(transcript_lines)
        words = len(full_text.split()) if full_text.strip() else 0
        return {
            "language": lang,
            "duration_seconds": round(total_duration, 1),
            "duration_string": _format_ts(int(total_duration)),
            "boost_applied": noise_cleaned,
            "word_count": words,
            "segment_count": len(segments),
            "segments": segments,
            "full_text": full_text,
        }
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)
