/* MyTool — Student Utility Hub Frontend Logic */

const TOOL_TITLES = {
  dashboard: "Beranda",
  "pdf-merge": "Gabung PDF",
  "pdf-compress": "Kompres PDF",
  "pdf-split": "Pisah PDF & Foto ke PDF",
  "pdf-extract": "Ekstrak Teks & Gambar PDF",
  "image-ocr": "Ambil Teks dari Gambar (OCR)",
  "media-downloader": "Download Video & Story",
  "photo-downloader": "Download Foto (Sosmed & Web)",
  "image-tools": "Kompres & Konversi Gambar",
  "qr-generator": "QR Code Generator",
  "lecture-recorder": "Rekam & Transkrip Kuliah",
  citation: "Sitasi & Daftar Pustaka",
  gpa: "Kalkulator IPS & IPK",
  pomodoro: "Pomodoro & Tugas Kuliah",
  "text-tools": "Penghitung Kata & Teks",
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** idx).toFixed(idx === 0 ? 0 : 2)} ${units[idx]}`;
}

function showToast(message, type = "info") {
  const container = $("#toastContainer");
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3800);
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function copyImageBlobToClipboard(blob) {
  if (!navigator.clipboard || typeof ClipboardItem === "undefined") {
    throw new Error("Browser tidak mendukung salin gambar langsung ke clipboard.");
  }
  // Clipboard API requires image/png for universal browser support
  let pngBlob = blob;
  if (blob.type !== "image/png") {
    const bmp = await createImageBitmap(blob);
    const canvas = document.createElement("canvas");
    canvas.width = bmp.width;
    canvas.height = bmp.height;
    canvas.getContext("2d").drawImage(bmp, 0, 0);
    pngBlob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  }
  await navigator.clipboard.write([new ClipboardItem({ "image/png": pngBlob })]);
}

async function readImagesFromClipboard() {
  if (!navigator.clipboard || !navigator.clipboard.read) {
    throw new Error("Gunakan shortcut Ctrl+V langsung pada halaman ini untuk menempel gambar.");
  }
  const items = await navigator.clipboard.read();
  const files = [];
  let idx = 1;
  for (const item of items) {
    const imgType = item.types.find((t) => t.startsWith("image/"));
    if (imgType) {
      const blob = await item.getType(imgType);
      const ext = imgType.split("/")[1]?.replace("jpeg", "jpg") || "png";
      files.push(new File([blob], `clipboard-${Date.now()}-${idx++}.${ext}`, { type: imgType }));
    }
  }
  return files;
}

function getActiveToolId() {
  const active = $(".tool-panel.active");
  return active ? active.id.replace("panel-", "") : "dashboard";
}

function bindDirectionToggle(btnSelector, textareaEl) {
  $$(btnSelector).forEach((btn) => {
    btn.addEventListener("click", () => {
      $$(btnSelector).forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const dirVal = btn.dataset.pdfDir || btn.dataset.textDir || btn.dataset.ocrDir || "auto";
      textareaEl.setAttribute("dir", dirVal);
    });
  });
}

function filenameFromDisposition(header, fallback) {
  if (!header) return fallback;
  const utf8Match = header.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match) {
    try {
      return decodeURIComponent(utf8Match[1]);
    } catch {
      /* fallback */
    }
  }
  const match = header.match(/filename="?([^"]+)"?/i);
  return match ? match[1] : fallback;
}

async function parseErrorResponse(res) {
  try {
    const data = await res.json();
    return data.detail || `Error ${res.status}`;
  } catch {
    return `Terjadi kesalahan (HTTP ${res.status})`;
  }
}

/* ==================== NAVIGATION & THEME ==================== */
function switchTool(toolId) {
  if (!TOOL_TITLES[toolId]) return;
  $$(".tool-panel").forEach((p) => p.classList.remove("active"));
  $$(".nav-item").forEach((n) => n.classList.remove("active"));

  const panel = $(`#panel-${toolId}`);
  if (panel) panel.classList.add("active");
  const nav = $(`.nav-item[data-tool="${toolId}"]`);
  if (nav) nav.classList.add("active");

  $("#pageTitle").textContent = TOOL_TITLES[toolId];
  closeMobileSidebar();
}

function openMobileSidebar() {
  $("#sidebar").classList.add("open");
  $("#sidebarOverlay").classList.add("open");
}

function closeMobileSidebar() {
  $("#sidebar").classList.remove("open");
  $("#sidebarOverlay").classList.remove("open");
}

function initNavigation() {
  $$(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => switchTool(btn.dataset.tool));
  });
  $$("[data-jump]").forEach((el) => {
    el.addEventListener("click", () => switchTool(el.dataset.jump));
  });

  $("#openSidebarBtn").addEventListener("click", openMobileSidebar);
  $("#closeSidebarBtn").addEventListener("click", closeMobileSidebar);
  $("#sidebarOverlay").addEventListener("click", closeMobileSidebar);

  // Global search filters dashboard cards and jumps to dashboard
  $("#globalSearch").addEventListener("input", (e) => {
    const q = e.target.value.trim().toLowerCase();
    if (q) switchTool("dashboard");
    let visible = 0;
    $$("#dashboardGrid .tool-card").forEach((card) => {
      const hay = `${card.textContent} ${card.dataset.keywords || ""}`.toLowerCase();
      const match = !q || hay.includes(q);
      card.style.display = match ? "" : "none";
      if (match) visible++;
    });
    $("#toolCountLabel").textContent = `${visible} alat ditemukan`;
  });

  // Theme toggle
  const savedTheme = localStorage.getItem("mytool_theme") || "dark";
  document.documentElement.setAttribute("data-theme", savedTheme);
  $("#themeToggle").textContent = savedTheme === "dark" ? "☀️" : "🌙";

  $("#themeToggle").addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme");
    const next = current === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem("mytool_theme", next);
    $("#themeToggle").textContent = next === "dark" ? "☀️" : "🌙";
  });
}

async function checkServerHealth() {
  const badge = $("#serverStatusBadge");
  try {
    const res = await fetch("/api/health");
    const data = await res.json();
    badge.classList.add("online");
    const readyParts = [];
    if (data.ffmpeg_available) readyParts.push("FFmpeg");
    if (data.deno_available) readyParts.push("Deno");
    badge.querySelector("span:last-child").textContent =
      readyParts.length > 0
        ? `Server Online • ${readyParts.join(" + ")} Siap`
        : "Server Online • Mode Standar";

    if (!data.ffmpeg_available) {
      const note = $("#mediaFfmpegNote");
      note.classList.remove("hidden");
      note.innerHTML =
        "💡 <strong>Info:</strong> <code>ffmpeg</code> belum terdeteksi. Jalankan <code>uv sync</code> untuk memasang FFmpeg bawaan.";
    }
  } catch {
    badge.querySelector("span:last-child").textContent = "Server tidak terhubung";
  }
}

/* ==================== DROPZONE HELPER ==================== */
function bindDropzone(zoneEl, inputEl, onFiles) {
  zoneEl.addEventListener("click", () => inputEl.click());
  zoneEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      inputEl.click();
    }
  });
  inputEl.addEventListener("change", () => {
    if (inputEl.files?.length) onFiles(Array.from(inputEl.files));
    inputEl.value = "";
  });
  ["dragenter", "dragover"].forEach((ev) =>
    zoneEl.addEventListener(ev, (e) => {
      e.preventDefault();
      zoneEl.classList.add("dragover");
    })
  );
  ["dragleave", "drop"].forEach((ev) =>
    zoneEl.addEventListener(ev, (e) => {
      e.preventDefault();
      zoneEl.classList.remove("dragover");
    })
  );
  zoneEl.addEventListener("drop", (e) => {
    const files = Array.from(e.dataTransfer?.files || []);
    if (files.length) onFiles(files);
  });
}

/* ==================== 1. PDF MERGE ==================== */
function initPdfMerge() {
  let mergeFiles = [];
  const listEl = $("#mergeFileList");
  const clearBtn = $("#mergeClearBtn");
  const submitBtn = $("#mergeSubmitBtn");

  function render() {
    listEl.innerHTML = "";
    mergeFiles.forEach((file, idx) => {
      const row = document.createElement("div");
      row.className = "file-row";
      row.innerHTML = `
        <div class="file-info">
          <div class="file-name">${idx + 1}. ${escapeHtml(file.name)}</div>
          <div class="file-size">${formatBytes(file.size)}</div>
        </div>
        <div class="file-actions">
          <button class="mini-btn" data-act="up" ${idx === 0 ? "disabled" : ""}>↑</button>
          <button class="mini-btn" data-act="down" ${idx === mergeFiles.length - 1 ? "disabled" : ""}>↓</button>
          <button class="mini-btn danger" data-act="del">✕</button>
        </div>
      `;
      row.querySelector('[data-act="up"]').onclick = () => {
        [mergeFiles[idx - 1], mergeFiles[idx]] = [mergeFiles[idx], mergeFiles[idx - 1]];
        render();
      };
      row.querySelector('[data-act="down"]').onclick = () => {
        [mergeFiles[idx + 1], mergeFiles[idx]] = [mergeFiles[idx], mergeFiles[idx + 1]];
        render();
      };
      row.querySelector('[data-act="del"]').onclick = () => {
        mergeFiles.splice(idx, 1);
        render();
      };
      listEl.appendChild(row);
    });
    clearBtn.disabled = mergeFiles.length === 0;
    submitBtn.disabled = mergeFiles.length < 2;
  }

  bindDropzone($("#mergeDropzone"), $("#mergeFileInput"), (files) => {
    const pdfs = files.filter((f) => f.name.toLowerCase().endsWith(".pdf") || f.type === "application/pdf");
    if (pdfs.length !== files.length) showToast("Hanya file PDF yang diterima.", "error");
    mergeFiles.push(...pdfs);
    render();
  });

  clearBtn.addEventListener("click", () => {
    mergeFiles = [];
    render();
  });

  submitBtn.addEventListener("click", async () => {
    const fd = new FormData();
    mergeFiles.forEach((f) => fd.append("files", f));
    submitBtn.disabled = true;
    submitBtn.textContent = "Menggabungkan...";
    try {
      const res = await fetch("/api/pdf/merge", { method: "POST", body: fd });
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      const blob = await res.blob();
      triggerDownload(blob, "merged-mytool.pdf");
      showToast(`Berhasil menggabungkan ${mergeFiles.length} PDF!`, "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      submitBtn.textContent = "Gabungkan & Unduh PDF";
      submitBtn.disabled = mergeFiles.length < 2;
    }
  });
}

/* ==================== 2. PDF COMPRESS ==================== */
function initPdfCompress() {
  let selectedFile = null;
  let level = "medium";
  const submitBtn = $("#compressSubmitBtn");
  const labelEl = $("#compressFileLabel");
  const resultBox = $("#compressResultBox");

  $$("#compressLevelGroup .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      $$("#compressLevelGroup .seg-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      level = btn.dataset.level;
    });
  });

  bindDropzone($("#compressDropzone"), $("#compressFileInput"), (files) => {
    const file = files[0];
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      showToast("Pilih file PDF yang valid.", "error");
      return;
    }
    selectedFile = file;
    labelEl.textContent = `📄 ${file.name} (${formatBytes(file.size)})`;
    submitBtn.disabled = false;
    resultBox.classList.add("hidden");
  });

  submitBtn.addEventListener("click", async () => {
    if (!selectedFile) return;
    const fd = new FormData();
    fd.append("file", selectedFile);
    fd.append("level", level);
    submitBtn.disabled = true;
    submitBtn.textContent = "Mengompresi PDF...";
    try {
      const res = await fetch("/api/pdf/compress", { method: "POST", body: fd });
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      const origSize = Number(res.headers.get("X-Original-Size") || selectedFile.size);
      const compSize = Number(res.headers.get("X-Compressed-Size") || 0);
      const savedPct = res.headers.get("X-Saved-Percent") || "0";
      const pages = res.headers.get("X-Page-Count") || "?";
      const filename = filenameFromDisposition(
        res.headers.get("Content-Disposition"),
        "compressed.pdf"
      );
      const blob = await res.blob();
      triggerDownload(blob, filename);

      resultBox.innerHTML = `✅ Selesai (${pages} halaman): <strong>${formatBytes(origSize)}</strong> → <strong>${formatBytes(compSize || blob.size)}</strong> (Hemat <strong>${savedPct}%</strong>)`;
      resultBox.classList.remove("hidden");
      showToast("PDF berhasil dikompresi & diunduh!", "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      submitBtn.textContent = "Kompres & Unduh PDF";
      submitBtn.disabled = !selectedFile;
    }
  });
}

/* ==================== 3. PDF SPLIT & IMAGES TO PDF ==================== */
function initPdfSplitAndImg2Pdf() {
  // Split PDF
  let splitFile = null;
  const splitBtn = $("#splitSubmitBtn");
  bindDropzone($("#splitDropzone"), $("#splitFileInput"), (files) => {
    const file = files[0];
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      showToast("Pilih file PDF.", "error");
      return;
    }
    splitFile = file;
    $("#splitFileLabel").textContent = `📄 ${file.name} (${formatBytes(file.size)})`;
    splitBtn.disabled = false;
  });

  splitBtn.addEventListener("click", async () => {
    const pages = $("#splitPagesInput").value.trim();
    if (!splitFile || !pages) {
      showToast("Masukkan rentang halaman, misal: 1-3, 5", "error");
      return;
    }
    const fd = new FormData();
    fd.append("file", splitFile);
    fd.append("pages", pages);
    splitBtn.disabled = true;
    splitBtn.textContent = "Memproses...";
    try {
      const res = await fetch("/api/pdf/split", { method: "POST", body: fd });
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      const blob = await res.blob();
      const name = filenameFromDisposition(res.headers.get("Content-Disposition"), "extracted.pdf");
      triggerDownload(blob, name);
      showToast("Halaman PDF berhasil diekstrak!", "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      splitBtn.textContent = "Ekstrak & Unduh PDF";
      splitBtn.disabled = !splitFile;
    }
  });

  // Images to PDF
  let imgFiles = [];
  const listEl = $("#img2pdfFileList");
  const clearBtn = $("#img2pdfClearBtn");
  const submitBtn = $("#img2pdfSubmitBtn");

  function renderImgs() {
    listEl.innerHTML = "";
    imgFiles.forEach((file, idx) => {
      const row = document.createElement("div");
      row.className = "file-row";
      row.innerHTML = `
        <div class="file-info">
          <div class="file-name">${idx + 1}. ${escapeHtml(file.name)}</div>
          <div class="file-size">${formatBytes(file.size)}</div>
        </div>
        <div class="file-actions">
          <button class="mini-btn" data-act="up" ${idx === 0 ? "disabled" : ""}>↑</button>
          <button class="mini-btn" data-act="down" ${idx === imgFiles.length - 1 ? "disabled" : ""}>↓</button>
          <button class="mini-btn danger" data-act="del">✕</button>
        </div>
      `;
      row.querySelector('[data-act="up"]').onclick = () => {
        [imgFiles[idx - 1], imgFiles[idx]] = [imgFiles[idx], imgFiles[idx - 1]];
        renderImgs();
      };
      row.querySelector('[data-act="down"]').onclick = () => {
        [imgFiles[idx + 1], imgFiles[idx]] = [imgFiles[idx], imgFiles[idx + 1]];
        renderImgs();
      };
      row.querySelector('[data-act="del"]').onclick = () => {
        imgFiles.splice(idx, 1);
        renderImgs();
      };
      listEl.appendChild(row);
    });
    clearBtn.disabled = imgFiles.length === 0;
    submitBtn.disabled = imgFiles.length === 0;
  }

  bindDropzone($("#img2pdfDropzone"), $("#img2pdfFileInput"), (files) => {
    const imgs = files.filter((f) => f.type.startsWith("image/"));
    if (imgs.length !== files.length) showToast("Beberapa file bukan gambar dan dilewati.", "error");
    imgFiles.push(...imgs);
    renderImgs();
  });

  $("#img2pdfPasteBtn").addEventListener("click", async () => {
    try {
      const pasted = await readImagesFromClipboard();
      if (!pasted.length) {
        showToast("Tidak ada gambar di clipboard. Copy gambar atau screenshot dulu!", "error");
        return;
      }
      imgFiles.push(...pasted);
      renderImgs();
      showToast(`${pasted.length} gambar dari clipboard ditambahkan ke Foto ke PDF!`, "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  window.addEventListener("paste", (e) => {
    if (getActiveToolId() !== "pdf-split") return;
    const items = Array.from(e.clipboardData?.items || []);
    const imgs = items
      .filter((it) => it.type.startsWith("image/"))
      .map((it, i) => {
        const blob = it.getAsFile();
        return blob
          ? new File([blob], `clipboard-${Date.now()}-${i + 1}.png`, { type: blob.type || "image/png" })
          : null;
      })
      .filter(Boolean);
    if (imgs.length) {
      e.preventDefault();
      imgFiles.push(...imgs);
      renderImgs();
      showToast(`${imgs.length} gambar di-paste ke Foto ke PDF!`, "success");
    }
  });

  clearBtn.addEventListener("click", () => {
    imgFiles = [];
    renderImgs();
  });

  submitBtn.addEventListener("click", async () => {
    const fd = new FormData();
    imgFiles.forEach((f) => fd.append("files", f));
    fd.append("page_size", $("#img2pdfSizeSelect").value);
    submitBtn.disabled = true;
    submitBtn.textContent = "Membuat PDF...";
    try {
      const res = await fetch("/api/pdf/from-images", { method: "POST", body: fd });
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      const blob = await res.blob();
      triggerDownload(blob, "images-to-pdf-mytool.pdf");
      showToast(`Berhasil mengubah ${imgFiles.length} gambar menjadi PDF!`, "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      submitBtn.textContent = "Buat & Unduh PDF";
      submitBtn.disabled = imgFiles.length === 0;
    }
  });
}

/* ==================== 4. MEDIA & STORY DOWNLOADER ==================== */
function initMediaDownloader() {
  const urlInput = $("#mediaUrlInput");
  const inspectBtn = $("#mediaInspectBtn");
  const previewCard = $("#mediaPreviewCard");
  const modeSelect = $("#mediaModeSelect");
  const downloadBtn = $("#mediaDownloadBtn");
  const cookieBrowserSelect = $("#mediaCookieBrowser");
  const cookieFileInput = $("#mediaCookieFile");
  const cookieUploadBtn = $("#mediaCookieUploadBtn");
  const cookieFileLabel = $("#mediaCookieFileLabel");
  const cookieClearBtn = $("#mediaCookieClearBtn");
  const itemWrap = $("#mediaItemWrap");
  const itemSelect = $("#mediaItemSelect");
  const itemCountEl = $("#mediaItemCount");
  const errorBox = $("#mediaErrorBox");

  function showMediaError(msg) {
    errorBox.textContent = `❌ ${msg}`;
    errorBox.classList.remove("hidden");
  }

  function clearMediaError() {
    errorBox.textContent = "";
    errorBox.classList.add("hidden");
  }

  let inspectedUrl = "";
  let inspectedItems = [];
  let cookiesTxtContent = "";

  cookieUploadBtn.addEventListener("click", () => cookieFileInput.click());
  cookieFileInput.addEventListener("change", async () => {
    const f = cookieFileInput.files?.[0];
    if (!f) return;
    cookiesTxtContent = await f.text();
    cookieFileLabel.textContent = `✅ ${f.name}`;
    cookieClearBtn.classList.remove("hidden");
    showToast("File cookies.txt dimuat (hanya dipakai sementara di memori).", "success");
  });
  cookieClearBtn.addEventListener("click", () => {
    cookiesTxtContent = "";
    cookieFileInput.value = "";
    cookieFileLabel.textContent = "Belum ada file";
    cookieClearBtn.classList.add("hidden");
  });

  // Auto-open cookie hint panel when user pastes a /stories/ URL
  urlInput.addEventListener("input", () => {
    if (urlInput.value.toLowerCase().includes("/stories/")) {
      $("#mediaCookieDetails").open = true;
    }
  });

  itemSelect.addEventListener("change", () => {
    const idx = Number(itemSelect.value);
    const chosen = inspectedItems.find((it) => it.index === idx);
    if (!chosen) return;
    $("#mediaTitle").textContent = chosen.title;
    $("#mediaDurationBadge").textContent = chosen.duration_string || "--:--";
    const thumb = $("#mediaThumb");
    if (chosen.thumbnail) {
      thumb.src = chosen.thumbnail;
      thumb.classList.remove("hidden");
    }
  });

  function getAuthPayload() {
    const browser = cookieBrowserSelect.value || null;
    return {
      cookies_browser: cookiesTxtContent ? null : browser,
      cookies_txt: cookiesTxtContent || null,
    };
  }

  async function inspect() {
    const url = urlInput.value.trim();
    if (!url) {
      showToast("Masukkan URL video, Shorts, Reels, atau Story terlebih dahulu.", "error");
      return;
    }
    inspectBtn.disabled = true;
    inspectBtn.textContent = "Memeriksa...";
    previewCard.classList.add("hidden");
    clearMediaError();
    try {
      const res = await fetch("/api/media/inspect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, ...getAuthPayload() }),
      });
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      const data = await res.json();
      inspectedUrl = url;
      inspectedItems = data.items || [];

      $("#mediaPlatformBadge").textContent = data.platform;
      $("#mediaDurationBadge").textContent = data.duration_string || "--:--";
      $("#mediaTitle").textContent = data.title;
      $("#mediaUploader").textContent = `Kreator: ${data.uploader}`;
      const thumb = $("#mediaThumb");
      if (data.thumbnail) {
        thumb.src = data.thumbnail;
        thumb.classList.remove("hidden");
      } else {
        thumb.classList.add("hidden");
      }

      if (inspectedItems.length > 1) {
        itemCountEl.textContent = inspectedItems.length;
        itemSelect.innerHTML = inspectedItems
          .map(
            (it) =>
              `<option value="${it.index}">#${it.index} — ${escapeHtml(it.title)} (${it.duration_string})</option>`
          )
          .join("");
        itemWrap.classList.remove("hidden");
      } else {
        itemWrap.classList.add("hidden");
        itemSelect.innerHTML = "";
      }

      modeSelect.innerHTML = data.modes
        .map((m) => `<option value="${m.id}">${escapeHtml(m.label)} — ${escapeHtml(m.hint)}</option>`)
        .join("");

      previewCard.classList.remove("hidden");
      showToast(`Info ${data.platform} berhasil dimuat!`, "success");
    } catch (err) {
      if (err.message.toLowerCase().includes("cookie") || err.message.toLowerCase().includes("login")) {
        $("#mediaCookieDetails").open = true;
      }
      showMediaError(err.message);
      showToast(err.message, "error");
    } finally {
      inspectBtn.disabled = false;
      inspectBtn.textContent = "Cek Media";
    }
  }

  inspectBtn.addEventListener("click", inspect);
  urlInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") inspect();
  });

  downloadBtn.addEventListener("click", async () => {
    const url = inspectedUrl || urlInput.value.trim();
    if (!url) return;
    downloadBtn.disabled = true;
    downloadBtn.textContent = "⏳ Mengunduh & memproses...";
    clearMediaError();
    try {
      const payload = {
        url,
        mode: modeSelect.value,
        ...getAuthPayload(),
      };
      if (inspectedItems.length > 1 && itemSelect.value) {
        payload.item_index = Number(itemSelect.value);
      }

      const res = await fetch("/api/media/download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      const blob = await res.blob();
      const filename = filenameFromDisposition(
        res.headers.get("Content-Disposition"),
        "media-mytool.mp4"
      );
      triggerDownload(blob, filename);
      showToast("Download selesai!", "success");
    } catch (err) {
      showMediaError(err.message);
      showToast(err.message, "error");
    } finally {
      downloadBtn.disabled = false;
      downloadBtn.textContent = "⬇️ Download Sekarang";
    }
  });
}

/* ==================== 4B. PDF EXTRACT TEXT & IMAGES ==================== */
function initPdfExtract() {
  let file = null;
  const textBtn = $("#pdfExtractTextBtn");
  const imgBtn = $("#pdfExtractImagesBtn");
  const previewImgBtn = $("#pdfExtractPreviewImgBtn");
  const resultWrap = $("#pdfExtractResultWrap");
  const outputArea = $("#pdfExtractOutput");
  const statsEl = $("#pdfExtractStats");
  const imgPreviewWrap = $("#pdfImagesPreviewWrap");
  const imgGrid = $("#pdfImagesGrid");
  const imgCountEl = $("#pdfImagesPreviewCount");

  bindDirectionToggle(".pdf-dir-btn", outputArea);

  bindDropzone($("#pdfExtractDropzone"), $("#pdfExtractFileInput"), (files) => {
    const f = files[0];
    if (!f.name.toLowerCase().endsWith(".pdf")) {
      showToast("Pilih file PDF yang valid.", "error");
      return;
    }
    file = f;
    $("#pdfExtractFileLabel").textContent = `📄 ${f.name} (${formatBytes(f.size)})`;
    textBtn.disabled = false;
    imgBtn.disabled = false;
    previewImgBtn.disabled = false;
    resultWrap.classList.add("hidden");
    imgPreviewWrap.classList.add("hidden");
  });

  textBtn.addEventListener("click", async () => {
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    fd.append("optimize_arabic", "true");
    textBtn.disabled = true;
    textBtn.textContent = "Mengekstrak...";
    try {
      const res = await fetch("/api/pdf/extract-text", { method: "POST", body: fd });
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      const data = await res.json();
      outputArea.value = data.full_text || "(Tidak ada teks terbaca — mungkin PDF ini berupa hasil scan gambar.)";
      statsEl.textContent = `${data.page_count} halaman • ${data.word_count.toLocaleString("id-ID")} kata${data.has_arabic ? " • Teks Arab Dioptimalkan" : ""}`;
      outputArea.setAttribute("dir", "auto");
      $$(".pdf-dir-btn").forEach((b) => b.classList.toggle("active", b.dataset.pdfDir === "auto"));
      resultWrap.classList.remove("hidden");
      showToast("Teks PDF berhasil diekstrak!", "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      textBtn.textContent = "📝 Ekstrak Teks";
      textBtn.disabled = !file;
    }
  });

  async function optimizePdfArabic(reverseVisual) {
    const val = outputArea.value;
    if (!val.trim()) return;
    try {
      const res = await fetch("/api/text/optimize-arabic", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: val, reverse_visual: reverseVisual }),
      });
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      const data = await res.json();
      outputArea.value = data.text;
      showToast(reverseVisual ? "Urutan teks Arab dibalik & dirapikan!" : "Teks Arab & tanda baca dirapikan!", "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  $("#pdfFixArabicBtn").addEventListener("click", () => optimizePdfArabic(false));
  $("#pdfReverseArabicBtn").addEventListener("click", () => optimizePdfArabic(true));

  previewImgBtn.addEventListener("click", async () => {
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    previewImgBtn.disabled = true;
    previewImgBtn.textContent = "Memuat gambar...";
    try {
      const res = await fetch("/api/pdf/extract-images-preview", { method: "POST", body: fd });
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      const data = await res.json();
      const images = data.images || [];
      if (!images.length) {
        showToast("Tidak ditemukan gambar di dalam PDF ini.", "error");
        return;
      }
      imgCountEl.textContent = images.length;
      imgGrid.innerHTML = "";
      images.forEach((item) => {
        const card = document.createElement("div");
        card.className = "photo-card";
        card.innerHTML = `
          <div class="photo-thumb-wrap">
            <img src="${item.data_url}" alt="${escapeHtml(item.name)}" loading="lazy" />
          </div>
          <div class="photo-card-body">
            <div>
              <div class="photo-card-title">${escapeHtml(item.name)}</div>
              <div class="muted tiny">Hal. ${item.page} • ${escapeHtml(item.dimensions)}</div>
            </div>
            <div class="inline-btns">
              <button type="button" class="btn btn-secondary btn-sm" data-act="copy">📋 Salin</button>
              <a class="btn btn-primary btn-sm" href="${item.data_url}" download="${escapeHtml(item.name)}">⬇️</a>
            </div>
          </div>
        `;
        card.querySelector('[data-act="copy"]').addEventListener("click", async () => {
          try {
            const resp = await fetch(item.data_url);
            const blob = await resp.blob();
            await copyImageBlobToClipboard(blob);
            showToast(`Gambar ${item.name} disalin ke clipboard!`, "success");
          } catch (err) {
            showToast(err.message, "error");
          }
        });
        imgGrid.appendChild(card);
      });
      imgPreviewWrap.classList.remove("hidden");
      showToast(`Menampilkan ${images.length} gambar dari PDF!`, "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      previewImgBtn.textContent = "👁️ Preview & Salin Gambar";
      previewImgBtn.disabled = !file;
    }
  });

  imgBtn.addEventListener("click", async () => {
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    imgBtn.disabled = true;
    imgBtn.textContent = "Mengekstrak gambar...";
    try {
      const res = await fetch("/api/pdf/extract-images", { method: "POST", body: fd });
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      const count = res.headers.get("X-Image-Count") || "?";
      const name = filenameFromDisposition(res.headers.get("Content-Disposition"), "pdf-images.zip");
      const blob = await res.blob();
      triggerDownload(blob, name);
      showToast(`Berhasil mengekstrak ${count} gambar ke ZIP!`, "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      imgBtn.textContent = "🖼️ Unduh Semua Gambar (ZIP)";
      imgBtn.disabled = !file;
    }
  });

  $("#pdfExtractCopyBtn").addEventListener("click", () => {
    navigator.clipboard.writeText(outputArea.value);
    showToast("Teks PDF disalin ke clipboard!", "success");
  });
}

/* ==================== 4B-2. IMAGE TO TEXT (OCR + CLIPBOARD PASTE) ==================== */
let tesseractLoadPromise = null;
function loadTesseractJs() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (tesseractLoadPromise) return tesseractLoadPromise;

  const sources = [
    "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js",
    "https://unpkg.com/tesseract.js@5/dist/tesseract.min.js",
  ];

  tesseractLoadPromise = new Promise((resolve, reject) => {
    let idx = 0;
    function tryNext() {
      if (idx >= sources.length) {
        tesseractLoadPromise = null;
        reject(new Error("Gagal memuat engine OCR (Tesseract.js). Pastikan koneksi internet aktif."));
        return;
      }
      const script = document.createElement("script");
      script.src = sources[idx++];
      script.async = true;
      script.onload = () => {
        if (window.Tesseract) resolve(window.Tesseract);
        else tryNext();
      };
      script.onerror = () => tryNext();
      document.head.appendChild(script);
    }
    tryNext();
  });
  return tesseractLoadPromise;
}

async function preprocessImageForOcr(file, enhance) {
  if (!enhance) return file;
  try {
    const bmp = await createImageBitmap(file);
    // Upscale smaller screenshots so Tesseract reads small Latin & Arabic text sharply
    const scale = bmp.width < 1300 ? Math.min(2.2, 1500 / Math.max(bmp.width, 1)) : 1;
    const innerW = Math.round(bmp.width * scale);
    const innerH = Math.round(bmp.height * scale);
    const pad = 28; // White margin prevents edge-touching characters & borders from misreading
    const w = innerW + pad * 2;
    const h = innerH + pad * 2;

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bmp, pad, pad, innerW, innerH);

    // Grayscale + auto dark-background inversion + gentle contrast stretch
    const imgData = ctx.getImageData(pad, pad, innerW, innerH);
    const d = imgData.data;
    const totalPixels = innerW * innerH;
    let sumLum = 0;
    const hist = new Uint32Array(256);

    for (let i = 0; i < d.length; i += 4) {
      const lum = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
      sumLum += lum;
      hist[lum]++;
      d[i] = d[i + 1] = d[i + 2] = lum;
    }

    const avgLum = sumLum / Math.max(totalPixels, 1);
    const shouldInvert = avgLum < 112; // Dark poster / dark mode screenshot -> dark text on white!

    // Find 2nd and 98th percentile luminance for smooth contrast normalization
    let lowCut = 0;
    let highCut = 255;
    let acc = 0;
    const lowTarget = totalPixels * 0.02;
    const highTarget = totalPixels * 0.98;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc >= lowTarget && lowCut === 0) lowCut = v;
      if (acc >= highTarget) {
        highCut = v;
        break;
      }
    }
    const span = Math.max(20, highCut - lowCut);

    for (let i = 0; i < d.length; i += 4) {
      let lum = d[i];
      // Stretch contrast gently without destroying anti-aliased edges or Arabic harakat
      lum = Math.max(0, Math.min(255, Math.round(((lum - lowCut) * 255) / span)));
      if (shouldInvert) lum = 255 - lum;
      d[i] = d[i + 1] = d[i + 2] = lum;
    }

    ctx.putImageData(imgData, pad, pad);
    const blob = await new Promise((res) => canvas.toBlob(res, "image/png"));
    return blob || file;
  } catch {
    return file;
  }
}

const COMMON_SHORT_WORDS = new Set([
  "a", "i", "di", "ke", "dr", "yg", "ya", "no", "rp", "pt", "cv", "rt", "rw", "sd", "vs",
  "of", "to", "in", "is", "it", "on", "at", "by", "or", "as", "an", "be", "we", "he", "do",
  "go", "if", "my", "so", "up", "us", "am", "pm", "ii", "iv", "vi", "ix", "dan", "ini", "itu",
  "ada", "apa", "tak", "nya", "the", "and", "for", "are", "but", "not", "you", "all", "can",
]);

function extractCleanOcrText(data, filterNoise) {
  const rawText = (data?.text || "").trim();
  const lines = Array.isArray(data?.lines) ? data.lines : [];
  if (!filterNoise || !lines.length) {
    return { text: rawText, removedNoise: 0, avgConfidence: Math.round(data?.confidence || 0) };
  }

  let removedNoise = 0;
  const keptLines = [];
  const keptWordConfs = [];

  for (const line of lines) {
    const words = Array.isArray(line.words) ? line.words : [];
    const cleanedWords = [];
    const lineConfs = [];

    for (const w of words) {
      let tok = (w.text || "").trim();
      const conf = Number(w.confidence ?? 0);
      if (!tok) continue;

      // Strip decorative line-art / bar artifacts attached to tokens (e.g. "m——", "|_a")
      tok = tok.replace(/[—–_=|~`^\\]{2,}/g, "").replace(/^[—–_|~`^\\]+|[—–_|~`^\\]+$/g, "").trim();
      if (!tok) {
        removedNoise++;
        continue;
      }

      const hasArabic = /[\u0600-\u06FF]/.test(tok);
      const alnum = tok.replace(/[^A-Za-z0-9\u0600-\u06FF]/g, "");
      const letters = tok.replace(/[^A-Za-z\u0600-\u06FF]/g, "");

      // Pure punctuation / symbol junk with no letters or digits
      if (!alnum) {
        removedNoise++;
        continue;
      }

      if (hasArabic) {
        // Keep genuine Arabic words (Tesseract scores Arabic ligatures a bit lower)
        if (conf < 38 || letters.length === 0) {
          removedNoise++;
          continue;
        }
      } else {
        const lower = alnum.toLowerCase();
        const isListMarker = /^\d+[.)]$/.test(tok) || /^[A-Za-z][.)]$/.test(tok);
        const isYearOrNum = /^\d{2,4}([.,/-]\d+)*$/.test(tok);
        const letterRatio = alnum.length / tok.length;

        if (letterRatio < 0.5 && !isListMarker) {
          removedNoise++;
          continue;
        }

        if (alnum.length === 1) {
          // Single-character tokens are almost always logo/dot noise unless high-conf real word or list marker
          if (!(isListMarker && conf >= 65) && !(COMMON_SHORT_WORDS.has(lower) && conf >= 82)) {
            removedNoise++;
            continue;
          }
        } else if (alnum.length <= 3 && !isYearOrNum && !isListMarker) {
          const minConf = COMMON_SHORT_WORDS.has(lower) ? 55 : 78;
          // Reject tiny weird consonant clusters or logo fragments like "Wy", "EK", "Tac" with shaky confidence
          const hasVowel = /[aeiouyAEIOUY]/.test(letters);
          if (conf < minConf || (!hasVowel && !COMMON_SHORT_WORDS.has(lower) && conf < 88)) {
            removedNoise++;
            continue;
          }
        } else if (conf < 54) {
          removedNoise++;
          continue;
        }
      }

      cleanedWords.push(tok);
      lineConfs.push(conf);
    }

    if (!cleanedWords.length) continue;

    const lineText = cleanedWords.join(" ");
    const lineAvg = lineConfs.reduce((a, b) => a + b, 0) / lineConfs.length;
    const lineHasArabic = /[\u0600-\u06FF]/.test(lineText);
    const lineLetters = lineText.replace(/[^A-Za-z\u0600-\u06FF]/g, "");

    // Drop isolated 1-word graphic hallucinations sitting alone on a line (e.g. "Tac", "Wy", "EK")
    if (
      !lineHasArabic &&
      cleanedWords.length === 1 &&
      lineLetters.length <= 3 &&
      !/^\d+[.)]?$/.test(lineText) &&
      lineAvg < 88
    ) {
      removedNoise++;
      continue;
    }

    // Drop very low confidence garbage lines
    if (!lineHasArabic && lineAvg < 58 && cleanedWords.length <= 2) {
      removedNoise += cleanedWords.length;
      continue;
    }

    keptLines.push(lineText);
    keptWordConfs.push(...lineConfs);
  }

  const finalText = keptLines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  const avgConfidence = keptWordConfs.length
    ? Math.round(keptWordConfs.reduce((a, b) => a + b, 0) / keptWordConfs.length)
    : Math.round(data?.confidence || 0);

  return { text: finalText || rawText, removedNoise, avgConfidence };
}

function initImageOcr() {
  let currentFile = null;
  let previewUrl = null;
  let isRunning = false;

  const dropzone = $("#ocrDropzone");
  const fileInput = $("#ocrFileInput");
  const placeholder = $("#ocrPlaceholder");
  const previewWrap = $("#ocrPreviewWrap");
  const previewImg = $("#ocrPreviewImg");
  const fileLabel = $("#ocrFileLabel");
  const clearImgBtn = $("#ocrClearImgBtn");
  const runBtn = $("#ocrRunBtn");
  const langSelect = $("#ocrLangSelect");
  const psmSelect = $("#ocrPsmSelect");
  const filterNoiseCheck = $("#ocrFilterNoiseCheck");
  const bestModelCheck = $("#ocrBestModelCheck");
  const autoRunCheck = $("#ocrAutoRunCheck");
  const enhanceCheck = $("#ocrEnhanceCheck");
  const progressWrap = $("#ocrProgressWrap");
  const statusLabel = $("#ocrStatusLabel");
  const percentLabel = $("#ocrPercentLabel");
  const progressFill = $("#ocrProgressFill");
  const resultWrap = $("#ocrResultWrap");
  const resultStats = $("#ocrResultStats");
  const outputArea = $("#ocrOutputArea");

  bindDirectionToggle(".ocr-dir-btn", outputArea);

  function setOcrFile(file, sourceTag = "", fromPaste = false) {
    if (!file || !file.type.startsWith("image/")) {
      showToast("File harus berupa gambar (PNG, JPG, WebP, atau screenshot clipboard).", "error");
      return;
    }
    currentFile = file;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(file);
    previewImg.src = previewUrl;
    fileLabel.textContent = `🖼️ ${file.name} (${formatBytes(file.size)})${sourceTag}`;
    placeholder.classList.add("hidden");
    previewWrap.classList.remove("hidden");
    clearImgBtn.classList.remove("hidden");
    runBtn.disabled = false;

    if (fromPaste && autoRunCheck.checked && !isRunning) {
      runOcr();
    }
  }

  function clearImage() {
    currentFile = null;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
    previewImg.src = "";
    placeholder.classList.remove("hidden");
    previewWrap.classList.add("hidden");
    clearImgBtn.classList.add("hidden");
    runBtn.disabled = true;
  }

  bindDropzone(dropzone, fileInput, (files) => {
    setOcrFile(files[0]);
  });

  $("#ocrChooseBtn").addEventListener("click", () => fileInput.click());
  clearImgBtn.addEventListener("click", clearImage);

  $("#ocrPasteBtn").addEventListener("click", async () => {
    try {
      const pasted = await readImagesFromClipboard();
      if (!pasted.length) {
        showToast("Tidak ada gambar di clipboard! Copy gambar atau screenshot (Win+Shift+S) dulu.", "error");
        return;
      }
      setOcrFile(pasted[0], " • dari Clipboard", true);
      showToast("Gambar berhasil ditempel dari clipboard!", "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  // Direct Ctrl+V paste anywhere while on the Image OCR tool!
  window.addEventListener("paste", (e) => {
    if (getActiveToolId() !== "image-ocr") return;
    const items = Array.from(e.clipboardData?.items || []);
    const imgItem = items.find((it) => it.type.startsWith("image/"));
    if (!imgItem) return;
    const blob = imgItem.getAsFile();
    if (!blob) return;
    e.preventDefault();
    const pastedFile = new File([blob], `clipboard-ocr-${Date.now()}.png`, { type: blob.type || "image/png" });
    setOcrFile(pastedFile, " • dari Clipboard (Ctrl+V)", true);
    showToast("Gambar dari clipboard ditempel!", "success");
  });

  async function optimizeOcrArabic() {
    const val = outputArea.value;
    if (!val.trim()) return;
    try {
      const res = await fetch("/api/text/optimize-arabic", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: val, reverse_visual: false }),
      });
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      const data = await res.json();
      outputArea.value = data.text;
    } catch {
      /* keep raw OCR output if offline */
    }
  }

  async function runOcr() {
    if (!currentFile || isRunning) return;
    isRunning = true;
    runBtn.disabled = true;
    runBtn.textContent = "⏳ Sedang membaca teks...";
    progressWrap.classList.remove("hidden");
    statusLabel.textContent = "Memuat engine OCR (Tesseract.js)...";
    percentLabel.textContent = "5%";
    progressFill.style.width = "5%";

    try {
      const Tesseract = await loadTesseractJs();
      const lang = langSelect.value || "ind+eng";
      const psm = psmSelect.value || "3";
      const useBest = bestModelCheck.checked;
      const sourceInput = await preprocessImageForOcr(currentFile, enhanceCheck.checked);

      const statusMap = {
        "loading tesseract core": "Memuat mesin OCR...",
        "initializing tesseract": "Menginisialisasi OCR...",
        "loading language traineddata": `Mengunduh kamus ${useBest ? "HD " : ""}(${lang})...`,
        "initializing api": "Menyiapkan pembacaan...",
        "recognizing text": "Memindai kata pada gambar...",
      };

      const workerOpts = {
        logger: (m) => {
          if (m.status) {
            statusLabel.textContent = statusMap[m.status] || m.status;
          }
          if (typeof m.progress === "number") {
            const pct = Math.max(5, Math.min(100, Math.round(m.progress * 100)));
            percentLabel.textContent = `${pct}%`;
            progressFill.style.width = `${pct}%`;
          }
        },
      };
      if (useBest) {
        workerOpts.langPath = "https://tessdata.projectnaptha.com/4.0.0_best";
      }

      const worker = await Tesseract.createWorker(lang, 1, workerOpts);
      let result;
      try {
        await worker.setParameters({
          tessedit_pageseg_mode: psm,
          preserve_interword_spaces: "1",
        });
        result = await worker.recognize(sourceInput);
      } finally {
        await worker.terminate();
      }

      const cleaned = extractCleanOcrText(result.data, filterNoiseCheck.checked);
      const text = cleaned.text;
      const conf = cleaned.avgConfidence;
      const hasArabic = /[\u0600-\u06FF]/.test(text);

      outputArea.value = text || "(Tidak ada teks terbaca dari gambar ini — coba ubah Mode Tata Letak atau matikan filter noise.)";

      // Auto-optimize Arabic punctuation & spacing if Arabic text was detected
      if (hasArabic) {
        statusLabel.textContent = "Mengoptimalkan tanda baca & teks Arab...";
        await optimizeOcrArabic();
      }

      const finalWords = outputArea.value.trim() ? outputArea.value.trim().split(/\s+/).length : 0;
      const noiseNote = cleaned.removedNoise > 0 ? ` • ${cleaned.removedNoise} noise grafis dibuang` : "";
      resultStats.textContent = `${finalWords.toLocaleString("id-ID")} kata • Akurasi OCR: ~${conf}%${noiseNote}${hasArabic ? " • Arab Dioptimalkan" : ""}`;
      outputArea.setAttribute("dir", "auto");
      $$(".ocr-dir-btn").forEach((b) => b.classList.toggle("active", b.dataset.ocrDir === "auto"));
      resultWrap.classList.remove("hidden");
      showToast("Teks dari gambar berhasil diambil dengan bersih!", "success");
    } catch (err) {
      showToast(err.message || "Gagal membaca teks dari gambar.", "error");
    } finally {
      isRunning = false;
      runBtn.disabled = !currentFile;
      runBtn.textContent = "🔍 Ambil Teks dari Gambar";
      setTimeout(() => progressWrap.classList.add("hidden"), 800);
    }
  }

  runBtn.addEventListener("click", runOcr);

  $("#ocrFixArabicBtn").addEventListener("click", async () => {
    await optimizeOcrArabic();
    showToast("Teks Arab & tanda baca dirapikan!", "success");
  });

  $("#ocrCopyBtn").addEventListener("click", () => {
    if (!outputArea.value.trim()) return;
    navigator.clipboard.writeText(outputArea.value);
    showToast("Teks hasil OCR disalin ke clipboard!", "success");
  });

  $("#ocrDownloadTxtBtn").addEventListener("click", () => {
    if (!outputArea.value.trim()) return;
    const blob = new Blob([outputArea.value], { type: "text/plain;charset=utf-8" });
    triggerDownload(blob, "hasil-ocr-mytool.txt");
  });

  $("#ocrSendToTextBtn").addEventListener("click", () => {
    if (!outputArea.value.trim()) return;
    $("#textToolArea").value = outputArea.value;
    $("#textToolArea").dispatchEvent(new Event("input"));
    switchTool("text-tools");
    showToast("Teks dipindahkan ke Penghitung Kata & Alat Teks!", "success");
  });
}

/* ==================== 4C. PHOTO DOWNLOADER (SOSMED & WEB) ==================== */
function initPhotoDownloader() {
  const urlInput = $("#photoUrlInput");
  const inspectBtn = $("#photoInspectBtn");
  const errorBox = $("#photoErrorBox");
  const resultsWrap = $("#photoResultsWrap");
  const grid = $("#photoGrid");
  const zipBtn = $("#photoDownloadZipBtn");
  const cookieInput = $("#photoCookieFile");
  const cookieUploadBtn = $("#photoCookieUploadBtn");
  const cookieLabel = $("#photoCookieFileLabel");
  const cookieClearBtn = $("#photoCookieClearBtn");

  let currentImages = [];
  let currentSourceUrl = "";
  let cookiesTxt = "";

  cookieUploadBtn.addEventListener("click", () => cookieInput.click());
  cookieInput.addEventListener("change", async () => {
    const f = cookieInput.files?.[0];
    if (!f) return;
    cookiesTxt = await f.text();
    cookieLabel.textContent = `✅ ${f.name}`;
    cookieClearBtn.classList.remove("hidden");
    showToast("File cookie dimuat.", "success");
  });
  cookieClearBtn.addEventListener("click", () => {
    cookiesTxt = "";
    cookieInput.value = "";
    cookieLabel.textContent = "Belum ada file";
    cookieClearBtn.classList.add("hidden");
  });

  function showErr(msg) {
    errorBox.textContent = `❌ ${msg}`;
    errorBox.classList.remove("hidden");
  }
  function clearErr() {
    errorBox.textContent = "";
    errorBox.classList.add("hidden");
  }

  async function downloadOne(imgUrl, btnEl) {
    const prev = btnEl.textContent;
    btnEl.disabled = true;
    btnEl.textContent = "⏳ Mengunduh...";
    try {
      const res = await fetch("/api/photo/download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image_url: imgUrl, referer: currentSourceUrl }),
      });
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      const blob = await res.blob();
      const fname = filenameFromDisposition(res.headers.get("Content-Disposition"), "photo-mytool.jpg");
      triggerDownload(blob, fname);
      showToast(`Foto ${fname} diunduh!`, "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      btnEl.disabled = false;
      btnEl.textContent = prev;
    }
  }

  async function inspect() {
    const url = urlInput.value.trim();
    if (!url) {
      showToast("Tempel URL postingan sosmed atau halaman web terlebih dahulu.", "error");
      return;
    }
    inspectBtn.disabled = true;
    inspectBtn.textContent = "Mencari...";
    resultsWrap.classList.add("hidden");
    clearErr();
    try {
      const res = await fetch("/api/photo/inspect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, cookies_txt: cookiesTxt || null }),
      });
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      const data = await res.json();
      currentImages = data.images || [];
      currentSourceUrl = data.source_url || url;

      $("#photoResultTitle").textContent = data.title || "Hasil Foto";
      $("#photoResultMeta").textContent = `${data.platform} • ${currentImages.length} foto ditemukan`;
      zipBtn.classList.toggle("hidden", currentImages.length < 2);

      grid.innerHTML = "";
      currentImages.forEach((item) => {
        const proxySrc = `/api/photo/proxy?url=${encodeURIComponent(item.url)}&referer=${encodeURIComponent(currentSourceUrl)}`;
        const card = document.createElement("div");
        card.className = "photo-card";
        card.innerHTML = `
          <div class="photo-thumb-wrap">
            <img src="${proxySrc}" alt="${escapeHtml(item.label)}" loading="lazy" />
          </div>
          <div class="photo-card-body">
            <div>
              <div class="photo-card-title" title="${escapeHtml(item.label)}">${escapeHtml(item.label)}</div>
              <div class="muted tiny">${escapeHtml(item.source)}</div>
            </div>
            <button type="button" class="btn btn-secondary btn-sm">⬇️ Unduh Foto</button>
          </div>
        `;
        const dlBtn = card.querySelector("button");
        dlBtn.addEventListener("click", () => downloadOne(item.url, dlBtn));
        grid.appendChild(card);
      });

      resultsWrap.classList.remove("hidden");
      showToast(`Ditemukan ${currentImages.length} foto!`, "success");
    } catch (err) {
      showErr(err.message);
      showToast(err.message, "error");
    } finally {
      inspectBtn.disabled = false;
      inspectBtn.textContent = "Cari Foto";
    }
  }

  inspectBtn.addEventListener("click", inspect);
  urlInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") inspect();
  });

  zipBtn.addEventListener("click", async () => {
    if (!currentImages.length) return;
    zipBtn.disabled = true;
    zipBtn.textContent = "⏳ Membuat ZIP...";
    try {
      const res = await fetch("/api/photo/download-zip", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          image_urls: currentImages.map((i) => i.url),
          referer: currentSourceUrl,
        }),
      });
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      const blob = await res.blob();
      triggerDownload(blob, "photos-mytool.zip");
      showToast("Semua foto berhasil diunduh dalam ZIP!", "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      zipBtn.disabled = false;
      zipBtn.textContent = "📦 Unduh Semua (ZIP)";
    }
  });
}

/* ==================== 5. IMAGE COMPRESSOR ==================== */
function initImageTools() {
  let file = null;
  let lastResultBlob = null;
  let previewObjUrl = null;
  const submitBtn = $("#imgCompSubmitBtn");
  const qualityRange = $("#imgQualityRange");
  const qualityVal = $("#imgQualityVal");
  const resultBox = $("#imgCompResultBox");
  const copyResultBtn = $("#imgCompCopyResultBtn");
  const previewWrap = $("#imgCompPreviewWrap");
  const previewEl = $("#imgCompPreviewEl");

  function setSelectedImage(f, sourceLabel = "") {
    if (!f || !f.type.startsWith("image/")) {
      showToast("Pilih atau paste file gambar yang valid.", "error");
      return;
    }
    file = f;
    lastResultBlob = null;
    copyResultBtn.classList.add("hidden");
    $("#imgCompFileLabel").textContent = `🖼️ ${f.name} (${formatBytes(f.size)})${sourceLabel}`;
    submitBtn.disabled = false;
    resultBox.classList.add("hidden");
    if (previewObjUrl) URL.revokeObjectURL(previewObjUrl);
    previewObjUrl = URL.createObjectURL(f);
    previewEl.src = previewObjUrl;
    previewWrap.classList.remove("hidden");
  }

  qualityRange.addEventListener("input", () => {
    qualityVal.textContent = qualityRange.value;
  });

  bindDropzone($("#imgCompDropzone"), $("#imgCompFileInput"), (files) => {
    setSelectedImage(files[0]);
  });

  $("#imgCompPasteBtn").addEventListener("click", async () => {
    try {
      const pasted = await readImagesFromClipboard();
      if (!pasted.length) {
        showToast("Tidak ada gambar di clipboard. Copy gambar atau screenshot dulu!", "error");
        return;
      }
      setSelectedImage(pasted[0], " • dari Clipboard");
      showToast("Gambar dari clipboard berhasil dimuat!", "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  window.addEventListener("paste", (e) => {
    if (getActiveToolId() !== "image-tools") return;
    const item = Array.from(e.clipboardData?.items || []).find((it) => it.type.startsWith("image/"));
    if (!item) return;
    const blob = item.getAsFile();
    if (!blob) return;
    e.preventDefault();
    const pastedFile = new File([blob], `clipboard-${Date.now()}.png`, { type: blob.type || "image/png" });
    setSelectedImage(pastedFile, " • dari Clipboard");
    showToast("Gambar berhasil di-paste dari clipboard!", "success");
  });

  copyResultBtn.addEventListener("click", async () => {
    if (!lastResultBlob) return;
    try {
      await copyImageBlobToClipboard(lastResultBlob);
      showToast("Gambar hasil kompresi disalin ke clipboard!", "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  submitBtn.addEventListener("click", async () => {
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    fd.append("output_format", $("#imgFormatSelect").value);
    fd.append("quality", qualityRange.value);
    fd.append("max_width", $("#imgMaxWidthInput").value || "0");

    submitBtn.disabled = true;
    submitBtn.textContent = "Memproses...";
    try {
      const res = await fetch("/api/image/compress", { method: "POST", body: fd });
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      const orig = Number(res.headers.get("X-Original-Size") || file.size);
      const comp = Number(res.headers.get("X-Compressed-Size") || 0);
      const saved = res.headers.get("X-Saved-Percent") || "0";
      const dims = res.headers.get("X-Dimensions") || "";
      const name = filenameFromDisposition(res.headers.get("Content-Disposition"), "optimized.webp");
      const blob = await res.blob();
      lastResultBlob = blob;
      copyResultBtn.classList.remove("hidden");
      triggerDownload(blob, name);

      resultBox.innerHTML = `✅ <strong>${formatBytes(orig)}</strong> → <strong>${formatBytes(comp || blob.size)}</strong> (Hemat <strong>${saved}%</strong>) • Resolusi: ${dims}`;
      resultBox.classList.remove("hidden");
      showToast("Gambar berhasil dikompresi!", "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      submitBtn.textContent = "Kompres & Unduh Gambar";
      submitBtn.disabled = !file;
    }
  });
}

/* ==================== 6. QR CODE GENERATOR ==================== */
function initQrGenerator() {
  const sizeRange = $("#qrSizeRange");
  const sizeVal = $("#qrSizeVal");
  const btn = $("#qrGenerateBtn");
  const previewWrap = $("#qrPreviewWrap");
  const downloadLink = $("#qrDownloadLink");
  const copyBtn = $("#qrCopyBtn");
  let currentUrl = null;
  let currentBlob = null;

  sizeRange.addEventListener("input", () => {
    sizeVal.textContent = sizeRange.value;
  });

  copyBtn.addEventListener("click", async () => {
    if (!currentBlob) return;
    try {
      await copyImageBlobToClipboard(currentBlob);
      showToast("QR Code disalin ke clipboard!", "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  btn.addEventListener("click", async () => {
    const text = $("#qrTextInput").value.trim();
    if (!text) {
      showToast("Masukkan teks atau URL untuk QR Code.", "error");
      return;
    }
    btn.disabled = true;
    btn.textContent = "Membuat...";
    try {
      const res = await fetch("/api/qr/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          box_size: Number(sizeRange.value),
          fill_color: $("#qrFillColor").value,
          back_color: $("#qrBackColor").value,
        }),
      });
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      const blob = await res.blob();
      currentBlob = blob;
      if (currentUrl) URL.revokeObjectURL(currentUrl);
      currentUrl = URL.createObjectURL(blob);

      previewWrap.innerHTML = `<img src="${currentUrl}" alt="Generated QR Code" />`;
      downloadLink.href = currentUrl;
      downloadLink.classList.remove("hidden");
      copyBtn.classList.remove("hidden");
      showToast("QR Code siap digunakan!", "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      btn.disabled = false;
      btn.textContent = "Buat QR Code";
    }
  });
}

/* ==================== 6B. UNIFIED HYBRID LECTURE RECORDER & AUDIO COMPRESSOR ==================== */
function initLectureRecorder() {
  const titleInput = $("#recTitleInput");
  const langSelect = $("#recLangSelect");
  const boostSelect = $("#recBoostSelect");
  const statusPill = $("#recStatusPill");
  const statusText = $("#recStatusText");
  const timerEl = $("#recTimer");
  const meterFill = $("#micMeterFill");
  const startBtn = $("#recStartBtn");
  const pauseBtn = $("#recPauseBtn");
  const stopBtn = $("#recStopBtn");
  const bookmarkBtn = $("#recBookmarkBtn");
  const tsCheck = $("#recTimestampCheck");
  const interimBox = $("#recInterimBox");
  const audioWrap = $("#recAudioWrap");
  const audioPlayer = $("#recAudioPlayer");
  const audioDownload = $("#recAudioDownload");
  const compressRecBtn = $("#recCompressRecordedBtn");
  const transcribeRecBtn = $("#recTranscribeRecordedBtn");
  const transcriptArea = $("#recTranscriptArea");
  const wordStatsEl = $("#recWordStats");

  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;

  let isRecording = false;
  let isPaused = false;

  // Layer 1: Anti-lag rolling Web Speech API (instant for normal & fast speakers)
  let recognition = null;
  let sessionId = 0;
  let sessionStartedAt = 0;
  let lastSpeechAt = 0;
  let pendingInterim = "";
  let lastFinalLine = "";
  let watchdogInterval = null;
  let recentMicLevel = 0;

  // Layer 2: Automatic Quiet-Voice Rescue (runs in parallel every 12s; only sends
  // boosted audio to server when mic heard quiet voice that Layer 1 missed!)
  let rescueRecorder = null;
  let rescueTimer = null;
  let liveCapturedInWindow = false;
  let peakMicInWindow = 0;

  // Web Audio DSP vocal boost chain + full recording stream
  let rawStream = null;
  let boostedStream = null;
  let mediaRecorder = null;
  let audioChunks = [];
  let lastAudioBlob = null;
  let lastAudioUrl = null;

  let audioCtx = null;
  let gainNode = null;
  let analyser = null;
  let meterRaf = null;

  let elapsedSeconds = 0;
  let timerInterval = null;

  function formatHms(totalSec) {
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function updateWordStats() {
    const txt = transcriptArea.value.trim();
    const words = txt ? txt.split(/\s+/).length : 0;
    wordStatsEl.textContent = `${words.toLocaleString("id-ID")} kata`;
  }

  function appendTranscriptLine(text, customOffsetSec = null) {
    const clean = (text || "").trim();
    if (!clean) return;
    if (clean.toLowerCase() === lastFinalLine.toLowerCase()) return;
    lastFinalLine = clean;

    const sec = customOffsetSec !== null ? customOffsetSec : elapsedSeconds;
    const prefix = tsCheck.checked ? `[${formatHms(sec)}] ` : "";
    const sep = transcriptArea.value.trim() ? "\n" : "";
    transcriptArea.value += `${sep}${prefix}${clean}`;
    transcriptArea.scrollTop = transcriptArea.scrollHeight;
    updateWordStats();
  }

  // Live boost adjustment mid-recording
  boostSelect.addEventListener("change", () => {
    const g = Number(boostSelect.value) || 5.5;
    if (gainNode && audioCtx) {
      gainNode.gain.setTargetAtTime(g, audioCtx.currentTime, 0.05);
      showToast(`Sensitivitas suara pelan diatur ke ${g}x`, "info");
    }
  });

  function setupBoostedAudioChain(stream) {
    try {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const source = audioCtx.createMediaStreamSource(stream);

      const highpass = audioCtx.createBiquadFilter();
      highpass.type = "highpass";
      highpass.frequency.value = 85;

      const presence = audioCtx.createBiquadFilter();
      presence.type = "peaking";
      presence.frequency.value = 2500;
      presence.Q.value = 1.0;
      presence.gain.value = 4.0;

      gainNode = audioCtx.createGain();
      gainNode.gain.value = Number(boostSelect.value) || 5.5;

      const compressor = audioCtx.createDynamicsCompressor();
      compressor.threshold.value = -26;
      compressor.knee.value = 18;
      compressor.ratio.value = 9;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.16;

      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;

      const dest = audioCtx.createMediaStreamDestination();

      source.connect(highpass);
      highpass.connect(presence);
      presence.connect(gainNode);
      gainNode.connect(compressor);
      compressor.connect(analyser);
      compressor.connect(dest);

      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (!isRecording) {
          meterFill.style.width = "0%";
          recentMicLevel = 0;
          return;
        }
        if (isPaused) {
          meterFill.style.width = "0%";
          recentMicLevel = 0;
        } else {
          analyser.getByteFrequencyData(data);
          const avg = data.reduce((a, b) => a + b, 0) / data.length;
          const pct = Math.min(100, Math.round((avg / 55) * 100));
          recentMicLevel = pct;
          if (pct > peakMicInWindow) peakMicInWindow = pct;
          meterFill.style.width = `${pct}%`;
        }
        meterRaf = requestAnimationFrame(tick);
      };
      tick();

      return dest.stream;
    } catch {
      return stream;
    }
  }

  function stopAudioChain() {
    if (meterRaf) cancelAnimationFrame(meterRaf);
    meterRaf = null;
    meterFill.style.width = "0%";
    recentMicLevel = 0;
    gainNode = null;
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
    }
  }

  function pickRecorderMime() {
    if (MediaRecorder.isTypeSupported("audio/webm;codecs=opus")) return "audio/webm;codecs=opus";
    if (MediaRecorder.isTypeSupported("audio/webm")) return "audio/webm";
    return "";
  }

  /* ---- Layer 1: Anti-Lag Rolling Fresh Web Speech API ---- */
  function spawnFreshSpeechSession() {
    if (!SpeechRec || !isRecording || isPaused) return;

    const myId = ++sessionId;
    if (recognition) {
      const old = recognition;
      recognition = null;
      old.onresult = null;
      old.onend = null;
      old.onerror = null;
      try {
        old.stop();
      } catch {
        /* ignore */
      }
    }

    const rec = new SpeechRec();
    recognition = rec;
    rec.lang = langSelect.value;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    sessionStartedAt = Date.now();
    lastSpeechAt = Date.now();
    pendingInterim = "";

    rec.onresult = (event) => {
      if (myId !== sessionId || !isRecording || isPaused) return;
      lastSpeechAt = Date.now();

      let interim = "";
      let gotFinal = false;
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const transcript = res[0]?.transcript || "";
        if (res.isFinal) {
          if (transcript.trim()) {
            liveCapturedInWindow = true;
            appendTranscriptLine(transcript);
            gotFinal = true;
          }
        } else {
          interim += transcript;
        }
      }

      pendingInterim = interim.trim();
      if (pendingInterim) {
        liveCapturedInWindow = true;
        interimBox.textContent = `🎙️ Mendengarkan: ${pendingInterim}...`;
        interimBox.classList.remove("hidden");
      } else {
        interimBox.classList.add("hidden");
      }

      // Proactive anti-lag rotation right at natural sentence end after 35s
      if (gotFinal && Date.now() - sessionStartedAt >= 35000) {
        rotateSpeechSession(false);
      }
    };

    rec.onerror = (ev) => {
      if (myId !== sessionId) return;
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
        showToast("Izin mikrofon ditolak browser. Izinkan mikrofon lalu coba lagi.", "error");
        stopRecording();
      }
    };

    rec.onend = () => {
      if (myId !== sessionId) return;
      if (pendingInterim) {
        liveCapturedInWindow = true;
        appendTranscriptLine(pendingInterim);
        pendingInterim = "";
        interimBox.classList.add("hidden");
      }
      if (isRecording && !isPaused) {
        setTimeout(() => {
          if (myId === sessionId && isRecording && !isPaused) {
            spawnFreshSpeechSession();
          }
        }, 120);
      }
    };

    try {
      rec.start();
    } catch {
      setTimeout(() => {
        if (myId === sessionId && isRecording && !isPaused) {
          spawnFreshSpeechSession();
        }
      }, 400);
    }
  }

  function rotateSpeechSession(flushInterim) {
    if (!isRecording || isPaused) return;
    if (flushInterim && pendingInterim) {
      liveCapturedInWindow = true;
      appendTranscriptLine(pendingInterim);
      pendingInterim = "";
      interimBox.classList.add("hidden");
    }
    spawnFreshSpeechSession();
  }

  function startSpeechWatchdog() {
    if (watchdogInterval) clearInterval(watchdogInterval);
    watchdogInterval = setInterval(() => {
      if (!isRecording || isPaused || !SpeechRec) return;
      const now = Date.now();
      if (now - sessionStartedAt >= 48000) {
        rotateSpeechSession(true);
        return;
      }
      if (recentMicLevel >= 6 && now - lastSpeechAt >= 10000) {
        rotateSpeechSession(true);
      }
    }, 2500);
  }

  function stopSpeechWatchdog() {
    if (watchdogInterval) {
      clearInterval(watchdogInterval);
      watchdogInterval = null;
    }
  }

  /* ---- Layer 2: Automatic Background Quiet-Voice Rescue (12s Rolling Boosted Segments) ---- */
  function startQuietVoiceRescueCycle() {
    if (!isRecording || isPaused || !boostedStream) return;

    const mime = pickRecorderMime();
    const segChunks = [];
    const segStartOffset = elapsedSeconds;
    liveCapturedInWindow = false;
    peakMicInWindow = 0;

    try {
      rescueRecorder = mime ? new MediaRecorder(boostedStream, { mimeType: mime }) : new MediaRecorder(boostedStream);
    } catch {
      return;
    }

    rescueRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) segChunks.push(e.data);
    };

    rescueRecorder.onstop = async () => {
      const hadLiveText = liveCapturedInWindow;
      const hadQuietAudio = peakMicInWindow >= 4;

      // Only invoke server 35x boost rescue when:
      // 1) Browser has no live Web Speech API, OR
      // 2) Mic heard quiet voice that live Web Speech missed completely!
      if (SpeechRec && hadLiveText) return;
      if (!hadQuietAudio || !segChunks.length) return;

      const blob = new Blob(segChunks, { type: mime || "audio/webm" });
      if (blob.size < 1200) return;

      const prevText = interimBox.textContent;
      const wasHidden = interimBox.classList.contains("hidden");
      if (wasHidden) {
        interimBox.textContent = "🔊 Mengangkat suara pelan yang terlewat...";
        interimBox.classList.remove("hidden");
      }

      const fd = new FormData();
      fd.append("file", new File([blob], "rescue.webm", { type: blob.type }));
      fd.append("language", langSelect.value);
      fd.append("boost_audio", "true");
      fd.append("timestamp_offset", String(segStartOffset));
      fd.append("include_timestamps", tsCheck.checked ? "true" : "false");

      try {
        const res = await fetch("/api/transcribe/audio", { method: "POST", body: fd });
        if (res.ok) {
          const data = await res.json();
          if (data.full_text && data.full_text.trim()) {
            const sep = transcriptArea.value.trim() ? "\n" : "";
            transcriptArea.value += `${sep}${data.full_text.trim()}`;
            transcriptArea.scrollTop = transcriptArea.scrollHeight;
            updateWordStats();
          }
        }
      } catch {
        /* ignore transient network hiccup */
      } finally {
        if (wasHidden && !pendingInterim) {
          interimBox.classList.add("hidden");
        } else if (!wasHidden) {
          interimBox.textContent = prevText;
        }
      }
    };

    rescueRecorder.start();
    rescueTimer = setTimeout(() => {
      if (rescueRecorder && rescueRecorder.state === "recording") {
        rescueRecorder.stop();
      }
      if (isRecording && !isPaused) {
        startQuietVoiceRescueCycle();
      }
    }, 12000);
  }

  function stopQuietVoiceRescueCycle() {
    if (rescueTimer) {
      clearTimeout(rescueTimer);
      rescueTimer = null;
    }
    try {
      if (rescueRecorder && rescueRecorder.state !== "inactive") {
        rescueRecorder.stop();
      }
    } catch {
      /* ignore */
    }
    rescueRecorder = null;
  }

  async function startRecording() {
    try {
      rawStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
    } catch {
      showToast("Tidak dapat mengakses mikrofon. Pastikan izin mikrofon aktif di browser.", "error");
      return;
    }

    isRecording = true;
    isPaused = false;
    elapsedSeconds = 0;
    lastFinalLine = "";
    pendingInterim = "";
    timerEl.textContent = "00:00:00";
    audioChunks = [];
    lastAudioBlob = null;
    audioWrap.classList.add("hidden");

    boostedStream = setupBoostedAudioChain(rawStream);

    // Record full boosted lecture audio
    try {
      const mime = pickRecorderMime();
      mediaRecorder = mime ? new MediaRecorder(boostedStream, { mimeType: mime }) : new MediaRecorder(boostedStream);
      mediaRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) audioChunks.push(e.data);
      };
      mediaRecorder.onstop = () => {
        if (audioChunks.length) {
          lastAudioBlob = new Blob(audioChunks, { type: mediaRecorder.mimeType || "audio/webm" });
          if (lastAudioUrl) URL.revokeObjectURL(lastAudioUrl);
          lastAudioUrl = URL.createObjectURL(lastAudioBlob);
          audioPlayer.src = lastAudioUrl;
          const safeTitle = (titleInput.value.trim() || "rekaman-kuliah").replace(/[^a-zA-Z0-9_-]+/g, "-");
          audioDownload.href = lastAudioUrl;
          audioDownload.download = `${safeTitle}.webm`;
          audioWrap.classList.remove("hidden");
        }
      };
      mediaRecorder.start(1000);
    } catch {
      /* ignore */
    }

    // Launch BOTH layers seamlessly in parallel!
    if (SpeechRec) {
      spawnFreshSpeechSession();
      startSpeechWatchdog();
      statusText.textContent = `Merekam Hybrid (Live Anti-Lag + Auto-Angkat Suara Pelan ${boostSelect.value}x)`;
    } else {
      statusText.textContent = `Merekam & Transkrip Otomatis (Penguat Suara ${boostSelect.value}x + FFmpeg)`;
    }
    startQuietVoiceRescueCycle();

    statusPill.classList.remove("paused");
    statusPill.classList.add("recording");
    startBtn.classList.add("hidden");
    pauseBtn.classList.remove("hidden");
    pauseBtn.textContent = "⏸️ Jeda";
    stopBtn.classList.remove("hidden");
    bookmarkBtn.disabled = false;

    timerInterval = setInterval(() => {
      if (!isPaused) {
        elapsedSeconds++;
        timerEl.textContent = formatHms(elapsedSeconds);
      }
    }, 1000);
  }

  function togglePause() {
    if (!isRecording) return;
    isPaused = !isPaused;
    if (isPaused) {
      statusPill.classList.remove("recording");
      statusPill.classList.add("paused");
      statusText.textContent = "Dijeda";
      pauseBtn.textContent = "▶️ Lanjut";
      interimBox.classList.add("hidden");
      sessionId++;
      if (pendingInterim) {
        appendTranscriptLine(pendingInterim);
        pendingInterim = "";
      }
      try {
        if (recognition) recognition.stop();
      } catch {
        /* ignore */
      }
      stopQuietVoiceRescueCycle();
      try {
        if (mediaRecorder && mediaRecorder.state === "recording") mediaRecorder.pause();
      } catch {
        /* ignore */
      }
    } else {
      statusPill.classList.remove("paused");
      statusPill.classList.add("recording");
      pauseBtn.textContent = "⏸️ Jeda";
      statusText.textContent = SpeechRec
        ? `Merekam Hybrid (Live Anti-Lag + Auto-Angkat Suara Pelan ${boostSelect.value}x)`
        : `Merekam & Transkrip Otomatis (Penguat Suara ${boostSelect.value}x + FFmpeg)`;
      if (SpeechRec) spawnFreshSpeechSession();
      startQuietVoiceRescueCycle();
      try {
        if (mediaRecorder && mediaRecorder.state === "paused") mediaRecorder.resume();
      } catch {
        /* ignore */
      }
    }
  }

  function stopRecording() {
    if (!isRecording) return;
    isRecording = false;
    isPaused = false;
    sessionId++;

    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    stopSpeechWatchdog();
    stopQuietVoiceRescueCycle();

    if (pendingInterim) {
      appendTranscriptLine(pendingInterim);
      pendingInterim = "";
    }
    if (recognition) {
      const old = recognition;
      recognition = null;
      old.onend = null;
      old.onresult = null;
      try {
        old.stop();
      } catch {
        /* ignore */
      }
    }
    try {
      if (mediaRecorder && mediaRecorder.state !== "inactive") mediaRecorder.stop();
    } catch {
      /* ignore */
    }
    if (rawStream) {
      rawStream.getTracks().forEach((t) => t.stop());
      rawStream = null;
    }
    boostedStream = null;
    stopAudioChain();

    statusPill.classList.remove("recording", "paused");
    statusText.textContent = "Rekaman selesai";
    interimBox.classList.add("hidden");
    startBtn.classList.remove("hidden");
    pauseBtn.classList.add("hidden");
    stopBtn.classList.add("hidden");
    bookmarkBtn.disabled = true;
    showToast("Rekaman kelas selesai! Bisa langsung unduh atau kompres ke MP3 hemat.", "success");
  }

  startBtn.addEventListener("click", startRecording);
  pauseBtn.addEventListener("click", togglePause);
  stopBtn.addEventListener("click", stopRecording);

  bookmarkBtn.addEventListener("click", () => {
    const sep = transcriptArea.value.trim() ? "\n" : "";
    transcriptArea.value += `${sep}[${formatHms(elapsedSeconds)} ⭐ POIN PENTING] `;
    transcriptArea.focus();
    updateWordStats();
    showToast("Penanda Poin Penting ditambahkan!", "success");
  });

  transcriptArea.addEventListener("input", updateWordStats);

  // Server transcription helper (with FFmpeg 35x vocal boost!)
  async function sendAudioToServer(audioFile, btnEl, defaultLabel) {
    const fd = new FormData();
    fd.append("file", audioFile);
    fd.append("language", langSelect.value);
    fd.append("boost_audio", "true");
    fd.append("include_timestamps", tsCheck.checked ? "true" : "false");
    btnEl.disabled = true;
    btnEl.textContent = "⏳ Menguatkan suara & mentranskrip...";
    try {
      const res = await fetch("/api/transcribe/audio", { method: "POST", body: fd });
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      const data = await res.json();
      if (!data.full_text) {
        showToast("Tidak ada suara bicara yang terdeteksi jelas di rekaman ini.", "error");
        return;
      }
      const sep = transcriptArea.value.trim() ? "\n\n" : "";
      transcriptArea.value += `${sep}${data.full_text}`;
      updateWordStats();
      showToast(
        `Transkrip selesai (${data.duration_string}, ${data.word_count} kata${data.boost_applied ? " • Penguat Vokal Aktif" : ""})!`,
        "success"
      );
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      btnEl.disabled = false;
      btnEl.textContent = defaultLabel;
    }
  }

  // Audio compression helper (shared by both recorded audio & uploaded phone audio!)
  async function compressAudioRequest(audioFile, level, enhanceVoice, btnEl, defaultLabel, resultBannerEl = null) {
    const fd = new FormData();
    fd.append("file", audioFile);
    fd.append("level", level);
    fd.append("enhance_voice", enhanceVoice ? "true" : "false");
    btnEl.disabled = true;
    btnEl.textContent = "⏳ Mengompresi audio...";
    try {
      const res = await fetch("/api/audio/compress", { method: "POST", body: fd });
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      const orig = Number(res.headers.get("X-Original-Size") || audioFile.size);
      const comp = Number(res.headers.get("X-Compressed-Size") || 0);
      const saved = res.headers.get("X-Saved-Percent") || "0";
      const bitrate = res.headers.get("X-Bitrate") || "48k";
      const fname = filenameFromDisposition(res.headers.get("Content-Disposition"), "audio-hemat.mp3");
      const blob = await res.blob();
      triggerDownload(blob, fname);

      const summaryHtml = `✅ Audio dikompres (${bitrate} MP3): <strong>${formatBytes(orig)}</strong> → <strong>${formatBytes(comp || blob.size)}</strong> (Hemat <strong>${saved}%</strong>)`;
      if (resultBannerEl) {
        resultBannerEl.innerHTML = summaryHtml;
        resultBannerEl.classList.remove("hidden");
      }
      showToast(`Audio berhasil dikompres (${formatBytes(orig)} → ${formatBytes(comp || blob.size)}, hemat ${saved}%)!`, "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      btnEl.disabled = false;
      btnEl.textContent = defaultLabel;
    }
  }

  compressRecBtn.addEventListener("click", async () => {
    if (!lastAudioBlob) return;
    const safeTitle = (titleInput.value.trim() || "rekaman-kuliah").replace(/[^a-zA-Z0-9_-]+/g, "-");
    const f = new File([lastAudioBlob], `${safeTitle}.webm`, { type: lastAudioBlob.type || "audio/webm" });
    await compressAudioRequest(f, "voice", true, compressRecBtn, "🗜️ Kompres MP3 Hemat");
  });

  // Upload Audio Compressor Card
  let compAudioFile = null;
  const audioCompSubmitBtn = $("#audioCompSubmitBtn");
  const audioCompResultBox = $("#audioCompResultBox");

  bindDropzone($("#audioCompDropzone"), $("#audioCompInput"), (files) => {
    const f = files[0];
    if (!f) return;
    compAudioFile = f;
    $("#audioCompLabel").textContent = `🎵 ${f.name} (${formatBytes(f.size)})`;
    audioCompSubmitBtn.disabled = false;
    audioCompResultBox.classList.add("hidden");
  });

  audioCompSubmitBtn.addEventListener("click", async () => {
    if (!compAudioFile) return;
    await compressAudioRequest(
      compAudioFile,
      $("#audioCompLevelSelect").value,
      $("#audioCompEnhanceCheck").checked,
      audioCompSubmitBtn,
      "🗜️ Kompres & Unduh MP3",
      audioCompResultBox
    );
  });

  transcribeRecBtn.addEventListener("click", async () => {
    if (!lastAudioBlob) return;
    const f = new File([lastAudioBlob], "rekaman-kuliah.webm", { type: lastAudioBlob.type || "audio/webm" });
    await sendAudioToServer(f, transcribeRecBtn, "🤖 Transkrip Ulang via Server");
  });

  // Upload audio file dropzone
  let uploadedAudioFile = null;
  const audioTranscribeBtn = $("#audioTranscribeBtn");
  bindDropzone($("#audioUploadDropzone"), $("#audioUploadInput"), (files) => {
    const f = files[0];
    if (!f) return;
    uploadedAudioFile = f;
    $("#audioUploadLabel").textContent = `🎵 ${f.name} (${formatBytes(f.size)})`;
    audioTranscribeBtn.disabled = false;
  });
  audioTranscribeBtn.addEventListener("click", async () => {
    if (!uploadedAudioFile) return;
    await sendAudioToServer(uploadedAudioFile, audioTranscribeBtn, "📝 Ubah Rekaman Jadi Teks");
  });

  // Export & Copy actions
  $("#recCopyBtn").addEventListener("click", () => {
    if (!transcriptArea.value.trim()) return;
    navigator.clipboard.writeText(transcriptArea.value);
    showToast("Transkrip disalin ke clipboard!", "success");
  });

  $("#recDownloadTxtBtn").addEventListener("click", () => {
    const title = titleInput.value.trim() || "Catatan Kuliah";
    const text = `${title}\nTanggal: ${new Date().toLocaleString("id-ID")}\n${"=".repeat(40)}\n\n${transcriptArea.value}`;
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    triggerDownload(blob, `${title.replace(/[^a-zA-Z0-9_-]+/g, "-")}.txt`);
  });

  $("#recDownloadMdBtn").addEventListener("click", () => {
    const title = titleInput.value.trim() || "Catatan Kuliah";
    const md = `# ${title}\n\n- **Tanggal:** ${new Date().toLocaleString("id-ID")}\n- **Durasi:** ${timerEl.textContent}\n\n---\n\n${transcriptArea.value}\n`;
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    triggerDownload(blob, `${title.replace(/[^a-zA-Z0-9_-]+/g, "-")}.md`);
  });

  $("#recSendToTextBtn").addEventListener("click", () => {
    if (!transcriptArea.value.trim()) return;
    $("#textToolArea").value = transcriptArea.value;
    $("#textToolArea").dispatchEvent(new Event("input"));
    switchTool("text-tools");
    showToast("Transkrip dipindahkan ke Penghitung Kata & Rapikan Teks!", "success");
  });

  $("#recClearBtn").addEventListener("click", () => {
    transcriptArea.value = "";
    updateWordStats();
  });

  // Saved Lecture Notes in localStorage
  let savedNotes = JSON.parse(localStorage.getItem("mytool_lecture_notes") || "[]");
  const savedListEl = $("#savedNotesList");
  const savedCountEl = $("#savedNotesCount");

  function renderNotes() {
    savedCountEl.textContent = savedNotes.length;
    savedListEl.innerHTML = "";
    if (!savedNotes.length) {
      savedListEl.innerHTML = `<div class="muted small">Belum ada catatan kuliah tersimpan.</div>`;
      return;
    }
    savedNotes.forEach((note, idx) => {
      const el = document.createElement("div");
      el.className = "saved-item";
      el.innerHTML = `
        <div style="min-width: 0; flex: 1;">
          <div class="file-name">${escapeHtml(note.title)}</div>
          <div class="muted tiny">${escapeHtml(note.date)} • ${escapeHtml(note.duration)} • ${note.words} kata</div>
        </div>
        <div class="inline-btns">
          <button type="button" class="mini-btn" data-act="load">Buka</button>
          <button type="button" class="mini-btn danger" data-act="del">✕</button>
        </div>
      `;
      el.querySelector('[data-act="load"]').onclick = () => {
        titleInput.value = note.title;
        transcriptArea.value = note.text;
        updateWordStats();
        showToast(`Catatan "${note.title}" dimuat!`, "success");
      };
      el.querySelector('[data-act="del"]').onclick = () => {
        savedNotes.splice(idx, 1);
        localStorage.setItem("mytool_lecture_notes", JSON.stringify(savedNotes));
        renderNotes();
      };
      savedListEl.appendChild(el);
    });
  }

  $("#recSaveNoteBtn").addEventListener("click", () => {
    const txt = transcriptArea.value.trim();
    if (!txt) {
      showToast("Belum ada teks transkrip untuk disimpan.", "error");
      return;
    }
    const title = titleInput.value.trim() || `Catatan Kuliah ${new Date().toLocaleDateString("id-ID")}`;
    savedNotes.unshift({
      title,
      date: new Date().toLocaleString("id-ID"),
      duration: timerEl.textContent,
      words: txt.split(/\s+/).length,
      text: txt,
    });
    localStorage.setItem("mytool_lecture_notes", JSON.stringify(savedNotes));
    renderNotes();
    showToast(`Catatan "${title}" tersimpan di browser!`, "success");
  });

  $("#clearSavedNotesBtn").addEventListener("click", () => {
    savedNotes = [];
    localStorage.setItem("mytool_lecture_notes", "[]");
    renderNotes();
  });

  renderNotes();
  updateWordStats();
}

/* ==================== 7. CITATION GENERATOR ==================== */
function initCitationGenerator() {
  const fields = ["citeStyle", "citeType", "citeAuthors", "citeYear", "citePublisher", "citeTitle", "citeVolIssue", "citeUrl"];
  let savedCites = JSON.parse(localStorage.getItem("mytool_citations") || "[]");

  function parseAuthors(raw) {
    return raw
      .split(";")
      .map((s) => s.trim())
      .filter(Boolean)
      .map((full) => {
        const parts = full.split(/\s+/);
        if (parts.length === 1) return { first: "", last: parts[0], full };
        const last = parts[parts.length - 1];
        const firsts = parts.slice(0, -1);
        const initials = firsts.map((p) => `${p[0].toUpperCase()}.`).join(" ");
        return { first: firsts.join(" "), last, initials, full };
      });
  }

  function buildCitation() {
    const style = $("#citeStyle").value;
    const type = $("#citeType").value;
    const authors = parseAuthors($("#citeAuthors").value);
    const year = $("#citeYear").value.trim() || "n.d.";
    const pub = $("#citePublisher").value.trim();
    const title = $("#citeTitle").value.trim();
    const vol = $("#citeVolIssue").value.trim();
    const url = $("#citeUrl").value.trim();

    if (!title && authors.length === 0) {
      $("#citeOutput").textContent = "Isi formulir di sebelah kiri untuk melihat hasil sitasi otomatis.";
      $("#inTextOutput").textContent = "-";
      return null;
    }

    let bib = "";
    let inText = "";

    if (style === "apa") {
      const aStr = authors.length
        ? authors
            .map((a) => (a.initials ? `${a.last}, ${a.initials}` : a.last))
            .join(", & ")
        : "Anonim";
      inText =
        authors.length === 0
          ? `(Anonim, ${year})`
          : authors.length === 1
          ? `(${authors[0].last}, ${year})`
          : authors.length === 2
          ? `(${authors[0].last} & ${authors[1].last}, ${year})`
          : `(${authors[0].last} et al., ${year})`;

      bib = `${aStr} (${year}). ${title || "Judul"}.`;
      if (pub) bib += type === "journal" ? ` ${pub}${vol ? `, ${vol}` : ""}.` : ` ${pub}.`;
      if (url) bib += ` ${url}`;
    } else if (style === "ieee") {
      const aStr = authors.length
        ? authors.map((a) => (a.initials ? `${a.initials} ${a.last}` : a.last)).join(", ")
        : "Anonim";
      inText = "[1]";
      bib =
        type === "book"
          ? `${aStr}, ${title || "Judul"}. ${pub ? pub + ", " : ""}${year}.${url ? " " + url : ""}`
          : `${aStr}, "${title || "Judul"}," ${pub ? pub + ", " : ""}${vol ? vol + ", " : ""}${year}.${url ? " [Online]. Available: " + url : ""}`;
    } else if (style === "mla") {
      const aStr = authors.length
        ? authors
            .map((a, i) => (i === 0 && a.first ? `${a.last}, ${a.first}` : a.full))
            .join(", and ")
        : "Anonim";
      inText = authors.length ? `(${authors[0].last})` : `("${title || "Judul"}")`;
      bib = `${aStr}. "${title || "Judul"}." ${pub ? pub + ", " : ""}${vol ? vol + ", " : ""}${year}.${url ? " " + url + "." : ""}`;
    } else {
      // Chicago
      const aStr = authors.length
        ? authors
            .map((a, i) => (i === 0 && a.first ? `${a.last}, ${a.first}` : a.full))
            .join(", and ")
        : "Anonim";
      inText = authors.length ? `(${authors[0].last} ${year})` : `(${year})`;
      bib = `${aStr}. ${year}. "${title || "Judul"}." ${pub ? pub + " " : ""}${vol ? vol : ""}.${url ? " " + url + "." : ""}`;
    }

    bib = bib.replace(/\s+/g, " ").trim();
    $("#citeOutput").textContent = bib;
    $("#inTextOutput").textContent = inText;
    return { bib, inText };
  }

  function renderSaved() {
    $("#savedCiteCount").textContent = savedCites.length;
    const list = $("#savedCitesList");
    list.innerHTML = "";
    if (savedCites.length === 0) {
      list.innerHTML = `<div class="muted small">Belum ada sitasi tersimpan.</div>`;
      return;
    }
    savedCites.forEach((item, idx) => {
      const el = document.createElement("div");
      el.className = "saved-item";
      el.innerHTML = `<span>${escapeHtml(item)}</span><button class="mini-btn danger">✕</button>`;
      el.querySelector("button").onclick = () => {
        savedCites.splice(idx, 1);
        localStorage.setItem("mytool_citations", JSON.stringify(savedCites));
        renderSaved();
      };
      list.appendChild(el);
    });
  }

  fields.forEach((id) => $(`#${id}`).addEventListener("input", buildCitation));

  $("#copyCiteBtn").addEventListener("click", () => {
    navigator.clipboard.writeText($("#citeOutput").textContent);
    showToast("Sitasi disalin ke clipboard!", "success");
  });
  $("#copyInTextBtn").addEventListener("click", () => {
    navigator.clipboard.writeText($("#inTextOutput").textContent);
    showToast("Kutipan in-text disalin!", "success");
  });
  $("#citeSaveBtn").addEventListener("click", () => {
    const res = buildCitation();
    if (!res) {
      showToast("Lengkapi minimal judul atau penulis terlebih dahulu.", "error");
      return;
    }
    savedCites.unshift(res.bib);
    localStorage.setItem("mytool_citations", JSON.stringify(savedCites));
    renderSaved();
    showToast("Ditambahkan ke Daftar Pustaka!", "success");
  });
  $("#copyAllCitesBtn").addEventListener("click", () => {
    if (!savedCites.length) return;
    navigator.clipboard.writeText(savedCites.join("\n\n"));
    showToast(`${savedCites.length} daftar pustaka disalin!`, "success");
  });
  $("#clearCitesBtn").addEventListener("click", () => {
    savedCites = [];
    localStorage.setItem("mytool_citations", "[]");
    renderSaved();
  });

  renderSaved();
}

/* ==================== 8. GPA / IPK CALCULATOR ==================== */
const GRADE_POINTS = {
  A: 4.0,
  "A-": 3.75,
  "B+": 3.5,
  B: 3.0,
  "B-": 2.75,
  "C+": 2.5,
  C: 2.0,
  D: 1.0,
  E: 0.0,
};

function initGpaCalculator() {
  const defaultCourses = [
    { name: "Algoritma & Pemrograman", sks: 3, grade: "A" },
    { name: "Basis Data", sks: 3, grade: "A-" },
    { name: "Matematika Diskrit", sks: 3, grade: "B+" },
  ];
  let courses = JSON.parse(localStorage.getItem("mytool_gpa_courses") || "null") || defaultCourses;
  const rowsEl = $("#courseRows");

  function compute() {
    localStorage.setItem("mytool_gpa_courses", JSON.stringify(courses));
    let totalSks = 0;
    let totalBobot = 0;
    courses.forEach((c) => {
      const sks = Math.max(0, Number(c.sks) || 0);
      totalSks += sks;
      totalBobot += sks * (GRADE_POINTS[c.grade] ?? 0);
    });

    const ips = totalSks > 0 ? totalBobot / totalSks : 0;
    const prevIpk = Math.max(0, Math.min(4, Number($("#prevIpkInput").value) || 0));
    const prevSks = Math.max(0, Number($("#prevSksInput").value) || 0);

    const cumSks = prevSks + totalSks;
    const ipk = cumSks > 0 ? (prevIpk * prevSks + totalBobot) / cumSks : 0;

    $("#ipsValue").textContent = ips.toFixed(2);
    $("#sksSemesterValue").textContent = totalSks;
    $("#ipkValue").textContent = ipk.toFixed(2);
  }

  function render() {
    rowsEl.innerHTML = "";
    courses.forEach((course, idx) => {
      const row = document.createElement("div");
      row.className = "course-row";
      const opts = Object.keys(GRADE_POINTS)
        .map((g) => `<option value="${g}" ${course.grade === g ? "selected" : ""}>${g} (${GRADE_POINTS[g]})</option>`)
        .join("");

      row.innerHTML = `
        <input type="text" class="input" value="${escapeHtml(course.name)}" placeholder="Nama Mata Kuliah" />
        <input type="number" class="input" min="1" max="12" value="${course.sks}" />
        <select class="input">${opts}</select>
        <button class="mini-btn danger" title="Hapus">✕</button>
      `;

      const [nameInput, sksInput, gradeSelect, delBtn] = row.children;
      nameInput.oninput = () => { courses[idx].name = nameInput.value; compute(); };
      sksInput.oninput = () => { courses[idx].sks = Number(sksInput.value); compute(); };
      gradeSelect.onchange = () => { courses[idx].grade = gradeSelect.value; compute(); };
      delBtn.onclick = () => { courses.splice(idx, 1); render(); };
      rowsEl.appendChild(row);
    });
    compute();
  }

  $("#addCourseBtn").addEventListener("click", () => {
    courses.push({ name: "", sks: 3, grade: "A" });
    render();
  });
  $("#resetGpaBtn").addEventListener("click", () => {
    courses = JSON.parse(JSON.stringify(defaultCourses));
    $("#prevIpkInput").value = "";
    $("#prevSksInput").value = "";
    render();
  });
  $("#prevIpkInput").addEventListener("input", compute);
  $("#prevSksInput").addEventListener("input", compute);

  render();
}

/* ==================== 9. POMODORO & TASKS ==================== */
function playChime() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.25);
    gain.gain.setValueAtTime(0.18, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
  } catch {
    /* ignore audio errors */
  }
}

function initPomodoroAndTasks() {
  let durationSec = 25 * 60;
  let remainingSec = durationSec;
  let timerId = null;
  let sessionsDone = Number(localStorage.getItem("mytool_pomo_sessions") || 0);

  const display = $("#pomoDisplay");
  const startBtn = $("#pomoStartBtn");
  const sessionsEl = $("#pomoSessionsCount");

  function renderClock() {
    const m = Math.floor(remainingSec / 60);
    const s = remainingSec % 60;
    display.textContent = `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    sessionsEl.textContent = `Sesi selesai: ${sessionsDone}`;
  }

  function stopTimer() {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
    startBtn.textContent = "▶ Mulai";
  }

  $$("[data-pomo-min]").forEach((btn) => {
    btn.addEventListener("click", () => {
      $$("[data-pomo-min]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      stopTimer();
      durationSec = Number(btn.dataset.pomoMin) * 60;
      remainingSec = durationSec;
      $("#pomoModeLabel").textContent = btn.dataset.pomoLabel;
      renderClock();
    });
  });

  startBtn.addEventListener("click", () => {
    if (timerId) {
      stopTimer();
      return;
    }
    startBtn.textContent = "⏸ Jeda";
    timerId = setInterval(() => {
      remainingSec--;
      if (remainingSec <= 0) {
        stopTimer();
        remainingSec = 0;
        sessionsDone++;
        localStorage.setItem("mytool_pomo_sessions", String(sessionsDone));
        playChime();
        showToast("Waktu sesi selesai! Saatnya istirahat atau lanjut sesi berikutnya.", "success");
      }
      renderClock();
    }, 1000);
  });

  $("#pomoResetBtn").addEventListener("click", () => {
    stopTimer();
    remainingSec = durationSec;
    renderClock();
  });
  renderClock();

  // Tasks
  let tasks = JSON.parse(localStorage.getItem("mytool_tasks") || "[]");
  const taskListEl = $("#taskList");

  function renderTasks() {
    localStorage.setItem("mytool_tasks", JSON.stringify(tasks));
    taskListEl.innerHTML = "";
    if (!tasks.length) {
      taskListEl.innerHTML = `<div class="muted small">Belum ada tugas. Tambahkan tugas kuliah atau deadline Anda di atas!</div>`;
      return;
    }
    tasks.forEach((task, idx) => {
      const el = document.createElement("div");
      el.className = `task-item ${task.done ? "done" : ""}`;
      el.innerHTML = `
        <label class="task-left">
          <input type="checkbox" ${task.done ? "checked" : ""} />
          <div>
            <div class="task-text">${escapeHtml(task.title)}</div>
            ${task.due ? `<div class="muted tiny">Deadline: ${escapeHtml(task.due)}</div>` : ""}
          </div>
        </label>
        <button class="mini-btn danger">✕</button>
      `;
      el.querySelector("input").onchange = (e) => {
        tasks[idx].done = e.target.checked;
        renderTasks();
      };
      el.querySelector("button").onclick = () => {
        tasks.splice(idx, 1);
        renderTasks();
      };
      taskListEl.appendChild(el);
    });
  }

  $("#taskForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const title = $("#taskTitleInput").value.trim();
    if (!title) return;
    tasks.unshift({ title, due: $("#taskDueInput").value, done: false });
    $("#taskTitleInput").value = "";
    $("#taskDueInput").value = "";
    renderTasks();
  });
  renderTasks();
}

/* ==================== 10. WORD COUNTER & TEXT CLEANER ==================== */
function initTextTools() {
  const area = $("#textToolArea");
  bindDirectionToggle(".text-dir-btn", area);

  function updateStats() {
    const text = area.value;
    const trimmed = text.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    const chars = text.length;
    const paras = trimmed ? trimmed.split(/\n\s*\n/).length : 0;
    const speakMins = words > 0 ? Math.max(1, Math.ceil(words / 130)) : 0;

    $("#statWords").textContent = words.toLocaleString("id-ID");
    $("#statChars").textContent = chars.toLocaleString("id-ID");
    $("#statParas").textContent = paras;
    $("#statSpeak").textContent = `${speakMins} mnt`;
  }

  area.addEventListener("input", updateStats);

  $$("[data-text-op]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const op = btn.dataset.textOp;
      const val = area.value;
      if (op === "clean-spaces") {
        // Great for cleaning broken line-wraps copied from PDFs
        area.value = val
          .replace(/\r\n/g, "\n")
          .replace(/([^\n])\n([^\n])/g, "$1 $2")
          .replace(/[ \t]+/g, " ")
          .replace(/\n{3,}/g, "\n\n")
          .trim();
        showToast("Spasi & baris patah dari PDF dirapikan!", "success");
      } else if (op === "fix-arabic" || op === "reverse-arabic") {
        if (!val.trim()) return;
        try {
          const res = await fetch("/api/text/optimize-arabic", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: val, reverse_visual: op === "reverse-arabic" }),
          });
          if (!res.ok) throw new Error(await parseErrorResponse(res));
          const data = await res.json();
          area.value = data.text;
          showToast(
            op === "reverse-arabic"
              ? "Urutan teks Arab dibalik & tanda baca dirapikan!"
              : "Teks Arab & tanda baca dirapikan!",
            "success"
          );
        } catch (err) {
          showToast(err.message, "error");
        }
      } else if (op === "strip-harakat") {
        area.value = val.replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, "");
        showToast("Harakat / tashkeel dihapus!", "success");
      } else if (op === "upper") {
        area.value = val.toUpperCase();
      } else if (op === "lower") {
        area.value = val.toLowerCase();
      } else if (op === "title") {
        area.value = val.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
      } else if (op === "sentence") {
        area.value = val
          .toLowerCase()
          .replace(/(^\s*\w|[.!?]\s+\w)/g, (c) => c.toUpperCase());
      } else if (op === "copy") {
        navigator.clipboard.writeText(val);
        showToast("Teks disalin!", "success");
      } else if (op === "clear") {
        area.value = "";
      }
      updateStats();
    });
  });

  updateStats();
}

/* ==================== BOOTSTRAP ==================== */
document.addEventListener("DOMContentLoaded", () => {
  initNavigation();
  checkServerHealth();
  initPdfMerge();
  initPdfCompress();
  initPdfSplitAndImg2Pdf();
  initPdfExtract();
  initImageOcr();
  initMediaDownloader();
  initPhotoDownloader();
  initImageTools();
  initQrGenerator();
  initLectureRecorder();
  initCitationGenerator();
  initGpaCalculator();
  initPomodoroAndTasks();
  initTextTools();
});
