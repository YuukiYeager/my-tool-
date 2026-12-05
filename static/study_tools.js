/* MyToolz — Extended Student Suite:
 * 1. Pin Favorite Tools on Dashboard
 * 2. All-in-One Backup & Sync (HP <-> PC)
 * 3. PDF Organize (Rotate / Reorder / Delete pages)
 * 4. Document Scanner to PDF (CamScanner-style filters + camera)
 * 5. Flashcards & Interactive Quiz Studio
 * 6. Weekly Class Schedule & .ICS Calendar Export
 * 7. Academic Translator (ID <-> EN <-> AR)
 * 8. Paper / Thesis / PPT Outline & Google Scholar Query Maker
 */
(function () {
  "use strict";

  const q = (sel, root = document) => root.querySelector(sel);
  const qa = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  /* ==================== 1. PIN FAVORITE TOOLS ==================== */
  function initFavoriteTools() {
    const FAV_KEY = "mytool_fav_tools_v1";
    const grid = q("#dashboardGrid");
    const favSection = q("#favToolsSection");
    const favGrid = q("#favToolsGrid");
    if (!grid || !favSection || !favGrid) return;

    function cardKey(card) {
      return `${card.dataset.jump || ""}|${card.dataset.subtab || ""}`;
    }

    function loadFavs() {
      try {
        const parsed = JSON.parse(localStorage.getItem(FAV_KEY) || "[]");
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }

    let favs = loadFavs();

    function saveFavs() {
      try {
        localStorage.setItem(FAV_KEY, JSON.stringify(favs));
      } catch {
        /* ignore */
      }
    }

    function toggleFav(key, title) {
      const idx = favs.indexOf(key);
      if (idx >= 0) {
        favs.splice(idx, 1);
        showToast(`"${title}" dilepas dari Favorit.`, "info");
      } else {
        favs.unshift(key);
        showToast(`"${title}" disematkan ke Alat Favorit!`, "success");
      }
      saveFavs();
      syncStars();
      renderFavSection();
    }

    const STAR_OUTLINE_SVG =
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>';
    const STAR_FILLED_SVG =
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>';

    function syncStars() {
      qa(".tool-card", grid).forEach((card) => {
        const key = cardKey(card);
        const isPinned = favs.includes(key);
        const btn = q(".fav-star-btn", card);
        if (btn) {
          btn.classList.toggle("pinned", isPinned);
          btn.innerHTML = isPinned ? STAR_FILLED_SVG : STAR_OUTLINE_SVG;
          btn.title = isPinned ? "Lepas dari Favorit" : "Sematkan ke Favorit";
          btn.setAttribute("aria-pressed", String(isPinned));
        }
      });
    }

    function renderFavSection() {
      const cardsMap = new Map();
      qa(".tool-card", grid).forEach((c) => cardsMap.set(cardKey(c), c));
      const validFavs = favs.filter((k) => cardsMap.has(k));

      if (!validFavs.length) {
        favSection.classList.add("hidden");
        favGrid.innerHTML = "";
        return;
      }

      favSection.classList.remove("hidden");
      favGrid.innerHTML = "";
      validFavs.forEach((key) => {
        const orig = cardsMap.get(key);
        const clone = orig.cloneNode(true);
        const star = q(".fav-star-btn", clone);
        if (star) {
          star.addEventListener("click", (e) => {
            e.stopPropagation();
            const title = q("h4", clone)?.textContent?.trim() || "Alat";
            toggleFav(key, title);
          });
        }
        clone.addEventListener("click", () => {
          switchTool(clone.dataset.jump, clone.dataset.subtab || null);
        });
        favGrid.appendChild(clone);
      });
    }

    qa(".tool-card", grid).forEach((card) => {
      if (q(".fav-star-btn", card)) return;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "fav-star-btn";
      btn.setAttribute("aria-label", "Sematkan ke Favorit");
      btn.innerHTML = STAR_OUTLINE_SVG;
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const title = q("h4", card)?.textContent?.trim() || "Alat";
        toggleFav(cardKey(card), title);
      });
      card.appendChild(btn);
    });

    syncStars();
    renderFavSection();
  }

  /* ==================== 2. ALL-IN-ONE BACKUP & SYNC ==================== */
  function initAllInOneSync() {
    const backdrop = q("#syncModalBackdrop");
    const summaryEl = q("#syncSummaryGrid");
    const includeKeyCheck = q("#syncIncludeKeyCheck");
    const resultBox = q("#syncResultBox");
    const importInput = q("#syncImportFileInput");
    if (!backdrop) return;

    const DATA_KEYS = [
      { key: "mytool_notes_v1", label: "🗒️ Catatan & Notes", isArray: true },
      { key: "mytool_flashcards_v1", label: "🃏 Deck Flashcard", isArray: true },
      { key: "mytool_schedule_v1", label: "📅 Jadwal Kuliah", isArray: true },
      { key: "mytool_citations", label: "📚 Daftar Pustaka", isArray: true },
      { key: "mytool_gpa_courses", label: "🎓 Mata Kuliah IPK", isArray: true },
      { key: "mytool_tasks", label: "✅ Tugas Pomodoro", isArray: true },
      { key: "mytool_lecture_notes", label: "🎙️ Catatan Rekaman", isArray: true },
      { key: "mytool_countdowns_v1", label: "⏳ Countdown Ujian", isArray: true },
      { key: "mytool_attendance_v1", label: "✅ Absensi Kuliah", isArray: true },
      { key: "mytool_budget_v1", label: "💸 Catatan Budget", isArray: false },
      { key: "mytool_fav_tools_v1", label: "⭐ Hub Favorit", isArray: true },
    ];

    function renderSummary() {
      summaryEl.innerHTML = DATA_KEYS.map((item) => {
        let count = 0;
        try {
          const parsed = JSON.parse(localStorage.getItem(item.key) || (item.isArray ? "[]" : "{}"));
          if (Array.isArray(parsed)) count = parsed.length;
          else if (parsed && Array.isArray(parsed.txs)) count = parsed.txs.length;
        } catch {
          count = 0;
        }
        return `<div class="sync-stat"><span>${item.label}</span><strong>${count}</strong></div>`;
      }).join("");
    }

    function openSync() {
      closeMobileSidebarUi();
      renderSummary();
      resultBox.classList.add("hidden");
      openModalWithHistory("sync", backdrop);
    }

    function closeSync() {
      closeModalWithHistory(backdrop);
    }

    q("#openSyncModalBtn")?.addEventListener("click", openSync);
    q("#dashSyncBtn")?.addEventListener("click", openSync);
    q("#syncModalCloseBtn")?.addEventListener("click", closeSync);
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeSync();
    });

    q("#syncExportAllBtn")?.addEventListener("click", () => {
      const payload = {
        app: "MyToolz",
        schema: 1,
        exported_at: new Date().toISOString(),
        data: {},
      };
      DATA_KEYS.forEach(({ key }) => {
        const raw = localStorage.getItem(key);
        if (raw !== null) {
          try {
            payload.data[key] = JSON.parse(raw);
          } catch {
            payload.data[key] = raw;
          }
        }
      });
      ["mytool_theme", "mytool_pomo_sessions", "mytool_gemini_tier", "mytool_use_gemini"].forEach((k) => {
        const v = localStorage.getItem(k);
        if (v !== null) payload.data[k] = v;
      });
      if (includeKeyCheck?.checked) {
        const keyVal = localStorage.getItem("mytool_gemini_key");
        if (keyVal) payload.data.mytool_gemini_key = keyVal;
      }
      const day = new Date().toISOString().slice(0, 10);
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
      triggerDownload(blob, `mytoolz-all-backup-${day}.json`);
      resultBox.textContent = "✅ File backup gabungan berhasil diunduh! Kirim file ini ke HP/PC lain lalu klik Impor Backup.";
      resultBox.classList.remove("hidden");
      showToast("Backup seluruh data MyToolz diunduh!", "success");
    });

    q("#syncImportAllBtn")?.addEventListener("click", () => importInput?.click());
    importInput?.addEventListener("change", async () => {
      const file = importInput.files?.[0];
      importInput.value = "";
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        const dataObj = parsed?.data && typeof parsed.data === "object" ? parsed.data : null;
        if (!dataObj) throw new Error("Format file backup MyToolz tidak dikenali.");

        const allowed = new Set([
          ...DATA_KEYS.map((d) => d.key),
          "mytool_theme",
          "mytool_pomo_sessions",
          "mytool_gemini_tier",
          "mytool_use_gemini",
          "mytool_gemini_key",
        ]);
        let restored = 0;
        Object.entries(dataObj).forEach(([k, v]) => {
          if (!allowed.has(k)) return;
          localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v));
          restored++;
        });
        if (!restored) throw new Error("Tidak ada data valid di dalam file backup.");
        localStorage.setItem("mytool_notes_seeded", "1");
        renderSummary();
        resultBox.textContent = `✅ ${restored} kategori data berhasil dipulihkan! Memuat ulang halaman agar semua tampilan sinkron...`;
        resultBox.classList.remove("hidden");
        showToast("Backup berhasil dipulihkan!", "success");
        setTimeout(() => window.location.reload(), 900);
      } catch (err) {
        showToast(err.message || "Gagal membaca file backup.", "error");
      }
    });
  }

  /* ==================== 3. PDF ORGANIZE (ROTATE / REORDER / DELETE) ==================== */
  function initPdfOrganize() {
    const dropzone = q("#orgPdfDropzone");
    const fileInput = q("#orgPdfFileInput");
    const labelEl = q("#orgPdfLabel");
    const toolbar = q("#orgToolbar");
    const summaryEl = q("#orgPageSummary");
    const grid = q("#orgPageGrid");
    const submitBtn = q("#orgSubmitBtn");
    if (!dropzone) return;

    let pdfFile = null;
    let initialPages = []; // [{page, rotate, thumbUrl}]
    let pages = [];

    function renderGrid() {
      const has = pages.length > 0;
      toolbar.classList.toggle("hidden", !pdfFile);
      grid.classList.toggle("hidden", !has);
      submitBtn.disabled = !has;
      summaryEl.textContent = `${pages.length} halaman dipertahankan (dari ${initialPages.length} halaman asli)`;

      grid.innerHTML = pages
        .map(
          (p, i) => `
          <div class="org-page-card" data-idx="${i}">
            <div class="org-thumb-box" data-act="zoom" title="Ketuk untuk perbesar">
              <img src="${p.thumbUrl}" alt="Halaman ${p.page}" style="transform: rotate(${p.rotate}deg);" />
            </div>
            <div class="org-page-meta">
              <strong>#${i + 1} (Asli ${p.page})</strong>
              <span>${p.rotate}°</span>
            </div>
            <div class="org-page-btns">
              <button type="button" class="mini-btn" data-act="rot-l" title="Putar kiri 90°">↺</button>
              <button type="button" class="mini-btn" data-act="rot-r" title="Putar kanan 90°">↻</button>
              <button type="button" class="mini-btn" data-act="left" ${i === 0 ? "disabled" : ""} title="Geser ke kiri">←</button>
              <button type="button" class="mini-btn" data-act="right" ${i === pages.length - 1 ? "disabled" : ""} title="Geser ke kanan">→</button>
              <button type="button" class="mini-btn danger" data-act="del" title="Hapus halaman">✕</button>
            </div>
          </div>`
        )
        .join("");
    }

    function clearAll() {
      pdfFile = null;
      initialPages = [];
      pages = [];
      labelEl.textContent = "Pratinjau tiap halaman akan muncul langsung di browser";
      renderGrid();
    }

    async function loadPdfFile(file) {
      if (!file || !(file.type === "application/pdf" || /\.pdf$/i.test(file.name))) {
        showToast("Pilih file PDF yang valid.", "error");
        return;
      }
      pdfFile = file;
      labelEl.textContent = `⏳ Merender halaman ${file.name}...`;
      try {
        const lib = await loadOcrPdfJs();
        const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
        const total = doc.numPages;
        const loaded = [];
        for (let p = 1; p <= total; p++) {
          const page = await doc.getPage(p);
          const base = page.getViewport({ scale: 1 });
          const vp = page.getViewport({ scale: 180 / Math.max(base.width, 1) });
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(vp.width);
          canvas.height = Math.round(vp.height);
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#FFFFFF";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: ctx, viewport: vp }).promise;
          loaded.push({ page: p, rotate: 0, thumbUrl: canvas.toDataURL("image/jpeg", 0.72) });
        }
        doc.destroy();
        initialPages = loaded.map((x) => ({ ...x }));
        pages = loaded.map((x) => ({ ...x }));
        labelEl.textContent = `📄 ${file.name} (${total} halaman • ${formatBytes(file.size)})`;
        renderGrid();
        showToast(`${total} halaman siap diatur!`, "success");
      } catch (err) {
        clearAll();
        showToast(err?.name === "PasswordException" ? "PDF terkunci password." : "Gagal memuat halaman PDF.", "error");
      }
    }

    bindDropzone(dropzone, fileInput, (files) => loadPdfFile(files[0]));

    grid.addEventListener("click", (e) => {
      const card = e.target.closest(".org-page-card");
      const actEl = e.target.closest("[data-act]");
      if (!card || !actEl) return;
      const idx = Number(card.dataset.idx);
      const act = actEl.dataset.act;
      if (act === "rot-r") pages[idx].rotate = (pages[idx].rotate + 90) % 360;
      else if (act === "rot-l") pages[idx].rotate = (pages[idx].rotate + 270) % 360;
      else if (act === "left" && idx > 0) [pages[idx - 1], pages[idx]] = [pages[idx], pages[idx - 1]];
      else if (act === "right" && idx < pages.length - 1) [pages[idx + 1], pages[idx]] = [pages[idx], pages[idx + 1]];
      else if (act === "del") pages.splice(idx, 1);
      else if (act === "zoom" && pdfFile) {
        window.FilePreview?.open(pdfFile);
        return;
      }
      renderGrid();
    });

    q("#orgRotateAllBtn")?.addEventListener("click", () => {
      pages.forEach((p) => (p.rotate = (p.rotate + 90) % 360));
      renderGrid();
    });
    q("#orgResetBtn")?.addEventListener("click", () => {
      pages = initialPages.map((x) => ({ ...x }));
      renderGrid();
      showToast("Urutan & rotasi dikembalikan ke awal.", "info");
    });
    q("#orgClearBtn")?.addEventListener("click", clearAll);

    submitBtn.addEventListener("click", async () => {
      if (!pdfFile || !pages.length) return;
      const fd = new FormData();
      fd.append("file", pdfFile);
      fd.append("plan_json", JSON.stringify(pages.map((p) => ({ page: p.page, rotate: p.rotate }))));
      submitBtn.disabled = true;
      submitBtn.textContent = "⏳ Menyimpan PDF...";
      try {
        const res = await fetch("/api/pdf/organize", { method: "POST", body: fd });
        if (!res.ok) throw new Error(await parseErrorResponse(res));
        const fname = filenameFromDisposition(res.headers.get("Content-Disposition"), "pdf-edited.pdf");
        triggerDownload(await res.blob(), fname);
        showToast(`PDF baru (${pages.length} halaman) berhasil diunduh!`, "success");
      } catch (err) {
        showToast(err.message, "error");
      } finally {
        submitBtn.textContent = "💾 Simpan & Unduh PDF";
        submitBtn.disabled = !pages.length;
      }
    });
  }

  /* ==================== 4. DOCUMENT SCANNER TO PDF ==================== */
  function initDocScanner() {
    const camInput = q("#scanCameraInput");
    const fileInput = q("#scanFileInput");
    const grid = q("#scanPageGrid");
    const emptyHint = q("#scanEmptyHint");
    const clearBtn = q("#scanClearBtn");
    const buildBtn = q("#scanBuildPdfBtn");
    const sizeSelect = q("#scanPageSizeSelect");
    if (!grid) return;

    let filterMode = "magic";
    let scanPages = []; // [{file, rotate, thumbUrl}]

    async function renderFilteredCanvas(file, mode, rotateDeg, maxSide = 1600) {
      const bmp = await createImageBitmap(file);
      const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height, 1));
      const rw = Math.max(1, Math.round(bmp.width * scale));
      const rh = Math.max(1, Math.round(bmp.height * scale));
      const swapped = rotateDeg % 180 !== 0;

      const canvas = document.createElement("canvas");
      canvas.width = swapped ? rh : rw;
      canvas.height = swapped ? rw : rh;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.save();
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((rotateDeg * Math.PI) / 180);
      ctx.drawImage(bmp, -rw / 2, -rh / 2, rw, rh);
      ctx.restore();

      if (mode !== "original") {
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const d = imgData.data;
        if (mode === "gray") {
          for (let i = 0; i < d.length; i += 4) {
            const g = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
            d[i] = d[i + 1] = d[i + 2] = g;
          }
        } else if (mode === "bw") {
          // Adaptive-ish high-contrast black & white document scan
          let sum = 0;
          for (let i = 0; i < d.length; i += 4) sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
          const avg = sum / Math.max(1, d.length / 4);
          const thresh = Math.max(95, Math.min(185, avg * 0.92));
          for (let i = 0; i < d.length; i += 4) {
            const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
            const v = lum > thresh ? 255 : 22;
            d[i] = d[i + 1] = d[i + 2] = v;
          }
        } else if (mode === "magic") {
          // CamScanner-like bright clean paper + crisp dark ink while keeping color accents
          for (let i = 0; i < d.length; i += 4) {
            const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
            if (lum > 175) {
              d[i] = Math.min(255, Math.round(d[i] * 1.18 + 20));
              d[i + 1] = Math.min(255, Math.round(d[i + 1] * 1.18 + 20));
              d[i + 2] = Math.min(255, Math.round(d[i + 2] * 1.18 + 20));
            } else {
              d[i] = Math.max(0, Math.min(255, Math.round((d[i] - 128) * 1.28 + 122)));
              d[i + 1] = Math.max(0, Math.min(255, Math.round((d[i + 1] - 128) * 1.28 + 122)));
              d[i + 2] = Math.max(0, Math.min(255, Math.round((d[i + 2] - 128) * 1.28 + 122)));
            }
          }
        }
        ctx.putImageData(imgData, 0, 0);
      }
      return canvas;
    }

    async function refreshThumb(item) {
      const c = await renderFilteredCanvas(item.file, filterMode, item.rotate, 360);
      item.thumbUrl = c.toDataURL("image/jpeg", 0.78);
    }

    function renderGrid() {
      const has = scanPages.length > 0;
      emptyHint.classList.toggle("hidden", has);
      grid.classList.toggle("hidden", !has);
      clearBtn.classList.toggle("hidden", !has);
      buildBtn.disabled = !has;
      buildBtn.textContent = has ? `📄 Buat & Unduh PDF (${scanPages.length} Lembar)` : "📄 Buat & Unduh PDF";

      grid.innerHTML = scanPages
        .map(
          (p, i) => `
          <div class="org-page-card" data-idx="${i}">
            <div class="org-thumb-box" data-act="zoom">
              <img src="${p.thumbUrl}" alt="Scan halaman ${i + 1}" />
            </div>
            <div class="org-page-meta">
              <strong>Lembar ${i + 1}</strong>
              <span>${p.rotate}°</span>
            </div>
            <div class="org-page-btns">
              <button type="button" class="mini-btn" data-act="rot" title="Putar 90°">↻</button>
              <button type="button" class="mini-btn" data-act="left" ${i === 0 ? "disabled" : ""}>←</button>
              <button type="button" class="mini-btn" data-act="right" ${i === scanPages.length - 1 ? "disabled" : ""}>→</button>
              <button type="button" class="mini-btn danger" data-act="del">✕</button>
            </div>
          </div>`
        )
        .join("");
    }

    async function addScanFiles(files) {
      const imgs = Array.from(files || []).filter((f) => f.type.startsWith("image/"));
      if (!imgs.length) return showToast("Pilih file foto/gambar yang valid.", "error");
      for (const f of imgs) {
        const item = { file: f, rotate: 0, thumbUrl: "" };
        await refreshThumb(item);
        scanPages.push(item);
      }
      renderGrid();
      showToast(`${imgs.length} lembar ditambahkan ke Scan PDF!`, "success");
    }

    q("#scanCamBtn")?.addEventListener("click", () => camInput?.click());
    q("#scanGalleryBtn")?.addEventListener("click", () => fileInput?.click());
    camInput?.addEventListener("change", () => {
      if (camInput.files?.length) addScanFiles(camInput.files);
      camInput.value = "";
    });
    fileInput?.addEventListener("change", () => {
      if (fileInput.files?.length) addScanFiles(fileInput.files);
      fileInput.value = "";
    });

    qa("#scanFilterChips .chip").forEach((chip) => {
      chip.addEventListener("click", async () => {
        filterMode = chip.dataset.scanFilter;
        qa("#scanFilterChips .chip").forEach((c) => c.classList.toggle("active", c === chip));
        for (const item of scanPages) await refreshThumb(item);
        renderGrid();
      });
    });

    grid.addEventListener("click", async (e) => {
      const card = e.target.closest(".org-page-card");
      const actEl = e.target.closest("[data-act]");
      if (!card || !actEl) return;
      const idx = Number(card.dataset.idx);
      const act = actEl.dataset.act;
      if (act === "rot") {
        scanPages[idx].rotate = (scanPages[idx].rotate + 90) % 360;
        await refreshThumb(scanPages[idx]);
      } else if (act === "left" && idx > 0) {
        [scanPages[idx - 1], scanPages[idx]] = [scanPages[idx], scanPages[idx - 1]];
      } else if (act === "right" && idx < scanPages.length - 1) {
        [scanPages[idx + 1], scanPages[idx]] = [scanPages[idx], scanPages[idx + 1]];
      } else if (act === "del") {
        scanPages.splice(idx, 1);
      } else if (act === "zoom") {
        window.FilePreview?.open(scanPages.map((p) => p.file), idx);
        return;
      }
      renderGrid();
    });

    clearBtn?.addEventListener("click", () => {
      scanPages = [];
      renderGrid();
    });

    buildBtn?.addEventListener("click", async () => {
      if (!scanPages.length) return;
      buildBtn.disabled = true;
      buildBtn.textContent = "⏳ Memproses & membuat PDF...";
      try {
        const fd = new FormData();
        for (let i = 0; i < scanPages.length; i++) {
          const item = scanPages[i];
          const canvas = await renderFilteredCanvas(item.file, filterMode, item.rotate, 1800);
          const blob = await new Promise((res) => canvas.toBlob(res, "image/jpeg", 0.9));
          fd.append("files", new File([blob], `scan-${i + 1}.jpg`, { type: "image/jpeg" }));
        }
        fd.append("page_size", sizeSelect?.value || "a4");
        const res = await fetch("/api/pdf/from-images", { method: "POST", body: fd });
        if (!res.ok) throw new Error(await parseErrorResponse(res));
        triggerDownload(await res.blob(), `scan-dokumen-${new Date().toISOString().slice(0, 10)}.pdf`);
        showToast(`Scan PDF (${scanPages.length} lembar) selesai diunduh!`, "success");
      } catch (err) {
        showToast(err.message, "error");
      } finally {
        renderGrid();
      }
    });
  }

  /* ==================== 5. FLASHCARDS & QUIZ STUDIO ==================== */
  function initFlashcardsTool() {
    const STORAGE_KEY = "mytool_flashcards_v1";
    const deckSelect = q("#fcDeckSelect");
    const noteSelect = q("#fcNoteSelect");
    const sourceArea = q("#fcSourceArea");
    const countSelect = q("#fcCountSelect");
    const genBtn = q("#fcGenerateBtn");
    const listEl = q("#fcDeckCardsList");
    const countBadge = q("#fcCardCountBadge");
    const flipCard = q("#fcFlipCard");
    const sideTag = q("#fcCardSideTag");
    const topicEl = q("#fcCardTopic");
    const textEl = q("#fcCardText");
    const progressEl = q("#fcStudyProgress");
    const masteredBadge = q("#fcMasteredBadge");
    const quizStage = q("#fcQuizStage");
    if (!deckSelect) return;

    function makeId() {
      return `deck_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    }

    function loadDecks() {
      try {
        const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
        if (Array.isArray(parsed) && parsed.length) return parsed;
      } catch {
        /* ignore */
      }
      return [
        {
          id: makeId(),
          name: "Deck Latihan Awal",
          cards: [
            {
              front: "Apa fungsi utama tab Pratinjau & Checklist di Notes MyToolz?",
              back: "Mencentang daftar to-do (- [ ]) secara langsung dan membaca catatan dengan format rapi.",
              topic: "MyToolz",
              choices: [
                "Mencentang daftar to-do (- [ ]) secara langsung dan membaca catatan dengan format rapi.",
                "Menghapus seluruh catatan di browser secara permanen",
                "Mengubah video YouTube menjadi file audio MP3",
                "Menghitung nilai IPS semester akhir",
              ],
              answer_index: 0,
              known: false,
            },
          ],
        },
      ];
    }

    let decks = loadDecks();
    let activeDeckId = decks[0].id;
    let studyIdx = 0;
    let flipped = false;
    let quizIdx = 0;
    let quizScore = 0;
    let quizAnswered = false;

    function persist() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(decks));
      } catch {
        /* ignore */
      }
    }

    function activeDeck() {
      return decks.find((d) => d.id === activeDeckId) || decks[0];
    }

    function populateNotesDropdown() {
      let saved = [];
      try {
        saved = JSON.parse(localStorage.getItem("mytool_notes_v1") || "[]");
      } catch {
        saved = [];
      }
      noteSelect.innerHTML =
        `<option value="">-- Pilih catatan tersimpan (${saved.length}) --</option>` +
        saved.map((n) => `<option value="${escapeHtml(n.id)}">${escapeHtml(n.title || "Tanpa Judul")}</option>`).join("");
    }

    function renderDecksDropdown() {
      deckSelect.innerHTML = decks
        .map((d) => `<option value="${escapeHtml(d.id)}"${d.id === activeDeckId ? " selected" : ""}>${escapeHtml(d.name)} (${d.cards.length})</option>`)
        .join("");
    }

    function renderDeckCardsList() {
      const d = activeDeck();
      countBadge.textContent = `${d.cards.length} kartu`;
      if (!d.cards.length) {
        listEl.innerHTML = `<div class="muted small">Belum ada kartu di deck ini.</div>`;
        return;
      }
      listEl.innerHTML = d.cards
        .map(
          (c, i) => `
          <div class="file-row">
            <div class="file-info">
              <div class="file-name">${i + 1}. ${escapeHtml(c.front)}</div>
              <div class="file-size">${escapeHtml(c.back)}</div>
            </div>
            <div class="file-actions">
              <button type="button" class="mini-btn danger" data-fc-del="${i}">✕</button>
            </div>
          </div>`
        )
        .join("");
    }

    function renderStudy() {
      const cards = activeDeck().cards;
      const empty = q("#fcStudyEmpty");
      const stage = q("#fcStudyStage");
      empty.classList.toggle("hidden", cards.length > 0);
      stage.classList.toggle("hidden", cards.length === 0);
      if (!cards.length) return;

      studyIdx = Math.max(0, Math.min(studyIdx, cards.length - 1));
      const c = cards[studyIdx];
      const knownCount = cards.filter((x) => x.known).length;
      progressEl.textContent = `Kartu ${studyIdx + 1} / ${cards.length}`;
      masteredBadge.textContent = `✓ Hafal: ${knownCount}/${cards.length}`;
      flipCard.classList.toggle("flipped", flipped);
      sideTag.textContent = flipped ? "JAWABAN • Ketuk untuk kembali ke pertanyaan" : "PERTANYAAN • Ketuk kartu untuk melihat jawaban";
      topicEl.textContent = c.topic || "Konsep";
      textEl.textContent = flipped ? c.back : c.front;
    }

    function buildChoicesFor(card, deckCards) {
      if (Array.isArray(card.choices) && card.choices.length >= 2 && Number.isInteger(card.answer_index)) {
        return { choices: card.choices, answerIndex: card.answer_index };
      }
      const others = deckCards.filter((x) => x !== card).map((x) => x.back);
      const distractors = [...others, "Pernyataan tidak sesuai konteks materi", "Konsep yang berbeda dari definisi", "Bukan bagian dari pembahasan utama"].slice(0, 3);
      const arr = [card.back, ...distractors];
      return { choices: arr, answerIndex: 0 };
    }

    function renderQuiz() {
      const cards = activeDeck().cards;
      if (!cards.length) {
        quizStage.innerHTML = `<div class="muted small" style="text-align:center; padding: 24px;">Tambahkan minimal 1 kartu dulu untuk memulai kuis.</div>`;
        return;
      }
      if (quizIdx >= cards.length) {
        const pct = Math.round((quizScore / cards.length) * 100);
        quizStage.innerHTML = `
          <div class="fc-box" style="text-align: center; padding: 26px;">
            <h3>🎉 Kuis Selesai!</h3>
            <div style="font-size: 2rem; font-weight: 800; margin: 10px 0; color: var(--primary);">${quizScore} / ${cards.length} (${pct}%)</div>
            <p class="muted small">${pct >= 80 ? "Mantap! Penguasaan materimu sudah sangat bagus." : "Bagus! Coba ulangi kartu yang masih salah supaya makin hafal."}</p>
            <button id="fcQuizRestartBtn" type="button" class="btn btn-primary" style="margin-top: 14px;">🔁 Ulangi Kuis</button>
          </div>`;
        q("#fcQuizRestartBtn")?.addEventListener("click", () => {
          quizIdx = 0;
          quizScore = 0;
          quizAnswered = false;
          renderQuiz();
        });
        return;
      }

      const card = cards[quizIdx];
      const { choices, answerIndex } = buildChoicesFor(card, cards);
      quizStage.innerHTML = `
        <div class="fc-box">
          <div class="section-head" style="margin-bottom: 10px;">
            <span class="small muted">Soal ${quizIdx + 1} dari ${cards.length}</span>
            <span class="badge badge-success">Skor: ${quizScore}</span>
          </div>
          <div style="font-weight: 700; font-size: 1rem; line-height: 1.5; white-space: pre-wrap;">${escapeHtml(card.front)}</div>
          <div class="fc-quiz-choices">
            ${choices
              .map(
                (ch, i) =>
                  `<button type="button" class="fc-choice-btn" data-choice="${i}"><strong>${String.fromCharCode(65 + i)}.</strong> ${escapeHtml(ch)}</button>`
              )
              .join("")}
          </div>
          <div id="fcQuizFeedback" class="hidden" style="margin-top: 12px;"></div>
        </div>`;

      qa(".fc-choice-btn", quizStage).forEach((btn) => {
        btn.addEventListener("click", () => {
          if (quizAnswered) return;
          quizAnswered = true;
          const picked = Number(btn.dataset.choice);
          const ok = picked === answerIndex;
          if (ok) quizScore++;
          qa(".fc-choice-btn", quizStage).forEach((b) => {
            b.disabled = true;
            const ci = Number(b.dataset.choice);
            if (ci === answerIndex) b.classList.add("correct");
            else if (ci === picked) b.classList.add("wrong");
          });
          const fb = q("#fcQuizFeedback", quizStage);
          fb.className = `result-banner${ok ? "" : " error"}`;
          fb.innerHTML = `${ok ? "✅ Benar!" : `❌ Kurang tepat. Jawaban benar: <strong>${escapeHtml(choices[answerIndex])}</strong>`}
            <div style="margin-top: 8px;"><button id="fcQuizNextBtn" type="button" class="btn btn-primary btn-sm">${quizIdx + 1 < cards.length ? "Soal Berikutnya ›" : "Lihat Skor Akhir"}</button></div>`;
          q("#fcQuizNextBtn")?.addEventListener("click", () => {
            quizIdx++;
            quizAnswered = false;
            renderQuiz();
          });
        });
      });
    }

    function setTab(tab) {
      qa("[data-fc-tab]").forEach((b) => b.classList.toggle("active", b.dataset.fcTab === tab));
      q("#fcTabCreate").classList.toggle("hidden", tab !== "create");
      q("#fcTabStudy").classList.toggle("hidden", tab !== "study");
      q("#fcTabQuiz").classList.toggle("hidden", tab !== "quiz");
      if (tab === "study") {
        flipped = false;
        renderStudy();
      } else if (tab === "quiz") {
        quizIdx = 0;
        quizScore = 0;
        quizAnswered = false;
        renderQuiz();
      } else {
        populateNotesDropdown();
      }
    }

    window.openFlashcardsWithText = (title, text) => {
      switchTool("flashcards");
      setTab("create");
      sourceArea.value = text || "";
      sourceArea.dispatchEvent(new Event("input", { bubbles: true }));
      if (title) {
        const d = { id: makeId(), name: title.slice(0, 48), cards: [] };
        decks.unshift(d);
        activeDeckId = d.id;
        persist();
        renderDecksDropdown();
        renderDeckCardsList();
      }
      showToast("Materi siap dibuatkan Flashcard! Klik 'Buat Flashcard & Kuis'.", "info");
    };

    qa("[data-fc-tab]").forEach((btn) => btn.addEventListener("click", () => setTab(btn.dataset.fcTab)));
    deckSelect.addEventListener("change", () => {
      activeDeckId = deckSelect.value;
      studyIdx = 0;
      flipped = false;
      renderDeckCardsList();
      renderStudy();
    });

    q("#fcNewDeckBtn")?.addEventListener("click", () => {
      const name = `Deck ${decks.length + 1} (${new Date().toLocaleDateString("id-ID", { day: "2-digit", month: "short" })})`;
      const d = { id: makeId(), name, cards: [] };
      decks.unshift(d);
      activeDeckId = d.id;
      persist();
      renderDecksDropdown();
      renderDeckCardsList();
      showToast(`"${name}" dibuat!`, "success");
    });

    q("#fcDelDeckBtn")?.addEventListener("click", () => {
      if (decks.length <= 1) {
        activeDeck().cards = [];
      } else {
        decks = decks.filter((d) => d.id !== activeDeckId);
        activeDeckId = decks[0].id;
      }
      persist();
      renderDecksDropdown();
      renderDeckCardsList();
      renderStudy();
      showToast("Deck diperbarui.", "info");
    });

    noteSelect?.addEventListener("change", () => {
      const id = noteSelect.value;
      if (!id) return;
      try {
        const saved = JSON.parse(localStorage.getItem("mytool_notes_v1") || "[]");
        const found = saved.find((n) => n.id === id);
        if (found) {
          sourceArea.value = `${found.title ? found.title + "\n" : ""}${found.body || ""}`;
          sourceArea.dispatchEvent(new Event("input", { bubbles: true }));
        }
      } catch {
        /* ignore */
      }
    });

    const fcFileInput = q("#fcFileInput");
    const fcFilePill = q("#fcFilePill");
    const fcClearFileBtn = q("#fcClearFileBtn");
    let fcSelectedFile = null;

    function clearSelectedFcFile() {
      fcSelectedFile = null;
      if (fcFileInput) fcFileInput.value = "";
      if (fcFilePill) fcFilePill.textContent = "Belum ada file dipilih";
      fcClearFileBtn?.classList.add("hidden");
    }

    q("#fcUploadFileBtn")?.addEventListener("click", () => fcFileInput?.click());
    fcClearFileBtn?.addEventListener("click", clearSelectedFcFile);
    fcFileInput?.addEventListener("change", () => {
      const f = fcFileInput.files?.[0];
      if (!f) return;
      fcSelectedFile = f;
      if (fcFilePill) fcFilePill.textContent = `📄 ${f.name} (${formatBytes(f.size)})`;
      fcClearFileBtn?.classList.remove("hidden");
      showToast(`File "${f.name}" siap dijadikan Flashcard AI!`, "success");
    });

    genBtn?.addEventListener("click", async () => {
      const text = sourceArea.value.trim();
      if (!fcSelectedFile && text.length < 20) {
        return showToast("Upload file PDF/TXT/Foto ATAU masukkan materi minimal 20 karakter.", "error");
      }
      genBtn.disabled = true;
      genBtn.textContent = fcSelectedFile ? "⏳ Membaca file & membuat kartu..." : "⏳ Membuat kartu...";
      try {
        const countVal = Number(countSelect?.value ?? 0);
        const gCfg = getGeminiPayload();
        let res;
        if (fcSelectedFile) {
          const fd = new FormData();
          fd.append("file", fcSelectedFile);
          fd.append("count", String(countVal));
          fd.append("use_gemini", String(Boolean(gCfg.use_gemini)));
          if (gCfg.gemini_api_key) fd.append("gemini_api_key", gCfg.gemini_api_key);
          fd.append("gemini_tier", gCfg.gemini_tier || "fast");
          res = await fetch("/api/study/flashcards-from-file", { method: "POST", body: fd });
        } else {
          res = await fetch("/api/study/flashcards", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              text,
              count: countVal,
              ...gCfg,
            }),
          });
        }
        if (!res.ok) throw new Error(await parseErrorResponse(res));
        const data = await res.json();
        const deck = activeDeck();
        const freshCards = (data.cards || []).map((c) => ({ ...c, known: false }));
        deck.cards = [...freshCards, ...deck.cards];
        persist();
        renderDecksDropdown();
        renderDeckCardsList();
        showToast(
          `${freshCards.length} flashcard berhasil dibuat${data.source_file ? ` dari ${data.source_file}` : ""} (${
            data.engine === "gemini" ? "Gemini AI" : "Built-in"
          })!`,
          "success"
        );
        clearSelectedFcFile();
        setTab("study");
      } catch (err) {
        showToast(err.message, "error");
      } finally {
        genBtn.disabled = false;
        genBtn.textContent = "✨ Buat Flashcard & Kuis";
      }
    });

    q("#fcAddManualBtn")?.addEventListener("click", () => {
      const front = q("#fcManualFront").value.trim();
      const back = q("#fcManualBack").value.trim();
      if (!front || !back) return showToast("Isi pertanyaan dan jawaban kartu.", "error");
      activeDeck().cards.unshift({ front, back, topic: "Manual", known: false });
      q("#fcManualFront").value = "";
      q("#fcManualBack").value = "";
      syncAllClearButtons(q("#panel-flashcards"));
      persist();
      renderDecksDropdown();
      renderDeckCardsList();
      showToast("Kartu ditambahkan!", "success");
    });

    listEl?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-fc-del]");
      if (!btn) return;
      activeDeck().cards.splice(Number(btn.dataset.fcDel), 1);
      persist();
      renderDecksDropdown();
      renderDeckCardsList();
    });

    flipCard?.addEventListener("click", () => {
      flipped = !flipped;
      renderStudy();
    });
    q("#fcPrevBtn")?.addEventListener("click", () => {
      studyIdx = Math.max(0, studyIdx - 1);
      flipped = false;
      renderStudy();
    });
    q("#fcNextBtn")?.addEventListener("click", () => {
      const len = activeDeck().cards.length;
      if (len) studyIdx = (studyIdx + 1) % len;
      flipped = false;
      renderStudy();
    });
    q("#fcKnowBtn")?.addEventListener("click", () => {
      const cards = activeDeck().cards;
      if (!cards.length) return;
      cards[studyIdx].known = true;
      persist();
      studyIdx = (studyIdx + 1) % cards.length;
      flipped = false;
      renderStudy();
    });
    q("#fcAgainBtn")?.addEventListener("click", () => {
      const cards = activeDeck().cards;
      if (!cards.length) return;
      cards[studyIdx].known = false;
      persist();
      studyIdx = (studyIdx + 1) % cards.length;
      flipped = false;
      renderStudy();
    });
    q("#fcShuffleBtn")?.addEventListener("click", () => {
      const cards = activeDeck().cards;
      for (let i = cards.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [cards[i], cards[j]] = [cards[j], cards[i]];
      }
      studyIdx = 0;
      flipped = false;
      persist();
      renderStudy();
      showToast("Urutan kartu diacak!", "info");
    });

    populateNotesDropdown();
    renderDecksDropdown();
    renderDeckCardsList();
    renderStudy();
  }

  /* ==================== 6. WEEKLY CLASS SCHEDULE & .ICS EXPORT ==================== */
  function initClassSchedule() {
    const STORAGE_KEY = "mytool_schedule_v1";
    const DAYS = { 1: "Senin", 2: "Selasa", 3: "Rabu", 4: "Kamis", 5: "Jumat", 6: "Sabtu" };
    const ICS_DAYS = { 1: "MO", 2: "TU", 3: "WE", 4: "TH", 5: "FR", 6: "SA" };

    const form = q("#schedForm");
    const listEl = q("#schedList");
    const bannerEl = q("#schedNowBanner");
    if (!form || !listEl) return;

    let filterDay = "all";
    let items = [];
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      if (Array.isArray(parsed)) items = parsed;
    } catch {
      items = [];
    }

    function persist() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
      } catch {
        /* ignore */
      }
    }

    function toMinutes(hhmm) {
      const [h, m] = String(hhmm || "00:00").split(":").map(Number);
      return (h || 0) * 60 + (m || 0);
    }

    function renderBanner() {
      const now = new Date();
      const todayJs = now.getDay(); // 0 Sun .. 6 Sat
      const nowMin = now.getHours() * 60 + now.getMinutes();
      const todayClasses = items.filter((x) => Number(x.day) === todayJs).sort((a, b) => toMinutes(a.start) - toMinutes(b.start));

      if (!items.length) {
        bannerEl.innerHTML = `<strong>📅 Jadwal Kuliah Belum Diisi</strong><div class="muted small" style="margin-top:4px;">Tambahkan mata kuliah pertamamu di formulir bawah agar pengingat kelas hari ini otomatis aktif.</div>`;
        return;
      }

      if (!todayClasses.length) {
        bannerEl.innerHTML = `<strong>🎉 Bebas Kelas Hari Ini!</strong><div class="muted small" style="margin-top:4px;">Total ${items.length} jadwal kuliah mingguan tersimpan. Kamu bisa mengekspornya ke kalender HP lewat tombol <strong>Ekspor .ICS</strong>.</div>`;
        return;
      }

      const ongoing = todayClasses.find((c) => toMinutes(c.start) <= nowMin && nowMin <= toMinutes(c.end));
      const upcoming = todayClasses.find((c) => toMinutes(c.start) > nowMin);
      const focus = ongoing || upcoming;
      if (ongoing) {
        bannerEl.innerHTML = `<span class="badge badge-success" style="margin-bottom:6px;">🟢 Sedang Berlangsung</span><h3>${escapeHtml(ongoing.course)}</h3><div class="muted small">${escapeHtml(ongoing.start)} – ${escapeHtml(ongoing.end)}${ongoing.room ? ` • ${escapeHtml(ongoing.room)}` : ""}${ongoing.lecturer ? ` • ${escapeHtml(ongoing.lecturer)}` : ""}</div>`;
      } else if (upcoming) {
        bannerEl.innerHTML = `<span class="badge badge-muted" style="margin-bottom:6px;">⏰ Kelas Berikutnya Hari Ini (${DAYS[todayJs] || ""})</span><h3>${escapeHtml(upcoming.course)}</h3><div class="muted small">${escapeHtml(upcoming.start)} – ${escapeHtml(upcoming.end)}${upcoming.room ? ` • ${escapeHtml(upcoming.room)}` : ""}</div>`;
      } else {
        bannerEl.innerHTML = `<strong>✅ Semua kelas hari ini (${DAYS[todayJs]}) sudah selesai!</strong><div class="muted small" style="margin-top:4px;">${todayClasses.length} kelas telah dilewati hari ini.</div>`;
      }
    }

    function formatRoom(room) {
      const r = (room || "").trim();
      if (!r) return "";
      if (/^https?:\/\//i.test(r)) {
        return `<a href="${escapeHtml(r)}" target="_blank" rel="noopener" style="color: var(--primary);">🔗 Buka Link Kelas</a>`;
      }
      return `📍 ${escapeHtml(r)}`;
    }

    function renderList() {
      renderBanner();
      const filtered = items
        .filter((x) => filterDay === "all" || String(x.day) === filterDay)
        .sort((a, b) => Number(a.day) - Number(b.day) || toMinutes(a.start) - toMinutes(b.start));

      if (!filtered.length) {
        listEl.innerHTML = `<div class="muted small">Belum ada jadwal untuk hari ini.</div>`;
        return;
      }

      let lastDay = null;
      const parts = [];
      filtered.forEach((c) => {
        if (filterDay === "all" && c.day !== lastDay) {
          lastDay = c.day;
          parts.push(`<div class="sched-day-heading">${DAYS[c.day] || "Hari"}</div>`);
        }
        const accent = c.color && c.color !== "indigo" ? ` accent-${c.color}` : "";
        parts.push(`
          <div class="sched-item${accent}">
            <div class="sched-item-body">
              <div class="sched-time-pill">${escapeHtml(c.start)} – ${escapeHtml(c.end)}</div>
              <div style="font-weight: 700;">${escapeHtml(c.course)}</div>
              <div class="muted tiny">${[formatRoom(c.room), c.lecturer ? `👨‍🏫 ${escapeHtml(c.lecturer)}` : ""].filter(Boolean).join(" • ")}</div>
            </div>
            <button type="button" class="mini-btn danger" data-sched-del="${escapeHtml(c.id)}" aria-label="Hapus jadwal">✕</button>
          </div>`);
      });
      listEl.innerHTML = parts.join("");
    }

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const course = q("#schedCourseInput").value.trim();
      if (!course) return;
      items.push({
        id: `sc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        course,
        day: Number(q("#schedDaySelect").value),
        start: q("#schedStartInput").value || "08:00",
        end: q("#schedEndInput").value || "09:40",
        room: q("#schedRoomInput").value.trim(),
        lecturer: q("#schedLecturerInput").value.trim(),
        color: q("#schedColorSelect").value || "indigo",
      });
      persist();
      q("#schedCourseInput").value = "";
      q("#schedRoomInput").value = "";
      q("#schedLecturerInput").value = "";
      syncAllClearButtons(q("#panel-schedule"));
      renderList();
      showToast(`Jadwal "${course}" ditambahkan!`, "success");
    });

    listEl.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-sched-del]");
      if (!btn) return;
      items = items.filter((x) => x.id !== btn.dataset.schedDel);
      persist();
      renderList();
    });

    qa("#schedDayFilters .chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        filterDay = chip.dataset.schedDay;
        qa("#schedDayFilters .chip").forEach((c) => c.classList.toggle("active", c === chip));
        renderList();
      });
    });

    q("#schedClearAllBtn")?.addEventListener("click", () => {
      items = [];
      persist();
      renderList();
      showToast("Semua jadwal dihapus.", "info");
    });

    q("#schedExportIcsBtn")?.addEventListener("click", () => {
      if (!items.length) return showToast("Tambahkan minimal 1 jadwal dulu sebelum ekspor .ICS.", "error");
      const escIcs = (s) => String(s || "").replace(/[\\;,]/g, (m) => `\\${m}`).replace(/\n/g, "\\n");
      const pad2 = (n) => String(n).padStart(2, "0");
      const now = new Date();
      const stamp = `${now.getUTCFullYear()}${pad2(now.getUTCMonth() + 1)}${pad2(now.getUTCDate())}T${pad2(now.getUTCHours())}${pad2(now.getUTCMinutes())}00Z`;

      const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//MyToolz//Student Schedule//ID", "CALSCALE:GREGORIAN"];
      items.forEach((c) => {
        // Find next occurrence of weekday (1=Mon..6=Sat)
        const target = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const diff = (Number(c.day) - target.getDay() + 7) % 7;
        target.setDate(target.getDate() + diff);
        const ymd = `${target.getFullYear()}${pad2(target.getMonth() + 1)}${pad2(target.getDate())}`;
        const [sh, sm] = (c.start || "08:00").split(":");
        const [eh, em] = (c.end || "09:40").split(":");
        lines.push(
          "BEGIN:VEVENT",
          `UID:${c.id}@mytoolz`,
          `DTSTAMP:${stamp}`,
          `DTSTART:${ymd}T${pad2(sh)}${pad2(sm)}00`,
          `DTEND:${ymd}T${pad2(eh)}${pad2(em)}00`,
          `RRULE:FREQ=WEEKLY;BYDAY=${ICS_DAYS[c.day] || "MO"}`,
          `SUMMARY:${escIcs(c.course)}`,
          c.room ? `LOCATION:${escIcs(c.room)}` : "",
          c.lecturer ? `DESCRIPTION:${escIcs("Dosen: " + c.lecturer)}` : "",
          "END:VEVENT"
        );
      });
      lines.push("END:VCALENDAR");
      const icsBlob = new Blob([lines.filter(Boolean).join("\r\n")], { type: "text/calendar;charset=utf-8" });
      triggerDownload(icsBlob, "jadwal-kuliah-mytoolz.ics");
      showToast("File jadwal .ICS diunduh! Buka file untuk impor ke Google/Apple Calendar.", "success");
    });

    renderList();
  }

  /* ==================== 7. ACADEMIC TRANSLATOR ==================== */
  function initAcademicTranslator() {
    const inputEl = q("#trInputArea");
    const outputEl = q("#trOutputArea");
    const targetSel = q("#trTargetSelect");
    const styleSel = q("#trStyleSelect");
    const runBtn = q("#trRunBtn");
    const detectedBadge = q("#trDetectedBadge");
    const engineBadge = q("#trEngineBadge");
    const statsEl = q("#trInputStats");
    const noteBox = q("#trNoteBox");
    const copyBtn = q("#trCopyBtn");
    const dlBtn = q("#trDownloadBtn");
    const notesBtn = q("#trToNotesBtn");
    if (!inputEl || !runBtn) return;

    function updateInputStats() {
      const t = inputEl.value.trim();
      const words = t ? t.split(/\s+/).length : 0;
      statsEl.textContent = `${words.toLocaleString("id-ID")} kata`;
    }
    inputEl.addEventListener("input", updateInputStats);

    window.openAcademicTranslator = (text) => {
      switchTool("translator");
      inputEl.value = text || "";
      inputEl.dispatchEvent(new Event("input", { bubbles: true }));
      syncAllClearButtons(q("#panel-translator"));
      updateInputStats();
      showToast("Teks siap diterjemahkan!", "info");
    };

    q("#trSwapBtn")?.addEventListener("click", () => {
      const out = outputEl.value.trim();
      if (!out) return showToast("Belum ada hasil terjemahan untuk ditukar.", "info");
      inputEl.value = out;
      outputEl.value = "";
      targetSel.value = targetSel.value === "id" ? "en" : "id";
      inputEl.dispatchEvent(new Event("input", { bubbles: true }));
      updateInputStats();
    });

    runBtn.addEventListener("click", async () => {
      const text = inputEl.value.trim();
      if (!text) return showToast("Masukkan teks yang ingin diterjemahkan.", "error");
      runBtn.disabled = true;
      runBtn.textContent = "⏳ Menerjemahkan...";
      noteBox.classList.add("hidden");
      try {
        const res = await fetch("/api/study/translate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text,
            target_lang: targetSel.value,
            style: styleSel.value,
            ...getGeminiPayload(),
          }),
        });
        if (!res.ok) throw new Error(await parseErrorResponse(res));
        const data = await res.json();
        outputEl.value = data.translated_text || "";
        outputEl.setAttribute("dir", data.target_lang === "ar" ? "rtl" : "auto");
        detectedBadge.textContent = `🌐 ${data.source_label} → ${data.target_label}`;
        engineBadge.textContent = data.engine === "gemini" ? `✨ Gemini (${data.model})` : "Mode Offline Glosarium";
        engineBadge.className = data.engine === "gemini" ? "badge badge-success" : "badge badge-muted";
        if (data.note) {
          noteBox.textContent = `💡 ${data.note}`;
          noteBox.classList.remove("hidden");
        }
        [copyBtn, dlBtn, notesBtn].forEach((b) => (b.disabled = !outputEl.value.trim()));
        showToast("Terjemahan selesai!", "success");
      } catch (err) {
        showToast(err.message, "error");
      } finally {
        runBtn.disabled = false;
        runBtn.textContent = "🌐 Terjemahkan Sekarang";
      }
    });

    copyBtn?.addEventListener("click", () => {
      if (!outputEl.value.trim()) return;
      navigator.clipboard.writeText(outputEl.value);
      showToast("Terjemahan disalin!", "success");
    });

    dlBtn?.addEventListener("click", () => {
      if (!outputEl.value.trim()) return;
      triggerDownload(new Blob([outputEl.value], { type: "text/plain;charset=utf-8" }), `terjemahan-${targetSel.value}.txt`);
    });

    notesBtn?.addEventListener("click", () => {
      if (!outputEl.value.trim()) return;
      window.createSmartNote?.(`Terjemahan (${targetSel.value.toUpperCase()})`, outputEl.value, "Kuliah");
    });
  }

  /* ==================== 8. PAPER / THESIS / PPT OUTLINE MAKER ==================== */
  function initOutlineMaker() {
    const topicEl = q("#olTopicInput");
    const detailSel = q("#olDetailSelect");
    const runBtn = q("#olRunBtn");
    const resultWrap = q("#olResultWrap");
    const titleEl = q("#olResultTitle");
    const engineBadge = q("#olEngineBadge");
    const titlesBox = q("#olTitlesBox");
    const sectionsBox = q("#olSectionsBox");
    const scholarBox = q("#olScholarBox");
    if (!topicEl || !runBtn) return;

    let docType = "makalah";
    let lastMarkdown = "";
    let lastTopic = "";
    let lastSections = [];

    qa("#olTypeChips .chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        docType = chip.dataset.olType;
        qa("#olTypeChips .chip").forEach((c) => c.classList.toggle("active", c === chip));
      });
    });

    runBtn.addEventListener("click", async () => {
      const topic = topicEl.value.trim();
      if (topic.length < 4) return showToast("Masukkan topik atau judul minimal 4 karakter.", "error");
      runBtn.disabled = true;
      runBtn.textContent = "⏳ Menyusun kerangka...";
      try {
        const res = await fetch("/api/study/outline", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            topic,
            doc_type: docType,
            detail_level: detailSel?.value || "lengkap",
            ...getGeminiPayload(),
          }),
        });
        if (!res.ok) throw new Error(await parseErrorResponse(res));
        const data = await res.json();
        lastMarkdown = data.markdown || "";
        lastTopic = data.topic || topic;
        lastSections = Array.isArray(data.sections) ? data.sections : [];

        titleEl.textContent = `📐 ${data.doc_type_label}: ${lastTopic}`;
        engineBadge.textContent = data.engine === "gemini" ? `✨ Gemini (${data.model})` : "Template Akademik Built-in";
        engineBadge.className = data.engine === "gemini" ? "badge badge-success" : "badge badge-muted";

        titlesBox.innerHTML = data.title_suggestions?.length
          ? `<div class="field-label">💡 Rekomendasi Judul</div><ul style="padding-left: 18px; font-size: 0.88rem;">${data.title_suggestions
              .map((t) => `<li>${escapeHtml(t)}</li>`)
              .join("")}</ul>`
          : "";

        sectionsBox.innerHTML = (data.sections || [])
          .map(
            (s) => `
            <div class="ol-sec-card">
              <h4>${escapeHtml(s.heading)}</h4>
              <ul>${(s.points || []).map((p) => `<li>${escapeHtml(p)}</li>`).join("")}</ul>
            </div>`
          )
          .join("");

        scholarBox.innerHTML = data.scholar_queries?.length
          ? `<div class="field-label">🔎 Kata Kunci Jurnal (klik untuk cari di Google Scholar)</div>
             <div class="scholar-pills">${data.scholar_queries
               .map(
                 (qry) =>
                   `<a class="scholar-pill" href="https://scholar.google.com/scholar?q=${encodeURIComponent(qry)}" target="_blank" rel="noopener">🎓 ${escapeHtml(qry)} ↗</a>`
               )
               .join("")}</div>`
          : "";

        resultWrap.classList.remove("hidden");
        showToast("Kerangka & kata kunci jurnal siap!", "success");
      } catch (err) {
        showToast(err.message, "error");
      } finally {
        runBtn.disabled = false;
        runBtn.textContent = "📐 Buat Kerangka & Kata Kunci Jurnal";
      }
    });

    q("#olDownloadPptxBtn")?.addEventListener("click", async () => {
      if (!lastTopic || !lastSections.length) return showToast("Buat kerangka terlebih dahulu.", "info");
      const btn = q("#olDownloadPptxBtn");
      btn.disabled = true;
      btn.textContent = "⏳ Membuat .PPTX...";
      try {
        const theme = q("#olPptxTheme")?.value || "indigo";
        const res = await fetch("/api/study/outline-pptx", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            topic: lastTopic,
            subtitle: `Slide ${docType === "skripsi" ? "Proposal / Skripsi" : "Presentasi"} — MyToolz`,
            sections: lastSections,
            theme,
          }),
        });
        if (!res.ok) throw new Error(await parseErrorResponse(res));
        const blob = await res.blob();
        const fname = filenameFromDisposition(res.headers.get("Content-Disposition"), "presentasi-mytoolz.pptx");
        triggerDownload(blob, fname);
        showToast(`Slide PowerPoint berhasil diunduh (${fname})!`, "success");
      } catch (err) {
        showToast(err.message || "Gagal membuat file .PPTX.", "error");
      } finally {
        btn.disabled = false;
        btn.textContent = "📊 Unduh .PPTX";
      }
    });

    q("#olCopyMdBtn")?.addEventListener("click", () => {
      if (!lastMarkdown) return;
      navigator.clipboard.writeText(lastMarkdown);
      showToast("Kerangka Markdown disalin!", "success");
    });

    q("#olDownloadMdBtn")?.addEventListener("click", () => {
      if (!lastMarkdown) return;
      const slug = lastTopic.replace(/[^\w\s-]+/g, "").trim().replace(/\s+/g, "-").slice(0, 42) || "kerangka";
      triggerDownload(new Blob([lastMarkdown], { type: "text/markdown;charset=utf-8" }), `${slug}.md`);
    });

    q("#olToNotesBtn")?.addEventListener("click", () => {
      if (!lastMarkdown) return;
      window.createSmartNote?.(`Kerangka: ${lastTopic.slice(0, 60)}`, lastMarkdown, docType === "skripsi" ? "Skripsi" : "Tugas");
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    initFavoriteTools();
    initAllInOneSync();

    // Lazy cross-tool proxies so "Kirim ke Flashcard / Terjemahkan" works before tab is visited
    window.sendToFlashcards = function sendToFlashcardsProxy(...args) {
      window.ensureToolInitialized?.("flashcards");
      if (window.sendToFlashcards !== sendToFlashcardsProxy) return window.sendToFlashcards(...args);
    };
    window.sendToTranslator = function sendToTranslatorProxy(...args) {
      window.ensureToolInitialized?.("translator");
      if (window.sendToTranslator !== sendToTranslatorProxy) return window.sendToTranslator(...args);
    };

    const reg = window.registerToolInit || ((_id, fn) => fn());
    reg("pdf-organize", initPdfOrganize);
    reg("doc-scanner", initDocScanner);
    reg("flashcards", initFlashcardsTool);
    reg("schedule", initClassSchedule);
    reg("translator", initAcademicTranslator);
    reg("outline-maker", initOutlineMaker);
  });
})();
