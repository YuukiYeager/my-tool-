/* MyTool — Universal File Preview (PDF, gambar, audio, video, teks) + pemeriksaan validitas file */
(function () {
  "use strict";

  const PDFJS_SRC = "/static/vendor/pdfjs/pdf.min.js";
  const PDFJS_WORKER = "/static/vendor/pdfjs/pdf.worker.min.js";
  const TEXT_EXT = /\.(txt|md|csv|tsv|json|log|xml|html?|css|js|ts|py|srt|vtt|ini|yml|yaml|tex|bib|ris)$/i;
  const MAX_THUMB_PDF_BYTES = 80 * 1024 * 1024;
  const TEXT_PREVIEW_CHARS = 20000;

  const esc = (s) => (typeof escapeHtml === "function" ? escapeHtml(s) : String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`));
  const fmtBytes = (n) => (typeof formatBytes === "function" ? formatBytes(n) : `${n} B`);
  const byId = (id) => document.getElementById(id);

  /* ---------- helpers ---------- */
  function kindOf(file) {
    const type = (file.type || "").toLowerCase();
    const name = file.name || "";
    if (type === "application/pdf" || /\.pdf$/i.test(name)) return "pdf";
    if (type.startsWith("image/") || /\.(png|jpe?g|webp|gif|bmp|avif|ico|tiff?|svg|heic|heif)$/i.test(name)) return "image";
    if (type.startsWith("audio/") || /\.(mp3|wav|m4a|ogg|aac|flac|opus)$/i.test(name)) return "audio";
    if (type.startsWith("video/") || /\.(mp4|webm|mov|mkv)$/i.test(name)) return "video";
    if (type.startsWith("text/") || type === "application/json" || TEXT_EXT.test(name)) return "text";
    return "other";
  }

  const KIND_ICON = { pdf: "📄", image: "🖼️", audio: "🎵", video: "🎬", text: "📝", other: "📁" };
  const KIND_LABEL = { pdf: "PDF", image: "Gambar", audio: "Audio", video: "Video", text: "Teks", other: "File" };
  const LEVEL_ICON = { ok: "✅", warn: "⚠️", bad: "❌", load: "⏳" };

  function badgeHtml(res) {
    return `<span class="fp-badge ${res.level}">${LEVEL_ICON[res.level] || ""} ${esc(res.text)}</span>`;
  }

  function fmtDuration(sec) {
    if (!isFinite(sec)) return "";
    const s = Math.round(sec);
    const m = Math.floor(s / 60);
    const h = Math.floor(m / 60);
    const pad = (x) => String(x).padStart(2, "0");
    return h ? `${h}:${pad(m % 60)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
  }

  let pdfjsPromise = null;
  function loadPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (pdfjsPromise) return pdfjsPromise;
    pdfjsPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = PDFJS_SRC;
      s.onload = () => {
        if (!window.pdfjsLib) return reject(new Error("pdf.js tidak termuat"));
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
        resolve(window.pdfjsLib);
      };
      s.onerror = () => {
        pdfjsPromise = null;
        reject(new Error("pdf.js gagal dimuat"));
      };
      document.head.appendChild(s);
    });
    return pdfjsPromise;
  }

  /* ---------- file inspection (validity + metadata), cached per File ---------- */
  const inspectCache = new WeakMap();

  async function inspectPdf(file) {
    const head = new TextDecoder("latin1").decode(await file.slice(0, 1024).arrayBuffer());
    if (!head.includes("%PDF-")) return { level: "bad", text: "Bukan PDF yang valid (isi file tidak cocok)", kind: "pdf" };
    if (file.size > MAX_THUMB_PDF_BYTES) return { level: "ok", text: "PDF terdeteksi (file besar, pratinjau halaman dilewati)", kind: "pdf" };
    let lib;
    try {
      lib = await loadPdfJs();
    } catch {
      return { level: "ok", text: "PDF terdeteksi (pratinjau halaman tidak tersedia)", kind: "pdf" };
    }
    let doc;
    try {
      doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    } catch (err) {
      if (err && err.name === "PasswordException") {
        return { level: "warn", text: "PDF dikunci password — tidak bisa dibuka/diproses", kind: "pdf", locked: true };
      }
      return { level: "bad", text: "PDF rusak atau tidak bisa dibaca", kind: "pdf" };
    }
    let thumb = null;
    try {
      const page = await doc.getPage(1);
      const base = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: 140 / base.width });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(vp.width);
      canvas.height = Math.round(vp.height);
      await page.render({ canvasContext: canvas.getContext("2d"), viewport: vp }).promise;
      thumb = canvas.toDataURL("image/jpeg", 0.7);
    } catch {
      /* thumbnail is optional */
    }
    const pages = doc.numPages;
    doc.destroy();
    return { level: "ok", text: `PDF valid • ${pages} halaman`, kind: "pdf", pages, thumb };
  }

  async function inspectImage(file) {
    const url = URL.createObjectURL(file);
    try {
      const dims = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
        img.onerror = reject;
        img.src = url;
      });
      return { level: "ok", text: `Gambar valid • ${dims.w}×${dims.h} px`, kind: "image", ...dims };
    } catch {
      return {
        level: "warn",
        text: "Browser tidak bisa menampilkan gambar ini (format khusus / rusak)",
        kind: "image",
      };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function inspectMedia(file, kind) {
    const url = URL.createObjectURL(file);
    try {
      const el = document.createElement(kind === "video" ? "video" : "audio");
      el.preload = "metadata";
      const duration = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("timeout")), 8000);
        el.onloadedmetadata = () => {
          clearTimeout(timer);
          resolve(el.duration);
        };
        el.onerror = () => {
          clearTimeout(timer);
          reject(new Error("error"));
        };
        el.src = url;
      });
      const d = fmtDuration(duration);
      return { level: "ok", text: `${KIND_LABEL[kind]} valid${d ? ` • durasi ${d}` : ""}`, kind };
    } catch {
      return { level: "warn", text: `${KIND_LABEL[kind]} tidak bisa diputar browser (format khusus / rusak)`, kind };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function inspectFile(file) {
    if (inspectCache.has(file)) return inspectCache.get(file);
    const promise = (async () => {
      const kind = kindOf(file);
      if (file.size === 0) return { level: "bad", text: "File kosong (0 B)", kind };
      try {
        if (kind === "pdf") return await inspectPdf(file);
        if (kind === "image") return await inspectImage(file);
        if (kind === "audio" || kind === "video") return await inspectMedia(file, kind);
        if (kind === "text") return { level: "ok", text: "File teks terbaca", kind };
      } catch {
        /* fall through */
      }
      return { level: "warn", text: "Pratinjau tidak tersedia untuk tipe ini (tetap bisa diproses)", kind };
    })();
    inspectCache.set(file, promise);
    return promise;
  }

  /* ---------- preview modal ---------- */
  const state = {
    files: [],
    index: 0,
    objectUrl: null,
    pdf: null,
    page: 1,
    zoom: 1,
    renderTask: null,
    renderToken: 0,
    openToken: 0,
  };

  function ensureModal() {
    let backdrop = byId("filePreviewBackdrop");
    if (backdrop) return backdrop;
    backdrop = document.createElement("div");
    backdrop.id = "filePreviewBackdrop";
    backdrop.className = "modal-backdrop hidden";
    backdrop.setAttribute("role", "dialog");
    backdrop.setAttribute("aria-modal", "true");
    backdrop.setAttribute("aria-labelledby", "fpTitle");
    backdrop.innerHTML = `
      <div class="modal-card fp-card">
        <div class="fp-head">
          <button id="fpPrev" type="button" class="icon-btn" aria-label="File sebelumnya">‹</button>
          <div class="fp-title-wrap">
            <div id="fpTitle" class="fp-title"></div>
            <div id="fpCounter" class="muted tiny"></div>
          </div>
          <button id="fpNext" type="button" class="icon-btn" aria-label="File berikutnya">›</button>
          <button id="fpClose" type="button" class="icon-btn" aria-label="Tutup">✕</button>
        </div>
        <div id="fpInfo" class="fp-info"></div>
        <div id="fpBody" class="fp-body"></div>
        <div class="fp-foot">
          <a id="fpOpenTab" class="btn btn-secondary btn-sm" target="_blank" rel="noopener">↗ Buka di tab baru</a>
          <button id="fpDone" type="button" class="btn btn-primary btn-sm">Tutup</button>
        </div>
      </div>`;
    document.body.appendChild(backdrop);

    const close = () => api.close();
    byId("fpClose").addEventListener("click", close);
    byId("fpDone").addEventListener("click", close);
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) close();
    });
    byId("fpPrev").addEventListener("click", () => go(-1));
    byId("fpNext").addEventListener("click", () => go(1));
    document.addEventListener("keydown", (e) => {
      if (backdrop.classList.contains("hidden")) return;
      if (e.key === "Escape") close();
      else if (e.key === "ArrowRight") state.pdf ? pdfGo(1) : go(1);
      else if (e.key === "ArrowLeft") state.pdf ? pdfGo(-1) : go(-1);
    });
    return backdrop;
  }

  function releaseCurrent() {
    state.openToken++;
    state.renderToken++;
    try {
      state.renderTask?.cancel();
    } catch {
      /* ignore */
    }
    state.renderTask = null;
    if (state.pdf) {
      try {
        state.pdf.destroy();
      } catch {
        /* ignore */
      }
      state.pdf = null;
    }
    const body = byId("fpBody");
    if (body) {
      body.querySelectorAll("audio,video").forEach((m) => {
        m.pause();
        m.removeAttribute("src");
        m.load();
      });
      body.innerHTML = "";
    }
    if (state.objectUrl) {
      URL.revokeObjectURL(state.objectUrl);
      state.objectUrl = null;
    }
  }

  function go(delta) {
    const next = state.index + delta;
    if (next < 0 || next >= state.files.length) return;
    state.index = next;
    render();
  }

  function setBody(html) {
    byId("fpBody").innerHTML = html;
  }

  async function renderPdf(file, token) {
    const body = byId("fpBody");
    body.innerHTML = `<div class="fp-msg">⏳ Memuat PDF...</div>`;
    let lib;
    try {
      lib = await loadPdfJs();
    } catch {
      if (token !== state.openToken) return;
      body.innerHTML = `<div class="fp-msg">Pratinjau halaman PDF tidak bisa dimuat.<br/>Coba tombol <strong>Buka di tab baru</strong> di bawah.</div>`;
      return;
    }
    try {
      const pdf = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
      if (token !== state.openToken) {
        pdf.destroy();
        return;
      }
      state.pdf = pdf;
    } catch (err) {
      if (token !== state.openToken) return;
      const locked = err && err.name === "PasswordException";
      body.innerHTML = `<div class="fp-msg">${
        locked ? "🔒 PDF ini dikunci dengan password, jadi tidak bisa dipratinjau." : "❌ PDF rusak atau tidak bisa dibaca. Coba upload ulang file aslinya."
      }</div>`;
      return;
    }

    state.page = 1;
    state.zoom = 1;
    body.innerHTML = `
      <div class="fp-pdf-bar">
        <button type="button" class="mini-btn" id="fpPgPrev" aria-label="Halaman sebelumnya">‹</button>
        <span class="fp-pg"><input id="fpPgInput" type="number" min="1" max="${state.pdf.numPages}" value="1" inputmode="numeric" /> / ${state.pdf.numPages}</span>
        <button type="button" class="mini-btn" id="fpPgNext" aria-label="Halaman berikutnya">›</button>
        <span class="fp-spacer"></span>
        <button type="button" class="mini-btn" id="fpZoomOut" aria-label="Perkecil">−</button>
        <span id="fpZoomLbl" class="fp-zoom">100%</span>
        <button type="button" class="mini-btn" id="fpZoomIn" aria-label="Perbesar">+</button>
      </div>
      <div id="fpPdfWrap" class="fp-pdf-wrap"><canvas id="fpPdfCanvas" class="fp-pdf-canvas"></canvas></div>`;
    byId("fpPgPrev").onclick = () => pdfGo(-1);
    byId("fpPgNext").onclick = () => pdfGo(1);
    byId("fpZoomIn").onclick = () => pdfZoom(0.25);
    byId("fpZoomOut").onclick = () => pdfZoom(-0.25);
    byId("fpPgInput").onchange = (e) => showPdfPage(Number(e.target.value) || 1);
    await showPdfPage(1);
  }

  function pdfGo(delta) {
    if (state.pdf) showPdfPage(state.page + delta);
  }

  function pdfZoom(delta) {
    if (!state.pdf) return;
    state.zoom = Math.max(0.5, Math.min(3, Math.round((state.zoom + delta) * 100) / 100));
    byId("fpZoomLbl").textContent = `${Math.round(state.zoom * 100)}%`;
    showPdfPage(state.page);
  }

  async function showPdfPage(n) {
    const pdf = state.pdf;
    const canvas = byId("fpPdfCanvas");
    const wrap = byId("fpPdfWrap");
    if (!pdf || !canvas || !wrap) return;
    n = Math.max(1, Math.min(pdf.numPages, Math.round(n)));
    state.page = n;
    byId("fpPgInput").value = String(n);
    byId("fpPgPrev").disabled = n <= 1;
    byId("fpPgNext").disabled = n >= pdf.numPages;
    const token = ++state.renderToken;
    try {
      state.renderTask?.cancel();
    } catch {
      /* ignore */
    }
    try {
      const page = await pdf.getPage(n);
      if (token !== state.renderToken) return;
      const base = page.getViewport({ scale: 1 });
      const avail = Math.max(220, wrap.clientWidth - 16);
      const cssScale = (avail / base.width) * state.zoom;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const vp = page.getViewport({ scale: cssScale * dpr });
      canvas.width = Math.round(vp.width);
      canvas.height = Math.round(vp.height);
      canvas.style.width = `${Math.round(vp.width / dpr)}px`;
      canvas.style.height = `${Math.round(vp.height / dpr)}px`;
      state.renderTask = page.render({ canvasContext: canvas.getContext("2d"), viewport: vp });
      await state.renderTask.promise;
      wrap.scrollTop = 0;
    } catch (err) {
      if (err && err.name === "RenderingCancelledException") return;
    }
  }

  async function renderText(file, token) {
    const body = byId("fpBody");
    const text = await file.slice(0, TEXT_PREVIEW_CHARS).text();
    if (token !== state.openToken) return;
    const more = file.size > TEXT_PREVIEW_CHARS ? `<div class="muted tiny">Menampilkan awal file saja (${TEXT_PREVIEW_CHARS.toLocaleString("id-ID")} karakter pertama).</div>` : "";
    body.innerHTML = `${more}<pre class="fp-text">${esc(text)}</pre>`;
  }

  async function render() {
    const backdrop = ensureModal();
    releaseCurrent();
    const token = state.openToken;
    const file = state.files[state.index];
    if (!file) return;
    const kind = kindOf(file);

    byId("fpTitle").textContent = `${KIND_ICON[kind]} ${file.name}`;
    byId("fpTitle").title = file.name;
    byId("fpCounter").textContent = state.files.length > 1 ? `File ${state.index + 1} dari ${state.files.length}` : "";
    byId("fpPrev").classList.toggle("hidden", state.files.length < 2);
    byId("fpNext").classList.toggle("hidden", state.files.length < 2);
    byId("fpPrev").disabled = state.index === 0;
    byId("fpNext").disabled = state.index === state.files.length - 1;

    const info = byId("fpInfo");
    const setInfo = (res) => {
      info.innerHTML = `<span class="fp-chip">${KIND_LABEL[kind]}${file.type ? ` • ${esc(file.type)}` : ""}</span><span class="fp-chip">${fmtBytes(
        file.size
      )}</span>${badgeHtml(res)}`;
    };
    setInfo({ level: "load", text: "Memeriksa file..." });
    inspectFile(file).then((res) => {
      if (token === state.openToken) setInfo(res);
    });

    state.objectUrl = URL.createObjectURL(file);
    const openTab = byId("fpOpenTab");
    openTab.href = state.objectUrl;
    openTab.classList.toggle("hidden", kind === "other");

    if (kind === "pdf") {
      await renderPdf(file, token);
    } else if (kind === "image") {
      setBody(`<div class="fp-img-wrap"><img id="fpImg" class="fp-img" alt="${esc(file.name)}" src="${state.objectUrl}" /></div><div class="muted tiny" style="text-align:center">Ketuk gambar untuk memperbesar / mengecilkan.</div>`);
      const img = byId("fpImg");
      img.onclick = () => img.classList.toggle("actual");
      img.onerror = () => {
        if (token === state.openToken) setBody(`<div class="fp-msg">Browser tidak bisa menampilkan gambar ini (format khusus atau file rusak).</div>`);
      };
    } else if (kind === "audio") {
      setBody(`<div class="fp-media"><div class="fp-bigicon">🎵</div><audio controls preload="metadata" src="${state.objectUrl}"></audio></div>`);
    } else if (kind === "video") {
      setBody(`<div class="fp-media"><video controls playsinline preload="metadata" src="${state.objectUrl}" class="fp-video"></video></div>`);
    } else if (kind === "text") {
      await renderText(file, token);
    } else {
      setBody(`<div class="fp-msg"><div class="fp-bigicon">📁</div>Pratinjau belum tersedia untuk tipe file ini.<br/>Nama, tipe, dan ukuran file bisa kamu cek di atas.</div>`);
    }
    void backdrop;
  }

  const api = {
    kindOf,
    inspect: inspectFile,

    open(files, index = 0) {
      const list = (Array.isArray(files) ? files : [files]).filter(Boolean);
      if (!list.length) return;
      const backdrop = ensureModal();
      state.files = list;
      state.index = Math.max(0, Math.min(index, list.length - 1));
      if (typeof openModalWithHistory === "function") openModalWithHistory("file-preview", backdrop);
      else backdrop.classList.remove("hidden");
      render();
    },

    close() {
      const backdrop = byId("filePreviewBackdrop");
      if (!backdrop) return;
      if (typeof closeModalWithHistory === "function") closeModalWithHistory(backdrop);
      else backdrop.classList.add("hidden");
      releaseCurrent();
    },

    /* Called by the global popstate handler when Phone Back closes the modal */
    cleanup() {
      const backdrop = byId("filePreviewBackdrop");
      if (backdrop) backdrop.classList.add("hidden");
      releaseCurrent();
    },

    /* Inline preview tray shown under a dropzone: thumbnails, validity badge & 👁️ button */
    createTray(zoneEl) {
      if (zoneEl._previewTray) return zoneEl._previewTray;
      const tray = document.createElement("div");
      tray.className = "preview-tray hidden";
      zoneEl.insertAdjacentElement("afterend", tray);
      let urls = [];
      let current = [];

      const handle = {
        clear() {
          urls.forEach((u) => URL.revokeObjectURL(u));
          urls = [];
          current = [];
          tray.innerHTML = "";
          tray.classList.add("hidden");
        },
        show(files) {
          handle.clear();
          current = files.slice(0, 20);
          if (!current.length) return;
          tray.classList.remove("hidden");
          current.forEach((file, i) => {
            const kind = kindOf(file);
            const row = document.createElement("div");
            row.className = "preview-item";
            let thumbHtml = `<span class="preview-thumb-icon">${KIND_ICON[kind]}</span>`;
            if (kind === "image" && !/\.(heic|heif|tiff?)$/i.test(file.name)) {
              const u = URL.createObjectURL(file);
              urls.push(u);
              thumbHtml = `<img src="${u}" alt="" />`;
            }
            row.innerHTML = `
              <button type="button" class="preview-thumb" aria-label="Lihat ${esc(file.name)}">${thumbHtml}</button>
              <div class="preview-meta">
                <div class="file-name">${esc(file.name)}</div>
                <div class="file-size">${fmtBytes(file.size)}</div>
                <div class="preview-badge">${badgeHtml({ level: "load", text: "Memeriksa file..." })}</div>
              </div>
              <button type="button" class="mini-btn preview-view-btn">👁️ Lihat</button>`;
            const open = () => api.open(current, i);
            row.querySelector(".preview-thumb").addEventListener("click", open);
            row.querySelector(".preview-view-btn").addEventListener("click", open);
            tray.appendChild(row);
            inspectFile(file).then((res) => {
              if (!row.isConnected) return;
              row.querySelector(".preview-badge").innerHTML = badgeHtml(res);
              if (res.thumb && kind === "pdf") {
                row.querySelector(".preview-thumb").innerHTML = `<img src="${res.thumb}" alt="" />`;
              }
            });
          });
        },
      };
      zoneEl._previewTray = handle;
      return handle;
    },
  };

  window.FilePreview = api;
})();
