/* MyTool — Student Utility Hub Frontend Logic */

const TOOL_TITLES = {
  dashboard: "MyToolz",
  "pdf-merge": "Gabung PDF",
  "pdf-compress": "Kompres PDF",
  "pdf-split": "Pisah PDF & Foto ke PDF",
  "pdf-organize": "Edit Halaman PDF",
  "doc-scanner": "Scan Dokumen ke PDF",
  "pdf-extract": "Ekstrak Teks & Gambar PDF",
  "image-ocr": "Ambil Teks dari Gambar (OCR)",
  "media-downloader": "Download Video & Story",
  "photo-downloader": "Download Foto (Sosmed & Web)",
  "image-tools": "Kompres & Konversi Gambar",
  "image-convert": "Ubah Format Gambar",
  "qr-generator": "QR Code Generator",
  notes: "Catatan & Notes",
  flashcards: "Flashcard & Kuis",
  schedule: "Jadwal Kuliah",
  "lecture-recorder": "Rekam & Transkrip Kuliah",
  citation: "Sitasi & Daftar Pustaka",
  gpa: "Kalkulator IPS & IPK",
  pomodoro: "Pomodoro & Tugas Kuliah",
  "text-tools": "Penghitung Kata & Teks",
  translator: "Penerjemah Akademik",
  "outline-maker": "Kerangka Makalah & PPT",
  "writing-studio": "Ringkas, Parafrase & Cek AI",
  "pdf-sign": "TTD, Watermark & Nomor PDF",
  "pdf-security": "Kunci & Buka Password PDF",
  "zip-batch": "Kemas .ZIP & Rename Massal",
  "diagram-maker": "Diagram & Mind Map",
  "diff-checker": "Bandingkan 2 Teks (Diff)",
  "stat-converter": "Statistik, Satuan & Hijriah",
  countdown: "Countdown Ujian & Deadline",
  "table-maker": "Pembuat Tabel Rapih",
  "pdf-annotate": "Coret & Stabilo PDF",
  "pdf-chat": "Bedah & Chat PDF AI",
  "doc-templates": "CV ATS & Surat Resmi",
  "chart-maker": "Pembuat Grafik Data",
  "latex-maker": "Rumus Matematika / LaTeX",
  attendance: "Tracker Absensi UAS",
  "budget-split": "Budget & Split Bill",
  "pdf-repair": "Perbaiki & Normalisasi PDF",
};

const TOOL_HUBS = {
  "pdf-studio": [
    { tool: "pdf-merge", label: "📑 Gabung" },
    { tool: "pdf-compress", label: "🗜️ Kompres" },
    { tool: "pdf-split", label: "✂️ Pisah & Foto→PDF" },
    { tool: "pdf-organize", label: "🧩 Edit Hal" },
    { tool: "pdf-sign", label: "✍️ TTD & Nomor" },
    { tool: "pdf-annotate", label: "🖍️ Coret & Stabilo" },
    { tool: "pdf-security", label: "🔒 Kunci & Buka" },
    { tool: "pdf-repair", label: "🛠️ Perbaiki & Normalisasi" },
    { tool: "pdf-extract", label: "📄 Ekstrak" },
  ],
  "pdf-ai-ocr": [
    { tool: "pdf-chat", label: "💬 Bedah & Chat PDF" },
    { tool: "image-ocr", label: "🔍 OCR Gambar/PDF" },
    { tool: "doc-scanner", label: "📷 Scan Dokumen" },
  ],
  "media-hub": [
    { tool: "media-downloader", label: "🎬 Video & Story" },
    { tool: "photo-downloader", label: "📸 Foto Sosmed/Web" },
  ],
  "image-hub": [
    { tool: "image-tools", label: "🖼️ Kompres Gambar" },
    { tool: "image-convert", label: "🔁 Ubah Format" },
    { tool: "qr-generator", label: "📱 QR Code" },
  ],
  "writing-hub": [
    { tool: "writing-studio", subtab: "summarize", label: "📝 Ringkas" },
    { tool: "writing-studio", subtab: "paraphrase", label: "🔄 Parafrase" },
    { tool: "writing-studio", subtab: "ai-check", label: "🕵️ Cek AI" },
    { tool: "writing-studio", subtab: "proofread", label: "✅ Proofreader" },
    { tool: "translator", label: "🌐 Terjemah" },
    { tool: "text-tools", label: "✍️ Kata & Arab" },
    { tool: "diff-checker", label: "🔍 Diff 2 Teks" },
  ],
  "academic-hub": [
    { tool: "outline-maker", label: "📐 Kerangka Makalah/PPT" },
    { tool: "citation", label: "📚 Sitasi Pustaka" },
    { tool: "latex-maker", label: "🧪 Rumus LaTeX" },
  ],
  "visual-hub": [
    { tool: "chart-maker", label: "📈 Grafik PNG" },
    { tool: "table-maker", label: "📊 Tabel Rapih" },
    { tool: "diagram-maker", label: "🗺️ Diagram & Mind Map" },
  ],
  "planner-hub": [
    { tool: "schedule", label: "📅 Jadwal Kuliah" },
    { tool: "attendance", label: "✅ Absensi UAS" },
    { tool: "countdown", label: "⏳ Countdown Ujian" },
    { tool: "gpa", label: "🎓 Kalkulator IPK" },
  ],
};

const TOOL_TO_HUB = {};
Object.entries(TOOL_HUBS).forEach(([hubId, tabs]) => {
  tabs.forEach((t) => {
    TOOL_TO_HUB[t.tool] = hubId;
  });
});

/* Lazy per-tool initialization registry for ultra-fast initial load */
const _lazyToolInits = new Map();
const _initializedTools = new Set();

window.registerToolInit = function registerToolInit(toolId, fn) {
  if (!toolId || typeof fn !== "function") return;
  if (!_lazyToolInits.has(toolId)) _lazyToolInits.set(toolId, []);
  _lazyToolInits.get(toolId).push(fn);
  if (_initializedTools.has(toolId)) {
    try {
      fn();
    } catch (err) {
      console.error(`Late init error for ${toolId}:`, err);
    }
  } else if (getActiveToolId() === toolId) {
    window.ensureToolInitialized(toolId);
  }
};

window.ensureToolInitialized = function ensureToolInitialized(toolId) {
  if (!toolId || _initializedTools.has(toolId)) return;
  const fns = _lazyToolInits.get(toolId);
  if (!fns || !fns.length) return;
  _initializedTools.add(toolId);
  for (const fn of fns) {
    try {
      fn();
    } catch (err) {
      console.error(`Tool init error (${toolId}):`, err);
    }
  }
  const panel = $(`#panel-${toolId}`);
  if (panel) {
    enhanceClearableInputs(panel);
    syncAllClearButtons(panel);
  }
};

const WRITING_TAB_META = {
  summarize: {
    pageTitle: "Ringkas Teks",
    heading: "📝 Ringkas Teks (Summarizer)",
    sub: "Rangkum artikel, catatan kuliah, atau jurnal panjang jadi poin penting & kata kunci secara instan.",
  },
  paraphrase: {
    pageTitle: "Parafrase Teks",
    heading: "🔄 Parafrase Teks (Paraphraser)",
    sub: "Tulis ulang kalimat dengan gaya Akademik, Standar, Ringkas, atau Santai tanpa merusak makna & sitasi.",
  },
  "ai-check": {
    pageTitle: "Cek AI (Detektor)",
    heading: "🕵️ Cek AI (Detektor Tulisan AI)",
    sub: "Analisis pola gaya bahasa untuk mengecek indikasi tulisan AI (ChatGPT/Gemini) vs tulisan manusia per kalimat.",
  },
  proofread: {
    pageTitle: "Proofreader EYD V & Grammar",
    heading: "✅ Proofreader (Typo, EYD V & Grammar)",
    sub: "Periksa ejaan tidak baku (KBBI/EYD V), typo, tanda baca, spasi, dan grammar bahasa Inggris dengan 1-klik terapkan perbaikan.",
  },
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
  if (header && typeof header === "object" && typeof header.headers?.get === "function") {
    header = header.headers.get("Content-Disposition");
  }
  if (!header || typeof header !== "string") return fallback;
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

/* ==================== UNIVERSAL INPUT CLEAR (✕) & DRAFT PERSISTENCE ==================== */
const _CLEARABLE_TYPES = new Set(["text", "url", "email", "password", "search"]);

function syncClearButtonFor(el) {
  if (!el) return;
  if (el.id === "globalSearch") {
    const inlineBtn = $("#globalSearchClear");
    if (inlineBtn) inlineBtn.classList.toggle("hidden", !el.value.length);
    return;
  }
  const wrap = el.closest(".input-clear-wrap");
  const btn = wrap?.querySelector(":scope > .input-clear-btn");
  if (btn) btn.classList.toggle("hidden", !el.value.length);
}

function syncAllClearButtons(root = document) {
  root.querySelectorAll(".input, #globalSearch").forEach((el) => syncClearButtonFor(el));
}

function enhanceClearableInputs(root = document) {
  const globalSearch = $("#globalSearch");
  const globalSearchClear = $("#globalSearchClear");
  if (globalSearch && globalSearchClear && !globalSearchClear.dataset.bound) {
    globalSearchClear.dataset.bound = "1";
    globalSearchClear.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      globalSearch.value = "";
      globalSearch.dispatchEvent(new Event("input", { bubbles: true }));
      globalSearch.dispatchEvent(new Event("change", { bubbles: true }));
      syncClearButtonFor(globalSearch);
      globalSearch.focus();
    });
    globalSearch.addEventListener("input", () => syncClearButtonFor(globalSearch));
    syncClearButtonFor(globalSearch);
  }

  const fields = root.querySelectorAll("input.input, textarea.input");
  fields.forEach((el) => {
    if (el.dataset.clearEnhanced || el.dataset.noClear !== undefined || el.readOnly) return;
    const isTextarea = el.tagName === "TEXTAREA";
    const type = (el.getAttribute("type") || "text").toLowerCase();
    if (!isTextarea && !_CLEARABLE_TYPES.has(type)) return;

    el.dataset.clearEnhanced = "1";
    el.classList.add("has-clear-btn");

    let wrap = el.parentElement;
    if (!wrap || !wrap.classList.contains("input-clear-wrap")) {
      wrap = document.createElement("div");
      wrap.className = `input-clear-wrap${isTextarea ? " is-textarea" : ""}`;
      el.parentNode.insertBefore(wrap, el);
      wrap.appendChild(el);
    } else if (isTextarea) {
      wrap.classList.add("is-textarea");
    }

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "input-clear-btn hidden";
    btn.textContent = "✕";
    btn.title = "Hapus semua isi kotak";
    btn.setAttribute("aria-label", "Hapus semua isi kotak");
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      el.value = "";
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      syncClearButtonFor(el);
      el.focus();
    });
    wrap.appendChild(btn);

    el.addEventListener("input", () => syncClearButtonFor(el));
    el.addEventListener("change", () => syncClearButtonFor(el));
    syncClearButtonFor(el);
  });
}

function initSessionDraftPersistence() {
  const draftIds = [
    "mediaUrlInput",
    "photoUrlInput",
    "qrTextInput",
    "splitPagesInput",
    "recTitleInput",
    "recTranscriptArea",
    "textToolArea",
    "sumInputArea",
    "paraInputArea",
    "aiInputArea",
  ];
  for (const id of draftIds) {
    const el = $(`#${id}`);
    if (!el) continue;
    const storeKey = `mytool_draft_${id}`;
    try {
      const saved = sessionStorage.getItem(storeKey);
      if (saved !== null && saved !== "" && !el.value) {
        el.value = saved;
        el.dispatchEvent(new Event("input", { bubbles: true }));
      }
    } catch {
      /* ignore sessionStorage errors */
    }
    el.addEventListener("input", () => {
      try {
        if (el.value) sessionStorage.setItem(storeKey, el.value);
        else sessionStorage.removeItem(storeKey);
      } catch {
        /* ignore */
      }
    });
  }
}

async function pasteIntoUrlInput(inputEl, onDone) {
  if (!inputEl) return;
  try {
    const txt = (await navigator.clipboard.readText()).trim();
    if (!txt) {
      showToast("Clipboard masih kosong.", "error");
      inputEl.focus();
      return;
    }
    inputEl.value = txt;
    inputEl.dispatchEvent(new Event("input", { bubbles: true }));
    inputEl.focus();
    if (typeof onDone === "function") onDone(txt);
    showToast("Link berhasil ditempel!", "success");
  } catch {
    inputEl.focus();
    showToast("Ketuk & tahan kotak link lalu pilih Tempel (atau Ctrl+V).", "info");
  }
}

/* ==================== NAVIGATION, REFRESH PERSISTENCE & PHONE BACK ==================== */
const LAST_ROUTE_KEY = "mytool_last_route";
let activeWritingTab = "summarize";

function buildRouteHash(toolId, subTab = null) {
  if (!TOOL_TITLES[toolId] || toolId === "dashboard") return "#dashboard";
  if (toolId === "writing-studio") {
    const tab = WRITING_TAB_META[subTab] ? subTab : activeWritingTab || "summarize";
    return `#writing-studio/${tab}`;
  }
  return `#${toolId}`;
}

function parseRouteHash(rawHash) {
  const clean = String(rawHash || "").replace(/^#/, "").trim();
  if (!clean) return null;
  if (clean.startsWith("writing-studio/")) {
    const sub = clean.split("/")[1];
    return { tool: "writing-studio", subtab: WRITING_TAB_META[sub] ? sub : "summarize" };
  }
  if (clean === "writing-studio") {
    return { tool: "writing-studio", subtab: activeWritingTab || "summarize" };
  }
  if (TOOL_TITLES[clean]) {
    return { tool: clean, subtab: null };
  }
  return null;
}

function getCurrentRouteState() {
  const tool = getActiveToolId();
  return {
    tool,
    subtab: tool === "writing-studio" ? activeWritingTab || "summarize" : null,
  };
}

function saveLastRoute(toolId, subTab = null) {
  try {
    localStorage.setItem(LAST_ROUTE_KEY, buildRouteHash(toolId, subTab));
  } catch {
    /* ignore storage errors */
  }
}

function setWritingSubTab(tabKey, pushNav = false) {
  const key = WRITING_TAB_META[tabKey] ? tabKey : "summarize";
  if (pushNav) {
    switchTool("writing-studio", key);
    return;
  }
  activeWritingTab = key;
  $$(".writing-tab").forEach((btn) => {
    const isMatch = btn.dataset.wtab === key;
    btn.classList.toggle("active", isMatch);
    btn.setAttribute("aria-selected", isMatch ? "true" : "false");
  });
  $$(".writing-subpanel").forEach((panel) => {
    panel.classList.toggle("active", panel.id === `wtab-${key}`);
  });
  const meta = WRITING_TAB_META[key];
  const h2 = $("#writingMainTitle");
  const sub = $("#writingMainSub");
  if (h2) h2.textContent = meta.heading;
  if (sub) sub.textContent = meta.sub;
  if (getActiveToolId() === "writing-studio") {
    $("#pageTitle").textContent = meta.pageTitle;
    $$(".nav-item").forEach((n) => n.classList.remove("active"));
    const nav =
      $(`.nav-item[data-hub="writing-hub"]`) ||
      $(`.nav-item[data-tool="writing-studio"][data-subtab="${key}"]`);
    if (nav) nav.classList.add("active");
    renderHubSubnav("writing-studio", key);
    saveLastRoute("writing-studio", key);
  }
}

function openWritingStudio(tabKey, prefillText = null) {
  switchTool("writing-studio", tabKey);
  if (prefillText && prefillText.trim()) {
    const targetId =
      tabKey === "paraphrase"
        ? "#paraInputArea"
        : tabKey === "ai-check"
        ? "#aiInputArea"
        : "#sumInputArea";
    const el = $(targetId);
    if (el) {
      el.value = prefillText.trim();
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }
}

function closeMobileSidebarUi() {
  $("#sidebar").classList.remove("open");
  $("#sidebarOverlay").classList.remove("open");
  document.body.classList.remove("sidebar-open");
  syncBottomNav();
}

/* ==================== MOBILE BOTTOM NAV (thumb-friendly, auto-hides on scroll down) ==================== */
function syncBottomNav() {
  const nav = $("#mobileBottomNav");
  if (!nav) return;
  const drawerOpen = $("#sidebar")?.classList.contains("open");
  const onHome = getActiveToolId() === "dashboard";
  nav.querySelector('[data-bn="home"]')?.classList.toggle("active", Boolean(onHome && !drawerOpen));
  nav.querySelector('[data-bn="menu"]')?.classList.toggle("active", Boolean(drawerOpen));
}

function initBottomNav() {
  const nav = $("#mobileBottomNav");
  const scrollTopBtn = $("#scrollTopBtn");
  if (!nav) return;
  let lastY = window.scrollY;
  let ticking = false;
  let typing = false;
  let keyboardShrank = false;
  const getViewportSize = () => ({
    w: window.visualViewport ? Math.round(window.visualViewport.width) : window.innerWidth,
    h: window.visualViewport ? Math.min(window.innerHeight, Math.round(window.visualViewport.height)) : window.innerHeight,
  });
  let { w: lastVw, h: maxVh } = getViewportSize();

  const isKeyboardShrunk = () => {
    const { w, h } = getViewportSize();
    if (Math.abs(w - lastVw) > 60) {
      lastVw = w;
      maxVh = h;
      keyboardShrank = false;
      return false;
    }
    if (h > maxVh) maxVh = h;
    return h < maxVh - 120;
  };

  const show = () => nav.classList.remove("is-hidden");
  const hide = () => nav.classList.add("is-hidden");
  const isField = (el) => el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && el.type !== "range" && el.type !== "checkbox" && el.type !== "radio" && el.type !== "color" && el.type !== "file";

  nav.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-bn]");
    if (!btn) return;
    const act = btn.dataset.bn;
    if (act === "home") {
      switchTool("dashboard");
    } else if (act === "menu") {
      if ($("#sidebar").classList.contains("open")) closeMobileSidebar();
      else openMobileSidebar();
    } else if (act === "search") {
      if ($("#sidebar").classList.contains("open")) {
        closeMobileSidebarUi();
        if (history.state?.drawer) {
          try {
            const cur = getCurrentRouteState();
            history.replaceState({ tool: cur.tool, subtab: cur.subtab }, "", buildRouteHash(cur.tool, cur.subtab));
          } catch {
            /* ignore */
          }
        }
      }
      if (getActiveToolId() !== "dashboard") {
        switchTool("dashboard", null, { preserveScroll: true });
      }
      // Synchronous scroll + focus (no setTimeout / preventScroll) so iOS Safari opens the keyboard
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
      const searchEl = $("#globalSearch");
      if (searchEl) {
        searchEl.focus();
        const len = searchEl.value.length;
        try {
          searchEl.setSelectionRange(len, len);
        } catch {
          /* ignore */
        }
      }
    } else if (act === "gemini") {
      if ($("#sidebar").classList.contains("open")) closeMobileSidebarUi();
      $("#geminiGlobalBtn")?.click();
    } else if (act === "mobile") {
      if ($("#sidebar").classList.contains("open")) closeMobileSidebarUi();
      $("#mobileAccessBtn")?.click();
    } else if (act === "top") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
    syncBottomNav();
  });

  scrollTopBtn?.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  function syncScrollTopBtn(y = window.scrollY) {
    if (!scrollTopBtn) return;
    scrollTopBtn.classList.toggle("is-visible", !typing && y > 200);
  }

  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const y = Math.max(0, window.scrollY);
      const dy = y - lastY;
      const nearTop = y < 60;
      const nearBottom = window.innerHeight + y >= document.documentElement.scrollHeight - 80;
      if (typing && !isKeyboardShrunk() && !isField(document.activeElement)) {
        typing = false;
      }
      if (!typing) {
        if (nearTop || nearBottom || dy < -6) show();
        else if (dy > 8) hide();
      }
      syncScrollTopBtn(y);
      if (Math.abs(dy) > 6) lastY = y;
    });
  }
  window.addEventListener("scroll", onScroll, { passive: true });

  // Detect Android keyboard open & dismissal via hardware/gesture Back (which often does NOT trigger focusout)
  function onViewportChange() {
    const shrunk = isKeyboardShrunk();
    if (shrunk) {
      keyboardShrank = true;
      typing = true;
      hide();
    } else if (keyboardShrank) {
      keyboardShrank = false;
      typing = false;
      if (isField(document.activeElement)) {
        try {
          document.activeElement.blur();
        } catch {
          /* ignore */
        }
      }
      show();
    }
  }
  window.visualViewport?.addEventListener("resize", onViewportChange);
  window.addEventListener("resize", onViewportChange);

  // Tap anywhere on the page brings the bar back unless soft keyboard is genuinely open
  document.addEventListener("click", (e) => {
    if (typing && !isKeyboardShrunk() && !isField(e.target) && !isField(document.activeElement)) {
      typing = false;
    }
    if (!typing && nav.classList.contains("is-hidden") && !nav.contains(e.target)) show();
  });

  // Hide while the on-screen keyboard is open
  document.addEventListener("focusin", (e) => {
    if (isField(e.target)) {
      typing = true;
      hide();
      syncScrollTopBtn();
    }
  });
  document.addEventListener("focusout", () => {
    setTimeout(() => {
      if (!isField(document.activeElement) && !isKeyboardShrunk()) {
        typing = false;
        show();
        syncScrollTopBtn();
      }
    }, 120);
  });

  window.addEventListener("popstate", () => {
    setTimeout(() => {
      if (!isKeyboardShrunk()) {
        typing = false;
        keyboardShrank = false;
        if (isField(document.activeElement)) {
          try {
            document.activeElement.blur();
          } catch {
            /* ignore */
          }
        }
        show();
      }
      syncBottomNav();
    }, 0);
  });
  syncBottomNav();
}

function renderHubSubnav(toolId, subTab = null) {
  const bar = $("#hubSubnavBar");
  if (!bar) return;
  const hubId = TOOL_TO_HUB[toolId];
  if (!hubId || !TOOL_HUBS[hubId]) {
    bar.classList.add("hidden");
    bar.innerHTML = "";
    document.body.classList.remove("has-hub-subnav");
    return;
  }
  const tabs = TOOL_HUBS[hubId];
  bar.innerHTML = tabs
    .map((t) => {
      const isAct = t.tool === toolId && (!t.subtab || t.subtab === subTab);
      const subAttr = t.subtab ? ` data-hub-subtab="${escapeHtml(t.subtab)}"` : "";
      return `<button type="button" class="hub-tab-btn${isAct ? " active" : ""}" role="tab" aria-selected="${
        isAct ? "true" : "false"
      }" data-hub-tool="${escapeHtml(t.tool)}"${subAttr}>${escapeHtml(t.label)}</button>`;
    })
    .join("");
  bar.classList.remove("hidden");
  document.body.classList.add("has-hub-subnav");
  const activeBtn = bar.querySelector(".hub-tab-btn.active");
  activeBtn?.scrollIntoView({ inline: "nearest", block: "nearest" });
}

function applyToolUi(toolId, subTab = null, options = {}) {
  if (!TOOL_TITLES[toolId]) return;
  window.ensureToolInitialized?.(toolId);

  $$(".tool-panel").forEach((p) => p.classList.remove("active"));
  $$(".nav-item").forEach((n) => n.classList.remove("active"));

  const panel = $(`#panel-${toolId}`);
  if (panel) panel.classList.add("active");

  let resolvedSub = null;
  if (toolId === "writing-studio") {
    resolvedSub = WRITING_TAB_META[subTab] ? subTab : activeWritingTab || "summarize";
    setWritingSubTab(resolvedSub, false);
    $("#pageTitle").textContent = WRITING_TAB_META[resolvedSub]?.pageTitle || TOOL_TITLES[toolId];
  } else {
    $("#pageTitle").textContent = TOOL_TITLES[toolId];
  }

  const hubId = TOOL_TO_HUB[toolId];
  const nav =
    (hubId ? $(`.nav-item[data-hub="${hubId}"]`) : null) ||
    $(`.nav-item[data-tool="${toolId}"]`);
  if (nav) nav.classList.add("active");

  renderHubSubnav(toolId, resolvedSub);
  saveLastRoute(toolId, resolvedSub);
  syncAllClearButtons(panel || document);
  syncBottomNav();
  window.dispatchEvent(new Event("scroll"));
  if (options.scrollTop) {
    window.scrollTo({ top: 0, behavior: "auto" });
  }
}

function switchTool(toolId, subTab = null, options = {}) {
  if (!TOOL_TITLES[toolId]) return;
  const currentTool = getActiveToolId();
  const currentSub = currentTool === "writing-studio" ? activeWritingTab : null;
  const currentHash = buildRouteHash(currentTool, currentSub);

  const resolvedSub =
    toolId === "writing-studio"
      ? WRITING_TAB_META[subTab]
        ? subTab
        : activeWritingTab || "summarize"
      : null;
  const nextHash = buildRouteHash(toolId, resolvedSub);
  const wasDrawer = Boolean(history.state?.drawer);

  closeMobileSidebarUi();
  applyToolUi(toolId, resolvedSub, { scrollTop: !options.preserveScroll });

  if (options.fromHistory) return;

  try {
    if (wasDrawer && nextHash === currentHash) {
      history.back();
    } else if (wasDrawer || options.replace) {
      history.replaceState({ tool: toolId, subtab: resolvedSub }, "", nextHash);
    } else if (nextHash !== currentHash) {
      history.pushState({ tool: toolId, subtab: resolvedSub }, "", nextHash);
    }
  } catch {
    window.location.hash = nextHash;
  }
}

function openMobileSidebar() {
  $("#sidebar").classList.add("open");
  $("#sidebarOverlay").classList.add("open");
  document.body.classList.add("sidebar-open");
  syncBottomNav();
  if (!history.state?.drawer) {
    try {
      const cur = getCurrentRouteState();
      history.pushState({ ...cur, drawer: true }, "", buildRouteHash(cur.tool, cur.subtab));
    } catch {
      /* ignore */
    }
  }
}

function closeMobileSidebar() {
  closeMobileSidebarUi();
  if (history.state?.drawer) {
    try {
      history.back();
    } catch {
      /* ignore */
    }
  }
}

function openModalWithHistory(modalName, backdropEl) {
  if (!backdropEl) return;
  backdropEl.classList.remove("hidden");
  document.body.classList.add("modal-open");
  if (!history.state?.modal) {
    try {
      const cur = getCurrentRouteState();
      history.pushState({ ...cur, modal: modalName }, "", buildRouteHash(cur.tool, cur.subtab));
    } catch {
      /* ignore */
    }
  }
}

let ocrCameraCleanup = null;

function closeAllModalsUi() {
  $("#geminiModalBackdrop")?.classList.add("hidden");
  $("#mobileModalBackdrop")?.classList.add("hidden");
  $("#syncModalBackdrop")?.classList.add("hidden");
  if (!$("#ocrCamModalBackdrop")?.classList.contains("hidden")) {
    $("#ocrCamModalBackdrop")?.classList.add("hidden");
    ocrCameraCleanup?.();
  }
  const previewModal = $("#filePreviewBackdrop");
  if (previewModal && !previewModal.classList.contains("hidden")) window.FilePreview?.cleanup();
  document.body.classList.remove("modal-open");
}

function closeModalWithHistory(backdropEl) {
  if (backdropEl) backdropEl.classList.add("hidden");
  if (backdropEl?.id === "ocrCamModalBackdrop") ocrCameraCleanup?.();
  const anyVisible =
    !$("#geminiModalBackdrop")?.classList.contains("hidden") ||
    !$("#mobileModalBackdrop")?.classList.contains("hidden") ||
    !$("#syncModalBackdrop")?.classList.contains("hidden") ||
    !$("#ocrCamModalBackdrop")?.classList.contains("hidden") ||
    ($("#filePreviewBackdrop") && !$("#filePreviewBackdrop").classList.contains("hidden"));
  if (!anyVisible) document.body.classList.remove("modal-open");
  if (history.state?.modal) {
    try {
      history.back();
    } catch {
      /* ignore */
    }
  }
}

function initNavigation() {
  $$(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => switchTool(btn.dataset.tool, btn.dataset.subtab || null));
  });
  $$("[data-jump]").forEach((el) => {
    el.addEventListener("click", () => switchTool(el.dataset.jump, el.dataset.subtab || null));
  });

  $("#openSidebarBtn").addEventListener("click", openMobileSidebar);
  $("#closeSidebarBtn")?.addEventListener("click", closeMobileSidebar);
  $("#sidebarOverlay").addEventListener("click", closeMobileSidebar);

  // Allow tapping anywhere inside the search pill (including the 🔍 icon) to focus the input on iOS/mobile
  const searchBox = $("#globalSearch")?.closest(".search-box");
  if (searchBox) {
    searchBox.addEventListener("click", (e) => {
      if (e.target.closest("#globalSearchClear") || e.target === $("#globalSearch")) return;
      $("#globalSearch")?.focus();
    });
    if (searchBox.tagName === "FORM") {
      searchBox.addEventListener("submit", (e) => {
        e.preventDefault();
        $("#globalSearch")?.blur();
      });
    }
  }

  // Delegated hub sub-tab click handler
  $("#hubSubnavBar")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-hub-tool]");
    if (!btn) return;
    switchTool(btn.dataset.hubTool, btn.dataset.hubSubtab || null);
  });

  // Global search filters Hub cards AND shows direct quick-jump sub-tool pills
  const quickHitsBox = $("#searchQuickHits");
  const allSubTools = [];
  Object.values(TOOL_HUBS).forEach((tabs) => tabs.forEach((t) => allSubTools.push(t)));

  quickHitsBox?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-qjump-tool]");
    if (!btn) return;
    switchTool(btn.dataset.qjumpTool, btn.dataset.qjumpSubtab || null);
  });

  $("#globalSearch").addEventListener("input", (e) => {
    const q = e.target.value.trim().toLowerCase();
    if (q && getActiveToolId() !== "dashboard") {
      switchTool("dashboard", null, { preserveScroll: true });
    }
    let visible = 0;
    $$("#dashboardGrid .tool-card").forEach((card) => {
      const hay = `${card.textContent} ${card.dataset.keywords || ""}`.toLowerCase();
      const match = !q || hay.includes(q);
      card.style.display = match ? "" : "none";
      if (match) visible++;
    });

    if (quickHitsBox) {
      if (!q) {
        quickHitsBox.classList.add("hidden");
        quickHitsBox.innerHTML = "";
      } else {
        const hits = allSubTools
          .filter((t) => {
            const title = (TOOL_TITLES[t.tool] || "").toLowerCase();
            return t.label.toLowerCase().includes(q) || title.includes(q) || t.tool.includes(q);
          })
          .slice(0, 8);
        if (hits.length) {
          quickHitsBox.innerHTML =
            `<span class="tiny muted">⚡ Langsung buka:</span>` +
            hits
              .map(
                (t) =>
                  `<button type="button" class="mini-btn" data-qjump-tool="${escapeHtml(t.tool)}"${
                    t.subtab ? ` data-qjump-subtab="${escapeHtml(t.subtab)}"` : ""
                  }>${escapeHtml(t.label)}</button>`
              )
              .join("");
          quickHitsBox.classList.remove("hidden");
        } else {
          quickHitsBox.classList.add("hidden");
          quickHitsBox.innerHTML = "";
        }
      }
    }

    $("#toolCountLabel").textContent = q
      ? `${visible} Hub ditemukan`
      : `${visible} Hub • 47 fitur siap pakai`;
    syncClearButtonFor(e.target);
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

  // Restore exact active page after browser/HP refresh (or PWA launch) + seed Beranda underneath for Phone Back!
  const stateRoute =
    history.state && TOOL_TITLES[history.state.tool]
      ? { tool: history.state.tool, subtab: history.state.subtab || null }
      : null;
  const hashRoute = parseRouteHash(window.location.hash);
  let savedRoute = null;
  try {
    savedRoute = parseRouteHash(localStorage.getItem(LAST_ROUTE_KEY));
  } catch {
    /* ignore */
  }
  const initial = stateRoute || hashRoute || savedRoute || { tool: "dashboard", subtab: null };
  const initialHash = buildRouteHash(initial.tool, initial.subtab);

  try {
    if (!stateRoute && initial.tool !== "dashboard") {
      history.replaceState({ tool: "dashboard", subtab: null }, "", "#dashboard");
      history.pushState({ tool: initial.tool, subtab: initial.subtab }, "", initialHash);
    } else {
      history.replaceState({ tool: initial.tool, subtab: initial.subtab }, "", initialHash);
    }
  } catch {
    /* ignore */
  }
  applyToolUi(initial.tool, initial.subtab, { scrollTop: false });

  // Native Phone Back button / Android & iOS swipe-back handler
  window.addEventListener("popstate", (e) => {
    const st = e.state;
    if (!st?.modal) closeAllModalsUi();
    if (!st?.drawer) closeMobileSidebarUi();

    if (st && TOOL_TITLES[st.tool]) {
      applyToolUi(st.tool, st.subtab || null, { scrollTop: false });
      return;
    }
    const parsed = parseRouteHash(window.location.hash) || { tool: "dashboard", subtab: null };
    applyToolUi(parsed.tool, parsed.subtab, { scrollTop: false });
  });
}

/* ==================== GLOBAL GEMINI AI STATE & SETTINGS ==================== */
const GEMINI_STATE = {
  serverConfigured: false,
  apiKey: localStorage.getItem("mytool_gemini_key") || "",
  tier: localStorage.getItem("mytool_gemini_tier") || "fast",
  enabled: localStorage.getItem("mytool_use_gemini") !== "0",
};

function isGeminiAvailable() {
  return Boolean(GEMINI_STATE.serverConfigured || GEMINI_STATE.apiKey.trim().length >= 16);
}

function isGeminiActive() {
  return Boolean(GEMINI_STATE.enabled && isGeminiAvailable());
}

function getGeminiPayload() {
  const key = GEMINI_STATE.apiKey.trim();
  return {
    use_gemini: isGeminiActive(),
    gemini_api_key: key.length >= 16 ? key : null,
    gemini_tier: GEMINI_STATE.tier || "fast",
  };
}

function syncAllGeminiControls() {
  const active = isGeminiActive();
  const avail = isGeminiAvailable();
  const tierLabels = {
    fast: "Cepat (gemini-3.5-flash-lite)",
    balanced: "Seimbang (gemini-4-hydrogen)",
    pro: "Cerdas / Pro (Gemini 4)",
  };

  // Topbar pill
  const topBtn = $("#geminiGlobalBtn");
  const topLbl = $("#geminiGlobalBtnLabel");
  if (topBtn && topLbl) {
    topBtn.classList.toggle("active", active);
    topLbl.textContent = active ? "Gemini AI Aktif" : avail ? "Gemini AI (Jeda)" : "Atur Gemini AI";
  }

  // Writing Studio strip
  const wCheck = $("#writingUseGeminiCheck");
  const wBadge = $("#writingEngineBadge");
  const wHint = $("#writingEngineTierHint");
  if (wCheck) wCheck.checked = active;
  if (wBadge) {
    wBadge.textContent = active
      ? GEMINI_STATE.serverConfigured && !GEMINI_STATE.apiKey
        ? "✨ Gemini AI Aktif (Server)"
        : "✨ Gemini AI Aktif"
      : "Built-in Gratis & Instan";
    wBadge.className = active ? "badge badge-success" : "badge badge-muted";
  }
  if (wHint) {
    wHint.textContent = active
      ? `• Mode: ${tierLabels[GEMINI_STATE.tier] || tierLabels.fast}`
      : avail
      ? "• Centang untuk mengaktifkan Gemini AI"
      : "• Tanpa API key (klik Atur untuk hubungkan Gemini)";
  }

  // Sync per-tool checkboxes (Lecture Recorder & Image OCR)
  const ocrCheck = $("#ocrUseGeminiCheck");
  if (ocrCheck && !ocrCheck.dataset.userTouched) ocrCheck.checked = active;
  const recCheck = $("#recUseGeminiCheck");
  if (recCheck && !recCheck.dataset.userTouched) recCheck.checked = active;

  // Modal fields
  const mEnabled = $("#geminiGlobalEnabledCheck");
  const mTier = $("#geminiGlobalTierSelect");
  const mKey = $("#geminiGlobalKeyInput");
  const mStatus = $("#geminiServerStatusBox");
  if (mEnabled) mEnabled.checked = GEMINI_STATE.enabled && avail;
  if (mTier) mTier.value = GEMINI_STATE.tier;
  if (mKey && document.activeElement !== mKey) mKey.value = GEMINI_STATE.apiKey;
  if (mStatus) {
    if (GEMINI_STATE.serverConfigured) {
      mStatus.innerHTML =
        "✅ <strong>Server sudah terhubung ke Gemini API Key</strong> (dari <code>.env</code> / Environment Variable). Kamu tidak perlu menempel key lagi di browser!";
    } else if (GEMINI_STATE.apiKey.trim().length >= 16) {
      mStatus.innerHTML =
        "✅ <strong>Gemini API Key Browser tersimpan lokal.</strong> Siap dipakai untuk semua fitur di perangkat ini.";
    } else {
      mStatus.innerHTML =
        "💡 <strong>Belum ada Gemini API Key.</strong> MyToolz tetap berjalan normal memakai mesin bawaan gratis — atau tempel API Key dari <em>aistudio.google.com</em> di bawah untuk mengaktifkan Gemini AI.";
    }
  }
}

function openGeminiModal() {
  syncAllGeminiControls();
  const box = $("#geminiTestResultBox");
  if (box) {
    box.classList.add("hidden");
    box.classList.remove("error");
  }
  openModalWithHistory("gemini", $("#geminiModalBackdrop"));
}

function closeGeminiModal() {
  closeModalWithHistory($("#geminiModalBackdrop"));
}

function initGeminiSettings() {
  const backdrop = $("#geminiModalBackdrop");
  const testBox = $("#geminiTestResultBox");
  const testBtn = $("#geminiGlobalTestBtn");
  const saveBtn = $("#geminiGlobalSaveBtn");

  $("#geminiGlobalBtn")?.addEventListener("click", openGeminiModal);
  $("#geminiModalCloseBtn")?.addEventListener("click", closeGeminiModal);
  backdrop?.addEventListener("click", (e) => {
    if (e.target === backdrop) closeGeminiModal();
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && backdrop && !backdrop.classList.contains("hidden")) {
      closeGeminiModal();
    }
  });

  saveBtn?.addEventListener("click", () => {
    const keyVal = ($("#geminiGlobalKeyInput").value || "").trim();
    const tierVal = $("#geminiGlobalTierSelect").value || "fast";
    const enabledVal = Boolean($("#geminiGlobalEnabledCheck").checked);

    if (keyVal && keyVal.length < 16) {
      showToast("API key Gemini terlihat terlalu pendek (minimal 16 karakter).", "error");
      return;
    }

    GEMINI_STATE.apiKey = keyVal;
    GEMINI_STATE.tier = tierVal;
    GEMINI_STATE.enabled = enabledVal || Boolean(keyVal);
    if (keyVal) localStorage.setItem("mytool_gemini_key", keyVal);
    else localStorage.removeItem("mytool_gemini_key");
    localStorage.setItem("mytool_gemini_tier", tierVal);
    localStorage.setItem("mytool_use_gemini", GEMINI_STATE.enabled ? "1" : "0");

    // Reset per-tool manual override so global toggle takes immediate effect
    const ocrCheck = $("#ocrUseGeminiCheck");
    const recCheck = $("#recUseGeminiCheck");
    if (ocrCheck) delete ocrCheck.dataset.userTouched;
    if (recCheck) delete recCheck.dataset.userTouched;

    syncAllGeminiControls();
    showToast(
      isGeminiActive()
        ? "Pengaturan Gemini AI disimpan & aktif di seluruh MyToolz!"
        : "Pengaturan disimpan (Mode Built-in Gratis aktif).",
      "success"
    );
    closeGeminiModal();
  });

  $("#geminiGlobalClearBtn")?.addEventListener("click", () => {
    GEMINI_STATE.apiKey = "";
    localStorage.removeItem("mytool_gemini_key");
    $("#geminiGlobalKeyInput").value = "";
    if (!GEMINI_STATE.serverConfigured) {
      GEMINI_STATE.enabled = false;
      localStorage.setItem("mytool_use_gemini", "0");
    }
    syncAllGeminiControls();
    showToast("API key browser dihapus.", "info");
  });

  testBtn?.addEventListener("click", async () => {
    const keyVal = ($("#geminiGlobalKeyInput").value || "").trim();
    const tierVal = $("#geminiGlobalTierSelect").value || "fast";
    testBtn.disabled = true;
    testBtn.textContent = "⏳ Menguji koneksi...";
    testBox.classList.add("hidden");
    testBox.classList.remove("error");
    try {
      const res = await fetch("/api/gemini/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: keyVal.length >= 16 ? keyVal : null,
          tier: tierVal,
        }),
      });
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      const data = await res.json();
      testBox.innerHTML = `✅ <strong>Terhubung ke Gemini API!</strong> Model aktif: <code>${escapeHtml(data.model)}</code> • Respons: <strong>${data.latency_ms} ms</strong>`;
      testBox.classList.remove("hidden");
      showToast(`Koneksi Gemini berhasil (${data.model}, ${data.latency_ms} ms)!`, "success");
    } catch (err) {
      testBox.textContent = `❌ ${err.message}`;
      testBox.classList.add("error");
      testBox.classList.remove("hidden");
      showToast(err.message, "error");
    } finally {
      testBtn.disabled = false;
      testBtn.textContent = "🧪 Tes Koneksi";
    }
  });

  syncAllGeminiControls();
}

/* ==================== MOBILE ACCESS QR MODAL ==================== */
function initMobileAccess() {
  const backdrop = $("#mobileModalBackdrop");
  const contentEl = $("#mobileAccessContent");

  function closeModal() {
    closeModalWithHistory(backdrop);
  }

  $("#mobileModalCloseBtn")?.addEventListener("click", closeModal);
  backdrop?.addEventListener("click", (e) => {
    if (e.target === backdrop) closeModal();
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && backdrop && !backdrop.classList.contains("hidden")) {
      closeModal();
    }
  });

  $("#mobileAccessBtn")?.addEventListener("click", async () => {
    openModalWithHistory("mobile", backdrop);
    contentEl.innerHTML = `<div class="muted small">Membuat QR Code akses HP...</div>`;
    try {
      const res = await fetch("/api/network/mobile-access");
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      const data = await res.json();

      const cards = [];
      if (data.local_url && data.local_qr) {
        try {
          localStorage.setItem("mytool_last_local_url", data.local_url);
        } catch {
          /* ignore */
        }
        cards.push({
          title: "📶 WiFi Lokal (PC Ini)",
          sub: "1 jaringan WiFi dengan PC • Super cepat & langsung pakai Gemini .env",
          url: data.local_url,
          qr: data.local_qr,
        });
      }
      if (data.render_url && data.render_qr) {
        cards.push({
          title: "🌐 Online Full (Render HTTPS)",
          sub: "Buka di mana saja (kuota data / kampus) • Mendukung mic HP & audio",
          url: data.render_url,
          qr: data.render_qr,
        });
      }
      if (data.vercel_url && data.vercel_qr) {
        cards.push({
          title: "⚡ Online Cepat (Vercel HTTPS)",
          sub: "Instan untuk Ringkas, Parafrase, Cek AI, PDF, OCR, IPK & Sitasi",
          url: data.vercel_url,
          qr: data.vercel_qr,
        });
      }

      let html = cards
        .map(
          (c) => `
          <div class="qr-access-card">
            <strong class="small">${escapeHtml(c.title)}</strong>
            <img src="${c.qr}" alt="QR Code ${escapeHtml(c.title)}" />
            <div class="muted tiny">${escapeHtml(c.sub)}</div>
            <div class="qr-access-url">${escapeHtml(c.url)}</div>
            <div class="inline-btns" style="margin-top: 2px;">
              <button type="button" class="mini-btn" data-copy-url="${escapeHtml(c.url)}">📋 Salin Link</button>
              <a class="mini-btn" href="${escapeHtml(c.url)}" target="_blank" rel="noopener">↗ Buka</a>
            </div>
          </div>
        `
        )
        .join("");

      if (!data.local_url) {
        let lastLocal = "";
        try {
          lastLocal = localStorage.getItem("mytool_last_local_url") || "";
        } catch {
          /* ignore */
        }
        html += `
          <div class="qr-access-card">
            <strong class="small">📶 WiFi Lokal (PC)</strong>
            <div class="muted tiny" style="margin: auto 0;">
              ${
                lastLocal
                  ? `Alamat PC terakhir: <code>${escapeHtml(lastLocal)}</code><br/>Pastikan server lokal PC menyala &amp; 1 WiFi.`
                  : "Barcode WiFi Lokal otomatis muncul saat halaman ini dibuka dari server lokal di PC (bukan dari link online Render/Vercel)."
              }
            </div>
            ${
              lastLocal
                ? `<div class="inline-btns" style="margin-top: 2px;">
                    <button type="button" class="mini-btn" data-copy-url="${escapeHtml(lastLocal)}">📋 Salin Link</button>
                    <a class="mini-btn" href="${escapeHtml(lastLocal)}" target="_blank" rel="noopener">↗ Buka</a>
                  </div>`
                : ""
            }
          </div>
        `;
      }

      contentEl.innerHTML = html;

      contentEl.querySelectorAll("[data-copy-url]").forEach((btn) => {
        btn.addEventListener("click", () => {
          navigator.clipboard.writeText(btn.dataset.copyUrl);
          showToast("Link berhasil disalin! Kirim ke WA / buka di browser HP.", "success");
        });
      });
    } catch (err) {
      contentEl.innerHTML = `<div class="error-banner">${escapeHtml(err.message)}</div>`;
    }
  });
}

async function checkServerHealth() {
  const badge = $("#serverStatusBadge");
  try {
    const res = await fetch("/api/health");
    const data = await res.json();
    badge.classList.add("online");
    GEMINI_STATE.serverConfigured = Boolean(data.gemini_configured);
    syncAllGeminiControls();

    const readyParts = [];
    if (data.gemini_configured) readyParts.push("Gemini AI");
    if (data.ffmpeg_available) readyParts.push("FFmpeg");
    if (data.deno_available) readyParts.push("Deno");
    badge.querySelector("span:last-child").textContent =
      readyParts.length > 0
        ? `Server Online • ${readyParts.join(" + ")}`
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
const ZONE_PREVIEW_OPTS = {
  // Tools that already render their own list / inline preview
  mergeDropzone: { tray: false },
  img2pdfDropzone: { tray: false },
  imgCompDropzone: { tray: false },
  imgConvDropzone: { tray: false },
  ocrDropzone: { tray: false },
  orgPdfDropzone: { tray: false },
  zipBatchDropzone: { tray: false },
  annPdfDropzone: { tray: false },
  repairPdfDropzone: { tray: false },
  // Single-file tools: tray shows only the file that will actually be used
  compressDropzone: { single: true },
  splitDropzone: { single: true },
  pdfExtractDropzone: { single: true },
  audioCompDropzone: { single: true },
  audioUploadDropzone: { single: true },
  signPdfDropzone: { single: true },
  lockPdfDropzone: { single: true },
  unlockPdfDropzone: { single: true },
  chatPdfDropzone: { single: true },
};

function bindDropzone(zoneEl, inputEl, onFiles, opts = {}) {
  opts = { ...(ZONE_PREVIEW_OPTS[zoneEl.id] || {}), ...opts };
  // Preview tray (thumbnail + validity badge + 👁️ Lihat) under the dropzone, unless the tool shows its own list/preview
  const tray = opts.tray === false ? null : window.FilePreview?.createTray(zoneEl);
  const handleFiles = (picked) => {
    if (tray) tray.show(opts.single ? picked.slice(0, 1) : picked);
    onFiles(picked);
  };
  zoneEl.addEventListener("click", () => inputEl.click());
  zoneEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      inputEl.click();
    }
  });
  inputEl.addEventListener("change", () => {
    if (inputEl.files?.length) handleFiles(Array.from(inputEl.files));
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
    if (files.length) handleFiles(files);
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
          <button class="mini-btn" data-act="view" aria-label="Lihat file">👁️</button>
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
      row.querySelector('[data-act="view"]').onclick = () => window.FilePreview?.open(mergeFiles, idx);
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
    const targetKb = Number($("#compressTargetKb")?.value || 0);
    const fd = new FormData();
    fd.append("file", selectedFile);
    fd.append("level", level);
    if (targetKb > 0) fd.append("target_kb", String(targetKb));
    submitBtn.disabled = true;
    submitBtn.textContent = targetKb > 0 ? `Menyesuaikan < ${targetKb >= 1024 ? `${targetKb / 1024} MB` : `${targetKb} KB`}...` : "Mengompresi PDF...";
    try {
      const res = await fetch("/api/pdf/compress", { method: "POST", body: fd });
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      const origSize = Number(res.headers.get("X-Original-Size") || selectedFile.size);
      const compSize = Number(res.headers.get("X-Compressed-Size") || 0);
      const savedPct = res.headers.get("X-Saved-Percent") || "0";
      const pages = res.headers.get("X-Page-Count") || "?";
      const targetMet = res.headers.get("X-Target-Met") !== "0";
      const filename = filenameFromDisposition(
        res.headers.get("Content-Disposition"),
        "compressed.pdf"
      );
      const blob = await res.blob();
      triggerDownload(blob, filename);

      const targetNote =
        targetKb > 0
          ? targetMet
            ? ` • 🎯 Masuk target < ${targetKb >= 1024 ? `${targetKb / 1024} MB` : `${targetKb} KB`}`
            : ` • ⚠️ Sudah ukuran terkecil yang memungkinkan`
          : "";
      resultBox.innerHTML = `✅ Selesai (${pages} halaman): <strong>${formatBytes(origSize)}</strong> → <strong>${formatBytes(compSize || blob.size)}</strong> (Hemat <strong>${savedPct}%</strong>)${targetNote}`;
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
          <button class="mini-btn" data-act="view" aria-label="Lihat file">👁️</button>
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
      row.querySelector('[data-act="view"]').onclick = () => window.FilePreview?.open(imgFiles, idx);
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

  // Auto-open cookie hint panel when user pastes a /stories/ URL; clear stale error on empty
  urlInput.addEventListener("input", () => {
    const val = urlInput.value.trim();
    if (!val) clearMediaError();
    if (val.toLowerCase().includes("/stories/")) {
      $("#mediaCookieDetails").open = true;
    }
  });

  $("#mediaPasteBtn")?.addEventListener("click", () => pasteIntoUrlInput(urlInput));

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

let ocrPdfJsPromise = null;
function loadOcrPdfJs() {
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  if (ocrPdfJsPromise) return ocrPdfJsPromise;
  ocrPdfJsPromise = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "/static/vendor/pdfjs/pdf.min.js";
    s.onload = () => {
      if (!window.pdfjsLib) return reject(new Error("Gagal memuat pembaca PDF."));
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = "/static/vendor/pdfjs/pdf.worker.min.js";
      resolve(window.pdfjsLib);
    };
    s.onerror = () => {
      ocrPdfJsPromise = null;
      reject(new Error("Pembaca PDF gagal dimuat."));
    };
    document.head.appendChild(s);
  });
  return ocrPdfJsPromise;
}

async function renderPdfPageToImageFile(pdfDoc, pageNum, scale = 2.1) {
  const page = await pdfDoc.getPage(pageNum);
  const vp = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(vp.width);
  canvas.height = Math.round(vp.height);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  const blob = await new Promise((res) => canvas.toBlob(res, "image/png"));
  return new File([blob], `halaman-${pageNum}.png`, { type: "image/png" });
}

function initImageOcr() {
  let currentFile = null;
  let currentPdfDoc = null;
  let previewUrl = null;
  let isRunning = false;
  let camStream = null;
  let camFacing = "environment";

  const dropzone = $("#ocrDropzone");
  const fileInput = $("#ocrFileInput");
  const cameraInput = $("#ocrCameraInput");
  const cameraBtn = $("#ocrCameraBtn");
  const camBackdrop = $("#ocrCamModalBackdrop");
  const camVideo = $("#ocrCamVideo");
  const pdfBar = $("#ocrPdfBar");
  const pdfPageSelect = $("#ocrPdfPageSelect");
  const pdfAllCheck = $("#ocrPdfAllCheck");
  const placeholder = $("#ocrPlaceholder");
  const previewWrap = $("#ocrPreviewWrap");
  const previewImg = $("#ocrPreviewImg");
  const fileLabel = $("#ocrFileLabel");
  const clearImgBtn = $("#ocrClearImgBtn");
  const runBtn = $("#ocrRunBtn");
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

  const isPdfFile = (f) => Boolean(f && (f.type === "application/pdf" || /\.pdf$/i.test(f.name || "")));
  const isImageFile = (f) => Boolean(f && (f.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|bmp|avif|tiff?|heic|heif)$/i.test(f.name || "")));

  bindDirectionToggle(".ocr-dir-btn", outputArea);

  previewImg.classList.add("tap-to-preview");
  previewImg.title = "Ketuk untuk memperbesar";
  previewImg.addEventListener("click", (e) => {
    if (!currentFile) return;
    e.stopPropagation();
    window.FilePreview?.open(currentFile);
  });

  async function renderPdfPreview(pageNum) {
    if (!currentPdfDoc) return;
    const imgFile = await renderPdfPageToImageFile(currentPdfDoc, pageNum, 1.3);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(imgFile);
    previewImg.src = previewUrl;
  }

  async function setOcrFile(file, sourceTag = "", fromPaste = false) {
    if (!file || (!isImageFile(file) && !isPdfFile(file))) {
      showToast("Pilih gambar (JPG/PNG/WebP), foto kamera, atau file PDF.", "error");
      return;
    }

    if (currentPdfDoc) {
      try {
        currentPdfDoc.destroy();
      } catch {
        /* ignore */
      }
      currentPdfDoc = null;
    }

    if (isPdfFile(file)) {
      currentFile = file;
      fileLabel.textContent = `📄 Memuat PDF ${file.name}...`;
      placeholder.classList.add("hidden");
      previewWrap.classList.remove("hidden");
      clearImgBtn.classList.remove("hidden");
      try {
        const lib = await loadOcrPdfJs();
        const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
        currentPdfDoc = doc;
        pdfPageSelect.innerHTML = Array.from({ length: doc.numPages }, (_, i) => `<option value="${i + 1}">Halaman ${i + 1} / ${doc.numPages}</option>`).join("");
        pdfAllCheck.checked = false;
        pdfBar.classList.toggle("hidden", false);
        await renderPdfPreview(1);
        fileLabel.textContent = `📄 ${file.name} (${doc.numPages} halaman • ${formatBytes(file.size)})`;
        runBtn.disabled = false;
      } catch (err) {
        clearImage();
        showToast(err?.name === "PasswordException" ? "PDF terkunci password, tidak bisa dipindai." : "Gagal membaca file PDF.", "error");
      }
      return;
    }

    pdfBar.classList.add("hidden");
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
    if (currentPdfDoc) {
      try {
        currentPdfDoc.destroy();
      } catch {
        /* ignore */
      }
      currentPdfDoc = null;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
    previewImg.src = "";
    pdfBar.classList.add("hidden");
    placeholder.classList.remove("hidden");
    previewWrap.classList.add("hidden");
    clearImgBtn.classList.add("hidden");
    runBtn.disabled = true;
  }

  pdfPageSelect?.addEventListener("change", () => {
    renderPdfPreview(Number(pdfPageSelect.value) || 1);
  });

  bindDropzone(dropzone, fileInput, (files) => {
    setOcrFile(files[0]);
  });

  cameraInput?.addEventListener("change", () => {
    const f = cameraInput.files?.[0];
    cameraInput.value = "";
    if (f) setOcrFile(f, " • dari Kamera", true);
  });

  function stopCameraStream() {
    if (camStream) {
      camStream.getTracks().forEach((t) => t.stop());
      camStream = null;
    }
    if (camVideo) camVideo.srcObject = null;
  }
  ocrCameraCleanup = stopCameraStream;

  async function startLiveCamera() {
    stopCameraStream();
    camStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: camFacing }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      audio: false,
    });
    camVideo.srcObject = camStream;
    await camVideo.play();
  }

  cameraBtn?.addEventListener("click", async () => {
    const isMobileDevice = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (isMobileDevice || !navigator.mediaDevices?.getUserMedia) {
      cameraInput?.click();
      return;
    }
    try {
      openModalWithHistory("ocr-camera", camBackdrop);
      await startLiveCamera();
    } catch {
      closeModalWithHistory(camBackdrop);
      cameraInput?.click();
    }
  });

  $("#ocrCamCloseBtn")?.addEventListener("click", () => closeModalWithHistory(camBackdrop));
  camBackdrop?.addEventListener("click", (e) => {
    if (e.target === camBackdrop) closeModalWithHistory(camBackdrop);
  });
  $("#ocrCamSwitchBtn")?.addEventListener("click", async () => {
    camFacing = camFacing === "environment" ? "user" : "environment";
    try {
      await startLiveCamera();
    } catch {
      showToast("Kamera lain tidak tersedia pada perangkat ini.", "info");
    }
  });
  $("#ocrCamCaptureBtn")?.addEventListener("click", async () => {
    if (!camVideo?.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = camVideo.videoWidth;
    canvas.height = camVideo.videoHeight;
    canvas.getContext("2d").drawImage(camVideo, 0, 0);
    const blob = await new Promise((res) => canvas.toBlob(res, "image/jpeg", 0.92));
    closeModalWithHistory(camBackdrop);
    if (blob) {
      const f = new File([blob], `scan-kamera-${Date.now()}.jpg`, { type: "image/jpeg" });
      setOcrFile(f, " • dari Kamera", true);
    }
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

  const ocrUseGeminiCheck = $("#ocrUseGeminiCheck");
  ocrUseGeminiCheck?.addEventListener("change", () => {
    ocrUseGeminiCheck.dataset.userTouched = "1";
  });

  async function ocrSingleImage(imageFile, pageTag = "") {
    const useGeminiOcr = Boolean(ocrUseGeminiCheck?.checked && isGeminiAvailable());
    if (useGeminiOcr) {
      statusLabel.textContent = `🧠 Membaca${pageTag} dengan Gemini Vision OCR...`;
      percentLabel.textContent = "40%";
      progressFill.style.width = "40%";
      try {
        const gCfg = getGeminiPayload();
        const fd = new FormData();
        fd.append("file", imageFile);
        fd.append("language", "auto");
        fd.append("gemini_tier", gCfg.gemini_tier);
        if (gCfg.gemini_api_key) fd.append("gemini_api_key", gCfg.gemini_api_key);
        const res = await fetch("/api/ocr/gemini", { method: "POST", body: fd });
        if (!res.ok) throw new Error(await parseErrorResponse(res));
        const data = await res.json();
        return {
          text: (data.text || "").trim(),
          engine: `✨ Gemini Vision OCR (${data.model || "gemini"})`,
          langBadge: data.language_label ? ` • 🌐 ${data.language_label}` : "",
          hasArabic: /[\u0600-\u06FF]/.test(data.text || ""),
          conf: null,
          removedNoise: 0,
        };
      } catch {
        statusLabel.textContent = `Gemini sibuk — beralih ke Tesseract OCR${pageTag}...`;
      }
    }

    statusLabel.textContent = `Memuat engine OCR multi-bahasa (Tesseract.js)${pageTag}...`;
    percentLabel.textContent = "5%";
    progressFill.style.width = "5%";

    const Tesseract = await loadTesseractJs();
    const lang = "ind+eng+ara";
    const psm = psmSelect.value || "3";
    const useBest = bestModelCheck.checked;
    const sourceInput = await preprocessImageForOcr(imageFile, enhanceCheck.checked);

    const statusMap = {
      "loading tesseract core": "Memuat mesin OCR...",
      "initializing tesseract": "Menginisialisasi OCR...",
      "loading language traineddata": `Mengunduh kamus ${useBest ? "HD " : ""}(${lang})...`,
      "initializing api": "Menyiapkan pembacaan...",
      "recognizing text": `Memindai kata${pageTag}...`,
    };

    const workerOpts = {
      logger: (m) => {
        if (m.status) statusLabel.textContent = statusMap[m.status] || m.status;
        if (typeof m.progress === "number") {
          const pct = Math.max(5, Math.min(100, Math.round(m.progress * 100)));
          percentLabel.textContent = `${pct}%`;
          progressFill.style.width = `${pct}%`;
        }
      },
    };
    if (useBest) workerOpts.langPath = "https://tessdata.projectnaptha.com/4.0.0_best";

    const worker = await Tesseract.createWorker(lang, 1, workerOpts);
    let result;
    try {
      await worker.setParameters({ tessedit_pageseg_mode: psm, preserve_interword_spaces: "1" });
      result = await worker.recognize(sourceInput);
    } finally {
      await worker.terminate();
    }

    const cleaned = extractCleanOcrText(result.data, filterNoiseCheck.checked);
    return {
      text: (cleaned.text || "").trim(),
      engine: null,
      langBadge: "",
      hasArabic: /[\u0600-\u06FF]/.test(cleaned.text || ""),
      conf: cleaned.avgConfidence,
      removedNoise: cleaned.removedNoise,
    };
  }

  async function runOcr() {
    if (!currentFile || isRunning) return;
    isRunning = true;
    runBtn.disabled = true;
    runBtn.textContent = "⏳ Sedang membaca teks...";
    progressWrap.classList.remove("hidden");

    try {
      let combinedText = "";
      let lastRes = null;

      if (currentPdfDoc) {
        const total = currentPdfDoc.numPages;
        const pageList = pdfAllCheck.checked
          ? Array.from({ length: Math.min(total, 10) }, (_, i) => i + 1)
          : [Number(pdfPageSelect.value) || 1];
        const parts = [];
        for (let i = 0; i < pageList.length; i++) {
          const p = pageList[i];
          const tag = pageList.length > 1 ? ` (hal. ${p}/${pageList.length})` : ` (hal. ${p})`;
          statusLabel.textContent = `📄 Merender halaman PDF ${p}...`;
          const pageImg = await renderPdfPageToImageFile(currentPdfDoc, p, 2.1);
          lastRes = await ocrSingleImage(pageImg, tag);
          const pageTxt = lastRes.text || "(Tidak ada teks terbaca pada halaman ini)";
          parts.push(pageList.length > 1 ? `--- Halaman ${p} ---\n${pageTxt}` : pageTxt);
        }
        combinedText = parts.join("\n\n");
      } else {
        lastRes = await ocrSingleImage(currentFile);
        combinedText = lastRes.text;
      }

      const hasArabic = /[\u0600-\u06FF]/.test(combinedText);
      outputArea.value = combinedText || "(Tidak ada teks terbaca — coba ubah Mode Tata Letak atau matikan filter noise.)";

      if (hasArabic && !lastRes?.engine) {
        statusLabel.textContent = "Mengoptimalkan tanda baca & teks Arab...";
        await optimizeOcrArabic();
      }

      const finalWords = outputArea.value.trim() ? outputArea.value.trim().split(/\s+/).length : 0;
      if (lastRes?.engine) {
        resultStats.textContent = `${finalWords.toLocaleString("id-ID")} kata • ${lastRes.engine}${lastRes.langBadge}`;
      } else {
        const noiseNote = lastRes?.removedNoise > 0 ? ` • ${lastRes.removedNoise} noise grafis dibuang` : "";
        resultStats.textContent = `${finalWords.toLocaleString("id-ID")} kata • Akurasi OCR: ~${lastRes?.conf ?? 0}%${noiseNote}${hasArabic ? " • Arab Dioptimalkan" : ""}`;
      }
      outputArea.setAttribute("dir", "auto");
      $$(".ocr-dir-btn").forEach((b) => b.classList.toggle("active", b.dataset.ocrDir === "auto"));
      resultWrap.classList.remove("hidden");
      showToast("Teks berhasil diambil dengan bersih!", "success");
    } catch (err) {
      showToast(err.message || "Gagal membaca teks.", "error");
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

  $("#ocrSendToNotesBtn")?.addEventListener("click", () => {
    if (!outputArea.value.trim()) return;
    window.createSmartNote?.(`Hasil Scan OCR (${new Date().toLocaleDateString("id-ID")})`, outputArea.value, "Kuliah");
  });

  $("#ocrSendToTransBtn")?.addEventListener("click", () => {
    if (!outputArea.value.trim()) return;
    window.openAcademicTranslator?.(outputArea.value);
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

  urlInput.addEventListener("input", () => {
    if (!urlInput.value.trim()) clearErr();
  });
  $("#photoPasteBtn")?.addEventListener("click", () => pasteIntoUrlInput(urlInput));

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

  previewEl.classList.add("tap-to-preview");
  previewEl.title = "Ketuk untuk memperbesar";
  previewEl.addEventListener("click", () => {
    if (file) window.FilePreview?.open(file);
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
    const targetKb = Number($("#imgTargetKb")?.value || 0);
    const fd = new FormData();
    fd.append("file", file);
    fd.append("output_format", $("#imgFormatSelect").value);
    fd.append("quality", qualityRange.value);
    fd.append("max_width", $("#imgMaxWidthInput").value || "0");
    if (targetKb > 0) fd.append("target_kb", String(targetKb));

    submitBtn.disabled = true;
    submitBtn.textContent = targetKb > 0 ? `Menyesuaikan < ${targetKb >= 1024 ? `${targetKb / 1024} MB` : `${targetKb} KB`}...` : "Memproses...";
    try {
      const res = await fetch("/api/image/compress", { method: "POST", body: fd });
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      const orig = Number(res.headers.get("X-Original-Size") || file.size);
      const comp = Number(res.headers.get("X-Compressed-Size") || 0);
      const saved = res.headers.get("X-Saved-Percent") || "0";
      const dims = res.headers.get("X-Dimensions") || "";
      const targetMet = res.headers.get("X-Target-Met") !== "0";
      const name = filenameFromDisposition(res.headers.get("Content-Disposition"), "optimized.webp");
      const blob = await res.blob();
      lastResultBlob = blob;
      copyResultBtn.classList.remove("hidden");
      triggerDownload(blob, name);

      const targetNote =
        targetKb > 0
          ? targetMet
            ? ` • 🎯 Masuk target < ${targetKb >= 1024 ? `${targetKb / 1024} MB` : `${targetKb} KB`}`
            : ` • ⚠️ Ukuran minimum tercapai`
          : "";
      resultBox.innerHTML = `✅ <strong>${formatBytes(orig)}</strong> → <strong>${formatBytes(comp || blob.size)}</strong> (Hemat <strong>${saved}%</strong>) • Resolusi: ${dims}${targetNote}`;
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

/* ==================== 5B. IMAGE FORMAT CONVERTER ==================== */
function initImageConverter() {
  const FALLBACK_FORMATS = [
    { key: "png", label: "PNG" },
    { key: "jpg", label: "JPG" },
    { key: "webp", label: "WebP" },
    { key: "bmp", label: "BMP" },
    { key: "gif", label: "GIF" },
    { key: "tiff", label: "TIFF" },
    { key: "ico", label: "ICO" },
    { key: "pdf", label: "PDF" },
  ];
  const FORMAT_NOTES = {
    png: "PNG: kualitas penuh tanpa kompresi lossy, mendukung transparan.",
    jpg: "JPG: ukuran kecil & universal, tapi tidak mendukung transparan (diganti warna latar).",
    webp: "WebP: sangat hemat ukuran, cocok untuk web. Animasi GIF tetap bergerak.",
    bmp: "BMP: format mentah, ukuran besar. Transparan diganti warna latar.",
    gif: "GIF: maksimal 256 warna. GIF/WebP animasi tetap bergerak.",
    tiff: "TIFF: kualitas tinggi untuk cetak/arsip, ukuran cenderung besar.",
    ico: "ICO: ikon (hingga 256×256 px, otomatis dijadikan persegi & transparan).",
    pdf: "PDF: tiap gambar jadi 1 file PDF 1 halaman (transparan diganti warna latar).",
    avif: "AVIF: kompresi modern, jauh lebih kecil dari JPG (belum dibuka di semua aplikasi lama).",
  };
  const LOSSY = new Set(["jpg", "webp", "avif"]);
  const FLATTEN = new Set(["jpg", "bmp", "pdf"]);

  let files = [];
  let target = "png";
  let formats = FALLBACK_FORMATS;

  const listEl = $("#imgConvFileList");
  const labelEl = $("#imgConvFileLabel");
  const clearBtn = $("#imgConvClearBtn");
  const submitBtn = $("#imgConvSubmitBtn");
  const chipsEl = $("#imgConvFormatChips");
  const noteEl = $("#imgConvFormatNote");
  const qualityRange = $("#imgConvQualityRange");
  const qualityVal = $("#imgConvQualityVal");
  const qualityGroup = $("#imgConvQualityGroup");
  const bgGroup = $("#imgConvBgGroup");
  const resultBox = $("#imgConvResultBox");
  const DEFAULT_LABEL = labelEl.textContent;

  function extOf(name) {
    const m = /\.([a-z0-9]+)$/i.exec(name || "");
    return m ? m[1].toUpperCase() : "IMG";
  }

  function renderChips() {
    chipsEl.innerHTML = formats
      .map(
        (f) =>
          `<button type="button" class="fmt-chip${f.key === target ? " active" : ""}" role="radio" aria-checked="${
            f.key === target
          }" data-fmt="${f.key}">${escapeHtml(f.label)}</button>`
      )
      .join("");
    noteEl.textContent = FORMAT_NOTES[target] || "";
    qualityGroup.classList.toggle("hidden", !LOSSY.has(target));
    bgGroup.classList.toggle("hidden", !FLATTEN.has(target));
  }

  function renderFiles() {
    const has = files.length > 0;
    listEl.classList.toggle("hidden", !has);
    clearBtn.classList.toggle("hidden", !has);
    submitBtn.disabled = !has;
    labelEl.textContent = has
      ? `🖼️ ${files.length} gambar dipilih (${formatBytes(files.reduce((s, f) => s + f.size, 0))})`
      : DEFAULT_LABEL;
    submitBtn.textContent = files.length > 1 ? `Konversi ${files.length} Gambar & Unduh ZIP` : "Konversi & Unduh";
    listEl.innerHTML = files
      .map(
        (f, i) => `
        <div class="file-row">
          <div class="file-info">
            <div class="file-name"><span class="conv-file-ext">${escapeHtml(extOf(f.name))}</span>${escapeHtml(f.name)}</div>
            <div class="file-size">${formatBytes(f.size)}</div>
          </div>
          <div class="file-actions">
            <button type="button" class="mini-btn" data-view="${i}" aria-label="Lihat ${escapeHtml(f.name)}">👁️</button>
            <button type="button" class="mini-btn danger" data-remove="${i}" aria-label="Hapus ${escapeHtml(f.name)}">✕</button>
          </div>
        </div>`
      )
      .join("");
  }

  function addFiles(newFiles, sourceLabel = "") {
    const images = newFiles.filter((f) => f.type.startsWith("image/") || /\.(heic|heif|tiff?|ico|avif|bmp)$/i.test(f.name));
    if (images.length !== newFiles.length) showToast("Sebagian file dilewati karena bukan gambar.", "error");
    if (!images.length) return;
    const room = 30 - files.length;
    if (images.length > room) showToast("Maksimal 30 gambar sekali konversi.", "error");
    files = files.concat(images.slice(0, Math.max(0, room)));
    resultBox.classList.add("hidden");
    renderFiles();
    if (sourceLabel) showToast(`Gambar${sourceLabel} berhasil dimuat!`, "success");
  }

  async function loadFormats() {
    try {
      const res = await fetch("/api/image/formats");
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.formats) && data.formats.length) {
        formats = data.formats.map((f) => ({ key: f.key, label: f.label }));
        if (!formats.some((f) => f.key === target)) target = formats[0].key;
        renderChips();
      }
    } catch (_) {
      /* keep fallback list */
    }
  }

  chipsEl.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-fmt]");
    if (!btn) return;
    target = btn.dataset.fmt;
    renderChips();
  });

  listEl.addEventListener("click", (e) => {
    const viewBtn = e.target.closest("[data-view]");
    if (viewBtn) {
      window.FilePreview?.open(files, Number(viewBtn.dataset.view));
      return;
    }
    const btn = e.target.closest("[data-remove]");
    if (!btn) return;
    files.splice(Number(btn.dataset.remove), 1);
    renderFiles();
  });

  clearBtn.addEventListener("click", () => {
    files = [];
    resultBox.classList.add("hidden");
    renderFiles();
  });

  qualityRange.addEventListener("input", () => {
    qualityVal.textContent = qualityRange.value;
  });

  bindDropzone($("#imgConvDropzone"), $("#imgConvFileInput"), (picked) => addFiles(picked));

  $("#imgConvPasteBtn").addEventListener("click", async () => {
    try {
      const pasted = await readImagesFromClipboard();
      if (!pasted.length) {
        showToast("Tidak ada gambar di clipboard. Copy gambar atau screenshot dulu!", "error");
        return;
      }
      addFiles(pasted, " dari clipboard");
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  window.addEventListener("paste", (e) => {
    if (getActiveToolId() !== "image-convert") return;
    const imgs = Array.from(e.clipboardData?.items || []).filter((it) => it.type.startsWith("image/"));
    if (!imgs.length) return;
    e.preventDefault();
    const pasted = imgs
      .map((it, i) => {
        const blob = it.getAsFile();
        if (!blob) return null;
        const ext = (blob.type.split("/")[1] || "png").replace("jpeg", "jpg");
        return new File([blob], `clipboard-${Date.now()}-${i + 1}.${ext}`, { type: blob.type || "image/png" });
      })
      .filter(Boolean);
    addFiles(pasted, " dari clipboard");
  });

  submitBtn.addEventListener("click", async () => {
    if (!files.length) return;
    const fd = new FormData();
    files.forEach((f) => fd.append("files", f));
    fd.append("target_format", target);
    fd.append("quality", qualityRange.value);
    fd.append("max_width", $("#imgConvMaxWidth").value || "0");
    fd.append("background", $("#imgConvBgColor").value || "#ffffff");

    const idleText = submitBtn.textContent;
    submitBtn.disabled = true;
    submitBtn.textContent = "Mengonversi...";
    try {
      const res = await fetch("/api/image/convert", { method: "POST", body: fd });
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      const okCount = Number(res.headers.get("X-Converted-Count") || 1);
      const failCount = Number(res.headers.get("X-Failed-Count") || 0);
      const failNames = decodeURIComponent(res.headers.get("X-Failed-Names") || "");
      const orig = Number(res.headers.get("X-Original-Size") || 0);
      const conv = Number(res.headers.get("X-Converted-Size") || 0);
      const dims = res.headers.get("X-Dimensions") || "";
      const name = filenameFromDisposition(res.headers.get("Content-Disposition"), `konversi.${target}`);
      const blob = await res.blob();
      triggerDownload(blob, name);

      let html = `✅ <strong>${okCount}</strong> gambar → <strong>${escapeHtml(target.toUpperCase())}</strong> • ${formatBytes(
        orig
      )} → <strong>${formatBytes(conv)}</strong>`;
      if (okCount === 1 && dims) html += ` • Resolusi: ${escapeHtml(dims)}`;
      if (failCount) html += `<br/>⚠️ ${failCount} file gagal & dilewati: ${escapeHtml(failNames)}`;
      resultBox.innerHTML = html;
      resultBox.classList.remove("hidden");
      showToast(failCount ? "Sebagian gambar berhasil dikonversi." : "Konversi selesai!", failCount ? "info" : "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      submitBtn.textContent = idleText;
      submitBtn.disabled = !files.length;
    }
  });

  renderChips();
  renderFiles();
  loadFormats();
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

/* ==================== 6B. ADAPTIVE AUTO-GAIN LECTURE RECORDER & AUDIO COMPRESSOR ==================== */
function initLectureRecorder() {
  const titleInput = $("#recTitleInput");
  const statusPill = $("#recStatusPill");
  const statusText = $("#recStatusText");
  const autoGainBadge = $("#recAutoGainBadge");
  const timerEl = $("#recTimer");
  const meterFill = $("#micMeterFill");
  const startBtn = $("#recStartBtn");
  const pauseBtn = $("#recPauseBtn");
  const stopBtn = $("#recStopBtn");
  const bookmarkBtn = $("#recBookmarkBtn");
  const tsCheck = $("#recTimestampCheck");
  const progressWrap = $("#recProgressWrap");
  const progressLabel = $("#recProgressLabel");
  const progressPct = $("#recProgressPct");
  const progressFill = $("#recProgressFill");
  const audioWrap = $("#recAudioWrap");
  const audioPlayer = $("#recAudioPlayer");
  const audioDownload = $("#recAudioDownload");
  const compressRecBtn = $("#recCompressRecordedBtn");
  const transcribeRecBtn = $("#recTranscribeRecordedBtn");
  const transcriptArea = $("#recTranscriptArea");
  const wordStatsEl = $("#recWordStats");

  let isRecording = false;
  let isPaused = false;
  let isTranscribing = false;

  // Clean monitor state (read-only analyser — keeps recorded audio 100% natural & undistorted
  // so server RNNoise neural denoiser can cleanly strip noise and isolate ONLY human speech!)
  let rawStream = null;
  let audioCtx = null;
  let analyser = null;
  let levelInterval = null;
  let meterRaf = null;

  // Full continuous clean recorder (128kbps Opus for crisp playback & RNNoise cleanup)
  let fullRecorder = null;
  let fullAudioChunks = [];
  let lastAudioBlob = null;
  let lastAudioUrl = null;

  // Clean 60-second self-contained segments for high-accuracy chunked transcription
  let segRecorder = null;
  let segRotateTimer = null;
  let recordedSegments = []; // [{ blob, startSec }]
  let pendingBookmarks = []; // [{ sec, label }]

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

  function pickRecorderMime() {
    if (MediaRecorder.isTypeSupported("audio/webm;codecs=opus")) return "audio/webm;codecs=opus";
    if (MediaRecorder.isTypeSupported("audio/webm")) return "audio/webm";
    return "";
  }

  function setupCleanMicMonitor(stream) {
    try {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const source = audioCtx.createMediaStreamSource(stream);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);

      const timeData = new Float32Array(analyser.fftSize);
      levelInterval = setInterval(() => {
        if (!isRecording || isPaused || !analyser) return;
        analyser.getFloatTimeDomainData(timeData);
        let sumSq = 0;
        for (let i = 0; i < timeData.length; i++) sumSq += timeData[i] * timeData[i];
        const rms = Math.sqrt(sumSq / timeData.length);

        if (rms < 0.004) {
          autoGainBadge.textContent = "🤫 Hening • RNNoise Siap Hapus Noise";
        } else if (rms >= 0.13) {
          autoGainBadge.textContent = "🎙️ Suara Dekat / Jelas • Rekam Bersih";
        } else if (rms >= 0.035) {
          autoGainBadge.textContent = "🎙️ Suara Normal • Isolasi Vokal Aktif";
        } else {
          autoGainBadge.textContent = "🔊 Suara Pelan Terdeteksi • RNNoise + SpeechNorm Siap";
        }
      }, 150);

      const freqData = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (!isRecording || isPaused) {
          meterFill.style.width = "0%";
          if (isRecording) meterRaf = requestAnimationFrame(tick);
          return;
        }
        analyser.getByteFrequencyData(freqData);
        const avg = freqData.reduce((a, b) => a + b, 0) / freqData.length;
        const pct = Math.min(100, Math.round((avg / 55) * 100));
        meterFill.style.width = `${pct}%`;
        meterRaf = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      /* ignore monitor errors */
    }
  }

  function stopMicMonitor() {
    if (levelInterval) {
      clearInterval(levelInterval);
      levelInterval = null;
    }
    if (meterRaf) {
      cancelAnimationFrame(meterRaf);
      meterRaf = null;
    }
    meterFill.style.width = "0%";
    analyser = null;
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
    }
  }

  /* ---- 60-Second Self-Contained Clean Audio Segments ---- */
  function startSegmentCycle() {
    if (!isRecording || isPaused || !rawStream) return;

    const mime = pickRecorderMime();
    const localChunks = [];
    const segStartSec = elapsedSeconds;

    try {
      const recOpts = mime ? { mimeType: mime, audioBitsPerSecond: 128000 } : { audioBitsPerSecond: 128000 };
      segRecorder = new MediaRecorder(rawStream, recOpts);
    } catch {
      try {
        segRecorder = new MediaRecorder(rawStream);
      } catch {
        return;
      }
    }

    segRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) localChunks.push(e.data);
    };

    segRecorder.onstop = () => {
      if (localChunks.length) {
        const blob = new Blob(localChunks, { type: mime || "audio/webm" });
        if (blob.size > 400) {
          recordedSegments.push({ blob, startSec: segStartSec });
        }
      }
    };

    segRecorder.start();
    segRotateTimer = setTimeout(() => {
      if (segRecorder && segRecorder.state === "recording") {
        segRecorder.stop();
      }
      if (isRecording && !isPaused) {
        startSegmentCycle();
      }
    }, 60000);
  }

  function stopSegmentCycle() {
    if (segRotateTimer) {
      clearTimeout(segRotateTimer);
      segRotateTimer = null;
    }
    return new Promise((resolve) => {
      if (segRecorder && segRecorder.state !== "inactive") {
        const prevOnStop = segRecorder.onstop;
        segRecorder.onstop = () => {
          if (typeof prevOnStop === "function") prevOnStop();
          segRecorder = null;
          resolve();
        };
        try {
          segRecorder.stop();
        } catch {
          segRecorder = null;
          resolve();
        }
      } else {
        segRecorder = null;
        resolve();
      }
    });
  }

  /* ---- Post-Recording High-Accuracy Sequential Transcription ---- */
  async function transcribeRecordedSegments() {
    if (isTranscribing) return;
    const segmentsToRun = recordedSegments.length
      ? recordedSegments
      : lastAudioBlob
      ? [{ blob: lastAudioBlob, startSec: 0 }]
      : [];

    if (!segmentsToRun.length) {
      showToast("Tidak ada audio rekaman untuk ditranskrip.", "error");
      return;
    }

    isTranscribing = true;
    startBtn.disabled = true;
    transcribeRecBtn.disabled = true;
    progressWrap.classList.remove("hidden");
    statusText.textContent = "Sedang mentranskrip seluruh rekaman secara akurat...";

    const allEntries = []; // { sec, text }
    for (const bm of pendingBookmarks) {
      allEntries.push({ sec: bm.sec, text: bm.label });
    }

    try {
      for (let i = 0; i < segmentsToRun.length; i++) {
        const seg = segmentsToRun[i];
        const pct = Math.round(((i) / segmentsToRun.length) * 100);
        const recGeminiOn = Boolean($("#recUseGeminiCheck")?.checked && isGeminiAvailable());
        const gCfg = getGeminiPayload();
        progressLabel.textContent = recGeminiOn
          ? `Menghapus noise (RNNoise) & transkrip Gemini AI bagian ${i + 1} dari ${segmentsToRun.length}...`
          : `Menghapus noise (RNNoise) & mentranskrip bagian ${i + 1} dari ${segmentsToRun.length}...`;
        progressPct.textContent = `${pct}%`;
        progressFill.style.width = `${Math.max(8, pct)}%`;

        const fd = new FormData();
        fd.append("file", new File([seg.blob], `bagian-${i + 1}.webm`, { type: seg.blob.type || "audio/webm" }));
        fd.append("language", "auto");
        fd.append("boost_audio", "true");
        fd.append("timestamp_offset", String(seg.startSec));
        fd.append("include_timestamps", "false");
        fd.append("use_gemini", recGeminiOn ? "true" : "false");
        if (gCfg.gemini_api_key) fd.append("gemini_api_key", gCfg.gemini_api_key);

        const res = await fetch("/api/transcribe/audio", { method: "POST", body: fd });
        if (!res.ok) throw new Error(await parseErrorResponse(res));
        const data = await res.json();

        if (Array.isArray(data.segments) && data.segments.length) {
          for (const s of data.segments) {
            allEntries.push({ sec: s.start_sec ?? seg.startSec, text: s.text });
          }
        } else if (data.full_text && data.full_text.trim()) {
          allEntries.push({ sec: seg.startSec, text: data.full_text.trim() });
        }

        // Render live progressive updates after each 60s block finishes!
        renderSortedEntries(allEntries);
      }

      progressLabel.textContent = "Transkrip selesai!";
      progressPct.textContent = "100%";
      progressFill.style.width = "100%";

      if (!allEntries.length) {
        showToast("Tidak ada ucapan yang terdeteksi jelas di rekaman ini.", "error");
      } else {
        showToast("Seluruh rekaman kelas berhasil ditranskrip secara akurat!", "success");
      }
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      isTranscribing = false;
      startBtn.disabled = false;
      transcribeRecBtn.disabled = false;
      statusText.textContent = "Rekaman & transkrip selesai";
      setTimeout(() => progressWrap.classList.add("hidden"), 1000);
    }
  }

  function renderSortedEntries(entries) {
    const sorted = [...entries].sort((a, b) => a.sec - b.sec);
    const lines = sorted.map((e) =>
      tsCheck.checked ? `[${formatHms(e.sec)}] ${e.text}` : e.text
    );
    transcriptArea.value = lines.join("\n");
    transcriptArea.scrollTop = transcriptArea.scrollHeight;
    updateWordStats();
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
    timerEl.textContent = "00:00:00";
    fullAudioChunks = [];
    recordedSegments = [];
    pendingBookmarks = [];
    lastAudioBlob = null;
    audioWrap.classList.add("hidden");
    progressWrap.classList.add("hidden");

    setupCleanMicMonitor(rawStream);

    // Full clean recording (128kbps Opus) so RNNoise receives pristine natural audio
    try {
      const mime = pickRecorderMime();
      const recOpts = mime ? { mimeType: mime, audioBitsPerSecond: 128000 } : { audioBitsPerSecond: 128000 };
      fullRecorder = new MediaRecorder(rawStream, recOpts);
      fullRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) fullAudioChunks.push(e.data);
      };
      fullRecorder.onstop = () => {
        if (fullAudioChunks.length) {
          lastAudioBlob = new Blob(fullAudioChunks, { type: fullRecorder.mimeType || "audio/webm" });
          if (lastAudioUrl) URL.revokeObjectURL(lastAudioUrl);
          lastAudioUrl = URL.createObjectURL(lastAudioBlob);
          audioPlayer.src = lastAudioUrl;
          const safeTitle = (titleInput.value.trim() || "rekaman-kuliah").replace(/[^a-zA-Z0-9_-]+/g, "-");
          audioDownload.href = lastAudioUrl;
          audioDownload.download = `${safeTitle}.webm`;
          audioWrap.classList.remove("hidden");
        }
      };
      fullRecorder.start(1000);
    } catch {
      /* ignore */
    }

    startSegmentCycle();

    statusPill.classList.remove("paused");
    statusPill.classList.add("recording");
    statusText.textContent = "Sedang Merekam Kelas...";
    autoGainBadge.textContent = "🧠 Rekam Bersih • RNNoise Siap";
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

  async function togglePause() {
    if (!isRecording) return;
    isPaused = !isPaused;
    if (isPaused) {
      statusPill.classList.remove("recording");
      statusPill.classList.add("paused");
      statusText.textContent = "Rekaman Dijeda";
      autoGainBadge.textContent = "⏸️ Dijeda";
      pauseBtn.textContent = "▶️ Lanjut";
      await stopSegmentCycle();
      try {
        if (fullRecorder && fullRecorder.state === "recording") fullRecorder.pause();
      } catch {
        /* ignore */
      }
    } else {
      statusPill.classList.remove("paused");
      statusPill.classList.add("recording");
      statusText.textContent = "Sedang Merekam Kelas...";
      pauseBtn.textContent = "⏸️ Jeda";
      startSegmentCycle();
      try {
        if (fullRecorder && fullRecorder.state === "paused") fullRecorder.resume();
      } catch {
        /* ignore */
      }
    }
  }

  async function stopRecording() {
    if (!isRecording) return;
    isRecording = false;
    isPaused = false;

    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }

    statusPill.classList.remove("recording", "paused");
    statusText.textContent = "Menyiapkan transkrip akurat...";
    autoGainBadge.textContent = "🧠 Auto-Leveler Selesai";
    startBtn.classList.remove("hidden");
    pauseBtn.classList.add("hidden");
    stopBtn.classList.add("hidden");
    bookmarkBtn.disabled = true;

    // Wait cleanly for both segment recorder & full recorder to finalize their blobs
    await stopSegmentCycle();

    await new Promise((resolve) => {
      if (fullRecorder && fullRecorder.state !== "inactive") {
        const prev = fullRecorder.onstop;
        fullRecorder.onstop = () => {
          if (typeof prev === "function") prev();
          resolve();
        };
        try {
          fullRecorder.stop();
        } catch {
          resolve();
        }
      } else {
        resolve();
      }
    });

    if (rawStream) {
      rawStream.getTracks().forEach((t) => t.stop());
      rawStream = null;
    }
    stopMicMonitor();

    // Automatically remove noise (RNNoise) and transcribe every word!
    await transcribeRecordedSegments();
  }

  startBtn.addEventListener("click", startRecording);
  pauseBtn.addEventListener("click", togglePause);
  stopBtn.addEventListener("click", stopRecording);

  bookmarkBtn.addEventListener("click", () => {
    pendingBookmarks.push({ sec: elapsedSeconds, label: "⭐ POIN PENTING / KISI-KISI" });
    showToast(`⭐ Poin Penting ditandai di menit ${formatHms(elapsedSeconds)}!`, "success");
  });

  transcriptArea.addEventListener("input", updateWordStats);

  // Re-transcribe finished recording (e.g. if user changes language after recording)
  transcribeRecBtn.addEventListener("click", transcribeRecordedSegments);

  const recUseGeminiCheck = $("#recUseGeminiCheck");
  recUseGeminiCheck?.addEventListener("change", () => {
    recUseGeminiCheck.dataset.userTouched = "1";
  });

  // Server transcription helper for uploaded phone audio files
  async function sendAudioToServer(audioFile, btnEl, defaultLabel, resultBannerEl = null) {
    const recGeminiOn = Boolean(recUseGeminiCheck?.checked && isGeminiAvailable());
    const gCfg = getGeminiPayload();
    const fd = new FormData();
    fd.append("file", audioFile);
    fd.append("language", "auto");
    fd.append("boost_audio", "true");
    fd.append("include_timestamps", tsCheck.checked ? "true" : "false");
    fd.append("use_gemini", recGeminiOn ? "true" : "false");
    if (gCfg.gemini_api_key) fd.append("gemini_api_key", gCfg.gemini_api_key);

    const startedAt = Date.now();
    const labelBase = recGeminiOn ? "⏳ Membersihkan noise & transkrip Gemini AI..." : "⏳ Membersihkan noise & mentranskrip...";
    btnEl.disabled = true;
    btnEl.textContent = `${labelBase} (0d)`;
    if (resultBannerEl) {
      resultBannerEl.classList.add("hidden");
      resultBannerEl.classList.remove("error");
    }
    const tickId = setInterval(() => {
      const sec = Math.floor((Date.now() - startedAt) / 1000);
      btnEl.textContent = `${labelBase} (${sec}d)`;
    }, 1000);

    try {
      const res = await fetch("/api/transcribe/audio", { method: "POST", body: fd });
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      const data = await res.json();
      const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
      if (!data.full_text) {
        const msg = "Tidak ada suara bicara yang terdeteksi jelas di rekaman ini.";
        if (resultBannerEl) {
          resultBannerEl.textContent = `⚠️ ${msg}`;
          resultBannerEl.classList.add("error");
          resultBannerEl.classList.remove("hidden");
        }
        showToast(msg, "error");
        return;
      }
      const sep = transcriptArea.value.trim() ? "\n\n" : "";
      transcriptArea.value += `${sep}${data.full_text}`;
      updateWordStats();
      const modelTag = data.engine === "gemini" ? ` • ✨ ${escapeHtml(data.model || "Gemini")}` : "";
      const langTag = data.language_label ? ` • 🌐 ${escapeHtml(data.language_label)}` : "";
      if (resultBannerEl) {
        resultBannerEl.innerHTML = `✅ Selesai dalam <strong>${elapsedSec}d</strong> • Durasi <strong>${escapeHtml(data.duration_string)}</strong> • <strong>${data.word_count} kata</strong>${langTag}${modelTag}`;
        resultBannerEl.classList.remove("hidden");
      }
      transcriptArea.scrollIntoView({ behavior: "smooth", block: "center" });
      showToast(
        `Transkrip selesai dalam ${elapsedSec}d (${data.duration_string}, ${data.word_count} kata${data.engine === "gemini" ? " • Gemini AI" : ""})!`,
        "success"
      );
    } catch (err) {
      if (resultBannerEl) {
        resultBannerEl.textContent = `❌ ${err.message}`;
        resultBannerEl.classList.add("error");
        resultBannerEl.classList.remove("hidden");
      }
      showToast(err.message, "error");
    } finally {
      clearInterval(tickId);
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

    const startedAt = Date.now();
    btnEl.disabled = true;
    btnEl.textContent = "⏳ Mengompresi audio... (0d)";
    if (resultBannerEl) {
      resultBannerEl.classList.add("hidden");
      resultBannerEl.classList.remove("error");
    }
    const tickId = setInterval(() => {
      const sec = Math.floor((Date.now() - startedAt) / 1000);
      btnEl.textContent = `⏳ Mengompresi audio... (${sec}d)`;
    }, 1000);

    try {
      const res = await fetch("/api/audio/compress", { method: "POST", body: fd });
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      const orig = Number(res.headers.get("X-Original-Size") || audioFile.size);
      const comp = Number(res.headers.get("X-Compressed-Size") || 0);
      const saved = res.headers.get("X-Saved-Percent") || "0";
      const bitrate = res.headers.get("X-Bitrate") || "48k";
      const fname = filenameFromDisposition(res.headers.get("Content-Disposition"), "audio-hemat.mp3");
      const blob = await res.blob();
      const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
      triggerDownload(blob, fname);

      const summaryHtml = `✅ Selesai dalam <strong>${elapsedSec}d</strong> (${bitrate} MP3): <strong>${formatBytes(orig)}</strong> → <strong>${formatBytes(comp || blob.size)}</strong> (Hemat <strong>${saved}%</strong>)`;
      if (resultBannerEl) {
        resultBannerEl.innerHTML = summaryHtml;
        resultBannerEl.classList.remove("hidden");
      }
      showToast(`Audio berhasil dikompres dalam ${elapsedSec}d (${formatBytes(orig)} → ${formatBytes(comp || blob.size)}, hemat ${saved}%)!`, "success");
    } catch (err) {
      if (resultBannerEl) {
        resultBannerEl.textContent = `❌ ${err.message}`;
        resultBannerEl.classList.add("error");
        resultBannerEl.classList.remove("hidden");
      }
      showToast(err.message, "error");
    } finally {
      clearInterval(tickId);
      btnEl.disabled = false;
      btnEl.textContent = defaultLabel;
    }
  }

  compressRecBtn.addEventListener("click", async () => {
    if (!lastAudioBlob) return;
    const safeTitle = (titleInput.value.trim() || "rekaman-kuliah").replace(/[^a-zA-Z0-9_-]+/g, "-");
    const f = new File([lastAudioBlob], `${safeTitle}.webm`, { type: lastAudioBlob.type || "audio/webm" });
    await compressAudioRequest(f, "voice", true, compressRecBtn, "✨ Audio Bersih + Kompres MP3");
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
    audioCompResultBox.classList.remove("error");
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

  // Upload audio file dropzone
  let uploadedAudioFile = null;
  const audioTranscribeBtn = $("#audioTranscribeBtn");
  const audioUploadResultBox = $("#audioUploadResultBox");
  bindDropzone($("#audioUploadDropzone"), $("#audioUploadInput"), (files) => {
    const f = files[0];
    if (!f) return;
    uploadedAudioFile = f;
    $("#audioUploadLabel").textContent = `🎵 ${f.name} (${formatBytes(f.size)})`;
    audioTranscribeBtn.disabled = false;
    audioUploadResultBox.classList.add("hidden");
    audioUploadResultBox.classList.remove("error");
  });
  audioTranscribeBtn.addEventListener("click", async () => {
    if (!uploadedAudioFile) return;
    await sendAudioToServer(uploadedAudioFile, audioTranscribeBtn, "📝 Ubah Rekaman Jadi Teks", audioUploadResultBox);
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

  $("#recSendToSummaryBtn").addEventListener("click", () => {
    if (!transcriptArea.value.trim()) {
      showToast("Belum ada teks transkrip untuk diringkas.", "error");
      return;
    }
    openWritingStudio("summarize", transcriptArea.value);
    showToast("Transkrip dikirim ke Ringkas Teks!", "success");
  });

  $("#recSendToTextBtn").addEventListener("click", () => {
    if (!transcriptArea.value.trim()) return;
    $("#textToolArea").value = transcriptArea.value;
    $("#textToolArea").dispatchEvent(new Event("input"));
    switchTool("text-tools");
    showToast("Transkrip dipindahkan ke Penghitung Kata & Rapikan Teks!", "success");
  });

  $("#recSendToNotesBtn")?.addEventListener("click", () => {
    const txt = transcriptArea.value.trim();
    if (!txt) {
      showToast("Belum ada teks transkrip untuk dikirim ke Notes.", "error");
      return;
    }
    const title = titleInput.value.trim() || `Rekaman Kuliah ${new Date().toLocaleDateString("id-ID")}`;
    window.createSmartNote?.(title, txt, "Kuliah");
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
        <input type="text" class="input gpa-course-name" value="${escapeHtml(course.name)}" placeholder="Nama Mata Kuliah" />
        <input type="number" class="input gpa-course-sks" min="1" max="12" value="${course.sks}" />
        <select class="input gpa-course-grade">${opts}</select>
        <button type="button" class="mini-btn danger gpa-course-del" title="Hapus">✕</button>
      `;

      const nameInput = row.querySelector(".gpa-course-name");
      const sksInput = row.querySelector(".gpa-course-sks");
      const gradeSelect = row.querySelector(".gpa-course-grade");
      const delBtn = row.querySelector(".gpa-course-del");
      nameInput.oninput = () => { courses[idx].name = nameInput.value; compute(); };
      sksInput.oninput = () => { courses[idx].sks = Number(sksInput.value); compute(); };
      gradeSelect.onchange = () => { courses[idx].grade = gradeSelect.value; compute(); };
      delBtn.onclick = () => { courses.splice(idx, 1); render(); };
      rowsEl.appendChild(row);
    });
    enhanceClearableInputs(rowsEl);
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
    syncAllClearButtons($("#taskForm"));
    renderTasks();
  });
  renderTasks();
}

/* ==================== 10B. SMART NOTES & CHECKLIST ==================== */
function initNotesTool() {
  const STORAGE_KEY = "mytool_notes_v1";
  const SEED_KEY = "mytool_notes_seeded";

  const listEl = $("#notesList");
  const countEl = $("#notesCountBadge");
  const searchEl = $("#notesSearchInput");
  const titleEl = $("#noteTitleInput");
  const folderEl = $("#noteFolderSelect");
  const bodyEl = $("#noteBodyInput");
  const previewEl = $("#notePreviewBox");
  const statsEl = $("#noteStatsLabel");
  const saveEl = $("#noteSaveStatus");
  const pinBtn = $("#notePinBtn");
  const fmtBar = $("#notesFmtBar");

  let filterFolder = "Semua";
  let editorMode = "edit";
  let saveTimer = null;

  function makeId() {
    return `note_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function loadNotes() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      /* ignore corrupt storage */
    }
    if (!localStorage.getItem(SEED_KEY)) {
      localStorage.setItem(SEED_KEY, "1");
      const now = Date.now();
      return [
        {
          id: makeId(),
          title: "Catatan Kuliah & Checklist Cepat",
          folder: "Kuliah",
          color: "indigo",
          pinned: true,
          updatedAt: now,
          body:
            "# Panduan Singkat Notes MyToolz\n" +
            "- [ ] Tulis rangkuman materi kuliah, rumus, atau ide tugas\n" +
            "- [x] Klik tab Pratinjau & Checklist untuk mencentang daftar langsung!\n" +
            "- [ ] Pakai tombol Ringkas / Parafrase untuk kirim catatan ke Writing Studio\n\n" +
            "Tips: Semua catatan tersimpan otomatis di browser ini & bisa di-backup ke file JSON kapan saja.",
        },
      ];
    }
    return [];
  }

  let notes = loadNotes();
  let activeId = notes[0]?.id || null;

  function persistNotes() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(notes));
      localStorage.setItem(SEED_KEY, "1");
    } catch {
      /* ignore quota errors */
    }
  }

  function sortedNotes() {
    return [...notes].sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
  }

  function getActiveNote() {
    return notes.find((n) => n.id === activeId) || null;
  }

  function formatInlineMd(text) {
    let html = escapeHtml(text);
    html = html.replace(/`([^`]+)`/g, "<code>$1</code>");
    html = html.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    return html;
  }

  function renderMarkdownPreview(rawText) {
    const lines = (rawText || "").replace(/\r\n/g, "\n").split("\n");
    if (!rawText.trim()) {
      previewEl.innerHTML = `<div class="muted small">Catatan masih kosong. Pindah ke tab <strong>✏️ Edit</strong> untuk mulai menulis.</div>`;
      return;
    }

    const htmlParts = [];
    let inList = false;
    const closeList = () => {
      if (inList) {
        htmlParts.push("</ul>");
        inList = false;
      }
    };

    lines.forEach((line, idx) => {
      const checkMatch = /^\s*-\s*\[( |x|X)\]\s*(.*)$/.exec(line);
      if (checkMatch) {
        closeList();
        const checked = checkMatch[1].toLowerCase() === "x";
        htmlParts.push(
          `<label class="note-check-row${checked ? " done" : ""}">` +
            `<input type="checkbox" data-line-idx="${idx}" ${checked ? "checked" : ""} />` +
            `<span>${formatInlineMd(checkMatch[2] || "(Kosong)")}</span>` +
          `</label>`
        );
        return;
      }

      const h3 = /^###\s+(.*)$/.exec(line);
      const h2 = /^##\s+(.*)$/.exec(line);
      const h1 = /^#\s+(.*)$/.exec(line);
      if (h3 || h2 || h1) {
        closeList();
        const tag = h1 ? "h2" : "h3";
        const content = (h1 || h2 || h3)[1];
        htmlParts.push(`<${tag}>${formatInlineMd(content)}</${tag}>`);
        return;
      }

      if (/^\s*---+\s*$/.test(line)) {
        closeList();
        htmlParts.push("<hr />");
        return;
      }

      const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
      if (bullet) {
        if (!inList) {
          htmlParts.push("<ul>");
          inList = true;
        }
        htmlParts.push(`<li>${formatInlineMd(bullet[1])}</li>`);
        return;
      }

      closeList();
      if (!line.trim()) {
        htmlParts.push(`<div style="height: 8px;"></div>`);
      } else {
        htmlParts.push(`<p>${formatInlineMd(line)}</p>`);
      }
    });
    closeList();
    previewEl.innerHTML = htmlParts.join("");
  }

  function updateStats() {
    const val = bodyEl.value || "";
    const trimmed = val.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    statsEl.textContent = `${words.toLocaleString("id-ID")} kata • ${val.length.toLocaleString("id-ID")} karakter`;
  }

  function syncEditorFields() {
    const note = getActiveNote();
    const has = Boolean(note);
    [titleEl, folderEl, bodyEl].forEach((el) => (el.disabled = !has));

    if (!note) {
      titleEl.value = "";
      bodyEl.value = "";
      pinBtn.classList.remove("active");
      $$("#noteColorDots .note-dot").forEach((d) => d.classList.toggle("active", d.dataset.noteColor === "none"));
      updateStats();
      renderMarkdownPreview("");
      syncAllClearButtons($("#panel-notes"));
      return;
    }

    titleEl.value = note.title || "";
    folderEl.value = note.folder || "Kuliah";
    bodyEl.value = note.body || "";
    pinBtn.classList.toggle("active", Boolean(note.pinned));
    pinBtn.textContent = note.pinned ? "📌 Tersemat" : "📌 Pin";
    $$("#noteColorDots .note-dot").forEach((d) => d.classList.toggle("active", d.dataset.noteColor === (note.color || "none")));
    updateStats();
    if (editorMode === "preview") renderMarkdownPreview(bodyEl.value);
    if (editorMode === "draw") requestAnimationFrame(() => loadNoteSketch());
    syncAllClearButtons($("#panel-notes"));
  }

  function renderNotesList() {
    const q = (searchEl.value || "").trim().toLowerCase();
    const ordered = sortedNotes().filter((n) => {
      if (filterFolder !== "Semua" && (n.folder || "Kuliah") !== filterFolder) return false;
      if (!q) return true;
      return `${n.title || ""} ${n.body || ""} ${n.folder || ""}`.toLowerCase().includes(q);
    });

    countEl.textContent = ordered.length;
    if (!ordered.length) {
      listEl.innerHTML = `<div class="muted small" style="padding: 8px 2px;">${
        notes.length ? "Tidak ada catatan yang cocok." : "Belum ada catatan. Klik + Catatan Baru untuk mulai menulis."
      }</div>`;
      return;
    }

    listEl.innerHTML = ordered
      .map((n) => {
        const isActive = n.id === activeId;
        const accent = n.color && n.color !== "none" ? ` accent-${n.color}` : "";
        const snippet = (n.body || "").replace(/\s+/g, " ").trim().slice(0, 75) || "Catatan kosong...";
        const when = n.updatedAt ? new Date(n.updatedAt).toLocaleDateString("id-ID", { day: "2-digit", month: "short" }) : "";
        return `
          <button type="button" class="note-list-item${accent}${isActive ? " active" : ""}" data-note-id="${escapeHtml(n.id)}">
            <div class="note-item-head">
              <span class="note-item-title">${n.pinned ? "📌 " : ""}${escapeHtml(n.title || "Tanpa Judul")}</span>
            </div>
            <div class="note-item-snippet">${escapeHtml(snippet)}</div>
            <div class="note-item-meta">
              <span>${escapeHtml(n.folder || "Kuliah")}</span>
              <span>${escapeHtml(when)}</span>
            </div>
          </button>`;
      })
      .join("");
  }

  function markDirtyAndSave() {
    const note = getActiveNote();
    if (!note) return;
    note.title = titleEl.value;
    note.folder = folderEl.value;
    note.body = bodyEl.value;
    note.updatedAt = Date.now();
    saveEl.textContent = "⏳ Menyimpan...";
    saveEl.className = "badge badge-muted";
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      persistNotes();
      renderNotesList();
      saveEl.textContent = "✓ Tersimpan";
      saveEl.className = "badge badge-success";
    }, 180);
  }

  function createNote(title = "", body = "", folder = "Kuliah") {
    const note = {
      id: makeId(),
      title: title || "Catatan Baru",
      folder,
      color: "none",
      pinned: false,
      updatedAt: Date.now(),
      body,
    };
    notes.unshift(note);
    activeId = note.id;
    filterFolder = "Semua";
    searchEl.value = "";
    $$("#notesFilterChips .chip").forEach((c) => c.classList.toggle("active", c.dataset.noteFilter === "Semua"));
    persistNotes();
    renderNotesList();
    syncEditorFields();
    setMode("edit");
  }

  const sketchStage = $("#noteSketchStage");
  const sketchWrap = $("#noteSketchWrap");
  const sketchCanvas = $("#noteSketchCanvas");
  const sketchCtx = sketchCanvas?.getContext("2d", { desynchronized: true });
  let sketchTool = "pen";
  let sketchInk = "#0f172a";
  let sketchDrawing = false;
  let sketchLast = null;
  let sketchUndo = [];
  let sketchRedo = [];

  function initSketchCanvasSize() {
    if (!sketchCanvas || !sketchWrap || !sketchCtx) return;
    const rect = sketchWrap.getBoundingClientRect();
    const cssW = Math.max(280, Math.round(rect.width || 640));
    const cssH = 420;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (sketchCanvas.width === Math.round(cssW * dpr) && sketchCanvas.height === Math.round(cssH * dpr)) return;
    const prev = sketchCanvas.width > 0 ? sketchCanvas.toDataURL("image/png") : null;
    sketchCanvas.width = Math.round(cssW * dpr);
    sketchCanvas.height = Math.round(cssH * dpr);
    sketchCanvas.style.width = `${cssW}px`;
    sketchCanvas.style.height = `${cssH}px`;
    sketchCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    sketchCtx.lineCap = "round";
    sketchCtx.lineJoin = "round";
    if (prev && prev.length > 100) drawDataUrlOnSketch(prev);
  }

  function drawDataUrlOnSketch(dataUrl) {
    if (!sketchCanvas || !sketchCtx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    sketchCtx.save();
    sketchCtx.setTransform(1, 0, 0, 1, 0, 0);
    sketchCtx.clearRect(0, 0, sketchCanvas.width, sketchCanvas.height);
    sketchCtx.restore();
    if (!dataUrl) return;
    const img = new Image();
    img.onload = () => {
      sketchCtx.save();
      sketchCtx.setTransform(1, 0, 0, 1, 0, 0);
      sketchCtx.drawImage(img, 0, 0, sketchCanvas.width, sketchCanvas.height);
      sketchCtx.restore();
    };
    img.src = dataUrl;
  }

  function loadNoteSketch() {
    if (!sketchCanvas || !sketchCtx) return;
    initSketchCanvasSize();
    sketchUndo = [];
    sketchRedo = [];
    const note = getActiveNote();
    drawDataUrlOnSketch(note?.sketchDataUrl || "");
  }

  function saveNoteSketch() {
    const note = getActiveNote();
    if (!note || !sketchCanvas) return;
    note.sketchDataUrl = sketchCanvas.toDataURL("image/png");
    note.updatedAt = Date.now();
    saveEl.textContent = "⏳ Menyimpan...";
    saveEl.className = "badge badge-muted";
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      persistNotes();
      renderNotesList();
      saveEl.textContent = "✓ Tersimpan";
      saveEl.className = "badge badge-success";
    }, 220);
  }

  function pushSketchHistory() {
    if (!sketchCanvas) return;
    sketchUndo.push(sketchCanvas.toDataURL("image/png"));
    if (sketchUndo.length > 25) sketchUndo.shift();
    sketchRedo = [];
  }

  if (sketchCanvas && sketchCtx) {
    const getPt = (e) => {
      const r = sketchCanvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top, p: e.pointerType === "pen" && e.pressure > 0 ? e.pressure : 0.55 };
    };

    sketchCanvas.addEventListener("pointerdown", (e) => {
      if ($("#notePalmRejectCheck")?.checked && e.pointerType === "touch") return;
      if (!getActiveNote()) return;
      e.preventDefault();
      initSketchCanvasSize();
      pushSketchHistory();
      sketchDrawing = true;
      sketchCanvas.setPointerCapture(e.pointerId);
      sketchLast = getPt(e);
    });

    sketchCanvas.addEventListener("pointermove", (e) => {
      if (!sketchDrawing || !sketchLast) return;
      if ($("#notePalmRejectCheck")?.checked && e.pointerType === "touch") return;
      e.preventDefault();
      const pt = getPt(e);
      const baseSize = Number($("#notePenSize")?.value || 3);
      const width =
        sketchTool === "eraser"
          ? baseSize * 5
          : sketchTool === "highlighter"
          ? baseSize * 4.5
          : Math.max(1, baseSize * (0.55 + pt.p * 1.15));

      sketchCtx.save();
      if (sketchTool === "eraser") {
        sketchCtx.globalCompositeOperation = "destination-out";
        sketchCtx.strokeStyle = "rgba(0,0,0,1)";
      } else if (sketchTool === "highlighter") {
        sketchCtx.globalCompositeOperation = "multiply";
        sketchCtx.globalAlpha = 0.28;
        sketchCtx.strokeStyle = sketchInk;
      } else {
        sketchCtx.globalCompositeOperation = "source-over";
        sketchCtx.globalAlpha = 1;
        sketchCtx.strokeStyle = sketchInk;
      }
      sketchCtx.lineWidth = width;
      sketchCtx.beginPath();
      sketchCtx.moveTo(sketchLast.x, sketchLast.y);
      sketchCtx.lineTo(pt.x, pt.y);
      sketchCtx.stroke();
      sketchCtx.restore();
      sketchLast = pt;
    });

    const endStroke = () => {
      if (!sketchDrawing) return;
      sketchDrawing = false;
      sketchLast = null;
      saveNoteSketch();
    };
    sketchCanvas.addEventListener("pointerup", endStroke);
    sketchCanvas.addEventListener("pointercancel", endStroke);

    $$("[data-sketch-tool]").forEach((btn) => {
      btn.addEventListener("click", () => {
        sketchTool = btn.dataset.sketchTool;
        $$("[data-sketch-tool]").forEach((b) => b.classList.toggle("active", b === btn));
      });
    });

    $$("#sketchColorDots .sketch-ink").forEach((dot) => {
      dot.addEventListener("click", () => {
        sketchInk = dot.dataset.ink;
        if (sketchTool === "eraser") {
          sketchTool = "pen";
          $$("[data-sketch-tool]").forEach((b) => b.classList.toggle("active", b.dataset.sketchTool === "pen"));
        }
        $$("#sketchColorDots .sketch-ink").forEach((d) => d.classList.toggle("active", d === dot));
      });
    });

    $("#notePaperSelect")?.addEventListener("change", (e) => {
      sketchWrap.className = `sketch-canvas-wrap paper-${e.target.value}`;
    });

    $("#noteSketchUndoBtn")?.addEventListener("click", () => {
      if (!sketchUndo.length) return;
      sketchRedo.push(sketchCanvas.toDataURL("image/png"));
      const prev = sketchUndo.pop();
      drawDataUrlOnSketch(prev);
      saveNoteSketch();
    });

    $("#noteSketchRedoBtn")?.addEventListener("click", () => {
      if (!sketchRedo.length) return;
      sketchUndo.push(sketchCanvas.toDataURL("image/png"));
      const next = sketchRedo.pop();
      drawDataUrlOnSketch(next);
      saveNoteSketch();
    });

    $("#noteSketchClearBtn")?.addEventListener("click", () => {
      pushSketchHistory();
      drawDataUrlOnSketch("");
      const note = getActiveNote();
      if (note) {
        note.sketchDataUrl = "";
        persistNotes();
      }
      showToast("Kanvas pena dibersihkan.", "info");
    });

    $("#noteSketchDlBtn")?.addEventListener("click", () => {
      const exportC = document.createElement("canvas");
      exportC.width = sketchCanvas.width;
      exportC.height = sketchCanvas.height;
      const ectx = exportC.getContext("2d");
      ectx.fillStyle = "#ffffff";
      ectx.fillRect(0, 0, exportC.width, exportC.height);
      ectx.drawImage(sketchCanvas, 0, 0);
      exportC.toBlob((blob) => {
        if (blob) triggerDownload(blob, safeFilename("png"));
      }, "image/png");
    });

    $("#noteSketchOcrBtn")?.addEventListener("click", async () => {
      const exportC = document.createElement("canvas");
      exportC.width = sketchCanvas.width;
      exportC.height = sketchCanvas.height;
      const ectx = exportC.getContext("2d");
      ectx.fillStyle = "#ffffff";
      ectx.fillRect(0, 0, exportC.width, exportC.height);
      ectx.drawImage(sketchCanvas, 0, 0);
      const blob = await new Promise((res) => exportC.toBlob(res, "image/png"));
      if (!blob) return;
      const btn = $("#noteSketchOcrBtn");
      btn.disabled = true;
      btn.textContent = "⏳ Membaca...";
      try {
        const gCfg = getGeminiPayload();
        const fd = new FormData();
        fd.append("file", new File([blob], "tulisan-tangan.png", { type: "image/png" }));
        fd.append("language", "auto");
        fd.append("gemini_tier", gCfg.gemini_tier);
        if (gCfg.gemini_api_key) fd.append("gemini_api_key", gCfg.gemini_api_key);
        const res = await fetch("/api/ocr/gemini", { method: "POST", body: fd });
        if (!res.ok) throw new Error(await parseErrorResponse(res));
        const data = await res.json();
        const recognized = (data.text || "").trim();
        if (!recognized) throw new Error("Tidak ada teks terbaca dari coretan.");
        bodyEl.value = (bodyEl.value ? `${bodyEl.value}\n\n` : "") + recognized;
        bodyEl.dispatchEvent(new Event("input", { bubbles: true }));
        setMode("edit");
        showToast("Tulisan tangan berhasil diubah jadi teks di catatan!", "success");
      } catch (err) {
        showToast(err.message || "Aktifkan Gemini AI untuk membaca tulisan tangan otomatis.", "error");
      } finally {
        btn.disabled = false;
        btn.textContent = "🔍 Baca Teks";
      }
    });
  }

  function setMode(mode) {
    editorMode = mode;
    $$("[data-note-mode]").forEach((b) => b.classList.toggle("active", b.dataset.noteMode === mode));
    const isEdit = mode === "edit";
    const isPreview = mode === "preview";
    const isDraw = mode === "draw";
    bodyEl.classList.toggle("hidden", !isEdit);
    fmtBar.classList.toggle("hidden", !isEdit);
    previewEl.classList.toggle("hidden", !isPreview);
    sketchStage?.classList.toggle("hidden", !isDraw);
    if (isPreview) renderMarkdownPreview(bodyEl.value);
    if (isDraw) requestAnimationFrame(() => loadNoteSketch());
    syncAllClearButtons($("#panel-notes"));
  }

  window.createSmartNote = (title, body, folder = "Kuliah") => {
    createNote(title, body, folder);
    switchTool("notes");
    showToast("Disimpan ke Catatan & Notes!", "success");
  };

  bindDirectionToggle(".note-dir-btn", bodyEl);
  $$(".note-dir-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      previewEl.setAttribute("dir", btn.dataset.noteDir);
    });
  });

  $("#noteNewBtn").addEventListener("click", () => {
    createNote("", "", filterFolder === "Semua" ? "Kuliah" : filterFolder);
    titleEl.focus();
  });

  listEl.addEventListener("click", (e) => {
    const item = e.target.closest("[data-note-id]");
    if (!item) return;
    activeId = item.dataset.noteId;
    renderNotesList();
    syncEditorFields();
  });

  searchEl.addEventListener("input", renderNotesList);

  $$("#notesFilterChips .chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      filterFolder = chip.dataset.noteFilter;
      $$("#notesFilterChips .chip").forEach((c) => c.classList.toggle("active", c === chip));
      renderNotesList();
    });
  });

  titleEl.addEventListener("input", markDirtyAndSave);
  folderEl.addEventListener("change", markDirtyAndSave);
  bodyEl.addEventListener("input", () => {
    updateStats();
    markDirtyAndSave();
  });

  $$("#noteColorDots .note-dot").forEach((dot) => {
    dot.addEventListener("click", () => {
      const note = getActiveNote();
      if (!note) return;
      note.color = dot.dataset.noteColor;
      note.updatedAt = Date.now();
      persistNotes();
      renderNotesList();
      syncEditorFields();
    });
  });

  pinBtn.addEventListener("click", () => {
    const note = getActiveNote();
    if (!note) return;
    note.pinned = !note.pinned;
    note.updatedAt = Date.now();
    persistNotes();
    renderNotesList();
    syncEditorFields();
  });

  $("#noteDupBtn").addEventListener("click", () => {
    const note = getActiveNote();
    if (!note) return;
    createNote(`${note.title || "Catatan"} (Salinan)`, note.body || "", note.folder || "Kuliah");
    showToast("Catatan diduplikat!", "success");
  });

  $("#noteDeleteBtn").addEventListener("click", () => {
    const note = getActiveNote();
    if (!note) return;
    notes = notes.filter((n) => n.id !== note.id);
    activeId = sortedNotes()[0]?.id || null;
    persistNotes();
    renderNotesList();
    syncEditorFields();
    showToast("Catatan dihapus.", "info");
  });

  $$("[data-note-mode]").forEach((btn) => {
    btn.addEventListener("click", () => setMode(btn.dataset.noteMode));
  });

  previewEl.addEventListener("change", (e) => {
    const cb = e.target.closest('input[type="checkbox"][data-line-idx]');
    if (!cb) return;
    const lineIdx = Number(cb.dataset.lineIdx);
    const lines = bodyEl.value.replace(/\r\n/g, "\n").split("\n");
    if (lines[lineIdx] === undefined) return;
    lines[lineIdx] = lines[lineIdx].replace(/^(\s*-\s*)\[( |x|X)\]/, (_, p) => `${p}[${cb.checked ? "x" : " "}]`);
    bodyEl.value = lines.join("\n");
    bodyEl.dispatchEvent(new Event("input", { bubbles: true }));
    renderMarkdownPreview(bodyEl.value);
  });

  function insertAtCursor(snippet) {
    if (!getActiveNote()) return;
    const start = bodyEl.selectionStart ?? bodyEl.value.length;
    const end = bodyEl.selectionEnd ?? bodyEl.value.length;
    const before = bodyEl.value.slice(0, start);
    const needNewline = before && !before.endsWith("\n") && !snippet.startsWith("\n");
    const ins = (needNewline ? "\n" : "") + snippet;
    bodyEl.value = before + ins + bodyEl.value.slice(end);
    const pos = before.length + ins.length;
    bodyEl.focus();
    bodyEl.setSelectionRange(pos, pos);
    bodyEl.dispatchEvent(new Event("input", { bubbles: true }));
  }

  $$("[data-note-ins]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const kind = btn.dataset.noteIns;
      if (kind === "checklist") insertAtCursor("- [ ] ");
      else if (kind === "heading") insertAtCursor("## Judul Bagian\n");
      else if (kind === "bullet") insertAtCursor("- ");
      else if (kind === "divider") insertAtCursor("\n---\n");
      else if (kind === "time") {
        const now = new Date().toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
        insertAtCursor(`[${now}] `);
      }
    });
  });

  $("#noteFixArabicBtn").addEventListener("click", async () => {
    if (!bodyEl.value.trim()) return;
    try {
      const res = await fetch("/api/text/optimize-arabic", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: bodyEl.value, reverse_visual: false }),
      });
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      const data = await res.json();
      bodyEl.value = data.text;
      bodyEl.dispatchEvent(new Event("input", { bubbles: true }));
      showToast("Teks Arab pada catatan dirapikan!", "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  $("#noteSendSumBtn").addEventListener("click", () => {
    if (!bodyEl.value.trim()) return showToast("Catatan masih kosong.", "error");
    openWritingStudio("summarize", bodyEl.value);
    showToast("Catatan dikirim ke Ringkas Teks!", "success");
  });

  $("#noteSendParaBtn").addEventListener("click", () => {
    if (!bodyEl.value.trim()) return showToast("Catatan masih kosong.", "error");
    openWritingStudio("paraphrase", bodyEl.value);
    showToast("Catatan dikirim ke Parafrase Teks!", "success");
  });

  $("#noteSendFlashBtn")?.addEventListener("click", () => {
    if (!bodyEl.value.trim()) return showToast("Catatan masih kosong.", "error");
    window.openFlashcardsWithText?.(titleEl.value.trim(), bodyEl.value);
  });

  $("#noteSendTransBtn")?.addEventListener("click", () => {
    if (!bodyEl.value.trim()) return showToast("Catatan masih kosong.", "error");
    window.openAcademicTranslator?.(bodyEl.value);
  });

  $("#noteCopyBtn").addEventListener("click", () => {
    const out = `${titleEl.value.trim() ? titleEl.value.trim() + "\n\n" : ""}${bodyEl.value}`;
    if (!out.trim()) return;
    navigator.clipboard.writeText(out);
    showToast("Catatan disalin ke clipboard!", "success");
  });

  function safeFilename(ext) {
    const slug = (titleEl.value.trim() || "catatan-mytoolz").replace(/[^\w\s-]+/g, "").trim().replace(/\s+/g, "-").slice(0, 48);
    return `${slug || "catatan-mytoolz"}.${ext}`;
  }

  $("#noteDownloadTxtBtn").addEventListener("click", () => {
    if (!bodyEl.value.trim() && !titleEl.value.trim()) return;
    const content = `${titleEl.value.trim()}\n${"=".repeat(32)}\n\n${bodyEl.value}`;
    triggerDownload(new Blob([content], { type: "text/plain;charset=utf-8" }), safeFilename("txt"));
  });

  $("#noteDownloadMdBtn").addEventListener("click", () => {
    if (!bodyEl.value.trim() && !titleEl.value.trim()) return;
    const content = `# ${titleEl.value.trim() || "Catatan"}\n\n${bodyEl.value}`;
    triggerDownload(new Blob([content], { type: "text/markdown;charset=utf-8" }), safeFilename("md"));
  });

  $("#notesExportJsonBtn").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(notes, null, 2)], { type: "application/json;charset=utf-8" });
    const day = new Date().toISOString().slice(0, 10);
    triggerDownload(blob, `mytoolz-notes-${day}.json`);
    showToast(`${notes.length} catatan di-backup ke JSON!`, "success");
  });

  const importInput = $("#notesImportInput");
  $("#notesImportJsonBtn").addEventListener("click", () => importInput?.click());
  importInput?.addEventListener("change", async () => {
    const file = importInput.files?.[0];
    importInput.value = "";
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed)) throw new Error("Format file backup tidak valid.");
      const existingIds = new Set(notes.map((n) => n.id));
      let added = 0;
      parsed.forEach((item) => {
        if (!item || typeof item !== "object") return;
        const id = item.id && !existingIds.has(item.id) ? String(item.id) : makeId();
        existingIds.add(id);
        notes.push({
          id,
          title: String(item.title || "Catatan Impor"),
          folder: ["Kuliah", "Tugas", "Skripsi", "Ide"].includes(item.folder) ? item.folder : "Kuliah",
          color: ["none", "indigo", "emerald", "amber", "rose"].includes(item.color) ? item.color : "none",
          pinned: Boolean(item.pinned),
          updatedAt: Number(item.updatedAt) || Date.now(),
          body: String(item.body || ""),
        });
        added++;
      });
      if (notes.length && !activeId) activeId = notes[0].id;
      persistNotes();
      renderNotesList();
      syncEditorFields();
      showToast(`${added} catatan berhasil diimpor!`, "success");
    } catch (err) {
      showToast(err.message || "Gagal mengimpor file JSON.", "error");
    }
  });

  persistNotes();
  renderNotesList();
  syncEditorFields();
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
      } else if (op === "send-notes") {
        if (!val.trim()) {
          showToast("Masukkan teks terlebih dahulu.", "error");
          return;
        }
        window.createSmartNote?.(`Catatan Teks (${new Date().toLocaleDateString("id-ID")})`, val, "Kuliah");
        return;
      } else if (op === "send-translate") {
        if (!val.trim()) {
          showToast("Masukkan teks terlebih dahulu.", "error");
          return;
        }
        window.openAcademicTranslator?.(val);
        return;
      } else if (op === "send-summarize" || op === "send-paraphrase" || op === "send-aicheck") {
        if (!val.trim()) {
          showToast("Masukkan teks terlebih dahulu.", "error");
          return;
        }
        const tabMap = {
          "send-summarize": "summarize",
          "send-paraphrase": "paraphrase",
          "send-aicheck": "ai-check",
        };
        openWritingStudio(tabMap[op], val);
        showToast("Teks dikirim ke alat analisis!", "success");
        return;
      } else if (op === "copy") {
        navigator.clipboard.writeText(val);
        showToast("Teks disalin!", "success");
      } else if (op === "clear") {
        area.value = "";
      }
      area.dispatchEvent(new Event("input", { bubbles: true }));
      syncClearButtonFor(area);
      updateStats();
    });
  });

  updateStats();
}

/* ==================== 11. WRITING STUDIO (SUMMARIZE / PARAPHRASE / AI CHECK) ==================== */
function countWordsAndSentences(text) {
  const trimmed = (text || "").trim();
  const words = trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
  const sentences = trimmed
    ? trimmed
        .split(/(?:[.!?؟]+|\n+)/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 3).length
    : 0;
  return { words, sentences };
}

function formatDurationShort(sec) {
  if (sec < 60) return `${sec}d`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s > 0 ? `${m}m ${s}d` : `${m}m`;
}

function initWritingStudio() {
  // Tab switching (routes through history so Refresh preserves active tab & Phone Back switches cleanly!)
  $$(".writing-tab").forEach((btn) => {
    btn.addEventListener("click", () => setWritingSubTab(btn.dataset.wtab, true));
  });

  // Sync Writing Studio engine toggle with global Gemini settings
  const useGeminiCheck = $("#writingUseGeminiCheck");
  useGeminiCheck?.addEventListener("change", () => {
    if (useGeminiCheck.checked && !isGeminiAvailable()) {
      useGeminiCheck.checked = false;
      openGeminiModal();
      showToast("Pasang Gemini API Key terlebih dahulu untuk mengaktifkan Gemini AI.", "info");
      return;
    }
    GEMINI_STATE.enabled = Boolean(useGeminiCheck.checked);
    localStorage.setItem("mytool_use_gemini", GEMINI_STATE.enabled ? "1" : "0");
    syncAllGeminiControls();
  });

  $("#writingOpenGeminiSettingsBtn")?.addEventListener("click", openGeminiModal);

  async function pasteInto(textareaEl) {
    try {
      const txt = await navigator.clipboard.readText();
      if (!txt) {
        showToast("Clipboard kosong.", "error");
        return;
      }
      textareaEl.value = txt;
      textareaEl.dispatchEvent(new Event("input"));
      showToast("Teks ditempel dari clipboard!", "success");
    } catch {
      showToast("Gunakan Ctrl+V langsung pada kotak teks.", "info");
    }
  }

  /* ---- TAB 1: SUMMARIZER ---- */
  const sumInput = $("#sumInputArea");
  const sumOutput = $("#sumOutputArea");
  const sumInputMeta = $("#sumInputMeta");
  const sumOutputMeta = $("#sumOutputMeta");
  const sumStatsRow = $("#sumStatsRow");
  const sumKeywordsWrap = $("#sumKeywordsWrap");
  const sumKeywordsList = $("#sumKeywordsList");
  const sumRunBtn = $("#sumRunBtn");
  const sumCopyBtn = $("#sumCopyBtn");
  const sumDownloadBtn = $("#sumDownloadBtn");
  const sumToParaBtn = $("#sumToParaBtn");
  const sumToNotesBtn = $("#sumToNotesBtn");
  const sumToAiBtn = $("#sumToAiBtn");

  function updateSumInputMeta() {
    const { words, sentences } = countWordsAndSentences(sumInput.value);
    sumInputMeta.textContent = `${words.toLocaleString("id-ID")} kata • ${sentences} kalimat`;
  }
  sumInput.addEventListener("input", updateSumInputMeta);

  $("#sumPasteBtn").addEventListener("click", () => pasteInto(sumInput));
  $("#sumClearBtn").addEventListener("click", () => {
    sumInput.value = "";
    sumOutput.value = "";
    sumInput.dispatchEvent(new Event("input", { bubbles: true }));
    sumStatsRow.classList.add("hidden");
    sumKeywordsWrap.classList.add("hidden");
    sumOutputMeta.textContent = "Belum ada hasil — klik Ringkas Teks di sebelah kiri";
    [sumCopyBtn, sumDownloadBtn, sumToNotesBtn, sumToParaBtn, sumToAiBtn].forEach((b) => {
      if (b) b.disabled = true;
    });
    syncAllClearButtons($("#wtab-summarize"));
    updateSumInputMeta();
  });

  $("#sumSampleBtn").addEventListener("click", () => {
    sumInput.value =
      "Perkembangan teknologi pembelajaran digital telah mengubah cara mahasiswa mengakses materi kuliah dan menyusun tugas akademik. " +
      "Penelitian pada 120 mahasiswa perguruan tinggi menunjukkan bahwa penggunaan catatan terstruktur mampu meningkatkan daya ingat materi hingga 38 persen dibandingkan sekadar membaca ulang slide presentasi. " +
      "Selain itu, metode belajar aktif seperti merangkum dengan kata-kata sendiri dan latihan soal berkala membantu mengurangi stres menjelang ujian akhir semester. " +
      "Namun, tantangan terbesar yang dihadapi mahasiswa adalah distraksi notifikasi media sosial yang memutus fokus belajar setiap 6 hingga 10 menit. " +
      "Oleh karena itu, penerapan teknik manajemen waktu seperti Pomodoro 25 menit fokus dan 5 menit istirahat sangat direkomendasikan untuk menjaga konsistensi belajar. " +
      "Kesimpulannya, kombinasi catatan ringkas, latihan aktif, dan pembatasan distraksi digital merupakan kunci utama meraih prestasi akademik yang stabil.";
    sumInput.dispatchEvent(new Event("input", { bubbles: true }));
    updateSumInputMeta();
  });

  sumRunBtn.addEventListener("click", async () => {
    const text = sumInput.value.trim();
    if (!text) {
      showToast("Tempel teks yang ingin diringkas terlebih dahulu.", "error");
      return;
    }
    sumRunBtn.disabled = true;
    sumRunBtn.textContent = "⏳ Sedang meringkas teks...";
    try {
      const res = await fetch("/api/writing/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          length: $("#sumLengthSelect").value,
          style: $("#sumStyleSelect").value,
          language: "auto",
          ...getGeminiPayload(),
        }),
      });
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      const data = await res.json();

      sumOutput.value = data.summary || "";
      sumOutput.dispatchEvent(new Event("input", { bubbles: true }));
      const st = data.stats || {};
      const engLabel = data.engine === "gemini" ? `✨ ${data.model || "Gemini AI"}` : "Mesin Built-in";
      const langText = data.language_label || (data.language || "id").toUpperCase();
      sumOutputMeta.textContent = `${st.summary_sentences || 0} poin/kalimat inti • ${engLabel} • 🌐 ${langText}`;
      $("#sumStatSaved").textContent = `-${st.reduction_percent ?? 0}%`;
      $("#sumStatWords").textContent = `${st.original_words ?? 0} → ${st.summary_words ?? 0}`;
      $("#sumStatTime").textContent = `${formatDurationShort(st.read_time_before_sec || 0)} → ${formatDurationShort(st.read_time_after_sec || 0)}`;
      sumStatsRow.classList.remove("hidden");

      if (Array.isArray(data.keywords) && data.keywords.length) {
        sumKeywordsList.innerHTML = data.keywords
          .map((kw) => `<span class="keyword-chip"># ${escapeHtml(kw)}</span>`)
          .join("");
        sumKeywordsWrap.classList.remove("hidden");
      } else {
        sumKeywordsWrap.classList.add("hidden");
      }

      [sumCopyBtn, sumDownloadBtn, sumToNotesBtn, sumToParaBtn, sumToAiBtn].forEach((b) => {
        if (b) b.disabled = false;
      });
      showToast(`Ringkasan selesai! Hemat ${st.reduction_percent ?? 0}% panjang bacaan.`, "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      sumRunBtn.disabled = false;
      sumRunBtn.textContent = "📝 Ringkas Teks Sekarang";
    }
  });

  sumCopyBtn.addEventListener("click", () => {
    if (!sumOutput.value.trim()) return;
    navigator.clipboard.writeText(sumOutput.value);
    showToast("Hasil ringkasan disalin!", "success");
  });

  sumDownloadBtn.addEventListener("click", () => {
    if (!sumOutput.value.trim()) return;
    const blob = new Blob([sumOutput.value], { type: "text/plain;charset=utf-8" });
    triggerDownload(blob, "ringkasan-mytool.txt");
  });

  sumToNotesBtn?.addEventListener("click", () => {
    if (!sumOutput.value.trim()) return;
    window.createSmartNote?.(`Ringkasan (${new Date().toLocaleDateString("id-ID")})`, sumOutput.value, "Kuliah");
  });

  sumToParaBtn.addEventListener("click", () => {
    if (!sumOutput.value.trim()) return;
    openWritingStudio("paraphrase", sumOutput.value.replace(/^•\s*/gm, ""));
    showToast("Ringkasan dikirim ke Parafrase!", "success");
  });

  sumToAiBtn.addEventListener("click", () => {
    if (!sumOutput.value.trim()) return;
    openWritingStudio("ai-check", sumOutput.value.replace(/^•\s*/gm, ""));
    showToast("Ringkasan dikirim ke Cek AI!", "success");
  });

  /* ---- TAB 2: PARAPHRASER ---- */
  const paraInput = $("#paraInputArea");
  const paraOutput = $("#paraOutputArea");
  const paraDiffBox = $("#paraDiffBox");
  const paraDiffToggle = $("#paraDiffToggle");
  const paraInputMeta = $("#paraInputMeta");
  const paraOutputMeta = $("#paraOutputMeta");
  const paraRunBtn = $("#paraRunBtn");
  const paraVaryBtn = $("#paraVaryBtn");
  const paraCopyBtn = $("#paraCopyBtn");
  const paraToAiBtn = $("#paraToAiBtn");
  const paraUseAsInputBtn = $("#paraUseAsInputBtn");
  let paraVariation = 0;

  function updateParaInputMeta() {
    const { words } = countWordsAndSentences(paraInput.value);
    paraInputMeta.textContent = `${words.toLocaleString("id-ID")} kata`;
  }
  paraInput.addEventListener("input", () => {
    paraVariation = 0;
    updateParaInputMeta();
  });

  function syncParaViewMode() {
    const showDiff = paraDiffToggle.checked;
    paraDiffBox.classList.toggle("hidden", !showDiff);
    paraOutput.classList.toggle("hidden", showDiff);
  }
  paraDiffToggle.addEventListener("change", syncParaViewMode);

  $("#paraPasteBtn").addEventListener("click", () => pasteInto(paraInput));
  $("#paraClearBtn").addEventListener("click", () => {
    paraInput.value = "";
    paraOutput.value = "";
    paraInput.dispatchEvent(new Event("input", { bubbles: true }));
    paraDiffBox.innerHTML = `<span class="muted small">Hasil parafrase beserta kata-kata yang berubah akan disorot di sini...</span>`;
    paraOutputMeta.textContent = "Belum diproses";
    paraVariation = 0;
    [paraCopyBtn, paraToAiBtn, paraUseAsInputBtn].forEach((b) => (b.disabled = true));
    syncAllClearButtons($("#wtab-paraphrase"));
    updateParaInputMeta();
  });

  $("#paraSampleBtn").addEventListener("click", () => {
    paraInput.value =
      "Karena penggunaan media sosial sangat banyak di kalangan mahasiswa, hal ini memiliki pengaruh yang besar terhadap cara belajar mereka (Sugiyono, 2022). " +
      "Selain itu, mahasiswa bisa menggunakan internet untuk mencari informasi dengan cepat. " +
      "Oleh karena itu, sangat penting untuk mengatur waktu belajar dengan baik agar hasil ujian tetap bagus.";
    paraInput.dispatchEvent(new Event("input", { bubbles: true }));
    paraVariation = 0;
    updateParaInputMeta();
  });

  async function runParaphrase(incrementVariation = false) {
    const text = paraInput.value.trim();
    if (!text) {
      showToast("Masukkan teks yang ingin diparafrase terlebih dahulu.", "error");
      return;
    }
    if (incrementVariation) paraVariation += 1;
    paraRunBtn.disabled = true;
    paraVaryBtn.disabled = true;
    paraRunBtn.textContent = "⏳ Memproses...";
    try {
      const res = await fetch("/api/writing/paraphrase", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          mode: $("#paraModeSelect").value,
          strength: $("#paraStrengthSelect").value,
          language: "auto",
          variation: paraVariation,
          ...getGeminiPayload(),
        }),
      });
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      const data = await res.json();

      paraOutput.value = data.paraphrased || "";
      paraOutput.dispatchEvent(new Event("input", { bubbles: true }));
      const segs = Array.isArray(data.diff_segments) ? data.diff_segments : [];
      if (segs.length) {
        paraDiffBox.innerHTML = segs
          .map((seg) =>
            seg.changed
              ? `<span class="diff-changed">${escapeHtml(seg.text)}</span>`
              : escapeHtml(seg.text)
          )
          .join("");
      } else {
        paraDiffBox.textContent = data.paraphrased || "";
      }

      const st = data.stats || {};
      const engLabel = data.engine === "gemini" ? `✨ ${data.model || "Gemini AI"}` : "Mesin Built-in";
      const langText = data.language_label ? ` • 🌐 ${data.language_label}` : "";
      paraOutputMeta.textContent = `${st.change_percent ?? 0}% berubah • ${st.paraphrased_words ?? 0} kata • ${engLabel}${langText} • Variasi #${(data.variation ?? 0) + 1}`;
      [paraCopyBtn, paraToAiBtn, paraUseAsInputBtn].forEach((b) => (b.disabled = false));
      syncParaViewMode();
      showToast(`Parafrase selesai (${st.change_percent ?? 0}% berubah)!`, "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      paraRunBtn.disabled = false;
      paraVaryBtn.disabled = false;
      paraRunBtn.textContent = "🔄 Parafrase";
    }
  }

  paraRunBtn.addEventListener("click", () => runParaphrase(false));
  paraVaryBtn.addEventListener("click", () => runParaphrase(true));

  paraCopyBtn.addEventListener("click", () => {
    if (!paraOutput.value.trim()) return;
    navigator.clipboard.writeText(paraOutput.value);
    showToast("Hasil parafrase disalin!", "success");
  });

  paraToAiBtn.addEventListener("click", () => {
    if (!paraOutput.value.trim()) return;
    openWritingStudio("ai-check", paraOutput.value);
    showToast("Hasil parafrase dikirim ke Cek AI!", "success");
  });

  paraUseAsInputBtn.addEventListener("click", () => {
    if (!paraOutput.value.trim()) return;
    paraInput.value = paraOutput.value;
    paraInput.dispatchEvent(new Event("input", { bubbles: true }));
    paraVariation += 1;
    updateParaInputMeta();
    showToast("Hasil dipindahkan ke Teks Asli — siap diparafrase ulang!", "info");
  });

  /* ---- TAB 3: AI CONTENT DETECTOR ---- */
  const aiInput = $("#aiInputArea");
  const aiInputMeta = $("#aiInputMeta");
  const aiRunBtn = $("#aiRunBtn");
  const aiToParaBtn = $("#aiToParaBtn");
  const aiEmptyState = $("#aiEmptyState");
  const aiResultWrap = $("#aiResultWrap");
  const aiSentenceCard = $("#aiSentenceCard");

  function updateAiInputMeta() {
    const { words, sentences } = countWordsAndSentences(aiInput.value);
    aiInputMeta.textContent = `${words.toLocaleString("id-ID")} kata • ${sentences} kalimat`;
  }
  aiInput.addEventListener("input", updateAiInputMeta);

  $("#aiPasteBtn").addEventListener("click", () => pasteInto(aiInput));
  $("#aiClearBtn").addEventListener("click", () => {
    aiInput.value = "";
    aiInput.dispatchEvent(new Event("input", { bubbles: true }));
    aiEmptyState.classList.remove("hidden");
    aiResultWrap.classList.add("hidden");
    aiSentenceCard.classList.add("hidden");
    aiToParaBtn.classList.add("hidden");
    updateAiInputMeta();
  });

  $("#aiSampleAiBtn").addEventListener("click", () => {
    aiInput.value =
      "Dalam era digital saat ini, tidak dapat dipungkiri bahwa kecerdasan buatan memainkan peran yang sangat penting dalam berbagai aspek kehidupan manusia. " +
      "Selain itu, teknologi ini memberikan dampak yang signifikan terhadap dunia pendidikan tinggi secara komprehensif. " +
      "Di satu sisi, mahasiswa dapat mengakses informasi secara optimal dan meningkatkan produktivitas belajar secara efektif dan efisien. " +
      "Di sisi lain, muncul tantangan dan peluang baru terkait etika akademik serta orisinalitas karya ilmiah. " +
      "Oleh karena itu, penting bagi perguruan tinggi untuk menerapkan langkah strategis yang berkelanjutan guna menavigasi kompleksitas transformasi digital ini. " +
      "Kesimpulannya, sinergi antara pendidik dan teknologi menjadi kunci utama untuk mencapai kualitas pembelajaran yang unggul.";
    aiInput.dispatchEvent(new Event("input", { bubbles: true }));
    updateAiInputMeta();
  });

  $("#aiSampleHumanBtn").addEventListener("click", () => {
    aiInput.value =
      "Minggu lalu waktu aku ngerjain tugas akhir bareng teman di perpustakaan kampus, kami sempat bingung karena data responden ternyata banyak yang kosong. " +
      "Awalnya aku kira kuesionernya rusak, eh pas dicek ulang, Google Form-nya lupa dicentang wajib isi di pertanyaan nomor 7 sampai 12! " +
      "Ya sudah, akhirnya kami keliling lagi ke kantin fakultas buat cari 18 mahasiswa tambahan. Capek sih, jujur, apalagi hujan deras banget sore itu. " +
      "Untungnya dosen pembimbing mau kasih perpanjangan dua hari, jadi kami masih sempat olah datanya pakai SPSS sebelum presentasi hari Jumat.";
    aiInput.dispatchEvent(new Event("input", { bubbles: true }));
    updateAiInputMeta();
  });

  aiToParaBtn.addEventListener("click", () => {
    if (!aiInput.value.trim()) return;
    $("#paraModeSelect").value = "standard";
    openWritingStudio("paraphrase", aiInput.value);
    showToast("Teks dikirim ke Parafrase — coba gaya Standar atau Santai agar lebih natural!", "success");
  });

  aiRunBtn.addEventListener("click", async () => {
    const text = aiInput.value.trim();
    if (!text) {
      showToast("Tempel teks yang ingin dicek terlebih dahulu.", "error");
      return;
    }
    aiRunBtn.disabled = true;
    aiRunBtn.textContent = "⏳ Menganalisis pola gaya bahasa...";
    try {
      const res = await fetch("/api/writing/ai-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          language: "auto",
          ...getGeminiPayload(),
        }),
      });
      if (!res.ok) throw new Error(await parseErrorResponse(res));
      const data = await res.json();

      const aiPct = Number(data.ai_probability ?? 0);
      const humPct = Number(data.human_probability ?? 100 - aiPct);
      const lvl = data.verdict_level || "human";

      const verdictCard = $("#aiVerdictCard");
      verdictCard.className = `ai-verdict-card level-${lvl}`;
      const icon = lvl === "ai" ? "🔴" : lvl === "mixed" ? "🟡" : "🟢";
      const modeTag = data.engine === "gemini-hybrid" ? ` • ✨ Hybrid (${data.model || "Gemini"})` : " • Stylometry";
      const langTag = data.language_label ? ` • 🌐 ${data.language_label}` : "";
      $("#aiVerdictLabel").textContent = `${icon} ${data.verdict}`;
      $("#aiConfidenceMeta").textContent =
        `${data.stats?.word_count || 0} kata • ${data.stats?.sentence_count || 0} kalimat • Keyakinan: ${(data.confidence || "sedang").toUpperCase()}${langTag}${modeTag}`;
      $("#aiPercentBig").textContent = `${aiPct}%`;
      $("#aiMeterAiFill").style.width = `${aiPct}%`;
      $("#aiMeterHumanFill").style.width = `${humPct}%`;
      $("#aiLegendAi").textContent = `🤖 Indikasi AI: ${aiPct}%`;
      $("#aiLegendHuman").textContent = `🧑 Tulisan Manusia: ${humPct}%`;

      const noteBox = $("#aiGeminiNoteBox");
      if (noteBox) {
        if (data.gemini_note) {
          noteBox.innerHTML = `<strong>✨ Analisis Editor Gemini (${escapeHtml(data.model || "Gemini")}):</strong> ${escapeHtml(data.gemini_note)}`;
          noteBox.classList.remove("hidden");
        } else {
          noteBox.classList.add("hidden");
        }
      }

      // Render 5 indicators
      const indGrid = $("#aiIndicatorsGrid");
      indGrid.innerHTML = (data.indicators || [])
        .map((ind) => {
          const score = Number(ind.score ?? 0);
          const isHumanMetric = Boolean(ind.is_positive_human);
          const barClass = isHumanMetric
            ? score >= 45
              ? "low"
              : score >= 20
              ? "med"
              : "high"
            : score >= 62
            ? "high"
            : score >= 38
            ? "med"
            : "low";
          return `
            <div class="ai-ind-item">
              <div class="ai-ind-head">
                <span>${escapeHtml(ind.label)}</span>
                <span>${score}%</span>
              </div>
              <div class="ai-ind-track">
                <div class="ai-ind-fill ${barClass}" style="width: ${score}%;"></div>
              </div>
              <div class="muted tiny">${escapeHtml(ind.detail)}</div>
            </div>
          `;
        })
        .join("");

      // Render matched AI phrases
      const phraseWrap = $("#aiMatchedPhrasesWrap");
      const phraseList = $("#aiMatchedPhrasesList");
      if (Array.isArray(data.matched_phrases) && data.matched_phrases.length) {
        phraseList.innerHTML = data.matched_phrases
          .map(
            (m) =>
              `<span class="keyword-chip ai-flag">"${escapeHtml(m.phrase)}"${m.count > 1 ? ` ×${m.count}` : ""}</span>`
          )
          .join("");
        phraseWrap.classList.remove("hidden");
      } else {
        phraseWrap.classList.add("hidden");
      }

      // Suggestions & disclaimer
      $("#aiSuggestionsList").innerHTML = (data.suggestions || [])
        .map((s) => `<li>${escapeHtml(s)}</li>`)
        .join("");
      $("#aiDisclaimer").textContent = `ℹ️ ${data.disclaimer || ""}`;

      // Per-sentence highlights
      const sentBox = $("#aiSentenceHighlights");
      const sents = Array.isArray(data.sentences) ? data.sentences : [];
      if (sents.length) {
        sentBox.innerHTML = sents
          .map((s) => {
            const tip =
              s.reasons && s.reasons.length
                ? `Skor AI: ${s.ai_score}% — ${s.reasons.join("; ")}`
                : `Skor AI: ${s.ai_score}%`;
            return `<span class="ai-sent-span ${escapeHtml(s.level)}" title="${escapeHtml(tip)}">${escapeHtml(s.text)}</span> `;
          })
          .join("");
        aiSentenceCard.classList.remove("hidden");
      } else {
        aiSentenceCard.classList.add("hidden");
      }

      aiEmptyState.classList.add("hidden");
      aiResultWrap.classList.remove("hidden");
      aiToParaBtn.classList.remove("hidden");
      showToast(`Analisis selesai: ${aiPct}% Indikasi AI • ${humPct}% Manusia.`, "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      aiRunBtn.disabled = false;
      aiRunBtn.textContent = "🕵️ Analisis & Cek AI Sekarang";
    }
  });

  updateSumInputMeta();
  updateParaInputMeta();
  updateAiInputMeta();
}

/* ==================== BOOTSTRAP (LAZY PER-TOOL INIT FOR FAST STARTUP) ==================== */
document.addEventListener("DOMContentLoaded", () => {
  // Cross-tool lazy proxy so any tool can call createSmartNote() before #notes is ever visited
  window.createSmartNote = function createSmartNoteProxy(...args) {
    window.ensureToolInitialized("notes");
    if (window.createSmartNote !== createSmartNoteProxy) {
      return window.createSmartNote(...args);
    }
  };

  window.registerToolInit("pdf-merge", initPdfMerge);
  window.registerToolInit("pdf-compress", initPdfCompress);
  window.registerToolInit("pdf-split", initPdfSplitAndImg2Pdf);
  window.registerToolInit("pdf-extract", initPdfExtract);
  window.registerToolInit("image-ocr", initImageOcr);
  window.registerToolInit("media-downloader", initMediaDownloader);
  window.registerToolInit("photo-downloader", initPhotoDownloader);
  window.registerToolInit("image-tools", initImageTools);
  window.registerToolInit("image-convert", initImageConverter);
  window.registerToolInit("qr-generator", initQrGenerator);
  window.registerToolInit("notes", initNotesTool);
  window.registerToolInit("lecture-recorder", initLectureRecorder);
  window.registerToolInit("citation", initCitationGenerator);
  window.registerToolInit("gpa", initGpaCalculator);
  window.registerToolInit("pomodoro", initPomodoroAndTasks);
  window.registerToolInit("text-tools", initTextTools);
  window.registerToolInit("writing-studio", initWritingStudio);

  initNavigation();
  initGeminiSettings();
  initMobileAccess();
  initBottomNav();
  checkServerHealth();

  // Only enhance visible shell + active panel upfront; other panels enhance on first open
  enhanceClearableInputs($("#panel-dashboard"));
  enhanceClearableInputs($("#geminiModalBackdrop"));
  initSessionDraftPersistence();
  syncAllClearButtons($("#panel-dashboard"));

  // Register PWA Service Worker after load for instant repeat launches on phone/tablet
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    });
  }
});
