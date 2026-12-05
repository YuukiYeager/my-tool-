"""MyTool — All-in-One Student Utility Hub FastAPI application."""

from __future__ import annotations

import base64
import io
import json
import os
import shutil
import socket
import time
import uuid
import zipfile
from functools import lru_cache
from pathlib import Path
from urllib.parse import quote

from fastapi import BackgroundTasks, FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from app.services.doc_pdf_service import render_campus_letter_pdf, render_cv_ats_pdf
from app.services.office_service import build_pptx_from_outline, extract_docx_text
from app.services.gemini_service import (
    gemini_ocr_image,
    has_server_gemini_key,
    test_gemini_connection,
)
from app.services.image_service import (
    compress_image,
    convert_image_format,
    generate_qr_code,
    supported_convert_formats,
)
from app.services.media_service import (
    download_media,
    get_js_runtimes,
    has_deno,
    has_ffmpeg,
    has_server_cookies,
    inspect_media,
)
from app.services.pdf_service import (
    annotate_pdf,
    annotate_pdf_pages,
    clean_arabic_text,
    compress_pdf,
    extract_pdf_images_preview,
    extract_pdf_images_zip,
    extract_pdf_text,
    images_to_pdf,
    merge_pdfs,
    organize_pdf,
    protect_pdf,
    split_pdf,
    unlock_pdf,
)
from app.services.photo_service import download_photos_zip, fetch_single_photo, inspect_photos
from app.services.slang_bank import detect_language_info
from app.services.study_service import (
    answer_pdf_question,
    generate_academic_outline,
    generate_diagram_code,
    generate_flashcards,
    translate_academic_text,
)
from app.services.transcribe_service import compress_audio_file, transcribe_audio_file
from app.services.writing_service import detect_ai_text, paraphrase_text, proofread_text, summarize_text

BASE_DIR = Path(__file__).resolve().parent.parent
STATIC_DIR = BASE_DIR / "static"
if not STATIC_DIR.exists():
    alt_static = Path.cwd() / "static"
    if alt_static.exists():
        STATIC_DIR = alt_static

app = FastAPI(
    title="MyToolz — Student Utility Hub",
    description="All-in-one utility web app for students: PDF tools, Video Downloader (YT/IG/TikTok), Image Compressor, Citation Generator, GPA Calculator, Pomodoro, and QR Code.",
    version="2.0.0",
)

# GZip compress HTML/CSS/JS/JSON (~75-80% smaller wire size for snappy mobile/APK loads)
app.add_middleware(GZipMiddleware, minimum_size=512, compresslevel=6)


@app.middleware("http")
async def cache_control_middleware(request: Request, call_next):
    response = await call_next(request)
    path = request.url.path
    if path.startswith("/static/"):
        if "v" in request.query_params:
            response.headers.setdefault("Cache-Control", "public, max-age=31536000, immutable")
        elif path.startswith("/static/vendor/"):
            response.headers.setdefault("Cache-Control", "public, max-age=604800")
        else:
            response.headers.setdefault("Cache-Control", "public, max-age=3600")
    elif path in ("/", "/sw.js"):
        response.headers.setdefault("Cache-Control", "no-cache")
    return response


if STATIC_DIR.exists():
    app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


class MediaInspectRequest(BaseModel):
    url: str = Field(..., min_length=5)
    cookies_browser: str | None = Field(default=None)
    cookies_txt: str | None = Field(default=None)


class MediaDownloadRequest(BaseModel):
    url: str = Field(..., min_length=5)
    mode: str = Field(default="video_best")
    cookies_browser: str | None = Field(default=None)
    cookies_txt: str | None = Field(default=None)
    item_index: int | None = Field(default=None, ge=1)


class QrGenerateRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=2000)
    box_size: int = Field(default=10, ge=4, le=20)
    fill_color: str = Field(default="#111827")
    back_color: str = Field(default="#FFFFFF")


class PhotoInspectRequest(BaseModel):
    url: str = Field(..., min_length=5)
    cookies_browser: str | None = Field(default=None)
    cookies_txt: str | None = Field(default=None)


class PhotoDownloadRequest(BaseModel):
    image_url: str = Field(..., min_length=5)
    referer: str | None = Field(default=None)


class PhotoZipRequest(BaseModel):
    image_urls: list[str] = Field(..., min_length=1, max_length=25)
    referer: str | None = Field(default=None)


def _content_disposition(filename: str) -> str:
    ascii_fallback = "".join(c if 32 <= ord(c) < 127 and c not in '"\\' else "_" for c in filename)
    encoded = quote(filename)
    return f"attachment; filename=\"{ascii_fallback}\"; filename*=UTF-8''{encoded}"


@app.get("/")
async def index() -> FileResponse:
    index_file = STATIC_DIR / "index.html"
    if not index_file.exists():
        raise HTTPException(status_code=404, detail="Frontend belum tersedia.")
    return FileResponse(index_file, headers={"Cache-Control": "no-cache"})


@app.get("/sw.js")
async def service_worker() -> FileResponse:
    sw_file = STATIC_DIR / "sw.js"
    if not sw_file.exists():
        raise HTTPException(status_code=404, detail="Service Worker tidak ditemukan.")
    return FileResponse(
        sw_file,
        media_type="application/javascript",
        headers={"Cache-Control": "no-cache", "Service-Worker-Allowed": "/"},
    )


@app.get("/api/health")
async def health() -> dict:
    js_runtimes = list(get_js_runtimes().keys())
    return {
        "status": "ok",
        "app": "MyToolz — Student Utility Hub",
        "version": "7.2.2",
        "ffmpeg_available": has_ffmpeg(),
        "deno_available": bool(js_runtimes),
        "js_runtimes": js_runtimes,
        "server_cookies_configured": has_server_cookies(),
        "gemini_configured": has_server_gemini_key(),
    }


def _detect_lan_ip() -> str | None:
    """Detect local WiFi/LAN IPv4 address for direct phone access on the same network."""
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        sock.settimeout(0.5)
        try:
            sock.connect(("8.8.8.8", 80))
            ip = sock.getsockname()[0]
            if ip and not ip.startswith("127."):
                return ip
        finally:
            sock.close()
    except OSError:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if ip and not ip.startswith("127.") and not ip.startswith("169.254."):
                return ip
    except OSError:
        pass
    return None


@lru_cache(maxsize=16)
def _cached_qr_data_url(target_url: str) -> str:
    png = generate_qr_code(target_url, box_size=7, fill_color="#0f172a", back_color="#ffffff")
    return "data:image/png;base64," + base64.b64encode(png).decode("ascii")


@app.get("/api/network/mobile-access")
def api_mobile_access(request: Request) -> dict:
    """Return ready-to-scan QR codes & URLs for opening MyTool on a phone (Local WiFi + Online HTTPS)."""
    is_cloud = bool(os.environ.get("VERCEL") or os.environ.get("RENDER"))
    port = request.url.port or 8000
    lan_ip = None if is_cloud else _detect_lan_ip()
    if not lan_ip and not is_cloud:
        req_host = (request.url.hostname or "").strip()
        if req_host and req_host not in ("127.0.0.1", "localhost", "0.0.0.0", "testserver"):
            lan_ip = req_host
    local_url = f"http://{lan_ip}:{port}" if lan_ip else None

    render_url = os.environ.get("MYTOOL_RENDER_URL", "https://mytool-hub.onrender.com").strip()
    vercel_url = os.environ.get("MYTOOL_VERCEL_URL", "https://mytool-hush.vercel.app").strip()

    return {
        "is_cloud": is_cloud,
        "lan_ip": lan_ip,
        "local_url": local_url,
        "local_qr": _cached_qr_data_url(local_url) if local_url else None,
        "render_url": render_url,
        "render_qr": _cached_qr_data_url(render_url),
        "vercel_url": vercel_url,
        "vercel_qr": _cached_qr_data_url(vercel_url),
    }


@app.post("/api/pdf/merge")
async def api_pdf_merge(files: list[UploadFile] = File(...)) -> Response:
    payload: list[tuple[str, bytes]] = []
    for f in files:
        content = await f.read()
        payload.append((f.filename or "file.pdf", content))
    try:
        merged = await run_in_threadpool(merge_pdfs, payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return Response(
        content=merged,
        media_type="application/pdf",
        headers={
            "Content-Disposition": _content_disposition("merged-mytool.pdf"),
            "X-Result-Size": str(len(merged)),
        },
    )


@app.post("/api/pdf/compress")
async def api_pdf_compress(
    file: UploadFile = File(...),
    level: str = Form("medium"),
    target_kb: int = Form(0),
) -> Response:
    content = await file.read()
    try:
        compressed, stats = await run_in_threadpool(
            compress_pdf, content, level, target_kb if target_kb > 0 else None
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    stem = Path(file.filename or "document.pdf").stem
    return Response(
        content=compressed,
        media_type="application/pdf",
        headers={
            "Content-Disposition": _content_disposition(f"{stem}-compressed.pdf"),
            "X-Original-Size": str(stats["original_size"]),
            "X-Compressed-Size": str(stats["compressed_size"]),
            "X-Saved-Percent": str(stats["saved_percent"]),
            "X-Page-Count": str(stats["page_count"]),
            "X-Target-Met": "1" if stats.get("target_met", True) else "0",
        },
    )


@app.post("/api/pdf/split")
async def api_pdf_split(
    file: UploadFile = File(...),
    pages: str = Form(...),
) -> Response:
    content = await file.read()
    try:
        result, extracted_count = await run_in_threadpool(split_pdf, content, pages)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    stem = Path(file.filename or "document.pdf").stem
    return Response(
        content=result,
        media_type="application/pdf",
        headers={
            "Content-Disposition": _content_disposition(f"{stem}-pages.pdf"),
            "X-Extracted-Pages": str(extracted_count),
        },
    )


@app.post("/api/pdf/organize")
async def api_pdf_organize(
    file: UploadFile = File(...),
    plan_json: str = Form(...),
) -> Response:
    content = await file.read()
    try:
        plan = json.loads(plan_json)
        if not isinstance(plan, list):
            raise ValueError("Format daftar halaman harus berupa JSON array.")
        result, page_count = await run_in_threadpool(organize_pdf, content, plan)
    except (ValueError, json.JSONDecodeError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    stem = Path(file.filename or "document.pdf").stem
    return Response(
        content=result,
        media_type="application/pdf",
        headers={
            "Content-Disposition": _content_disposition(f"{stem}-edited.pdf"),
            "X-Page-Count": str(page_count),
        },
    )


@app.post("/api/pdf/annotate")
async def api_pdf_annotate(
    file: UploadFile = File(...),
    signature: UploadFile | None = File(None),
    sig_pages: str = Form("last"),
    sig_pos: str = Form("bottom-right"),
    sig_width: float = Form(150.0),
    watermark_text: str = Form(""),
    add_page_numbers: bool = Form(False),
    page_num_format: str = Form("Halaman {n} dari {total}"),
    page_num_pos: str = Form("bottom-center"),
) -> Response:
    pdf_bytes = await file.read()
    sig_bytes = await signature.read() if signature else None
    try:
        result, page_count = await run_in_threadpool(
            annotate_pdf,
            pdf_bytes,
            sig_bytes if sig_bytes else None,
            sig_pages,
            sig_pos,
            sig_width,
            watermark_text,
            add_page_numbers,
            page_num_format,
            page_num_pos,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    stem = Path(file.filename or "document.pdf").stem
    return Response(
        content=result,
        media_type="application/pdf",
        headers={
            "Content-Disposition": _content_disposition(f"{stem}-signed.pdf"),
            "X-Page-Count": str(page_count),
        },
    )


@app.post("/api/pdf/annotate-pages")
async def api_pdf_annotate_pages(
    file: UploadFile = File(...),
    overlays: list[UploadFile] = File(...),
    overlay_pages_json: str = Form(...),
) -> Response:
    pdf_bytes = await file.read()
    try:
        page_nums = json.loads(overlay_pages_json)
        if not isinstance(page_nums, list) or len(page_nums) != len(overlays):
            raise ValueError("Jumlah overlay tidak cocok dengan daftar nomor halaman.")
        overlay_map: dict[int, bytes] = {}
        for pno, ov in zip(page_nums, overlays):
            overlay_map[int(pno)] = await ov.read()
        result, annotated_count = await run_in_threadpool(annotate_pdf_pages, pdf_bytes, overlay_map)
    except (ValueError, TypeError, json.JSONDecodeError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    stem = Path(file.filename or "document.pdf").stem
    return Response(
        content=result,
        media_type="application/pdf",
        headers={
            "Content-Disposition": _content_disposition(f"{stem}-annotated.pdf"),
            "X-Annotated-Pages": str(annotated_count),
        },
    )


@app.post("/api/pdf/protect")
async def api_pdf_protect(
    file: UploadFile = File(...),
    password: str = Form(...),
) -> Response:
    pdf_bytes = await file.read()
    try:
        result = await run_in_threadpool(protect_pdf, pdf_bytes, password)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    stem = Path(file.filename or "document.pdf").stem
    return Response(
        content=result,
        media_type="application/pdf",
        headers={"Content-Disposition": _content_disposition(f"{stem}-locked.pdf")},
    )


@app.post("/api/pdf/unlock")
async def api_pdf_unlock(
    file: UploadFile = File(...),
    password: str = Form(...),
) -> Response:
    pdf_bytes = await file.read()
    try:
        result = await run_in_threadpool(unlock_pdf, pdf_bytes, password)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    stem = Path(file.filename or "document.pdf").stem
    return Response(
        content=result,
        media_type="application/pdf",
        headers={"Content-Disposition": _content_disposition(f"{stem}-unlocked.pdf")},
    )


def _build_zip_batch_bytes(entries: list[tuple[str, bytes]]) -> bytes:
    buf = io.BytesIO()
    used: set[str] = set()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for idx, (raw_name, data) in enumerate(entries):
            # Prevent path traversal inside ZIP
            clean_name = Path(raw_name).name or f"file-{idx + 1}"
            stem = Path(clean_name).stem or f"file-{idx + 1}"
            ext = Path(clean_name).suffix
            final_name = clean_name
            counter = 2
            while final_name.lower() in used:
                final_name = f"{stem}-{counter}{ext}"
                counter += 1
            used.add(final_name.lower())
            zf.writestr(final_name, data)
    return buf.getvalue()


@app.post("/api/files/zip-batch")
async def api_files_zip_batch(
    files: list[UploadFile] = File(...),
    names_json: str = Form("[]"),
    zip_name: str = Form("arsip-mytoolz.zip"),
) -> Response:
    if not files:
        raise HTTPException(status_code=400, detail="Pilih minimal 1 file.")
    if len(files) > 60:
        raise HTTPException(status_code=400, detail="Maksimal 60 file per arsip ZIP.")

    try:
        custom_names = json.loads(names_json)
        if not isinstance(custom_names, list):
            custom_names = []
    except json.JSONDecodeError:
        custom_names = []

    entries: list[tuple[str, bytes]] = []
    total_in = 0
    for idx, f in enumerate(files):
        data = await f.read()
        total_in += len(data)
        if total_in > 80 * 1024 * 1024:
            raise HTTPException(status_code=400, detail="Total ukuran file maksimal 80 MB.")
        raw_name = (
            str(custom_names[idx]).strip()
            if idx < len(custom_names) and str(custom_names[idx]).strip()
            else (f.filename or f"file-{idx + 1}")
        )
        entries.append((raw_name, data))

    zip_bytes = await run_in_threadpool(_build_zip_batch_bytes, entries)

    safe_zip = Path(zip_name.strip() or "arsip-mytoolz.zip").name
    if not safe_zip.lower().endswith(".zip"):
        safe_zip += ".zip"
    return Response(
        content=zip_bytes,
        media_type="application/zip",
        headers={
            "Content-Disposition": _content_disposition(safe_zip),
            "X-File-Count": str(len(files)),
        },
    )


@app.post("/api/pdf/from-images")
async def api_images_to_pdf(
    files: list[UploadFile] = File(...),
    page_size: str = Form("a4"),
) -> Response:
    payload: list[tuple[str, bytes]] = []
    for f in files:
        content = await f.read()
        payload.append((f.filename or "image.jpg", content))
    try:
        pdf_data = await run_in_threadpool(images_to_pdf, payload, page_size)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return Response(
        content=pdf_data,
        media_type="application/pdf",
        headers={
            "Content-Disposition": _content_disposition("images-to-pdf-mytool.pdf"),
            "X-Result-Size": str(len(pdf_data)),
        },
    )


@app.post("/api/media/inspect")
def api_media_inspect(req: MediaInspectRequest) -> dict:
    try:
        return inspect_media(
            req.url,
            cookies_browser=req.cookies_browser,
            cookies_txt=req.cookies_txt,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/media/download")
def api_media_download(req: MediaDownloadRequest, background_tasks: BackgroundTasks) -> FileResponse:
    try:
        temp_dir, file_path, safe_name = download_media(
            req.url,
            mode=req.mode,
            cookies_browser=req.cookies_browser,
            cookies_txt=req.cookies_txt,
            item_index=req.item_index,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    background_tasks.add_task(shutil.rmtree, temp_dir, True)
    return FileResponse(
        path=file_path,
        media_type="application/octet-stream",
        headers={"Content-Disposition": _content_disposition(safe_name)},
    )


@app.post("/api/image/compress")
async def api_image_compress(
    file: UploadFile = File(...),
    output_format: str = Form("webp"),
    quality: int = Form(75),
    max_width: int = Form(0),
    target_kb: int = Form(0),
) -> Response:
    content = await file.read()
    try:
        result, stats = await run_in_threadpool(
            compress_image,
            content,
            output_format,
            quality,
            max_width if max_width > 0 else None,
            target_kb if target_kb > 0 else None,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    stem = Path(file.filename or "image").stem
    return Response(
        content=result,
        media_type=stats["mime_type"],
        headers={
            "Content-Disposition": _content_disposition(f"{stem}-optimized{stats['extension']}"),
            "X-Original-Size": str(stats["original_size"]),
            "X-Compressed-Size": str(stats["compressed_size"]),
            "X-Saved-Percent": str(stats["saved_percent"]),
            "X-Dimensions": f"{stats['original_dimensions']} -> {stats['new_dimensions']}",
            "X-Target-Met": "1" if stats.get("target_met", True) else "0",
        },
    )


@app.get("/api/image/formats")
def api_image_formats() -> dict:
    return {"formats": supported_convert_formats()}


MAX_CONVERT_FILES = 30
MAX_CONVERT_FILE_BYTES = 30 * 1024 * 1024


def _convert_batch(
    items: list[tuple[str, bytes]],
    target_format: str,
    quality: int,
    max_width: int | None,
    background: str,
) -> tuple[list[tuple[str, bytes, dict]], list[str]]:
    converted: list[tuple[str, bytes, dict]] = []
    failed: list[str] = []
    used_names: set[str] = set()
    for filename, data in items:
        try:
            result, stats = convert_image_format(data, target_format, quality, max_width, background)
        except ValueError:
            failed.append(filename)
            continue
        stem = Path(filename or "image").stem or "image"
        name = f"{stem}{stats['extension']}"
        counter = 2
        while name.lower() in used_names:
            name = f"{stem}-{counter}{stats['extension']}"
            counter += 1
        used_names.add(name.lower())
        converted.append((name, result, stats))
    return converted, failed


@app.post("/api/image/convert")
async def api_image_convert(
    files: list[UploadFile] = File(...),
    target_format: str = Form("png"),
    quality: int = Form(90),
    max_width: int = Form(0),
    background: str = Form("#FFFFFF"),
) -> Response:
    if not files:
        raise HTTPException(status_code=400, detail="Pilih minimal 1 gambar.")
    if len(files) > MAX_CONVERT_FILES:
        raise HTTPException(status_code=400, detail=f"Maksimal {MAX_CONVERT_FILES} gambar sekali konversi.")

    items: list[tuple[str, bytes]] = []
    for f in files:
        content = await f.read()
        if len(content) > MAX_CONVERT_FILE_BYTES:
            raise HTTPException(
                status_code=400,
                detail=f"{f.filename or 'Gambar'} terlalu besar (maksimal 30 MB per file).",
            )
        items.append((f.filename or "image", content))

    converted, failed = await run_in_threadpool(
        _convert_batch, items, target_format, quality, max_width if max_width > 0 else None, background
    )
    if not converted:
        raise HTTPException(
            status_code=400,
            detail="Semua gambar gagal dikonversi. Pastikan file adalah gambar valid dan format tujuan didukung.",
        )

    headers = {
        "X-Converted-Count": str(len(converted)),
        "X-Failed-Count": str(len(failed)),
        "X-Failed-Names": quote(", ".join(failed)),
    }
    if len(converted) == 1:
        name, data, stats = converted[0]
        headers.update(
            {
                "Content-Disposition": _content_disposition(name),
                "X-Original-Size": str(stats["original_size"]),
                "X-Converted-Size": str(stats["converted_size"]),
                "X-Dimensions": f"{stats['original_dimensions']} -> {stats['new_dimensions']}",
                "X-Source-Format": stats["source_format"],
            }
        )
        return Response(content=data, media_type=stats["mime_type"], headers=headers)

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_STORED) as zf:
        for name, data, _stats in converted:
            zf.writestr(name, data)
    headers["Content-Disposition"] = _content_disposition("gambar-konversi.zip")
    headers["X-Original-Size"] = str(sum(s["original_size"] for _n, _d, s in converted))
    headers["X-Converted-Size"] = str(sum(s["converted_size"] for _n, _d, s in converted))
    return Response(content=buf.getvalue(), media_type="application/zip", headers=headers)


@app.post("/api/qr/generate")
def api_qr_generate(req: QrGenerateRequest) -> Response:
    try:
        png_bytes = generate_qr_code(
            text=req.text,
            box_size=req.box_size,
            fill_color=req.fill_color,
            back_color=req.back_color,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return Response(
        content=png_bytes,
        media_type="image/png",
        headers={"Content-Disposition": _content_disposition("qrcode-mytool.png")},
    )


@app.post("/api/pdf/extract-text")
async def api_pdf_extract_text(
    file: UploadFile = File(...),
    optimize_arabic: bool = Form(True),
) -> dict:
    content = await file.read()
    try:
        return await run_in_threadpool(extract_pdf_text, content, optimize_arabic)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/pdf/extract-images-preview")
async def api_pdf_extract_images_preview(file: UploadFile = File(...)) -> dict:
    content = await file.read()
    try:
        items = await run_in_threadpool(extract_pdf_images_preview, content)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"count": len(items), "images": items}


class ArabicOptimizeRequest(BaseModel):
    text: str = Field(..., max_length=200000)
    reverse_visual: bool = Field(default=False)


@app.post("/api/text/optimize-arabic")
def api_optimize_arabic(req: ArabicOptimizeRequest) -> dict:
    cleaned = clean_arabic_text(req.text, reverse_visual=req.reverse_visual)
    return {"text": cleaned}


@app.post("/api/pdf/extract-images")
async def api_pdf_extract_images(file: UploadFile = File(...)) -> Response:
    content = await file.read()
    try:
        zip_bytes, count = await run_in_threadpool(extract_pdf_images_zip, content)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    stem = Path(file.filename or "document").stem
    return Response(
        content=zip_bytes,
        media_type="application/zip",
        headers={
            "Content-Disposition": _content_disposition(f"{stem}-images.zip"),
            "X-Image-Count": str(count),
        },
    )


@app.post("/api/photo/inspect")
def api_photo_inspect(req: PhotoInspectRequest) -> dict:
    try:
        return inspect_photos(
            req.url,
            cookies_browser=req.cookies_browser,
            cookies_txt=req.cookies_txt,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/photo/proxy")
def api_photo_proxy(url: str, referer: str | None = None) -> Response:
    """Proxy remote images for clean preview thumbnails without hotlink/CORS issues."""
    try:
        data, mime, _ = fetch_single_photo(url, referer=referer)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return Response(content=data, media_type=mime, headers={"Cache-Control": "public, max-age=600"})


@app.post("/api/photo/download")
def api_photo_download(req: PhotoDownloadRequest) -> Response:
    try:
        data, mime, fname = fetch_single_photo(req.image_url, referer=req.referer)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return Response(
        content=data,
        media_type=mime,
        headers={"Content-Disposition": _content_disposition(fname)},
    )


@app.post("/api/photo/download-zip")
def api_photo_download_zip(req: PhotoZipRequest) -> Response:
    try:
        zip_bytes = download_photos_zip(req.image_urls, referer=req.referer)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return Response(
        content=zip_bytes,
        media_type="application/zip",
        headers={"Content-Disposition": _content_disposition("photos-mytool.zip")},
    )


@app.post("/api/transcribe/audio")
async def api_transcribe_audio(
    file: UploadFile = File(...),
    language: str = Form("auto"),
    boost_audio: bool = Form(True),
    timestamp_offset: int = Form(0),
    include_timestamps: bool = Form(True),
    use_gemini: bool = Form(False),
    gemini_api_key: str | None = Form(None),
) -> dict:
    content = await file.read()
    try:
        return await run_in_threadpool(
            transcribe_audio_file,
            content,
            file.filename or "recording.wav",
            language,
            18,
            boost_audio,
            timestamp_offset,
            include_timestamps,
            use_gemini,
            gemini_api_key,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/audio/compress")
async def api_audio_compress(
    file: UploadFile = File(...),
    level: str = Form("voice"),
    enhance_voice: bool = Form(True),
) -> Response:
    content = await file.read()
    try:
        compressed, stats = await run_in_threadpool(
            compress_audio_file,
            content,
            file.filename or "recording.mp3",
            level,
            enhance_voice,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    stem = Path(file.filename or "audio").stem
    return Response(
        content=compressed,
        media_type="audio/mpeg",
        headers={
            "Content-Disposition": _content_disposition(f"{stem}-hemat.mp3"),
            "X-Original-Size": str(stats["original_size"]),
            "X-Compressed-Size": str(stats["compressed_size"]),
            "X-Saved-Percent": str(stats["saved_percent"]),
            "X-Bitrate": stats["bitrate"],
            "X-Enhanced": "1" if stats.get("enhanced") else "0",
        },
    )


class GeminiTestRequest(BaseModel):
    api_key: str | None = Field(default=None, max_length=200)
    tier: str = Field(default="fast")


class SummarizeRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=200000)
    length: str = Field(default="medium")
    style: str = Field(default="bullets")
    language: str = Field(default="auto")
    use_gemini: bool = Field(default=False)
    gemini_api_key: str | None = Field(default=None, max_length=200)
    gemini_tier: str = Field(default="fast")


class ParaphraseRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=200000)
    mode: str = Field(default="academic")
    strength: str = Field(default="medium")
    language: str = Field(default="auto")
    variation: int = Field(default=0, ge=0, le=999)
    use_gemini: bool = Field(default=False)
    gemini_api_key: str | None = Field(default=None, max_length=200)
    gemini_tier: str = Field(default="fast")


class AiCheckRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=200000)
    language: str = Field(default="auto")
    use_gemini: bool = Field(default=False)
    gemini_api_key: str | None = Field(default=None, max_length=200)
    gemini_tier: str = Field(default="fast")


@app.post("/api/gemini/test")
def api_gemini_test(req: GeminiTestRequest) -> dict:
    try:
        return test_gemini_connection(api_key=req.api_key, tier=req.tier)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/ocr/gemini")
async def api_ocr_gemini(
    file: UploadFile = File(...),
    language: str = Form("auto"),
    gemini_api_key: str | None = Form(None),
    gemini_tier: str = Form("fast"),
) -> dict:
    content = await file.read()
    mime = file.content_type or "image/png"
    try:
        text, model = await run_in_threadpool(
            gemini_ocr_image,
            content,
            mime,
            language,
            gemini_api_key,
            gemini_tier,
        )
        if text and ("ara" in language or any("\u0600" <= ch <= "\u06ff" for ch in text)):
            text = clean_arabic_text(text)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    lang_info = detect_language_info(text) if text.strip() else {"code": "id", "label": "Auto Deteksi"}
    return {
        "text": text,
        "engine": "gemini",
        "model": model,
        "language": str(lang_info["code"]),
        "language_label": str(lang_info["label"]),
        "word_count": len(text.split()) if text.strip() else 0,
    }


@app.post("/api/writing/summarize")
def api_writing_summarize(req: SummarizeRequest) -> dict:
    try:
        return summarize_text(
            text=req.text,
            length=req.length,
            style=req.style,
            language=req.language,
            use_gemini=req.use_gemini,
            gemini_api_key=req.gemini_api_key,
            gemini_tier=req.gemini_tier,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/writing/paraphrase")
def api_writing_paraphrase(req: ParaphraseRequest) -> dict:
    try:
        return paraphrase_text(
            text=req.text,
            mode=req.mode,
            strength=req.strength,
            language=req.language,
            variation=req.variation,
            use_gemini=req.use_gemini,
            gemini_api_key=req.gemini_api_key,
            gemini_tier=req.gemini_tier,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


class FlashcardRequest(BaseModel):
    text: str = Field(..., min_length=20)
    count: int = Field(default=0, ge=0, le=80)
    use_gemini: bool = Field(default=False)
    gemini_api_key: str | None = Field(default=None)
    gemini_tier: str = Field(default="fast")


class DiagramRequest(BaseModel):
    text: str = Field(..., min_length=4)
    diagram_type: str = Field(default="flowchart")
    use_gemini: bool = Field(default=False)
    gemini_api_key: str | None = Field(default=None)
    gemini_tier: str = Field(default="fast")


class TranslateRequest(BaseModel):
    text: str = Field(..., min_length=1)
    target_lang: str = Field(default="en")
    style: str = Field(default="academic")
    use_gemini: bool = Field(default=False)
    gemini_api_key: str | None = Field(default=None)
    gemini_tier: str = Field(default="fast")


class OutlineRequest(BaseModel):
    topic: str = Field(..., min_length=4)
    doc_type: str = Field(default="makalah")
    detail_level: str = Field(default="lengkap")
    use_gemini: bool = Field(default=False)
    gemini_api_key: str | None = Field(default=None)
    gemini_tier: str = Field(default="fast")


@app.post("/api/study/flashcards")
def api_study_flashcards(req: FlashcardRequest) -> dict:
    try:
        return generate_flashcards(
            text=req.text,
            count=req.count,
            use_gemini=req.use_gemini,
            gemini_api_key=req.gemini_api_key,
            gemini_tier=req.gemini_tier,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/study/flashcards-from-file")
async def api_study_flashcards_from_file(
    file: UploadFile = File(...),
    count: int = Form(0),
    use_gemini: bool = Form(True),
    gemini_api_key: str | None = Form(None),
    gemini_tier: str = Form("fast"),
) -> dict:
    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="File kosong.")
    if len(raw) > 25 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Ukuran file maksimal 25 MB.")

    fname = (file.filename or "materi").strip()
    ext = Path(fname).suffix.lower()
    mime = (file.content_type or "").lower()
    extracted = ""
    source_kind = "text"

    try:
        if ext == ".pdf" or mime == "application/pdf":
            source_kind = "pdf"
            pdf_res = await run_in_threadpool(extract_pdf_text, raw)
            extracted = (pdf_res.get("full_text") or pdf_res.get("text") or "").strip()
            if len(extracted) < 20:
                raise ValueError(
                    "PDF ini tidak memiliki teks yang bisa dipilih (kemungkinan hasil scan gambar). "
                    "Buka menu OCR (Ambil Teks dari Gambar/PDF) dulu, lalu kirim hasilnya ke Flashcard!"
                )
        elif ext == ".docx" or "wordprocessingml" in mime:
            source_kind = "docx"
            docx_res = await run_in_threadpool(extract_docx_text, raw)
            extracted = (docx_res.get("text") or "").strip()
        elif mime.startswith("image/") or ext in {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".gif"}:
            source_kind = "image"
            if not use_gemini and not has_server_gemini_key() and not (gemini_api_key and len(gemini_api_key.strip()) >= 16):
                raise ValueError("Membaca gambar langsung di Flashcard membutuhkan Gemini AI aktif (atau gunakan menu OCR).")
            extracted, _ocr_model = await run_in_threadpool(
                gemini_ocr_image, raw, mime or "image/png", "auto", gemini_api_key, gemini_tier
            )
        else:
            extracted = raw.decode("utf-8", errors="ignore").strip()

        if len(extracted) < 20:
            raise ValueError("Isi teks yang terbaca dari file terlalu pendek (minimal 20 karakter).")

        result = await run_in_threadpool(
            generate_flashcards,
            extracted,
            count,
            use_gemini,
            gemini_api_key,
            gemini_tier,
        )
        result["source_file"] = fname
        result["source_kind"] = source_kind
        result["extracted_chars"] = len(extracted)
        return result
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/study/diagram")
def api_study_diagram(req: DiagramRequest) -> dict:
    try:
        return generate_diagram_code(
            text=req.text,
            diagram_type=req.diagram_type,
            use_gemini=req.use_gemini,
            gemini_api_key=req.gemini_api_key,
            gemini_tier=req.gemini_tier,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/study/translate")
def api_study_translate(req: TranslateRequest) -> dict:
    try:
        return translate_academic_text(
            text=req.text,
            target_lang=req.target_lang,
            style=req.style,
            use_gemini=req.use_gemini,
            gemini_api_key=req.gemini_api_key,
            gemini_tier=req.gemini_tier,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/study/outline")
def api_study_outline(req: OutlineRequest) -> dict:
    try:
        return generate_academic_outline(
            topic=req.topic,
            doc_type=req.doc_type,
            detail_level=req.detail_level,
            use_gemini=req.use_gemini,
            gemini_api_key=req.gemini_api_key,
            gemini_tier=req.gemini_tier,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


class PdfQaRequest(BaseModel):
    document_text: str = Field(..., min_length=20, max_length=400000)
    question: str = Field(..., min_length=2, max_length=2000)
    history: list[dict[str, str]] = Field(default_factory=list)
    use_gemini: bool = Field(default=False)
    gemini_api_key: str | None = Field(default=None)
    gemini_tier: str = Field(default="fast")


class DocPdfRequest(BaseModel):
    doc_type: str = Field(default="cv")  # "cv" | "letter"
    payload: dict = Field(default_factory=dict)
    filename: str = Field(default="dokumen-mytoolz.pdf")


@app.post("/api/study/pdf-qa")
def api_study_pdf_qa(req: PdfQaRequest) -> dict:
    try:
        return answer_pdf_question(
            document_text=req.document_text,
            question=req.question,
            history=req.history,
            use_gemini=req.use_gemini,
            gemini_api_key=req.gemini_api_key,
            gemini_tier=req.gemini_tier,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/docs/render-pdf")
async def api_docs_render_pdf(req: DocPdfRequest) -> Response:
    dtype = (req.doc_type or "cv").strip().lower()
    try:
        if dtype == "letter":
            pdf_bytes = await run_in_threadpool(render_campus_letter_pdf, req.payload)
            default_name = "surat-resmi-mahasiswa.pdf"
        else:
            pdf_bytes = await run_in_threadpool(render_cv_ats_pdf, req.payload)
            default_name = "cv-ats-mahasiswa.pdf"
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    safe_name = Path((req.filename or default_name).strip()).name or default_name
    if not safe_name.lower().endswith(".pdf"):
        safe_name += ".pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": _content_disposition(safe_name)},
    )


class ProofreadRequest(BaseModel):
    text: str = Field(..., min_length=5, max_length=200000)
    language: str = Field(default="auto")
    use_gemini: bool = Field(default=False)
    gemini_api_key: str | None = Field(default=None, max_length=200)
    gemini_tier: str = Field(default="fast")


class OutlinePptxRequest(BaseModel):
    topic: str = Field(..., min_length=2, max_length=200)
    subtitle: str = Field(default="Disusun dengan MyToolz — Student Utility Hub", max_length=240)
    sections: list[dict] = Field(default_factory=list)
    theme: str = Field(default="indigo")


class LanClipCreateRequest(BaseModel):
    pin: str = Field(default="1234", min_length=2, max_length=24)
    sender: str = Field(default="Perangkat", max_length=60)
    kind: str = Field(default="text")  # "text" | "sync"
    title: str = Field(default="", max_length=120)
    content: str = Field(..., min_length=1, max_length=4_500_000)


# In-memory Local WiFi Transfer / Sync Relay (scoped by PIN, auto-expires in 30 minutes)
_LAN_CLIPS: dict[str, list[dict]] = {}
_LAN_TTL_SECONDS = 1800


def _clean_lan_pin(pin: str) -> str:
    cleaned = "".join(ch for ch in (pin or "1234").strip() if ch.isalnum() or ch in "-_")
    return (cleaned or "1234")[:24].lower()


def _prune_lan_clips(pin_key: str) -> list[dict]:
    now = time.time()
    for k in list(_LAN_CLIPS.keys()):
        fresh = [it for it in _LAN_CLIPS[k] if now - it["created_ts"] < _LAN_TTL_SECONDS][-15:]
        if fresh:
            _LAN_CLIPS[k] = fresh
        else:
            _LAN_CLIPS.pop(k, None)
    return _LAN_CLIPS.setdefault(pin_key, [])


@app.post("/api/docs/extract-docx")
async def api_docs_extract_docx(file: UploadFile = File(...)) -> dict:
    raw = await file.read()
    if len(raw) > 25 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Ukuran file .docx maksimal 25 MB.")
    try:
        res = await run_in_threadpool(extract_docx_text, raw)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    res["filename"] = file.filename or "dokumen.docx"
    return res


@app.post("/api/study/outline-pptx")
async def api_study_outline_pptx(req: OutlinePptxRequest) -> Response:
    try:
        pptx_bytes = await run_in_threadpool(
            build_pptx_from_outline, req.topic, req.sections, req.subtitle, req.theme
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    slug = "".join(ch if ch.isalnum() or ch in "-_ " else "" for ch in req.topic).strip().replace(" ", "-")[:40] or "presentasi"
    return Response(
        content=pptx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.presentationml.presentation",
        headers={"Content-Disposition": _content_disposition(f"{slug}.pptx")},
    )


@app.post("/api/writing/proofread")
def api_writing_proofread(req: ProofreadRequest) -> dict:
    try:
        return proofread_text(
            text=req.text,
            language=req.language,
            use_gemini=req.use_gemini,
            gemini_api_key=req.gemini_api_key,
            gemini_tier=req.gemini_tier,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/lan/clips")
def api_lan_get_clips(pin: str = "1234") -> dict:
    key = _clean_lan_pin(pin)
    items = _prune_lan_clips(key)
    return {"pin": key, "items": list(reversed(items))}


@app.post("/api/lan/clips")
def api_lan_post_clip(req: LanClipCreateRequest) -> dict:
    key = _clean_lan_pin(req.pin)
    bucket = _prune_lan_clips(key)
    item = {
        "id": uuid.uuid4().hex[:10],
        "sender": (req.sender or "Perangkat").strip()[:60],
        "kind": "sync" if req.kind == "sync" else "text",
        "title": (req.title or ("Sinkron Data MyToolz" if req.kind == "sync" else "Teks Cepat")).strip()[:120],
        "content": req.content,
        "size": len(req.content),
        "created_ts": time.time(),
    }
    bucket.append(item)
    _LAN_CLIPS[key] = bucket[-15:]
    return {"ok": True, "item": item, "count": len(_LAN_CLIPS[key])}


@app.delete("/api/lan/clips/{clip_id}")
def api_lan_delete_clip(clip_id: str, pin: str = "1234") -> dict:
    key = _clean_lan_pin(pin)
    bucket = _prune_lan_clips(key)
    _LAN_CLIPS[key] = [it for it in bucket if it["id"] != clip_id]
    return {"ok": True, "count": len(_LAN_CLIPS[key])}


@app.post("/api/writing/ai-check")
def api_writing_ai_check(req: AiCheckRequest) -> dict:
    try:
        return detect_ai_text(
            text=req.text,
            language=req.language,
            use_gemini=req.use_gemini,
            gemini_api_key=req.gemini_api_key,
            gemini_tier=req.gemini_tier,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
