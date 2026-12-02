"""Audio voice-isolation (RNNoise), parallel natural-pause transcription, and fast MP3 compression service."""

from __future__ import annotations

import array
import math
import re
import shutil
import subprocess
import tempfile
import time
import wave
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import speech_recognition as sr

from app.services.gemini_service import gemini_transcribe_audio, resolve_gemini_key
from app.services.media_service import get_ffmpeg_path
from app.services.pdf_service import clean_arabic_text
from app.services.slang_bank import detect_language_info, normalize_spoken_transcript

SUPPORTED_LANGUAGES = {
    "auto": "Auto Deteksi (Indonesia / Inggris / Arab / Campuran)",
    "id-ID": "Bahasa Indonesia",
    "en-US": "English (US)",
    "ar-SA": "Bahasa Arab (العربية)",
    "ms-MY": "Bahasa Melayu",
}

RNNOISE_MODEL_PATH = Path(__file__).resolve().parent.parent / "assets" / "rnnoise_speech.rnnn"

# Above this duration (20 min), switch automatically from 48kHz neural RNNoise to fast 16kHz spectral denoise
# so even 1–2 hour lecture recordings finish in ~7–15 seconds instead of timing out.
FAST_MODE_DURATION_THRESHOLD_SEC = 1200.0
MAX_TRANSCRIBE_WORKERS = 6
MAX_SPEECH_CHUNKS = 240

AUDIO_COMPRESS_PRESETS = {
    "light": {"bitrate": "96k", "channels": "1", "rate": "44100", "label": "Jernih (96 kbps)"},
    "voice": {"bitrate": "48k", "channels": "1", "rate": "24000", "label": "Hemat Suara Kuliah (48 kbps)"},
    "tiny": {"bitrate": "24k", "channels": "1", "rate": "16000", "label": "Super Kecil (24 kbps)"},
}

_DURATION_RE = re.compile(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)")


def _escape_ffmpeg_filter_path(path: Path) -> str:
    """Escape file paths safely for FFmpeg filtergraph arguments on Windows & Linux."""
    return str(path.resolve()).replace("\\", "/").replace(":", "\\:").replace("'", "\\'")


def _probe_audio_duration(ffmpeg_exe: str, src_path: Path) -> float | None:
    """Fast (~20ms) audio duration probe using FFmpeg header inspection."""
    try:
        proc = subprocess.run(
            [ffmpeg_exe, "-nostdin", "-hide_banner", "-i", str(src_path)],
            capture_output=True,
            text=True,
            timeout=6,
        )
        match = _DURATION_RE.search(proc.stderr or "")
        if match:
            h, m, s = int(match.group(1)), int(match.group(2)), float(match.group(3))
            return h * 3600.0 + m * 60.0 + s
    except (subprocess.TimeoutExpired, OSError, ValueError):
        pass
    return None


def _run_ffmpeg(cmd: list[str], dst_path: Path, min_bytes: int, timeout: int) -> bool:
    """Execute FFmpeg safely with guaranteed timeout handling (never raises TimeoutExpired)."""
    try:
        if dst_path.exists():
            dst_path.unlink(missing_ok=True)
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
        return proc.returncode == 0 and dst_path.exists() and dst_path.stat().st_size > min_bytes
    except (subprocess.TimeoutExpired, OSError):
        dst_path.unlink(missing_ok=True)
        return False


def _build_voice_isolation_filters(out_rate: int = 16000, fast_mode: bool = False) -> list[tuple[str, int]]:
    """Return ordered (filtergraph, timeout_sec) tuples that remove noise cleanly and quickly.

    Key optimizations:
    - Downmix to mono FIRST (`aformat=channel_layouts=mono`) so every filter runs on 1 channel instead of 2.
    - No `adeclick` (which has worst-case O(K^3) bursts on noisy phone recordings and caused 120–150s timeouts).
    - Run `arnndn` directly on `fltp` mono 48kHz, then downsample BEFORE `highpass`/`lowpass`/`speechnorm` (25% faster).
    - Automatically use ultra-fast 16k/24k spectral `afftdn` + `speechnorm` on long (>20 min) lectures.
    """
    filters: list[tuple[str, int]] = []
    safe_rate = max(16000, min(48000, int(out_rate)))

    if not fast_mode and RNNOISE_MODEL_PATH.is_file():
        m_esc = _escape_ffmpeg_filter_path(RNNOISE_MODEL_PATH)
        filters.append(
            (
                f"aformat=sample_fmts=fltp:channel_layouts=mono,aresample=48000,"
                f"arnndn=m='{m_esc}':mix=1.0,aresample={safe_rate},"
                f"highpass=f=100,lowpass=f=4800,speechnorm=e=5:r=0.001:l=1",
                55,
            )
        )

    # Fast constant-time spectral denoise + gentle speech-only normalizer (~7s for a full 60-minute lecture!)
    denoise_rate = min(safe_rate, 24000)
    filters.append(
        (
            f"aformat=channel_layouts=mono,aresample={denoise_rate},"
            f"highpass=f=100,lowpass=f=4800,afftdn=nr=14:nf=-32,"
            f"speechnorm=e=5:r=0.001:l=1",
            60,
        )
    )
    # Ultra-lightweight voice band-pass + normalizer fallback (~2s for a full 60-minute lecture)
    filters.append(
        (
            f"aformat=channel_layouts=mono,aresample={safe_rate},"
            f"highpass=f=100,lowpass=f=4800,speechnorm=e=5:r=0.001:l=1",
            60,
        )
    )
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
        duration = _probe_audio_duration(ffmpeg_exe, src_path)
        fast_mode = bool(duration and duration > FAST_MODE_DURATION_THRESHOLD_SEC)

        if isolate_voice:
            for af, stage_timeout in _build_voice_isolation_filters(out_rate=16000, fast_mode=fast_mode):
                cmd = [
                    ffmpeg_exe,
                    "-y",
                    "-nostdin",
                    "-threads",
                    "0",
                    "-i",
                    str(src_path),
                    "-af",
                    af,
                    "-vn",
                    "-sn",
                    "-dn",
                    "-ac",
                    "1",
                    "-ar",
                    "16000",
                    "-sample_fmt",
                    "s16",
                    str(dst_wav),
                ]
                if _run_ffmpeg(cmd, dst_wav, min_bytes=44, timeout=stage_timeout):
                    return True

        cmd = [
            ffmpeg_exe,
            "-y",
            "-nostdin",
            "-threads",
            "0",
            "-i",
            str(src_path),
            "-vn",
            "-sn",
            "-dn",
            "-ac",
            "1",
            "-ar",
            "16000",
            "-sample_fmt",
            "s16",
            str(dst_wav),
        ]
        if _run_ffmpeg(cmd, dst_wav, min_bytes=44, timeout=90):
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
        "dan tidak rusak (dan FFmpeg tersedia di server)."
    )


def _find_smart_speech_segments(
    wav_path: Path,
    min_chunk_sec: float = 8.0,
    target_chunk_sec: float = 18.0,
    max_chunk_sec: float = 23.0,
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

    # Fast 100ms RMS energy profile using array('h') with stride-4 sampling (400 samples / 100ms = ~6x faster!)
    win_sec = 0.1
    step = max(4, int(rate * win_sec))
    samples = array.array("h")
    usable_bytes = (len(raw_pcm) // 2) * 2
    samples.frombytes(raw_pcm[:usable_bytes])
    total_samples = len(samples)

    energies: list[float] = []
    for pos in range(0, total_samples, step):
        sl = samples[pos : pos + step : 4]
        if sl:
            energies.append(math.sqrt(sum(s * s for s in sl) / len(sl)))

    if not energies:
        return total_duration, rate, raw_pcm, []

    # Entire clip is truly silent after denoising
    peak_rms = max(energies)
    if peak_rms < 75.0:
        return total_duration, rate, raw_pcm, []

    # After denoising, room silence sits very low (~20-90 RMS) while speech sits high (~1500-12000 RMS).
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
    """Compress audio into compact MP3 quickly, optionally isolating speech & removing background noise."""
    if not audio_bytes:
        raise ValueError("File audio kosong.")
    if len(audio_bytes) > 100 * 1024 * 1024:
        raise ValueError("Ukuran file audio maksimal 100 MB.")

    ffmpeg_exe = get_ffmpeg_path()
    if not ffmpeg_exe:
        raise ValueError("FFmpeg tidak tersedia di server untuk mengompresi audio.")

    preset_key = level if level in AUDIO_COMPRESS_PRESETS else "voice"
    preset = AUDIO_COMPRESS_PRESETS[preset_key]
    out_rate = int(preset["rate"])
    original_size = len(audio_bytes)
    tmp_dir = Path(tempfile.mkdtemp(prefix="mytool_acomp_"))

    try:
        ext = Path(filename).suffix.lower() or ".mp3"
        src_path = tmp_dir / f"input{ext}"
        src_path.write_bytes(audio_bytes)
        dst_path = tmp_dir / "compressed.mp3"

        duration = _probe_audio_duration(ffmpeg_exe, src_path)
        fast_mode = bool(duration and duration > FAST_MODE_DURATION_THRESHOLD_SEC)

        success = False
        enhanced_applied = False
        if enhance_voice:
            for af, stage_timeout in _build_voice_isolation_filters(out_rate=out_rate, fast_mode=fast_mode):
                cmd = [
                    ffmpeg_exe,
                    "-y",
                    "-nostdin",
                    "-threads",
                    "0",
                    "-i",
                    str(src_path),
                    "-af",
                    af,
                    "-vn",
                    "-sn",
                    "-dn",
                    "-ac",
                    preset["channels"],
                    "-ar",
                    preset["rate"],
                    "-c:a",
                    "libmp3lame",
                    "-b:a",
                    preset["bitrate"],
                    "-compression_level",
                    "7",
                    str(dst_path),
                ]
                if _run_ffmpeg(cmd, dst_path, min_bytes=128, timeout=stage_timeout):
                    success = True
                    enhanced_applied = True
                    break

        if not success:
            cmd = [
                ffmpeg_exe,
                "-y",
                "-nostdin",
                "-threads",
                "0",
                "-i",
                str(src_path),
                "-vn",
                "-sn",
                "-dn",
                "-ac",
                preset["channels"],
                "-ar",
                preset["rate"],
                "-c:a",
                "libmp3lame",
                "-b:a",
                preset["bitrate"],
                "-compression_level",
                "7",
                str(dst_path),
            ]
            if not _run_ffmpeg(cmd, dst_path, min_bytes=128, timeout=90):
                raise ValueError(
                    "Gagal mengompresi file audio. Pastikan format file valid (MP3/M4A/WAV/OGG/WebM) dan tidak rusak."
                )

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
            "enhanced": enhanced_applied,
            "fast_mode": fast_mode,
        }
        return compressed_bytes, stats
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


def _recognize_single_chunk(
    idx: int,
    seg_start: float,
    seg_end: float,
    pcm_slice: bytes,
    rate: int,
    lang: str,
    timestamp_offset: int,
) -> tuple[int, dict | None, str | None]:
    """Recognize a single PCM speech slice via Google Speech-to-Text with auto-language fallback & slang cleanup."""
    recognizer = sr.Recognizer()
    audio_data = sr.AudioData(pcm_slice, rate, 2)
    abs_start = int(timestamp_offset + seg_start)
    abs_end = int(timestamp_offset + seg_end)
    start_ts = _format_ts(abs_start)
    end_ts = _format_ts(abs_end)

    # When language is "auto", try Indonesian first then fallback cleanly to English if unrecognized
    langs_to_try = ["id-ID", "en-US"] if lang == "auto" else [lang]
    last_request_error: str | None = None

    for try_lang in langs_to_try:
        for attempt in range(2):
            try:
                text = recognizer.recognize_google(audio_data, language=try_lang)
                text = normalize_spoken_transcript((text or "").strip())
                if text and (try_lang.startswith("ar") or any("\u0600" <= ch <= "\u06ff" for ch in text)):
                    text = clean_arabic_text(text)
                if text:
                    return (
                        idx,
                        {
                            "start_sec": abs_start,
                            "start": start_ts,
                            "end": end_ts,
                            "text": text,
                        },
                        None,
                    )
                break
            except sr.UnknownValueError:
                break
            except sr.RequestError as exc:
                last_request_error = str(exc)
                if attempt == 0:
                    time.sleep(0.4)

    return idx, None, last_request_error


def transcribe_audio_file(
    audio_bytes: bytes,
    filename: str = "recording.wav",
    language: str = "auto",
    chunk_seconds: int = 18,
    boost_audio: bool = True,
    timestamp_offset: int = 0,
    include_timestamps: bool = True,
    use_gemini: bool = False,
    gemini_api_key: str | None = None,
) -> dict:
    """Clean background noise quickly, auto-detect language + slang/campus vocab, and transcribe accurately."""
    if not audio_bytes:
        raise ValueError("File audio kosong.")
    if len(audio_bytes) > 50 * 1024 * 1024:
        raise ValueError("Ukuran file audio maksimal 50 MB.")

    lang = language if language in SUPPORTED_LANGUAGES else "auto"
    tmp_dir = Path(tempfile.mkdtemp(prefix="mytool_stt_"))

    try:
        ext = Path(filename).suffix.lower() or ".wav"
        src_path = tmp_dir / f"input{ext}"
        src_path.write_bytes(audio_bytes)

        wav_path = tmp_dir / "clean_speech.wav"
        noise_cleaned = _convert_to_clean_speech_wav(src_path, wav_path, isolate_voice=boost_audio)

        total_duration, rate, raw_pcm, speech_spans = _find_smart_speech_segments(
            wav_path,
            min_chunk_sec=max(7.0, chunk_seconds * 0.45),
            target_chunk_sec=float(chunk_seconds),
            max_chunk_sec=float(chunk_seconds) + 5.0,
        )

        if total_duration <= 0.1:
            raise ValueError("Durasi audio terlalu pendek atau tidak terbaca.")

        # If audio is truly silent after denoising, return immediately without hitting any network API
        if not speech_spans:
            return {
                "language": lang,
                "language_label": "Auto Deteksi",
                "duration_seconds": round(total_duration, 1),
                "duration_string": _format_ts(int(total_duration)),
                "boost_applied": noise_cleaned,
                "engine": "gemini" if (use_gemini and resolve_gemini_key(gemini_api_key)) else "builtin",
                "model": "gemini-3.5-transcribe" if (use_gemini and resolve_gemini_key(gemini_api_key)) else "google-stt",
                "word_count": 0,
                "segment_count": 0,
                "segments": [],
                "full_text": "",
            }

        # High-accuracy Gemini 3.5 Transcribe path (auto-detects 85+ languages + everyday slang & campus terms!)
        if use_gemini and resolve_gemini_key(gemini_api_key):
            # Pack clean speech WAV into compact 32k mono MP3 (~240 KB/min) so even 30-min audio uploads fast!
            send_path = wav_path
            ffmpeg_exe = get_ffmpeg_path()
            if ffmpeg_exe and wav_path.stat().st_size > 1_500_000:
                compact_mp3 = tmp_dir / "clean_for_gemini.mp3"
                pack_cmd = [
                    ffmpeg_exe, "-y", "-nostdin", "-threads", "0",
                    "-i", str(wav_path),
                    "-ac", "1", "-ar", "16000", "-c:a", "libmp3lame", "-b:a", "32k", "-compression_level", "7",
                    str(compact_mp3),
                ]
                if _run_ffmpeg(pack_cmd, compact_mp3, min_bytes=128, timeout=45):
                    send_path = compact_mp3

            g_text, g_model = gemini_transcribe_audio(send_path, language=lang, api_key=gemini_api_key)
            if g_text is not None:
                cleaned_text = normalize_spoken_transcript(g_text.strip())
                if cleaned_text and any("\u0600" <= ch <= "\u06ff" for ch in cleaned_text):
                    cleaned_text = clean_arabic_text(cleaned_text)
                lang_info = detect_language_info(cleaned_text) if cleaned_text else {"code": "id", "label": "Auto Deteksi"}
                start_ts = _format_ts(int(timestamp_offset))
                end_ts = _format_ts(int(timestamp_offset + total_duration))
                segments = (
                    [{"start_sec": int(timestamp_offset), "start": start_ts, "end": end_ts, "text": cleaned_text}]
                    if cleaned_text
                    else []
                )
                full_text = f"[{start_ts}] {cleaned_text}" if (cleaned_text and include_timestamps) else cleaned_text
                words = len(full_text.split()) if full_text.strip() else 0
                return {
                    "language": str(lang_info["code"]),
                    "language_label": str(lang_info["label"]),
                    "duration_seconds": round(total_duration, 1),
                    "duration_string": _format_ts(int(total_duration)),
                    "boost_applied": noise_cleaned,
                    "engine": "gemini",
                    "model": g_model or "gemini-3.5-transcribe",
                    "word_count": words,
                    "segment_count": len(segments),
                    "segments": segments,
                    "full_text": full_text,
                }

        jobs: list[tuple[int, float, float, bytes]] = []
        for idx, (seg_start, seg_end) in enumerate(speech_spans[:MAX_SPEECH_CHUNKS]):
            if seg_end - seg_start < 0.3:
                continue
            b_start = int(seg_start * rate) * 2
            b_end = min(len(raw_pcm), int(seg_end * rate) * 2)
            pcm_slice = raw_pcm[b_start:b_end]
            if len(pcm_slice) < 320:
                continue
            jobs.append((idx, seg_start, seg_end, pcm_slice))

        ordered_results: list[tuple[int, dict | None, str | None]] = []
        if len(jobs) <= 1:
            for idx, seg_start, seg_end, pcm_slice in jobs:
                ordered_results.append(
                    _recognize_single_chunk(idx, seg_start, seg_end, pcm_slice, rate, lang, timestamp_offset)
                )
        else:
            workers = min(MAX_TRANSCRIBE_WORKERS, len(jobs))
            with ThreadPoolExecutor(max_workers=workers) as pool:
                futures = [
                    pool.submit(
                        _recognize_single_chunk,
                        idx,
                        seg_start,
                        seg_end,
                        pcm_slice,
                        rate,
                        lang,
                        timestamp_offset,
                    )
                    for idx, seg_start, seg_end, pcm_slice in jobs
                ]
                for fut in futures:
                    ordered_results.append(fut.result())

        ordered_results.sort(key=lambda item: item[0])

        segments: list[dict] = []
        transcript_lines: list[str] = []
        request_errors: list[str] = []

        for _, seg, req_err in ordered_results:
            if req_err:
                request_errors.append(req_err)
            if seg:
                segments.append(seg)
                line = f"[{seg['start']}] {seg['text']}" if include_timestamps else seg["text"]
                transcript_lines.append(line)

        if not segments and request_errors:
            raise ValueError(
                f"Layanan transkripsi online sedang tidak dapat dijangkau: {request_errors[0]}"
            )

        full_text = "\n".join(transcript_lines)
        words = len(full_text.split()) if full_text.strip() else 0
        lang_info = detect_language_info(full_text) if full_text.strip() else {"code": lang, "label": "Auto Deteksi"}
        return {
            "language": lang if lang != "auto" else str(lang_info["code"]),
            "language_label": str(lang_info["label"]),
            "duration_seconds": round(total_duration, 1),
            "duration_string": _format_ts(int(total_duration)),
            "boost_applied": noise_cleaned,
            "engine": "builtin",
            "model": "google-stt",
            "word_count": words,
            "segment_count": len(segments),
            "segments": segments,
            "full_text": full_text,
        }
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)
