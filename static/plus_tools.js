/* MyToolz v6.0.0 — 8 New Features (Lazy Initialized per Tool)
 * 1. Direct PDF Annotator (Apple Pencil / Stabilo on PDF pages) (#panel-pdf-annotate)
 * 2. AI PDF Chat & Journal Reader (#panel-pdf-chat)
 * 3. Student ATS CV & Official Campus Letter PDF Generator (#panel-doc-templates)
 * 4. Instant Chart / Graph Maker (Bar / Line / Pie -> HD PNG) (#panel-chart-maker)
 * 5. LaTeX / Math Formula -> Transparent PNG (#panel-latex-maker)
 * 6. Attendance Tracker (75%-80% UAS Limit) (#panel-attendance)
 * 7. Student Budget & Group Split Bill (WhatsApp Copy) (#panel-budget-split)
 * 8. Text-to-Speech (Notes / Flashcards / PDF Chat) & Pomodoro Offline White Noise
 */
(function () {
  "use strict";

  const q = (sel, root = document) => root.querySelector(sel);
  const qa = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  /* ==================== SHARED TEXT-TO-SPEECH (TTS) ENGINE ==================== */
  let activeTtsBtn = null;

  function detectTtsLang(text) {
    if (/[\u0600-\u06FF]/.test(text)) return "ar-SA";
    const enHits = (text.match(/\b(the|and|with|from|this|that|study|research|method|results)\b/gi) || []).length;
    const idHits = (text.match(/\b(yang|dan|untuk|dengan|dari|pada|dalam|adalah|kuliah|materi)\b/gi) || []).length;
    return enHits > idHits + 1 ? "en-US" : "id-ID";
  }

  function stopTts() {
    if ("speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        /* ignore */
      }
    }
    if (activeTtsBtn) {
      activeTtsBtn.textContent = activeTtsBtn.dataset.origLabel || "🔊 Bacakan";
      activeTtsBtn.classList.remove("active");
      activeTtsBtn = null;
    }
  }

  function speakText(text, rate = 1, btnEl = null) {
    if (!("speechSynthesis" in window)) {
      showToast("Browser ini tidak mendukung Text-to-Speech.", "error");
      return;
    }
    const clean = String(text || "")
      .replace(/[#*_`>[\]]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!clean) {
      showToast("Tidak ada teks yang bisa dibacakan.", "info");
      return;
    }
    if (btnEl && activeTtsBtn === btnEl && window.speechSynthesis.speaking) {
      stopTts();
      return;
    }
    stopTts();

    const utter = new SpeechSynthesisUtterance(clean.slice(0, 6000));
    utter.lang = detectTtsLang(clean);
    utter.rate = Math.max(0.6, Math.min(2, Number(rate) || 1));

    if (btnEl) {
      if (!btnEl.dataset.origLabel) btnEl.dataset.origLabel = btnEl.textContent;
      btnEl.textContent = "⏹️ Stop";
      btnEl.classList.add("active");
      activeTtsBtn = btnEl;
    }

    const done = () => {
      if (btnEl && activeTtsBtn === btnEl) {
        btnEl.textContent = btnEl.dataset.origLabel || "🔊 Bacakan";
        btnEl.classList.remove("active");
        activeTtsBtn = null;
      }
    };
    utter.onend = done;
    utter.onerror = done;
    window.speechSynthesis.speak(utter);
  }

  window.MyToolTTS = { speak: speakText, stop: stopTts };

  /* ==================== SHARED LOCAL PDF.JS LOADER ==================== */
  let localPdfJsPromise = null;
  function loadLocalPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (localPdfJsPromise) return localPdfJsPromise;
    localPdfJsPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "/static/vendor/pdfjs/pdf.min.js";
      s.onload = () => {
        if (!window.pdfjsLib) return reject(new Error("pdf.js gagal dimuat"));
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = "/static/vendor/pdfjs/pdf.worker.min.js";
        resolve(window.pdfjsLib);
      };
      s.onerror = () => {
        localPdfJsPromise = null;
        reject(new Error("pdf.js gagal dimuat"));
      };
      document.head.appendChild(s);
    });
    return localPdfJsPromise;
  }

  /* ==================== 1. DIRECT PDF ANNOTATOR (APPLE PENCIL / STABILO) ==================== */
  function initPdfAnnotate() {
    const dropzone = q("#annPdfDropzone");
    const fileInput = q("#annPdfFileInput");
    const labelEl = q("#annPdfLabel");
    const stageEl = q("#annPdfStage");
    const prevBtn = q("#annPrevPageBtn");
    const nextBtn = q("#annNextPageBtn");
    const pageInd = q("#annPageIndicator");
    const zoomSel = q("#annZoomSelect");
    const sizeRange = q("#annSizeRange");
    const palmCheck = q("#annPalmRejectCheck");
    const undoBtn = q("#annUndoBtn");
    const redoBtn = q("#annRedoBtn");
    const clearPageBtn = q("#annClearPageBtn");
    const dirtyInfo = q("#annDirtyInfo");
    const exportBtn = q("#annExportPdfBtn");
    const bgCanvas = q("#annPdfBgCanvas");
    const inkCanvas = q("#annPdfInkCanvas");
    if (!dropzone || !bgCanvas || !inkCanvas) return;

    const bgCtx = bgCanvas.getContext("2d");
    const inkCtx = inkCanvas.getContext("2d");

    let pdfFile = null;
    let pdfDoc = null;
    let totalPages = 0;
    let currentPage = 1;
    let tool = "highlighter";
    let inkColor = "#facc15";
    let drawing = false;
    let lastPt = null;
    let pageOverlays = new Map(); // pageNum -> dataURL (transparent PNG)
    let undoStacks = new Map();
    let redoStacks = new Map();

    function updateDirtyUi() {
      const n = pageOverlays.size;
      dirtyInfo.textContent = n
        ? `${n} halaman memiliki coretan/stabilo (halaman: ${[...pageOverlays.keys()].sort((a, b) => a - b).join(", ")})`
        : "Belum ada coretan pada dokumen ini.";
      exportBtn.disabled = !(pdfFile && n > 0);
    }

    function pushUndoSnapshot() {
      const arr = undoStacks.get(currentPage) || [];
      arr.push(inkCanvas.toDataURL("image/png"));
      if (arr.length > 20) arr.shift();
      undoStacks.set(currentPage, arr);
      redoStacks.set(currentPage, []);
    }

    function drawDataUrlOnInk(dataUrl) {
      inkCtx.clearRect(0, 0, inkCanvas.width, inkCanvas.height);
      if (!dataUrl) return;
      const img = new Image();
      img.onload = () => {
        inkCtx.drawImage(img, 0, 0, inkCanvas.width, inkCanvas.height);
      };
      img.src = dataUrl;
    }

    function isInkBlank() {
      const px = inkCtx.getImageData(0, 0, inkCanvas.width, inkCanvas.height).data;
      for (let i = 3; i < px.length; i += 16) {
        if (px[i] > 4) return false;
      }
      return true;
    }

    function persistCurrentPageOverlay() {
      if (!pdfDoc) return;
      if (isInkBlank()) {
        pageOverlays.delete(currentPage);
      } else {
        pageOverlays.set(currentPage, inkCanvas.toDataURL("image/png"));
      }
      updateDirtyUi();
    }

    async function renderPage(num) {
      if (!pdfDoc) return;
      currentPage = Math.max(1, Math.min(totalPages, num));
      pageInd.textContent = `Hal ${currentPage} / ${totalPages}`;
      prevBtn.disabled = currentPage <= 1;
      nextBtn.disabled = currentPage >= totalPages;

      const page = await pdfDoc.getPage(currentPage);
      const scale = Number(zoomSel?.value || 1.35);
      const vp = page.getViewport({ scale });
      const w = Math.round(vp.width);
      const h = Math.round(vp.height);

      bgCanvas.width = w;
      bgCanvas.height = h;
      inkCanvas.width = w;
      inkCanvas.height = h;
      bgCanvas.style.width = `${w}px`;
      bgCanvas.style.height = `${h}px`;

      await page.render({ canvasContext: bgCtx, viewport: vp }).promise;
      drawDataUrlOnInk(pageOverlays.get(currentPage) || null);
    }

    function getInkPt(e) {
      const rect = inkCanvas.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / Math.max(rect.width, 1)) * inkCanvas.width,
        y: ((e.clientY - rect.top) / Math.max(rect.height, 1)) * inkCanvas.height,
      };
    }

    inkCanvas.addEventListener("pointerdown", (e) => {
      if (palmCheck?.checked && e.pointerType !== "pen") return;
      if (e.button !== 0 && e.pointerType === "mouse") return;
      e.preventDefault();
      inkCanvas.setPointerCapture?.(e.pointerId);
      pushUndoSnapshot();
      drawing = true;
      lastPt = getInkPt(e);
    });

    inkCanvas.addEventListener("pointermove", (e) => {
      if (!drawing || !lastPt) return;
      if (palmCheck?.checked && e.pointerType !== "pen") return;
      e.preventDefault();
      const pt = getInkPt(e);
      const baseSize = Number(sizeRange?.value || 12);
      const pressure = e.pointerType === "pen" && e.pressure > 0 ? Math.max(0.45, Math.min(1.9, e.pressure * 1.5)) : 1;

      inkCtx.save();
      inkCtx.lineCap = "round";
      inkCtx.lineJoin = "round";
      if (tool === "eraser") {
        inkCtx.globalCompositeOperation = "destination-out";
        inkCtx.strokeStyle = "rgba(0,0,0,1)";
        inkCtx.lineWidth = Math.max(12, baseSize * 1.4);
      } else if (tool === "highlighter") {
        inkCtx.globalCompositeOperation = "source-over";
        inkCtx.globalAlpha = 0.24;
        inkCtx.strokeStyle = inkColor;
        inkCtx.lineWidth = Math.max(14, baseSize * 1.6);
      } else {
        inkCtx.globalCompositeOperation = "source-over";
        inkCtx.globalAlpha = 0.95;
        inkCtx.strokeStyle = inkColor;
        inkCtx.lineWidth = Math.max(1.5, (baseSize / 4) * pressure);
      }
      inkCtx.beginPath();
      inkCtx.moveTo(lastPt.x, lastPt.y);
      inkCtx.lineTo(pt.x, pt.y);
      inkCtx.stroke();
      inkCtx.restore();
      lastPt = pt;
    });

    const endStroke = () => {
      if (!drawing) return;
      drawing = false;
      lastPt = null;
      persistCurrentPageOverlay();
    };
    inkCanvas.addEventListener("pointerup", endStroke);
    inkCanvas.addEventListener("pointercancel", endStroke);

    qa("#panel-pdf-annotate [data-ann-tool]").forEach((btn) => {
      btn.addEventListener("click", () => {
        tool = btn.dataset.annTool;
        qa("#panel-pdf-annotate [data-ann-tool]").forEach((b) => b.classList.toggle("active", b === btn));
        if (tool === "pen" && Number(sizeRange.value) > 12) sizeRange.value = "8";
        if (tool === "highlighter" && Number(sizeRange.value) < 12) sizeRange.value = "16";
      });
    });

    qa("#panel-pdf-annotate [data-ann-color]").forEach((btn) => {
      btn.addEventListener("click", () => {
        inkColor = btn.dataset.annColor;
        if (tool === "eraser") {
          tool = "pen";
          qa("#panel-pdf-annotate [data-ann-tool]").forEach((b) => b.classList.toggle("active", b.dataset.annTool === "pen"));
        }
        qa("#panel-pdf-annotate [data-ann-color]").forEach((b) => b.classList.toggle("active", b === btn));
      });
    });

    prevBtn?.addEventListener("click", () => {
      persistCurrentPageOverlay();
      if (currentPage > 1) renderPage(currentPage - 1);
    });
    nextBtn?.addEventListener("click", () => {
      persistCurrentPageOverlay();
      if (currentPage < totalPages) renderPage(currentPage + 1);
    });
    zoomSel?.addEventListener("change", () => {
      persistCurrentPageOverlay();
      renderPage(currentPage);
    });

    undoBtn?.addEventListener("click", () => {
      const u = undoStacks.get(currentPage);
      if (!u || !u.length) return;
      const r = redoStacks.get(currentPage) || [];
      r.push(inkCanvas.toDataURL("image/png"));
      redoStacks.set(currentPage, r);
      const prev = u.pop();
      drawDataUrlOnInk(prev);
      setTimeout(persistCurrentPageOverlay, 50);
    });

    redoBtn?.addEventListener("click", () => {
      const r = redoStacks.get(currentPage);
      if (!r || !r.length) return;
      const u = undoStacks.get(currentPage) || [];
      u.push(inkCanvas.toDataURL("image/png"));
      undoStacks.set(currentPage, u);
      const next = r.pop();
      drawDataUrlOnInk(next);
      setTimeout(persistCurrentPageOverlay, 50);
    });

    clearPageBtn?.addEventListener("click", () => {
      pushUndoSnapshot();
      inkCtx.clearRect(0, 0, inkCanvas.width, inkCanvas.height);
      pageOverlays.delete(currentPage);
      updateDirtyUi();
      showToast(`Coretan halaman ${currentPage} dibersihkan.`, "info");
    });

    bindDropzone(dropzone, fileInput, async (files) => {
      const picked = files.find((f) => /\.pdf$/i.test(f.name) || f.type === "application/pdf") || files[0];
      if (!picked) return;
      labelEl.textContent = `⏳ Membuka ${picked.name}...`;
      try {
        const lib = await loadLocalPdfJs();
        const bytes = new Uint8Array(await picked.arrayBuffer());
        pdfDoc = await lib.getDocument({ data: bytes }).promise;
        pdfFile = picked;
        totalPages = pdfDoc.numPages;
        pageOverlays.clear();
        undoStacks.clear();
        redoStacks.clear();
        labelEl.textContent = `${picked.name} (${totalPages} halaman • ${formatBytes(picked.size)})`;
        stageEl.classList.remove("hidden");
        await renderPage(1);
        updateDirtyUi();
        showToast(`PDF dimuat (${totalPages} halaman) — siap distabilo & dicoret!`, "success");
      } catch (err) {
        labelEl.textContent = "Gagal membuka PDF (pastikan PDF tidak terkunci password).";
        showToast(err.message || "Gagal memuat PDF.", "error");
      }
    });

    exportBtn?.addEventListener("click", async () => {
      persistCurrentPageOverlay();
      if (!pdfFile || !pageOverlays.size) return;
      exportBtn.disabled = true;
      exportBtn.textContent = "⏳ Menggabungkan coretan ke PDF...";
      try {
        const fd = new FormData();
        fd.append("file", pdfFile);
        const pageNums = [...pageOverlays.keys()].sort((a, b) => a - b);
        for (const pno of pageNums) {
          const dataUrl = pageOverlays.get(pno);
          const blob = await (await fetch(dataUrl)).blob();
          fd.append("overlays", blob, `page-${pno}.png`);
        }
        fd.append("overlay_pages_json", JSON.stringify(pageNums));

        const res = await fetch("/api/pdf/annotate-pages", { method: "POST", body: fd });
        if (!res.ok) throw new Error(await parseErrorResponse(res));
        const outBlob = await res.blob();
        const fname = filenameFromDisposition(
          res.headers.get("Content-Disposition"),
          `${pdfFile.name.replace(/\.pdf$/i, "")}-annotated.pdf`
        );
        triggerDownload(outBlob, fname);
        showToast(`PDF bercoretan (${pageNums.length} halaman) berhasil diunduh!`, "success");
      } catch (err) {
        showToast(err.message || "Gagal mengekspor PDF bercoretan.", "error");
      } finally {
        exportBtn.textContent = "💾 Simpan & Unduh PDF Bercoretan";
        updateDirtyUi();
      }
    });
  }

  /* ==================== 2. AI PDF CHAT & JOURNAL READER ==================== */
  function initPdfChat() {
    const dropzone = q("#chatPdfDropzone");
    const fileInput = q("#chatPdfFileInput");
    const labelEl = q("#chatPdfLabel");
    const metaBar = q("#chatPdfMetaBar");
    const docBadge = q("#chatPdfDocBadge");
    const pagesBadge = q("#chatPdfPagesBadge");
    const quickChips = q("#chatPdfQuickChips");
    const msgBox = q("#chatPdfMessages");
    const form = q("#chatPdfForm");
    const inputEl = q("#chatPdfInput");
    const sendBtn = q("#chatPdfSendBtn");
    const toNotesBtn = q("#chatPdfToNotesBtn");
    const toFlashBtn = q("#chatPdfToFlashBtn");
    const clearBtn = q("#chatPdfClearBtn");
    if (!dropzone || !form || !msgBox) return;

    let docName = "";
    let docText = "";
    let history = [];
    let lastAnswer = "";

    function appendMsg(role, text, meta = "") {
      if (msgBox.querySelector(".muted.small")) msgBox.innerHTML = "";
      const div = document.createElement("div");
      div.className = `pdf-chat-msg ${role}`;
      div.textContent = text;
      if (role === "assistant") {
        const foot = document.createElement("div");
        foot.className = "inline-btns";
        foot.style.marginTop = "8px";
        foot.style.justifyContent = "space-between";
        foot.style.flexWrap = "wrap";
        foot.innerHTML = `<span class="tiny muted">${escapeHtml(meta)}</span>`;
        const ttsBtn = document.createElement("button");
        ttsBtn.type = "button";
        ttsBtn.className = "mini-btn";
        ttsBtn.textContent = "🔊 Bacakan";
        ttsBtn.addEventListener("click", () => speakText(text, 1, ttsBtn));
        foot.appendChild(ttsBtn);
        div.appendChild(foot);
      }
      msgBox.appendChild(div);
      msgBox.scrollTop = msgBox.scrollHeight;
    }

    async function askQuestion(question) {
      const qStr = (question || "").trim();
      if (!qStr || !docText) return;
      appendMsg("user", qStr);
      inputEl.value = "";
      inputEl.disabled = true;
      sendBtn.disabled = true;
      sendBtn.textContent = "⏳...";

      try {
        const res = await fetch("/api/study/pdf-qa", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            document_text: docText,
            question: qStr,
            history: history.slice(-6),
            ...getGeminiPayload(),
          }),
        });
        if (!res.ok) throw new Error(await parseErrorResponse(res));
        const data = await res.json();
        const ans = data.answer || "Tidak ada jawaban.";
        lastAnswer = ans;
        history.push({ role: "user", content: qStr }, { role: "assistant", content: ans });
        const pagesTag = data.matched_pages?.length ? ` • Rujukan Hal. ${data.matched_pages.join(", ")}` : "";
        const engTag = data.engine === "gemini" ? `✨ Gemini (${data.model})` : "Mode Offline";
        appendMsg("assistant", ans, `${engTag}${pagesTag}`);
        toNotesBtn.disabled = false;
      } catch (err) {
        appendMsg("assistant", `❌ ${err.message || "Gagal menjawab pertanyaan."}`, "Error");
      } finally {
        inputEl.disabled = false;
        sendBtn.disabled = false;
        sendBtn.textContent = "Kirim ➤";
        inputEl.focus();
      }
    }

    bindDropzone(dropzone, fileInput, async (files) => {
      const picked = files.find((f) => /\.pdf$/i.test(f.name) || f.type === "application/pdf") || files[0];
      if (!picked) return;
      labelEl.textContent = `⏳ Membaca teks ${picked.name}...`;
      try {
        const fd = new FormData();
        fd.append("file", picked);
        fd.append("optimize_arabic", "true");
        const res = await fetch("/api/pdf/extract-text", { method: "POST", body: fd });
        if (!res.ok) throw new Error(await parseErrorResponse(res));
        const data = await res.json();
        const text = (data.full_text || data.text || "").trim();
        if (text.length < 20) {
          throw new Error("PDF ini tidak memiliki teks selectable (kemungkinan hasil scan). Gunakan tab OCR di sebelah untuk membaca PDF scan.");
        }
        docName = picked.name;
        docText = text;
        history = [];
        lastAnswer = "";
        labelEl.textContent = `${picked.name} (${formatBytes(picked.size)})`;
        docBadge.textContent = `📄 ${picked.name.slice(0, 36)}`;
        pagesBadge.textContent = `${data.page_count || 1} halaman • ${(data.word_count || text.split(/\s+/).length).toLocaleString("id-ID")} kata`;
        metaBar.classList.remove("hidden");
        quickChips.classList.remove("hidden");
        inputEl.disabled = false;
        sendBtn.disabled = false;
        toFlashBtn.disabled = false;
        toNotesBtn.disabled = true;
        msgBox.innerHTML = "";
        appendMsg(
          "assistant",
          `Dokumen "${picked.name}" (${data.page_count || 1} halaman) siap dibedah! Ketik pertanyaan spesifik di bawah atau klik salah satu tombol analisis cepat.`,
          "Siap"
        );
        showToast("Dokumen PDF siap dibedah!", "success");
      } catch (err) {
        labelEl.textContent = "Gagal membaca teks PDF.";
        showToast(err.message || "Gagal mengekstrak PDF.", "error");
      }
    });

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      askQuestion(inputEl.value);
    });

    quickChips?.addEventListener("click", (e) => {
      const chip = e.target.closest("[data-pdf-q]");
      if (!chip) return;
      askQuestion(chip.dataset.pdfQ);
    });

    toNotesBtn?.addEventListener("click", () => {
      if (!lastAnswer) return;
      window.createSmartNote?.(`Bedah PDF: ${docName.replace(/\.pdf$/i, "")}`, lastAnswer, "Kuliah");
    });

    toFlashBtn?.addEventListener("click", () => {
      if (!docText) return;
      window.sendToFlashcards?.(docText.slice(0, 20000), docName.replace(/\.pdf$/i, ""));
    });

    clearBtn?.addEventListener("click", () => {
      docName = "";
      docText = "";
      history = [];
      lastAnswer = "";
      metaBar.classList.add("hidden");
      quickChips.classList.add("hidden");
      inputEl.disabled = true;
      sendBtn.disabled = true;
      labelEl.textContent = "Teks akan diekstrak per halaman agar tanya jawab berjalan super cepat";
      msgBox.innerHTML = `<div class="muted small" style="text-align: center; padding: 24px 10px;">Unggah 1 file PDF di atas, lalu ketik pertanyaanmu atau pilih tombol analisis cepat.</div>`;
    });
  }

  /* ==================== 3. STUDENT ATS CV & OFFICIAL CAMPUS LETTER PDF ==================== */
  function initDocTemplates() {
    const tabBtns = qa("#panel-doc-templates [data-doc-tab]");
    const tabCv = q("#docTabCv");
    const tabLetter = q("#docTabLetter");
    if (!tabCv || !tabLetter) return;

    tabBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.docTab;
        tabBtns.forEach((b) => b.classList.toggle("active", b === btn));
        tabCv.classList.toggle("hidden", target !== "cv");
        tabLetter.classList.toggle("hidden", target !== "letter");
      });
    });

    // --- CV ATS ---
    const cvFields = {
      full_name: q("#cvFullName"),
      headline: q("#cvHeadline"),
      email: q("#cvEmail"),
      phone: q("#cvPhone"),
      location: q("#cvLocation"),
      linkedin: q("#cvLinkedin"),
      summary: q("#cvSummary"),
      education: q("#cvEducation"),
      experience: q("#cvExperience"),
      organizations: q("#cvOrganizations"),
      skills: q("#cvSkills"),
    };
    const cvPrev = q("#cvPreviewBox");
    const cvDlBtn = q("#cvDownloadPdfBtn");

    function getCvPayload() {
      const out = {};
      Object.entries(cvFields).forEach(([k, el]) => (out[k] = (el?.value || "").trim()));
      return out;
    }

    function renderCvPreview() {
      const d = getCvPayload();
      const contact = [d.email, d.phone, d.location, d.linkedin].filter(Boolean).join("  •  ");
      const fmtLines = (txt) =>
        (txt || "")
          .split(/\r?\n/)
          .filter((l) => l.trim())
          .map((l) => {
            const s = l.trim();
            if (/^[-*•]/.test(s)) return `<div style="padding-left:12px;">• ${escapeHtml(s.replace(/^[-*•]\s*/, ""))}</div>`;
            if (s.includes("|")) return `<div style="font-weight:700;margin-top:4px;">${escapeHtml(s)}</div>`;
            return `<div>${escapeHtml(s)}</div>`;
          })
          .join("");

      cvPrev.innerHTML = `
        <h2>${escapeHtml(d.full_name || "NAMA LENGKAP MAHASISWA")}</h2>
        ${d.headline ? `<div style="color:#475569;font-size:0.9rem;">${escapeHtml(d.headline)}</div>` : ""}
        ${contact ? `<div style="color:#64748b;font-size:0.78rem;margin:4px 0 8px;">${escapeHtml(contact)}</div>` : ""}
        ${d.summary ? `<h4>Ringkasan Profil</h4><div>${escapeHtml(d.summary)}</div>` : ""}
        ${d.education ? `<h4>Pendidikan</h4>${fmtLines(d.education)}` : ""}
        ${d.experience ? `<h4>Pengalaman &amp; Proyek</h4>${fmtLines(d.experience)}` : ""}
        ${d.organizations ? `<h4>Organisasi &amp; Prestasi</h4>${fmtLines(d.organizations)}` : ""}
        ${d.skills ? `<h4>Keahlian &amp; Tools</h4><div>${escapeHtml(d.skills)}</div>` : ""}
      `;
    }

    Object.values(cvFields).forEach((el) => el?.addEventListener("input", renderCvPreview));

    q("#cvSampleBtn")?.addEventListener("click", () => {
      cvFields.full_name.value = "Alya Kusuma Putri";
      cvFields.headline.value = "Mahasiswa S1 Sistem Informasi — Semester 6";
      cvFields.email.value = "alya.kusuma@kampus.ac.id";
      cvFields.phone.value = "0812-3456-7890";
      cvFields.location.value = "Yogyakarta, Indonesia";
      cvFields.linkedin.value = "linkedin.com/in/alyakusuma";
      cvFields.summary.value =
        "Mahasiswa aktif dengan minat mendalam pada analisis data, manajemen proyek digital, dan pengembangan aplikasi web. Terbiasa bekerja kolaboratif dalam tim riset serta organisasi kampus.";
      cvFields.education.value = "S1 Sistem Informasi | Universitas Contoh (2023 - Sekarang)\n- IPK Sementara: 3.87 / 4.00\n- Penerima Beasiswa Prestasi Akademik 2025";
      cvFields.experience.value =
        "Asisten Laboratorium Basis Data | 2025 - Sekarang\n- Membimbing 45 mahasiswa dalam perancangan ERD dan query SQL.\nProyek Web Portal Kemahasiswaan | 2025\n- Merancang dashboard pengajuan surat mahasiswa yang memangkas waktu proses hingga 50%.";
      cvFields.organizations.value = "Himpunan Mahasiswa Sistem Informasi | Kepala Divisi Keilmuan (2024 - 2025)\n- Mengelola seminar nasional teknologi diikuti 300+ peserta.";
      cvFields.skills.value = "Python, SQL, Excel Pivot, Figma, FastAPI, Git, Public Speaking, Bahasa Inggris";
      renderCvPreview();
      syncAllClearButtons(tabCv);
    });

    cvDlBtn?.addEventListener("click", async () => {
      const payload = getCvPayload();
      if (!payload.full_name) return showToast("Isi Nama Lengkap terlebih dahulu.", "error");
      cvDlBtn.disabled = true;
      cvDlBtn.textContent = "⏳ Membuat CV ATS PDF...";
      try {
        const slug = payload.full_name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 32) || "mahasiswa";
        const res = await fetch("/api/docs/render-pdf", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ doc_type: "cv", filename: `cv-ats-${slug}.pdf`, payload }),
        });
        if (!res.ok) throw new Error(await parseErrorResponse(res));
        const blob = await res.blob();
        const fname = filenameFromDisposition(res.headers.get("Content-Disposition"), `cv-ats-${slug}.pdf`);
        triggerDownload(blob, fname);
        showToast(`CV ATS berhasil diunduh (${fname})!`, "success");
      } catch (err) {
        showToast(err.message || "Gagal membuat CV PDF.", "error");
      } finally {
        cvDlBtn.disabled = false;
        cvDlBtn.textContent = "⬇️ Buat & Unduh CV ATS (.PDF)";
      }
    });

    // --- Official Campus Letters ---
    const ltrPreset = q("#ltrPresetSelect");
    const ltrFields = {
      city: q("#ltrCity"),
      date_str: q("#ltrDate"),
      letter_no: q("#ltrNo"),
      subject: q("#ltrSubject"),
      recipient: q("#ltrRecipient"),
      body: q("#ltrBody"),
      sender_name: q("#ltrSenderName"),
      sender_nim: q("#ltrSenderNim"),
      sender_program: q("#ltrSenderProg"),
    };
    const ltrPrev = q("#ltrPreviewBox");
    const ltrDlBtn = q("#ltrDownloadPdfBtn");
    const ltrCopyBtn = q("#ltrCopyBtn");

    const todayId = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric" }).format(new Date());
    if (ltrFields.date_str && !ltrFields.date_str.value) ltrFields.date_str.value = todayId;

    const PRESETS = {
      izin: {
        subject: "Permohonan Izin Tidak Mengikuti Perkuliahan",
        recipient: "Yth. Bapak/Ibu Dosen Pengampu Mata Kuliah ...\nDi Tempat",
        body:
          "Dengan hormat,\n\nSaya yang bertanda tangan di bawah ini memohon izin tidak dapat mengikuti perkuliahan pada hari/tanggal ... dikarenakan kondisi kesehatan yang kurang memungkinkan (sakit) / keperluan keluarga yang mendesak.\n\nSebagai bentuk tanggung jawab akademik, saya siap mempelajari materi perkuliahan hari ini secara mandiri serta mengerjakan tugas susulan apabila ada.\n\nDemikian surat izin ini saya sampaikan. Atas perhatian dan kebijaksanaan Bapak/Ibu, saya ucapkan terima kasih.",
      },
      magang: {
        subject: "Permohonan Izin Magang / Praktik Kerja Lapangan",
        recipient: "Yth. Pimpinan / HRD Perusahaan ...\nDi Tempat",
        body:
          "Dengan hormat,\n\nSehubungan dengan kurikulum akademik yang mewajibkan mahasiswa mengikuti program Kerja Praktik / Magang, saya bermaksud mengajukan permohonan untuk melaksanakan kegiatan magang di instansi yang Bapak/Ibu pimpin pada periode ... s.d. ...\n\nMelalui program ini, saya berharap dapat mengaplikasikan keilmuan perkuliahan sekaligus memberikan kontribusi nyata bagi tim di perusahaan Bapak/Ibu. Bersama surat ini turut saya lampirkan CV dan transkrip nilai sebagai bahan pertimbangan.\n\nDemikian permohonan ini saya sampaikan. Besar harapan saya untuk dapat diterima. Atas perhatian Bapak/Ibu, saya ucapkan terima kasih.",
      },
      ruangan: {
        subject: "Permohonan Peminjaman Ruangan & Fasilitas Kegiatan",
        recipient: "Yth. Kepala Bagian Sarana & Prasarana Fakultas\nDi Tempat",
        body:
          "Dengan hormat,\n\nSehubungan dengan akan dilaksanakannya kegiatan Seminar / Rapat Kerja UKM yang diselenggarakan oleh organisasi mahasiswa, kami bermaksud memohon izin peminjaman ruangan ... beserta proyektor dan sound system pada:\n\nHari/Tanggal : ...\nWaktu        : 08.00 - 15.00 WIB\nPeserta      : ± 60 mahasiswa\n\nKami berkomitmen menjaga kebersihan, keamanan, dan ketertiban ruangan selama kegiatan berlangsung. Atas izin dan dukungan Bapak/Ibu, kami ucapkan terima kasih.",
      },
      rekomendasi: {
        subject: "Permohonan Surat Rekomendasi Beasiswa",
        recipient: "Yth. Bapak/Ibu Dosen Pembimbing Akademik / Kaprodi\nDi Tempat",
        body:
          "Dengan hormat,\n\nSaya yang bertanda tangan di bawah ini bermaksud mengajukan permohonan Surat Rekomendasi dari Bapak/Ibu sebagai salah satu persyaratan pendaftaran Beasiswa ... Tahun 2026.\n\nSaat ini saya menempuh semester ... dengan IPK sementara ... serta aktif dalam kegiatan akademik maupun organisasi kemahasiswaan. Surat rekomendasi ini akan sangat membantu kelancaran proses seleksi saya.\n\nDemikian permohonan ini saya ajukan. Atas kesediaan dan waktu Bapak/Ibu, saya ucapkan terima kasih.",
      },
    };

    function applyPreset(key) {
      const p = PRESETS[key] || PRESETS.izin;
      ltrFields.subject.value = p.subject;
      ltrFields.recipient.value = p.recipient;
      ltrFields.body.value = p.body;
      renderLetterPreview();
    }

    function getLetterPayload() {
      const out = {};
      Object.entries(ltrFields).forEach(([k, el]) => (out[k] = (el?.value || "").trim()));
      return out;
    }

    function renderLetterPreview() {
      const d = getLetterPayload();
      const paras = (d.body || "")
        .split(/\n\s*\n/)
        .map((p) => `<p style="margin:8px 0;white-space:pre-line;">${escapeHtml(p.trim())}</p>`)
        .join("");
      ltrPrev.innerHTML = `
        <div style="text-align:right;margin-bottom:14px;">${escapeHtml(d.city || "Kota")}, ${escapeHtml(d.date_str || todayId)}</div>
        ${d.letter_no ? `<div>Nomor : ${escapeHtml(d.letter_no)}</div>` : ""}
        <div><strong>Perihal : ${escapeHtml(d.subject || "-")}</strong></div>
        <div style="margin:12px 0;white-space:pre-line;">${escapeHtml(d.recipient || "")}</div>
        ${paras}
        <div style="margin-top:26px;margin-left:auto;width:210px;">
          <div>Hormat saya,</div>
          <div style="height:46px;"></div>
          <strong>${escapeHtml(d.sender_name || "Nama Mahasiswa")}</strong>
          ${d.sender_nim ? `<div style="font-size:0.8rem;color:#475569;">NIM: ${escapeHtml(d.sender_nim)}</div>` : ""}
          ${d.sender_program ? `<div style="font-size:0.78rem;color:#64748b;">${escapeHtml(d.sender_program)}</div>` : ""}
        </div>
      `;
    }

    ltrPreset?.addEventListener("change", () => applyPreset(ltrPreset.value));
    Object.values(ltrFields).forEach((el) => el?.addEventListener("input", renderLetterPreview));

    ltrCopyBtn?.addEventListener("click", () => {
      const d = getLetterPayload();
      const txt = [
        `${d.city}, ${d.date_str}`,
        d.letter_no ? `Nomor: ${d.letter_no}` : "",
        `Perihal: ${d.subject}`,
        "",
        d.recipient,
        "",
        d.body,
        "",
        "Hormat saya,",
        d.sender_name || "Mahasiswa",
        d.sender_nim ? `NIM: ${d.sender_nim}` : "",
        d.sender_program || "",
      ]
        .filter((l, i, arr) => l !== "" || (i > 0 && arr[i - 1] !== ""))
        .join("\n");
      navigator.clipboard.writeText(txt);
      showToast("Teks surat resmi disalin!", "success");
    });

    ltrDlBtn?.addEventListener("click", async () => {
      const payload = getLetterPayload();
      if (!payload.subject || !payload.body) return showToast("Perihal dan isi surat wajib diisi.", "error");
      ltrDlBtn.disabled = true;
      ltrDlBtn.textContent = "⏳ Membuat Surat PDF...";
      try {
        const res = await fetch("/api/docs/render-pdf", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ doc_type: "letter", filename: `surat-${ltrPreset?.value || "resmi"}.pdf`, payload }),
        });
        if (!res.ok) throw new Error(await parseErrorResponse(res));
        const blob = await res.blob();
        const fname = filenameFromDisposition(res.headers.get("Content-Disposition"), "surat-resmi.pdf");
        triggerDownload(blob, fname);
        showToast(`Surat resmi PDF diunduh (${fname})!`, "success");
      } catch (err) {
        showToast(err.message || "Gagal membuat surat PDF.", "error");
      } finally {
        ltrDlBtn.disabled = false;
        ltrDlBtn.textContent = "⬇️ Unduh Surat (.PDF)";
      }
    });

    renderCvPreview();
    applyPreset("izin");
  }

  /* ==================== 4. INSTANT CHART / GRAPH MAKER (HD PNG) ==================== */
  function initChartMaker() {
    const rawEl = q("#chartRawInput");
    const csvIn = q("#chartCsvInput");
    const uploadBtn = q("#chartUploadCsvBtn");
    const sampleBtn = q("#chartSampleBtn");
    const typeSel = q("#chartTypeSelect");
    const palSel = q("#chartPaletteSelect");
    const titleIn = q("#chartTitleInput");
    const xLblIn = q("#chartXLabelInput");
    const yLblIn = q("#chartYLabelInput");
    const showValCheck = q("#chartShowValuesCheck");
    const transCheck = q("#chartTransparentCheck");
    const canvas = q("#chartCanvas");
    const dlBtn = q("#chartDlPngBtn");
    if (!rawEl || !canvas) return;

    const PALETTES = {
      indigo: ["#4f46e5", "#6366f1", "#818cf8", "#3b82f6", "#06b6d4", "#8b5cf6", "#ec4899"],
      vibrant: ["#6366f1", "#10b981", "#f59e0b", "#ef4444", "#06b6d4", "#a855f7", "#ec4899"],
      emerald: ["#059669", "#10b981", "#34d399", "#14b8a6", "#0d9488", "#0284c7", "#65a30d"],
      ocean: ["#1d4ed8", "#2563eb", "#0284c7", "#0891b2", "#0ea5e9", "#6366f1", "#38bdf8"],
      warm: ["#ea580c", "#f97316", "#f59e0b", "#e11d48", "#ec4899", "#d97706", "#ef4444"],
    };

    function parseChartRows(text) {
      const lines = (text || "")
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (!lines.length) return [];
      const delim = lines[0].includes("\t") ? "\t" : (lines[0].match(/;/g) || []).length > (lines[0].match(/,/g) || []).length ? ";" : ",";
      const items = [];
      lines.forEach((line, idx) => {
        const parts = line.split(delim).map((p) => p.replace(/^"|"$/g, "").trim());
        if (parts.length < 2) return;
        const val = Number(parts[1].replace(/,/g, "."));
        if (!Number.isFinite(val)) {
          // Skip header row
          if (idx === 0) return;
          return;
        }
        items.push({ label: parts[0] || `Data ${idx + 1}`, value: val });
      });
      return items;
    }

    function drawChart() {
      const items = parseChartRows(rawEl.value);
      const scale = 2;
      const W = 760;
      const H = 460;
      canvas.width = W * scale;
      canvas.height = H * scale;
      const ctx = canvas.getContext("2d");
      ctx.scale(scale, scale);

      if (!transCheck?.checked) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, W, H);
      } else {
        ctx.clearRect(0, 0, W, H);
      }

      const title = (titleIn?.value || "").trim();
      const colors = PALETTES[palSel?.value] || PALETTES.indigo;
      const showVals = Boolean(showValCheck?.checked);
      const type = typeSel?.value || "bar";

      ctx.fillStyle = "#0f172a";
      ctx.font = "700 18px system-ui, -apple-system, 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      if (title) ctx.fillText(title, W / 2, 34);

      if (!items.length) {
        ctx.fillStyle = "#64748b";
        ctx.font = "14px system-ui, sans-serif";
        ctx.fillText("Tempel data 2 kolom (Label, Nilai) di kiri untuk melihat grafik.", W / 2, H / 2);
        return;
      }

      const maxVal = Math.max(...items.map((i) => Math.abs(i.value)), 1);
      const topPad = title ? 60 : 30;

      if (type === "pie" || type === "doughnut") {
        const total = items.reduce((s, i) => s + Math.max(0, i.value), 0) || 1;
        const cx = W * 0.36;
        const cy = topPad + (H - topPad - 24) / 2;
        const radius = Math.min(cx - 40, (H - topPad - 50) / 2);
        let startAngle = -Math.PI / 2;

        items.forEach((it, idx) => {
          const val = Math.max(0, it.value);
          const slice = (val / total) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.arc(cx, cy, radius, startAngle, startAngle + slice);
          ctx.closePath();
          ctx.fillStyle = colors[idx % colors.length];
          ctx.fill();
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 2;
          ctx.stroke();

          if (showVals && slice > 0.24) {
            const mid = startAngle + slice / 2;
            const rLbl = type === "doughnut" ? radius * 0.74 : radius * 0.62;
            ctx.fillStyle = "#ffffff";
            ctx.font = "700 12px system-ui, sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(`${Math.round((val / total) * 100)}%`, cx + Math.cos(mid) * rLbl, cy + Math.sin(mid) * rLbl);
          }
          startAngle += slice;
        });

        if (type === "doughnut") {
          ctx.beginPath();
          ctx.arc(cx, cy, radius * 0.5, 0, Math.PI * 2);
          ctx.fillStyle = transCheck?.checked ? "#ffffff" : "#ffffff";
          if (transCheck?.checked) {
            ctx.save();
            ctx.globalCompositeOperation = "destination-out";
            ctx.fill();
            ctx.restore();
          } else {
            ctx.fill();
          }
          ctx.fillStyle = "#0f172a";
          ctx.font = "700 15px system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(`Total: ${total}`, cx, cy);
        }

        // Right-side legend
        const legX = W * 0.68;
        let legY = topPad + 24;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        items.slice(0, 12).forEach((it, idx) => {
          ctx.fillStyle = colors[idx % colors.length];
          ctx.fillRect(legX, legY - 6, 13, 13);
          ctx.fillStyle = "#0f172a";
          ctx.font = "600 12.5px system-ui, sans-serif";
          const pct = Math.round((Math.max(0, it.value) / total) * 100);
          ctx.fillText(`${it.label.slice(0, 18)} (${it.value} • ${pct}%)`, legX + 20, legY + 1);
          legY += 26;
        });
        return;
      }

      if (type === "hbar") {
        const padL = 148;
        const padR = 54;
        const padB = 46;
        const plotW = W - padL - padR;
        const plotH = H - topPad - padB;
        const slot = plotH / items.length;
        const barH = Math.min(34, slot * 0.65);

        ctx.strokeStyle = "#e2e8f0";
        ctx.lineWidth = 1;
        for (let g = 0; g <= 4; g++) {
          const gx = padL + (plotW * g) / 4;
          ctx.beginPath();
          ctx.moveTo(gx, topPad);
          ctx.lineTo(gx, H - padB);
          ctx.stroke();
          ctx.fillStyle = "#64748b";
          ctx.font = "11px system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(String(Math.round((maxVal * g) / 4)), gx, H - padB + 16);
        }

        items.forEach((it, idx) => {
          const y = topPad + idx * slot + (slot - barH) / 2;
          const bw = (Math.max(0, it.value) / maxVal) * plotW;
          ctx.fillStyle = colors[idx % colors.length];
          ctx.beginPath();
          ctx.roundRect?.(padL, y, bw, barH, [0, 6, 6, 0]);
          ctx.fill();

          ctx.fillStyle = "#0f172a";
          ctx.font = "600 12px system-ui, sans-serif";
          ctx.textAlign = "right";
          ctx.textBaseline = "middle";
          ctx.fillText(it.label.slice(0, 18), padL - 10, y + barH / 2);

          if (showVals) {
            ctx.textAlign = "left";
            ctx.fillText(String(it.value), padL + bw + 8, y + barH / 2);
          }
        });
        return;
      }

      // Vertical Bar or Line Chart
      const padL = 68;
      const padR = 32;
      const padB = 72;
      const plotW = W - padL - padR;
      const plotH = H - topPad - padB;

      // Grid lines
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 1;
      for (let g = 0; g <= 4; g++) {
        const gy = topPad + plotH - (plotH * g) / 4;
        ctx.beginPath();
        ctx.moveTo(padL, gy);
        ctx.lineTo(W - padR, gy);
        ctx.stroke();
        ctx.fillStyle = "#64748b";
        ctx.font = "11px system-ui, sans-serif";
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillText(String(Math.round((maxVal * g) / 4)), padL - 10, gy);
      }

      // Axes
      ctx.strokeStyle = "#94a3b8";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(padL, topPad);
      ctx.lineTo(padL, topPad + plotH);
      ctx.lineTo(W - padR, topPad + plotH);
      ctx.stroke();

      const slot = plotW / items.length;

      if (type === "line") {
        const pts = items.map((it, idx) => ({
          x: padL + slot * idx + slot / 2,
          y: topPad + plotH - (Math.max(0, it.value) / maxVal) * plotH,
          ...it,
        }));

        // Soft area fill
        ctx.beginPath();
        ctx.moveTo(pts[0].x, topPad + plotH);
        pts.forEach((p) => ctx.lineTo(p.x, p.y));
        ctx.lineTo(pts[pts.length - 1].x, topPad + plotH);
        ctx.closePath();
        ctx.fillStyle = `${colors[0]}26`;
        ctx.fill();

        // Line
        ctx.beginPath();
        pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.strokeStyle = colors[0];
        ctx.lineWidth = 3;
        ctx.stroke();

        pts.forEach((p) => {
          ctx.beginPath();
          ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
          ctx.fillStyle = "#ffffff";
          ctx.fill();
          ctx.strokeStyle = colors[0];
          ctx.lineWidth = 3;
          ctx.stroke();
          if (showVals) {
            ctx.fillStyle = "#0f172a";
            ctx.font = "700 12px system-ui, sans-serif";
            ctx.textAlign = "center";
            ctx.fillText(String(p.value), p.x, p.y - 14);
          }
          ctx.fillStyle = "#334155";
          ctx.font = "600 11.5px system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(p.label.slice(0, 14), p.x, topPad + plotH + 20);
        });
      } else {
        const barW = Math.min(58, slot * 0.62);
        items.forEach((it, idx) => {
          const cx = padL + slot * idx + slot / 2;
          const bh = (Math.max(0, it.value) / maxVal) * plotH;
          const x = cx - barW / 2;
          const y = topPad + plotH - bh;
          ctx.fillStyle = colors[idx % colors.length];
          ctx.beginPath();
          ctx.roundRect?.(x, y, barW, bh, [6, 6, 0, 0]);
          ctx.fill();

          if (showVals) {
            ctx.fillStyle = "#0f172a";
            ctx.font = "700 12px system-ui, sans-serif";
            ctx.textAlign = "center";
            ctx.fillText(String(it.value), cx, y - 10);
          }
          ctx.fillStyle = "#334155";
          ctx.font = "600 11.5px system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(it.label.slice(0, 14), cx, topPad + plotH + 20);
        });
      }

      // Axis labels
      const xLbl = (xLblIn?.value || "").trim();
      const yLbl = (yLblIn?.value || "").trim();
      if (xLbl) {
        ctx.fillStyle = "#475569";
        ctx.font = "600 12px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(xLbl, padL + plotW / 2, H - 16);
      }
      if (yLbl) {
        ctx.save();
        ctx.translate(18, topPad + plotH / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.fillStyle = "#475569";
        ctx.font = "600 12px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(yLbl, 0, 0);
        ctx.restore();
      }
    }

    uploadBtn?.addEventListener("click", () => csvIn?.click());
    csvIn?.addEventListener("change", async () => {
      const f = csvIn.files?.[0];
      csvIn.value = "";
      if (!f) return;
      rawEl.value = await f.text();
      drawChart();
      showToast(`Data grafik dimuat dari ${f.name}`, "success");
    });

    sampleBtn?.addEventListener("click", () => {
      rawEl.value = "Kategori,Responden\nSangat Setuju,42\nSetuju,35\nNetral,14\nKurang Setuju,6\nTidak Setuju,3";
      drawChart();
    });

    [rawEl, typeSel, palSel, titleIn, xLblIn, yLblIn, showValCheck, transCheck].forEach((el) => {
      el?.addEventListener("input", drawChart);
      el?.addEventListener("change", drawChart);
    });

    dlBtn?.addEventListener("click", () => {
      canvas.toBlob((blob) => {
        if (!blob) return showToast("Gagal membuat PNG grafik.", "error");
        triggerDownload(blob, `grafik-${typeSel?.value || "bar"}-mytoolz.png`);
        showToast("Grafik PNG HD diunduh!", "success");
      }, "image/png");
    });

    if (!rawEl.value.trim()) {
      rawEl.value = "Kategori,Responden\nSangat Setuju,42\nSetuju,35\nNetral,14\nKurang Setuju,6\nTidak Setuju,3";
    }
    drawChart();
  }

  /* ==================== 5. LATEX MATH FORMULA -> TRANSPARENT PNG ==================== */
  function initLatexMaker() {
    const presets = q("#latexPresets");
    const inputEl = q("#latexInput");
    const sizeSel = q("#latexSizeSelect");
    const colorSel = q("#latexColorSelect");
    const bgSel = q("#latexBgSelect");
    const prevBox = q("#latexPreviewBox");
    const copyBtn = q("#latexCopyBtn");
    const dlPngBtn = q("#latexDlPngBtn");
    if (!inputEl || !prevBox) return;

    let katexPromise = null;

    function loadKatex() {
      if (window.katex) return Promise.resolve(window.katex);
      if (katexPromise) return katexPromise;
      katexPromise = new Promise((resolve, reject) => {
        if (!document.querySelector('link[data-katex="1"]')) {
          const link = document.createElement("link");
          link.rel = "stylesheet";
          link.dataset.katex = "1";
          link.href = "https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css";
          document.head.appendChild(link);
        }
        const s = document.createElement("script");
        s.src = "https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js";
        s.async = true;
        s.onload = () => (window.katex ? resolve(window.katex) : reject(new Error("KaTeX gagal dimuat")));
        s.onerror = () => {
          katexPromise = null;
          reject(new Error("KaTeX CDN offline"));
        };
        document.head.appendChild(s);
      });
      return katexPromise;
    }

    function prettyUnicodeMath(tex) {
      return (tex || "")
        .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, "($1) / ($2)")
        .replace(/\\sqrt\{([^}]+)\}/g, "√($1)")
        .replace(/\\pm/g, "±")
        .replace(/\\times/g, "×")
        .replace(/\\cdot/g, "·")
        .replace(/\\rightarrow|\\to/g, "→")
        .replace(/\\infty/g, "∞")
        .replace(/\\sum/g, "Σ")
        .replace(/\\int/g, "∫")
        .replace(/\\sigma/g, "σ")
        .replace(/\\alpha/g, "α")
        .replace(/\\beta/g, "β")
        .replace(/\\theta/g, "θ")
        .replace(/\\pi/g, "π")
        .replace(/\\Delta/g, "Δ")
        .replace(/\\bar\{([^}]+)\}/g, "$1̄")
        .replace(/\\text\{([^}]+)\}/g, "$1")
        .replace(/\\,/g, " ")
        .replace(/[{}]/g, "");
    }

    async function renderLatex() {
      const expr = inputEl.value.trim();
      const sizePx = Number(sizeSel?.value || 34);
      const color = colorSel?.value || "#0f172a";
      const bg = bgSel?.value || "transparent";

      prevBox.classList.toggle("bg-checker", bg === "transparent");
      prevBox.style.backgroundColor = bg === "white" ? "#ffffff" : bg === "dark" ? "#0f172a" : "";
      prevBox.style.color = color;
      prevBox.style.fontSize = `${sizePx}px`;

      if (!expr) {
        prevBox.innerHTML = `<span class="muted small" style="font-size:0.9rem;">Masukkan kode LaTeX di sebelah kiri.</span>`;
        return;
      }

      try {
        const k = await loadKatex();
        prevBox.innerHTML = k.renderToString(expr, { displayMode: true, throwOnError: false });
      } catch {
        prevBox.innerHTML = `<div style="font-family:Cambria,'Times New Roman',serif;font-style:italic;">${escapeHtml(prettyUnicodeMath(expr))}</div>`;
      }
    }

    presets?.addEventListener("click", (e) => {
      const chip = e.target.closest("[data-ltx]");
      if (!chip) return;
      inputEl.value = chip.dataset.ltx;
      inputEl.dispatchEvent(new Event("input", { bubbles: true }));
      renderLatex();
    });

    [inputEl, sizeSel, colorSel, bgSel].forEach((el) => {
      el?.addEventListener("input", renderLatex);
      el?.addEventListener("change", renderLatex);
    });

    copyBtn?.addEventListener("click", () => {
      if (!inputEl.value.trim()) return;
      navigator.clipboard.writeText(inputEl.value.trim());
      showToast("Kode LaTeX disalin!", "success");
    });

    dlPngBtn?.addEventListener("click", () => {
      const expr = inputEl.value.trim();
      if (!expr) return showToast("Masukkan rumus terlebih dahulu.", "error");
      const sizePx = Number(sizeSel?.value || 34);
      const color = colorSel?.value || "#0f172a";
      const bg = bgSel?.value || "transparent";
      const pretty = prettyUnicodeMath(expr);

      // Render crisp high-DPI PNG directly via Canvas (100% CORS-safe & works offline!)
      const scale = 2;
      const font = `italic ${sizePx}px Cambria, 'Times New Roman', Georgia, serif`;
      const probe = document.createElement("canvas").getContext("2d");
      probe.font = font;
      const textW = Math.ceil(probe.measureText(pretty).width);
      const padX = 36;
      const padY = 28;
      const w = Math.max(240, textW + padX * 2);
      const h = Math.max(100, Math.round(sizePx * 2.2) + padY * 2);

      const c = document.createElement("canvas");
      c.width = w * scale;
      c.height = h * scale;
      const ctx = c.getContext("2d");
      ctx.scale(scale, scale);
      if (bg === "white") {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
      } else if (bg === "dark") {
        ctx.fillStyle = "#0f172a";
        ctx.fillRect(0, 0, w, h);
      }
      ctx.font = font;
      ctx.fillStyle = color;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(pretty, w / 2, h / 2);

      c.toBlob((blob) => {
        if (!blob) return showToast("Gagal membuat PNG rumus.", "error");
        triggerDownload(blob, "rumus-mytoolz.png");
        showToast("Gambar PNG rumus diunduh!", "success");
      }, "image/png");
    });

    renderLatex();
  }

  /* ==================== 6. ATTENDANCE TRACKER (75%-80% UAS LIMIT) ==================== */
  function initAttendanceTracker() {
    const STORAGE_KEY = "mytool_attendance_v1";
    const form = q("#attForm");
    const nameIn = q("#attCourseInput");
    const totalIn = q("#attTotalInput");
    const minPctSel = q("#attMinPctSelect");
    const listEl = q("#attList");
    const badgeEl = q("#attCountBadge");
    if (!form || !listEl) return;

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

    function render() {
      if (badgeEl) badgeEl.textContent = `${items.length} matkul`;
      if (!items.length) {
        listEl.innerHTML = `<div class="muted small" style="padding:12px 0;">Belum ada mata kuliah ditambahkan. Masukkan nama matkul di kiri untuk mulai memantau jatah absen UAS.</div>`;
        return;
      }

      listEl.innerHTML = items
        .map((c) => {
          const total = Math.max(1, Number(c.total) || 14);
          const minPct = Number(c.minPct) || 75;
          const hadir = Number(c.hadir) || 0;
          const izin = Number(c.izin) || 0;
          const alpa = Number(c.alpa) || 0;
          const done = hadir + izin + alpa;
          const absent = izin + alpa;
          const maxAbsent = Math.floor(total * (1 - minPct / 100));
          const safeLeft = maxAbsent - absent;
          const curPct = done > 0 ? Math.round((hadir / done) * 100) : 100;
          const finalMaxPct = Math.round(((total - absent) / total) * 100);

          const statusCls = safeLeft < 0 ? "danger" : safeLeft === 0 ? "warn" : "safe";
          const statusMsg =
            safeLeft < 0
              ? `🚫 Rawan Cekal UAS! (Maks hadir tersisa ${finalMaxPct}% < ${minPct}%)`
              : safeLeft === 0
              ? `⚠️ Jatah absen habis — wajib hadir di sisa pertemuan!`
              : `✅ Aman • Sisa jatah absen aman: ${safeLeft}× (maks ${maxAbsent}× dari ${total})`;

          return `
            <div class="att-card">
              <div class="cd-card-top">
                <div>
                  <strong>${escapeHtml(c.name)}</strong>
                  <div class="tiny muted">Pertemuan tercatat: ${done}/${total} • Syarat UAS ≥ ${minPct}% • Kehadiran saat ini: <strong>${curPct}%</strong></div>
                </div>
                <button type="button" class="mini-btn danger" data-att-del="${escapeHtml(c.id)}" title="Hapus">✕</button>
              </div>
              <div class="att-bar-track"><div class="att-bar-fill ${statusCls}" style="width:${Math.min(100, curPct)}%;"></div></div>
              <div class="tiny" style="font-weight:600;">${statusMsg}</div>
              <div class="inline-btns" style="flex-wrap:wrap;justify-content:space-between;">
                <div class="inline-btns" style="flex-wrap:wrap;">
                  <button type="button" class="mini-btn" data-att-act="hadir" data-id="${escapeHtml(c.id)}">✅ Hadir (${hadir})</button>
                  <button type="button" class="mini-btn" data-att-act="izin" data-id="${escapeHtml(c.id)}">🟡 Izin/Sakit (${izin})</button>
                  <button type="button" class="mini-btn" data-att-act="alpa" data-id="${escapeHtml(c.id)}">🔴 Alpa (${alpa})</button>
                </div>
                <button type="button" class="mini-btn" data-att-act="reset" data-id="${escapeHtml(c.id)}" title="Reset hitungan">↺</button>
              </div>
            </div>`;
        })
        .join("");
    }

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const name = nameIn.value.trim();
      if (!name) return;
      items.push({
        id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name,
        total: Math.max(4, Math.min(32, Number(totalIn.value) || 14)),
        minPct: Number(minPctSel.value) || 75,
        hadir: 0,
        izin: 0,
        alpa: 0,
      });
      persist();
      nameIn.value = "";
      nameIn.dispatchEvent(new Event("input", { bubbles: true }));
      render();
      showToast(`"${name}" ditambahkan ke tracker absensi!`, "success");
    });

    listEl.addEventListener("click", (e) => {
      const del = e.target.closest("[data-att-del]");
      if (del) {
        items = items.filter((it) => it.id !== del.dataset.attDel);
        persist();
        render();
        return;
      }
      const actBtn = e.target.closest("[data-att-act]");
      if (!actBtn) return;
      const item = items.find((it) => it.id === actBtn.dataset.id);
      if (!item) return;
      const act = actBtn.dataset.attAct;
      if (act === "reset") {
        item.hadir = 0;
        item.izin = 0;
        item.alpa = 0;
      } else if (item.hadir + item.izin + item.alpa < item.total) {
        item[act] = (item[act] || 0) + 1;
      } else {
        showToast("Jumlah pertemuan sudah mencapai batas total semester.", "info");
        return;
      }
      persist();
      render();
    });

    render();
  }

  /* ==================== 7. STUDENT BUDGET & GROUP SPLIT BILL ==================== */
  function initBudgetSplit() {
    const STORAGE_KEY = "mytool_budget_v1";
    const tabBtns = qa("#panel-budget-split [data-bs-tab]");
    const tabBud = q("#bsTabBudget");
    const tabSplit = q("#bsTabSplit");
    if (!tabBud || !tabSplit) return;

    const fmtRp = (n) => `Rp ${Math.round(Number(n) || 0).toLocaleString("id-ID")}`;

    tabBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.bsTab;
        tabBtns.forEach((b) => b.classList.toggle("active", b === btn));
        tabBud.classList.toggle("hidden", target !== "budget");
        tabSplit.classList.toggle("hidden", target !== "split");
      });
    });

    // --- Budget Tracker ---
    const limitIn = q("#budLimitInput");
    const statsEl = q("#budSummaryStats");
    const form = q("#budForm");
    const typeSel = q("#budTypeSelect");
    const catSel = q("#budCatSelect");
    const titleIn = q("#budTitleInput");
    const amtIn = q("#budAmountInput");
    const catBars = q("#budCategoryBars");
    const txList = q("#budTxList");
    const resetBtn = q("#budResetMonthBtn");

    let state = { limit: 1500000, txs: [] };
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (parsed && typeof parsed === "object") {
        state = { limit: Number(parsed.limit) || 1500000, txs: Array.isArray(parsed.txs) ? parsed.txs : [] };
      }
    } catch {
      /* default */
    }
    if (limitIn) limitIn.value = String(state.limit);

    function persistBud() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch {
        /* ignore */
      }
    }

    function renderBudget() {
      const totalExp = state.txs.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount, 0);
      const totalInc = state.txs.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0);
      const remaining = state.limit + totalInc - totalExp;

      statsEl.innerHTML = `
        <div class="stat-card ${remaining < 0 ? "" : "highlight"}">
          <div class="stat-label">Sisa Budget</div>
          <div class="stat-value" style="font-size:1.25rem;${remaining < 0 ? "color:#ef4444;" : ""}">${fmtRp(remaining)}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Pengeluaran</div>
          <div class="stat-value" style="font-size:1.25rem;">${fmtRp(totalExp)}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Pemasukan Tambahan</div>
          <div class="stat-value" style="font-size:1.25rem;">${fmtRp(totalInc)}</div>
        </div>
      `;

      // Category breakdown
      const byCat = new Map();
      state.txs
        .filter((t) => t.type === "expense")
        .forEach((t) => byCat.set(t.cat, (byCat.get(t.cat) || 0) + t.amount));

      if (byCat.size) {
        catBars.innerHTML = [...byCat.entries()]
          .sort((a, b) => b[1] - a[1])
          .map(([cat, amt]) => {
            const pct = totalExp > 0 ? Math.round((amt / totalExp) * 100) : 0;
            return `
              <div class="bud-cat-row">
                <div class="bud-cat-head"><span>${escapeHtml(cat)}</span><strong>${fmtRp(amt)} (${pct}%)</strong></div>
                <div class="att-bar-track"><div class="att-bar-fill safe" style="width:${pct}%;"></div></div>
              </div>`;
          })
          .join("");
      } else {
        catBars.innerHTML = `<div class="muted tiny">Belum ada transaksi pengeluaran bulan ini.</div>`;
      }

      if (!state.txs.length) {
        txList.innerHTML = "";
        return;
      }
      txList.innerHTML = [...state.txs]
        .reverse()
        .slice(0, 30)
        .map(
          (t) => `
          <div class="file-row">
            <div class="file-info">
              <div class="file-name">${t.type === "income" ? "🟢" : "🔴"} ${escapeHtml(t.title)} <span class="badge badge-muted">${escapeHtml(t.cat)}</span></div>
              <div class="file-size">${t.type === "income" ? "+" : "-"}${fmtRp(t.amount)} • ${escapeHtml(t.date || "")}</div>
            </div>
            <button type="button" class="mini-btn danger" data-tx-del="${escapeHtml(t.id)}">✕</button>
          </div>`
        )
        .join("");
    }

    limitIn?.addEventListener("input", () => {
      state.limit = Math.max(0, Number(limitIn.value) || 0);
      persistBud();
      renderBudget();
    });

    form?.addEventListener("submit", (e) => {
      e.preventDefault();
      const title = titleIn.value.trim();
      const amount = Number(amtIn.value);
      if (!title || !Number.isFinite(amount) || amount <= 0) return;
      state.txs.push({
        id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        type: typeSel.value,
        cat: catSel.value,
        title,
        amount,
        date: new Date().toLocaleDateString("id-ID", { day: "numeric", month: "short" }),
      });
      persistBud();
      titleIn.value = "";
      amtIn.value = "";
      renderBudget();
      showToast("Transaksi dicatat!", "success");
    });

    txList?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-tx-del]");
      if (!btn) return;
      state.txs = state.txs.filter((t) => t.id !== btn.dataset.txDel);
      persistBud();
      renderBudget();
    });

    resetBtn?.addEventListener("click", () => {
      if (!state.txs.length) return;
      state.txs = [];
      persistBud();
      renderBudget();
      showToast("Riwayat budget direset.", "info");
    });

    renderBudget();

    // --- Group Split Bill (WhatsApp Copy) ---
    const evIn = q("#sbEventInput");
    const modeSel = q("#sbModeSelect");
    const equalBox = q("#sbEqualBox");
    const itemsBox = q("#sbItemsBox");
    const totalBillIn = q("#sbTotalBillInput");
    const peopleIn = q("#sbPeopleInput");
    const extraIn = q("#sbExtraFeeInput");
    const discIn = q("#sbDiscountInput");
    const itemPersonIn = q("#sbItemPerson");
    const itemDescIn = q("#sbItemDesc");
    const itemPriceIn = q("#sbItemPrice");
    const addItemBtn = q("#sbAddItemBtn");
    const itemsListEl = q("#sbItemsList");
    const resBox = q("#sbResultBox");
    const copyWaBtn = q("#sbCopyWaBtn");

    let sbItems = [];
    let lastWaText = "";

    function renderSplitItems() {
      itemsListEl.innerHTML = sbItems
        .map(
          (it, idx) => `
          <div class="file-row">
            <div class="file-info">
              <div class="file-name">${escapeHtml(it.person)} — ${escapeHtml(it.desc)}</div>
              <div class="file-size">${fmtRp(it.price)}</div>
            </div>
            <button type="button" class="mini-btn danger" data-sb-del="${idx}">✕</button>
          </div>`
        )
        .join("");
    }

    function calcSplit() {
      const eventName = (evIn?.value || "Patungan Kelompok").trim();
      const extra = Math.max(0, Number(extraIn?.value) || 0);
      const disc = Math.max(0, Number(discIn?.value) || 0);
      const mode = modeSel?.value || "equal";
      const lines = [`🧾 *${eventName}*`, ""];

      if (mode === "equal") {
        const rawBill = Math.max(0, Number(totalBillIn?.value) || 0);
        const rawPeople = (peopleIn?.value || "2").trim();
        let names = [];
        if (/^\d+$/.test(rawPeople)) {
          const count = Math.max(1, Math.min(50, Number(rawPeople)));
          names = Array.from({ length: count }, (_, i) => `Orang ${i + 1}`);
        } else {
          names = rawPeople
            .split(/[,;\n]+/)
            .map((s) => s.trim())
            .filter(Boolean);
          if (!names.length) names = ["Orang 1", "Orang 2"];
        }
        const grand = Math.max(0, rawBill + extra - disc);
        const each = grand / names.length;
        lines.push(`Subtotal: ${fmtRp(rawBill)}`);
        if (extra) lines.push(`Ongkir/Pajak: +${fmtRp(extra)}`);
        if (disc) lines.push(`Diskon: -${fmtRp(disc)}`);
        lines.push(`*Total Akhir: ${fmtRp(grand)}* (${names.length} orang)`);
        lines.push("");
        names.forEach((n, i) => lines.push(`${i + 1}. ${n}: *${fmtRp(each)}*`));
      } else {
        if (!sbItems.length) {
          lastWaText = "";
          resBox.textContent = "Tambahkan minimal 1 item pesanan per orang di sebelah kiri.";
          return;
        }
        const byPerson = new Map();
        let subTotal = 0;
        sbItems.forEach((it) => {
          subTotal += it.price;
          const prev = byPerson.get(it.person) || { sub: 0, items: [] };
          prev.sub += it.price;
          prev.items.push(it.desc);
          byPerson.set(it.person, prev);
        });
        const netAdj = extra - disc;
        const grand = Math.max(0, subTotal + netAdj);
        lines.push(`Subtotal Pesanan: ${fmtRp(subTotal)}`);
        if (extra) lines.push(`Ongkir/Pajak: +${fmtRp(extra)}`);
        if (disc) lines.push(`Diskon: -${fmtRp(disc)}`);
        lines.push(`*Total Akhir: ${fmtRp(grand)}*`);
        lines.push("");
        let idx = 1;
        byPerson.forEach((info, person) => {
          const share = subTotal > 0 ? (info.sub / subTotal) * netAdj : netAdj / byPerson.size;
          const finalAmt = Math.max(0, info.sub + share);
          lines.push(`${idx++}. ${person} (${info.items.join(", ")}): *${fmtRp(finalAmt)}*`);
        });
      }

      lastWaText = lines.join("\n");
      resBox.textContent = lastWaText;
    }

    modeSel?.addEventListener("change", () => {
      const isItems = modeSel.value === "items";
      equalBox.classList.toggle("hidden", isItems);
      itemsBox.classList.toggle("hidden", !isItems);
      calcSplit();
    });

    addItemBtn?.addEventListener("click", () => {
      const person = (itemPersonIn.value || "").trim() || "Teman";
      const desc = (itemDescIn.value || "").trim() || "Pesanan";
      const price = Number(itemPriceIn.value);
      if (!Number.isFinite(price) || price <= 0) return showToast("Masukkan harga item valid.", "error");
      sbItems.push({ person, desc, price });
      itemDescIn.value = "";
      itemPriceIn.value = "";
      renderSplitItems();
      calcSplit();
    });

    itemsListEl?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-sb-del]");
      if (!btn) return;
      sbItems.splice(Number(btn.dataset.sbDel), 1);
      renderSplitItems();
      calcSplit();
    });

    [evIn, totalBillIn, peopleIn, extraIn, discIn].forEach((el) => el?.addEventListener("input", calcSplit));

    copyWaBtn?.addEventListener("click", () => {
      if (!lastWaText) return showToast("Belum ada rincian patungan.", "info");
      navigator.clipboard.writeText(lastWaText);
      showToast("Rincian patungan siap tempel ke WhatsApp!", "success");
    });

    calcSplit();
  }

  /* ==================== 8. TTS HOOKS & POMODORO OFFLINE WHITE NOISE ==================== */
  function initNotesTts() {
    const btn = q("#noteTtsBtn");
    const rateSel = q("#noteTtsRate");
    const bodyEl = q("#noteBodyInput");
    if (!btn || btn.dataset.ttsBound) return;
    btn.dataset.ttsBound = "1";
    btn.addEventListener("click", () => {
      const title = (q("#noteTitleInput")?.value || "").trim();
      const body = (bodyEl?.value || "").trim();
      speakText(`${title ? title + ". " : ""}${body}`, Number(rateSel?.value || 1), btn);
    });
  }

  function initFlashcardsTts() {
    const btn = q("#fcTtsBtn");
    if (!btn || btn.dataset.ttsBound) return;
    btn.dataset.ttsBound = "1";
    btn.addEventListener("click", () => {
      const txt = (q("#fcCardText")?.textContent || "").trim();
      speakText(txt, 1, btn);
    });
  }

  function initPomodoroWhiteNoise() {
    const btns = qa("#panel-pomodoro [data-noise-mode]");
    const volSlider = q("#pomoNoiseVol");
    if (!btns.length) return;

    let audioCtx = null;
    let sourceNode = null;
    let gainNode = null;
    let currentMode = "off";

    function stopNoise() {
      if (sourceNode) {
        try {
          sourceNode.stop();
          sourceNode.disconnect();
        } catch {
          /* ignore */
        }
        sourceNode = null;
      }
      currentMode = "off";
    }

    function startNoise(mode) {
      stopNoise();
      if (mode === "off") return;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) {
        showToast("Browser tidak mendukung Web Audio API.", "error");
        return;
      }
      if (!audioCtx) audioCtx = new AudioCtx();
      if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});

      const sampleRate = audioCtx.sampleRate;
      const len = sampleRate * 3;
      const buffer = audioCtx.createBuffer(1, len, sampleRate);
      const data = buffer.getChannelData(0);

      if (mode === "brown") {
        let lastOut = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          data[i] = (lastOut + 0.02 * white) / 1.02;
          lastOut = data[i];
          data[i] *= 3.0;
        }
      } else if (mode === "pink") {
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.969 * b2 + white * 0.153852;
          b3 = 0.8665 * b3 + white * 0.3104856;
          b4 = 0.55 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.016898;
          data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.08;
          b6 = white * 0.115926;
        }
      } else {
        // Soft rain: band-filtered gentle pink-white mix
        let prev = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          prev = prev * 0.72 + white * 0.28;
          data[i] = prev * 0.55;
        }
      }

      const src = audioCtx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;

      const filter = audioCtx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = mode === "rain" ? 1800 : mode === "pink" ? 1200 : 520;

      gainNode = audioCtx.createGain();
      gainNode.gain.value = (Number(volSlider?.value || 35) / 100) * 0.35;

      src.connect(filter);
      filter.connect(gainNode);
      gainNode.connect(audioCtx.destination);
      src.start();
      sourceNode = src;
      currentMode = mode;
    }

    btns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const mode = btn.dataset.noiseMode;
        btns.forEach((b) => b.classList.toggle("active", b === btn));
        startNoise(mode);
        if (mode !== "off") showToast(`🎧 Suara fokus aktif (${btn.textContent.trim()})`, "info");
      });
    });

    volSlider?.addEventListener("input", () => {
      if (gainNode && currentMode !== "off") {
        gainNode.gain.value = (Number(volSlider.value) / 100) * 0.35;
      }
    });
  }

  /* ==================== 9. WRITING PROOFREADER & .DOCX IMPORT ==================== */
  function initWritingProofreaderAndDocx() {
    const docxBtn = q("#writingDocxBtn");
    const docxInput = q("#writingDocxInput");
    const prInput = q("#prInputArea");
    const prRunBtn = q("#prRunBtn");
    const prOutput = q("#prOutputArea");
    const prIssuesEl = q("#prIssuesList");
    const prSummary = q("#prSummaryText");
    const prScore = q("#prScoreBadge");
    const prApplyBtn = q("#prApplyBtn");
    const prCopyBtn = q("#prCopyBtn");
    const prToNotesBtn = q("#prToNotesBtn");

    // 1-click Word .DOCX importer into active Writing Studio textarea
    docxBtn?.addEventListener("click", () => docxInput?.click());
    docxInput?.addEventListener("change", async () => {
      const f = docxInput.files?.[0];
      docxInput.value = "";
      if (!f) return;
      docxBtn.disabled = true;
      docxBtn.textContent = "⏳ Membaca .DOCX...";
      try {
        const fd = new FormData();
        fd.append("file", f);
        const res = await fetch("/api/docs/extract-docx", { method: "POST", body: fd });
        if (!res.ok) throw new Error(await parseErrorResponse(res));
        const data = await res.json();
        const activeSub = q("#panel-writing-studio .writing-subpanel.active")?.id || "wtab-summarize";
        const targetMap = {
          "wtab-summarize": "#sumInputArea",
          "wtab-paraphrase": "#paraInputArea",
          "wtab-ai-check": "#aiInputArea",
          "wtab-proofread": "#prInputArea",
        };
        const target = q(targetMap[activeSub] || "#sumInputArea");
        if (target) {
          target.value = data.text || "";
          target.dispatchEvent(new Event("input", { bubbles: true }));
        }
        showToast(`Berhasil impor ${f.name} (${data.word_count || 0} kata)!`, "success");
      } catch (err) {
        showToast(err.message || "Gagal membaca file .DOCX.", "error");
      } finally {
        docxBtn.disabled = false;
        docxBtn.textContent = "📂 Impor .DOCX";
      }
    });

    if (!prInput || !prRunBtn) return;

    q("#prPasteBtn")?.addEventListener("click", async () => {
      try {
        const txt = await navigator.clipboard.readText();
        if (txt) {
          prInput.value = txt;
          prInput.dispatchEvent(new Event("input", { bubbles: true }));
        }
      } catch {
        showToast("Gunakan Ctrl+V langsung pada kotak teks.", "info");
      }
    });

    q("#prSampleBtn")?.addEventListener("click", () => {
      prInput.value =
        "hasil analisa praktek lapangan menunjukkan aktifitas mahasiswa  yg sangat tinggi,sehingga resiko kegagalan sistim dlm pembelajaran dpt berkurang secara efektip. terimakasih atas kerjasama yg baik.";
      prInput.dispatchEvent(new Event("input", { bubbles: true }));
    });

    q("#prClearBtn")?.addEventListener("click", () => {
      prInput.value = "";
      prOutput.value = "";
      prIssuesEl.innerHTML = "";
      prSummary.textContent = "Belum diperiksa — klik tombol di sebelah kiri";
      prScore.classList.add("hidden");
      [prApplyBtn, prCopyBtn, prToNotesBtn].forEach((b) => b && (b.disabled = true));
      prInput.dispatchEvent(new Event("input", { bubbles: true }));
    });

    prRunBtn.addEventListener("click", async () => {
      const txt = prInput.value.trim();
      if (txt.length < 5) return showToast("Masukkan teks minimal 5 karakter.", "error");
      prRunBtn.disabled = true;
      prRunBtn.textContent = "⏳ Memeriksa ejaan & EYD V...";
      try {
        const res = await fetch("/api/writing/proofread", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: txt,
            language: "auto",
            ...getGeminiPayload(),
          }),
        });
        if (!res.ok) throw new Error(await parseErrorResponse(res));
        const data = await res.json();
        prOutput.value = data.corrected_text || txt;
        prScore.textContent = `Skor Ejaan: ${data.score ?? 100}/100`;
        prScore.className = `badge ${(data.score ?? 100) >= 85 ? "badge-success" : "badge-muted"}`;
        prScore.classList.remove("hidden");

        const eng = data.engine === "gemini" ? `✨ Gemini (${data.model})` : "Kamus EYD V / KBBI Built-in";
        prSummary.textContent = `${data.summary || ""} • ${eng}`;

        const issues = Array.isArray(data.issues) ? data.issues : [];
        if (issues.length) {
          prIssuesEl.innerHTML = issues
            .map(
              (it) => `
              <div class="pr-issue-item">
                <div class="pr-issue-diff">
                  <span class="badge badge-muted">${escapeHtml(it.type || "Koreksi")}</span>
                  <del class="diff-del">${escapeHtml(it.original)}</del>
                  <span>→</span>
                  <ins class="diff-add">${escapeHtml(it.suggestion)}</ins>
                </div>
                <div class="tiny muted">${escapeHtml(it.reason || "")}</div>
              </div>`
            )
            .join("");
        } else {
          prIssuesEl.innerHTML = `<div class="info-note" style="margin:0;">✅ Tidak ditemukan kesalahan ejaan atau tanda baca!</div>`;
        }

        [prApplyBtn, prCopyBtn, prToNotesBtn].forEach((b) => b && (b.disabled = !prOutput.value.trim()));
        showToast(issues.length ? `Ditemukan ${issues.length} saran perbaikan!` : "Teks sudah rapi!", "success");
      } catch (err) {
        showToast(err.message || "Gagal memeriksa teks.", "error");
      } finally {
        prRunBtn.disabled = false;
        prRunBtn.textContent = "✅ Periksa Typo, EYD V & Grammar";
      }
    });

    prApplyBtn?.addEventListener("click", () => {
      if (!prOutput.value.trim()) return;
      prInput.value = prOutput.value;
      prInput.dispatchEvent(new Event("input", { bubbles: true }));
      showToast("Semua perbaikan diterapkan ke teks asli!", "success");
    });

    prCopyBtn?.addEventListener("click", () => {
      if (!prOutput.value.trim()) return;
      navigator.clipboard.writeText(prOutput.value);
      showToast("Teks hasil perbaikan disalin!", "success");
    });

    prToNotesBtn?.addEventListener("click", () => {
      if (!prOutput.value.trim()) return;
      window.createSmartNote?.("Hasil Proofreader EYD V", prOutput.value, "Tugas");
    });
  }

  /* ==================== 10. TODAY AGENDA WIDGET & BROWSER REMINDERS ==================== */
  function initTodayAgenda() {
    const grid = q("#todayAgendaGrid");
    const dateEl = q("#todayAgendaDate");
    const notifyBtn = q("#todayNotifyBtn");
    const openLanBtn = q("#todayOpenLanBtn");
    if (!grid) return;

    const readJson = (key, fallback) => {
      try {
        const v = JSON.parse(localStorage.getItem(key) || "null");
        return v ?? fallback;
      } catch {
        return fallback;
      }
    };

    function renderAgenda() {
      const now = new Date();
      const dayIdx = now.getDay(); // 0=Sun, 1=Mon..6=Sat
      if (dateEl) {
        dateEl.textContent = new Intl.DateTimeFormat("id-ID", {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
        }).format(now);
      }

      // 1. Classes Today
      const sched = readJson("mytool_schedule_v1", []);
      const todayClasses = (Array.isArray(sched) ? sched : [])
        .filter((s) => Number(s.day) === dayIdx)
        .sort((a, b) => String(a.start || "").localeCompare(String(b.start || "")));
      const classVal = todayClasses.length
        ? `${todayClasses.length} kelas (${todayClasses[0].course || "Kuliah"})`
        : "Tidak ada jadwal hari ini";
      const classSub = todayClasses.length
        ? `Mulai ${todayClasses[0].start || ""}${todayClasses[0].room ? ` • ${todayClasses[0].room}` : ""}`
        : "Klik untuk tambah jadwal kuliah";

      // 2. Pending Pomodoro Tasks
      const tasks = readJson("mytool_tasks", []);
      const pending = (Array.isArray(tasks) ? tasks : []).filter((t) => !t.done);
      const taskVal = pending.length ? `${pending.length} tugas belum selesai` : "Semua tugas beres!";
      const taskSub = pending.length ? pending[0].title || "Buka daftar tugas" : "Klik untuk tambah deadline";

      // 3. Nearest Countdown
      const cds = readJson("mytool_countdowns_v1", []);
      const upcoming = (Array.isArray(cds) ? cds : [])
        .map((c) => ({ ...c, ms: new Date(c.targetIso).getTime() }))
        .filter((c) => Number.isFinite(c.ms) && c.ms > now.getTime())
        .sort((a, b) => a.ms - b.ms);
      let cdVal = "Belum ada target ujian";
      let cdSub = "Klik untuk tambah UTS/UAS/Sidang";
      if (upcoming.length) {
        const dLeft = Math.ceil((upcoming[0].ms - now.getTime()) / 86400000);
        cdVal = `H-${dLeft} ${upcoming[0].title}`;
        cdSub = `${upcoming[0].tag || "Target"} • Kesiapan ${upcoming[0].progress || 0}%`;
      }

      // 4. Attendance Health
      const atts = readJson("mytool_attendance_v1", []);
      const risky = (Array.isArray(atts) ? atts : []).filter((c) => {
        const total = Math.max(1, Number(c.total) || 14);
        const minPct = Number(c.minPct) || 75;
        const maxAbs = Math.floor(total * (1 - minPct / 100));
        return maxAbs - ((Number(c.izin) || 0) + (Number(c.alpa) || 0)) <= 1;
      });
      const attVal = !atts.length
        ? "Belum ada matkul dipantau"
        : risky.length
        ? `⚠️ ${risky.length} matkul rawan absen`
        : `✅ ${atts.length} matkul aman UAS`;
      const attSub = risky.length ? `Periksa: ${risky[0].name}` : "Klik untuk catat kehadiran";

      const tiles = [
        { tool: "schedule", head: "📅 Kelas Hari Ini", val: classVal, sub: classSub },
        { tool: "pomodoro", head: "✅ Tugas Aktif", val: taskVal, sub: taskSub },
        { tool: "countdown", head: "⏳ Ujian Terdekat", val: cdVal, sub: cdSub },
        { tool: "attendance", head: "🛡️ Status Absensi", val: attVal, sub: attSub },
      ];

      grid.innerHTML = tiles
        .map(
          (t) => `
          <button type="button" class="agenda-tile" data-agenda-jump="${t.tool}">
            <span class="agenda-tile-head">${t.head}</span>
            <span class="agenda-tile-val">${escapeHtml(t.val)}</span>
            <span class="agenda-tile-sub">${escapeHtml(t.sub)}</span>
          </button>`
        )
        .join("");
    }

    grid.addEventListener("click", (e) => {
      const tile = e.target.closest("[data-agenda-jump]");
      if (tile) switchTool(tile.dataset.agendaJump);
    });

    notifyBtn?.addEventListener("click", async () => {
      if (!("Notification" in window)) {
        return showToast("Browser ini belum mendukung notifikasi pengingat.", "info");
      }
      const perm = await Notification.requestPermission();
      if (perm === "granted") {
        localStorage.setItem("mytool_notify_enabled", "1");
        notifyBtn.textContent = "🔔 Pengingat Aktif";
        new Notification("MyToolz — Pengingat Kuliah Aktif", {
          body: "Kamu akan diingatkan saat jadwal kuliah atau deadline semakin dekat!",
        });
        showToast("Notifikasi pengingat kuliah aktif!", "success");
      } else {
        showToast("Izin notifikasi belum diberikan oleh browser.", "info");
      }
    });

    if ("Notification" in window && Notification.permission === "granted" && localStorage.getItem("mytool_notify_enabled") === "1") {
      if (notifyBtn) notifyBtn.textContent = "🔔 Pengingat Aktif";
    }

    openLanBtn?.addEventListener("click", () => {
      q("#mobileAccessBtn")?.click();
      setTimeout(() => q('#mobileModalBackdrop [data-mob-tab="lan"]')?.click(), 40);
    });

    // Refresh agenda whenever returning to dashboard
    window.addEventListener("hashchange", () => {
      if (getActiveToolId() === "dashboard") renderAgenda();
    });
    window.addEventListener("storage", renderAgenda);
    renderAgenda();
  }

  /* ==================== 11. LOCAL WIFI TRANSFER & DATA SYNC (HP <-> iPAD <-> PC) ==================== */
  function initLanTransferAndSync() {
    const backdrop = q("#mobileModalBackdrop");
    const tabBtns = qa("#mobileModalBackdrop [data-mob-tab]");
    const tabQr = q("#mobTabQr");
    const tabLan = q("#mobTabLan");
    const pinIn = q("#lanPinInput");
    const senderIn = q("#lanSenderInput");
    const textIn = q("#lanTextInput");
    const sendBtn = q("#lanSendTextBtn");
    const pushSyncBtn = q("#lanPushSyncBtn");
    const refreshBtn = q("#lanRefreshBtn");
    const listEl = q("#lanClipsList");
    if (!backdrop || !tabLan || !listEl) return;

    const guessDevice = () => {
      const ua = navigator.userAgent || "";
      if (/iPad/i.test(ua)) return "iPad";
      if (/iPhone/i.test(ua)) return "iPhone";
      if (/Android/i.test(ua)) return "HP Android";
      return "Laptop / PC";
    };

    if (pinIn) pinIn.value = localStorage.getItem("mytool_lan_pin") || "1234";
    if (senderIn) senderIn.value = localStorage.getItem("mytool_lan_sender") || guessDevice();

    const SYNC_KEYS = [
      "mytool_notes_v1",
      "mytool_flashcards_v1",
      "mytool_schedule_v1",
      "mytool_citations",
      "mytool_gpa_courses",
      "mytool_tasks",
      "mytool_lecture_notes",
      "mytool_countdowns_v1",
      "mytool_attendance_v1",
      "mytool_budget_v1",
      "mytool_fav_tools_v1",
    ];

    let cachedItems = [];

    function savePrefs() {
      try {
        localStorage.setItem("mytool_lan_pin", (pinIn?.value || "1234").trim() || "1234");
        localStorage.setItem("mytool_lan_sender", (senderIn?.value || guessDevice()).trim());
      } catch {
        /* ignore */
      }
    }

    async function fetchClips() {
      const pin = (pinIn?.value || "1234").trim() || "1234";
      try {
        const res = await fetch(`/api/lan/clips?pin=${encodeURIComponent(pin)}`);
        if (!res.ok) throw new Error(await parseErrorResponse(res));
        const data = await res.json();
        cachedItems = Array.isArray(data.items) ? data.items : [];
        if (!cachedItems.length) {
          listEl.innerHTML = `<div class="muted small" style="padding:10px 0;">Belum ada item pada PIN <strong>${escapeHtml(
            pin
          )}</strong>. Kirim teks atau klik <strong>⚡ Kirim Sinkron Data</strong> dari perangkat lain.</div>`;
          return;
        }
        listEl.innerHTML = cachedItems
          .map((it) => {
            const isSync = it.kind === "sync";
            const preview = isSync
              ? `Paket sinkron data MyToolz (${formatBytes(it.size || it.content.length)})`
              : it.content.slice(0, 120) + (it.content.length > 120 ? "…" : "");
            return `
              <div class="file-row">
                <div class="file-info">
                  <div class="file-name">${isSync ? "⚡" : "📋"} ${escapeHtml(it.title)} <span class="badge badge-muted">${escapeHtml(
              it.sender
            )}</span></div>
                  <div class="file-size">${escapeHtml(preview)}</div>
                </div>
                <div class="file-actions">
                  ${
                    isSync
                      ? `<button type="button" class="mini-btn" data-lan-apply="${escapeHtml(it.id)}">📥 Terapkan</button>`
                      : `<button type="button" class="mini-btn" data-lan-copy="${escapeHtml(it.id)}">📋 Salin</button>`
                  }
                  <button type="button" class="mini-btn danger" data-lan-del="${escapeHtml(it.id)}">✕</button>
                </div>
              </div>`;
          })
          .join("");
      } catch (err) {
        listEl.innerHTML = `<div class="muted small">${escapeHtml(err.message || "Gagal memuat daftar transfer.")}</div>`;
      }
    }

    tabBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.mobTab;
        tabBtns.forEach((b) => b.classList.toggle("active", b === btn));
        tabQr.classList.toggle("hidden", target !== "qr");
        tabLan.classList.toggle("hidden", target !== "lan");
        if (target === "lan") fetchClips();
      });
    });

    pinIn?.addEventListener("change", () => {
      savePrefs();
      fetchClips();
    });
    senderIn?.addEventListener("change", savePrefs);
    refreshBtn?.addEventListener("click", fetchClips);

    sendBtn?.addEventListener("click", async () => {
      const content = (textIn?.value || "").trim();
      if (!content) return showToast("Tulis atau tempel teks terlebih dahulu.", "error");
      savePrefs();
      sendBtn.disabled = true;
      try {
        const res = await fetch("/api/lan/clips", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            pin: (pinIn?.value || "1234").trim() || "1234",
            sender: (senderIn?.value || guessDevice()).trim(),
            kind: "text",
            title: content.startsWith("http") ? "Link Cepat" : content.slice(0, 40),
            content,
          }),
        });
        if (!res.ok) throw new Error(await parseErrorResponse(res));
        textIn.value = "";
        await fetchClips();
        showToast("Teks terkirim! Buka PIN yang sama di HP/iPad/PC lain.", "success");
      } catch (err) {
        showToast(err.message || "Gagal mengirim teks.", "error");
      } finally {
        sendBtn.disabled = false;
      }
    });

    pushSyncBtn?.addEventListener("click", async () => {
      savePrefs();
      pushSyncBtn.disabled = true;
      pushSyncBtn.textContent = "⏳ Mengirim sinkron...";
      try {
        const data = {};
        SYNC_KEYS.forEach((k) => {
          const raw = localStorage.getItem(k);
          if (raw !== null) {
            try {
              data[k] = JSON.parse(raw);
            } catch {
              data[k] = raw;
            }
          }
        });
        const payload = JSON.stringify({ app: "MyToolz", schema: 1, exported_at: new Date().toISOString(), data });
        const res = await fetch("/api/lan/clips", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            pin: (pinIn?.value || "1234").trim() || "1234",
            sender: (senderIn?.value || guessDevice()).trim(),
            kind: "sync",
            title: `Sinkron Data (${new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })})`,
            content: payload,
          }),
        });
        if (!res.ok) throw new Error(await parseErrorResponse(res));
        await fetchClips();
        showToast("Data MyToolz dikirim! Klik '📥 Terapkan' di perangkat tujuan.", "success");
      } catch (err) {
        showToast(err.message || "Gagal mengirim data sinkron.", "error");
      } finally {
        pushSyncBtn.disabled = false;
        pushSyncBtn.textContent = "⚡ Kirim Sinkron Data";
      }
    });

    listEl.addEventListener("click", async (e) => {
      const copyBtn = e.target.closest("[data-lan-copy]");
      if (copyBtn) {
        const it = cachedItems.find((x) => x.id === copyBtn.dataset.lanCopy);
        if (it) {
          navigator.clipboard.writeText(it.content);
          showToast("Teks disalin ke clipboard!", "success");
        }
        return;
      }
      const applyBtn = e.target.closest("[data-lan-apply]");
      if (applyBtn) {
        const it = cachedItems.find((x) => x.id === applyBtn.dataset.lanApply);
        if (!it) return;
        try {
          const parsed = JSON.parse(it.content);
          const allowed = new Set(SYNC_KEYS);
          let restored = 0;
          Object.entries(parsed?.data || {}).forEach(([k, v]) => {
            if (!allowed.has(k)) return;
            localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v));
            restored++;
          });
          if (!restored) throw new Error("Paket sinkron tidak memiliki data valid.");
          localStorage.setItem("mytool_notes_seeded", "1");
          showToast(`✅ ${restored} kategori data disinkronkan! Memuat ulang...`, "success");
          setTimeout(() => window.location.reload(), 800);
        } catch (err) {
          showToast(err.message || "Gagal menerapkan sinkron.", "error");
        }
        return;
      }
      const delBtn = e.target.closest("[data-lan-del]");
      if (delBtn) {
        const pin = (pinIn?.value || "1234").trim() || "1234";
        await fetch(`/api/lan/clips/${encodeURIComponent(delBtn.dataset.lanDel)}?pin=${encodeURIComponent(pin)}`, {
          method: "DELETE",
        });
        fetchClips();
      }
    });
  }

  /* ==================== 12. PDF REPAIR & NORMALIZER (STRICTLY UNENCRYPTED CLIENT-SIDE) ==================== */
  let localPdfLibPromise = null;
  function loadLocalPdfLib() {
    if (window.PDFLib) return Promise.resolve(window.PDFLib);
    if (localPdfLibPromise) return localPdfLibPromise;
    localPdfLibPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "/static/vendor/pdf-lib/pdf-lib.min.js?v=1.17.1";
      s.onload = () => (window.PDFLib ? resolve(window.PDFLib) : reject(new Error("pdf-lib gagal dimuat.")));
      s.onerror = () => {
        localPdfLibPromise = null;
        reject(new Error("Gagal memuat library pdf-lib."));
      };
      document.head.appendChild(s);
    });
    return localPdfLibPromise;
  }

  // Minimal 100% client-side ZIP (STORED method) builder so batch downloads never leave the browser
  function buildClientZipBlob(entries) {
    const crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
    const crc32 = (bytes) => {
      let c = 0xffffffff;
      for (let i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
      return (c ^ 0xffffffff) >>> 0;
    };

    const enc = new TextEncoder();
    const locals = [];
    const centrals = [];
    let offset = 0;

    for (const ent of entries) {
      const nameBytes = enc.encode(ent.name);
      const data = ent.data instanceof Uint8Array ? ent.data : new Uint8Array(ent.data);
      const crc = crc32(data);
      const len = data.length;

      const lh = new ArrayBuffer(30 + nameBytes.length);
      const lv = new DataView(lh);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
      lv.setUint16(8, 0, true); // STORED
      lv.setUint32(14, crc, true);
      lv.setUint32(18, len, true);
      lv.setUint32(22, len, true);
      lv.setUint16(26, nameBytes.length, true);
      new Uint8Array(lh, 30).set(nameBytes);
      locals.push(new Uint8Array(lh), data);

      const ch = new ArrayBuffer(46 + nameBytes.length);
      const cv = new DataView(ch);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, len, true);
      cv.setUint32(24, len, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint32(42, offset, true);
      new Uint8Array(ch, 46).set(nameBytes);
      centrals.push(new Uint8Array(ch));

      offset += 30 + nameBytes.length + len;
    }

    const centralSize = centrals.reduce((s, a) => s + a.length, 0);
    const eocd = new ArrayBuffer(22);
    const ev = new DataView(eocd);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);

    return new Blob([...locals, ...centrals, new Uint8Array(eocd)], { type: "application/zip" });
  }

  function initPdfRepair() {
    const dropzone = q("#repairPdfDropzone");
    const fileInput = q("#repairPdfFileInput");
    const labelEl = q("#repairPdfLabel");
    const modeSel = q("#repairPdfModeSelect");
    const stripMetaCheck = q("#repairPdfStripMetaCheck");
    const statsBar = q("#repairPdfStatsBar");
    const listEl = q("#repairPdfList");
    const clearBtn = q("#repairPdfClearBtn");
    const runBtn = q("#repairPdfRunBtn");
    const zipBtn = q("#repairPdfZipBtn");
    if (!dropzone || !listEl || !runBtn) return;

    let queue = []; // { id, file, status: 'pending'|'processing'|'ok'|'encrypted'|'error', msg, pages, outBytes, outName }
    let busy = false;

    function updateControls() {
      const hasItems = queue.length > 0;
      const doneItems = queue.filter((it) => it.status === "ok" && it.outBytes);
      const errCount = queue.filter((it) => it.status === "encrypted" || it.status === "error").length;

      labelEl.textContent = hasItems
        ? `${queue.length} file PDF dipilih • 100% diproses lokal di browser`
        : "Diproses langsung di browser dengan pdf-lib • PDF berpassword/terenkripsi otomatis ditolak";

      clearBtn.disabled = busy || !hasItems;
      runBtn.disabled = busy || !hasItems;
      zipBtn.disabled = busy || doneItems.length === 0;

      if (!hasItems) {
        statsBar.classList.add("hidden");
        statsBar.innerHTML = "";
      } else {
        statsBar.classList.remove("hidden");
        statsBar.innerHTML = `
          <span class="badge badge-muted">Total: ${queue.length} file</span>
          <span class="badge badge-success">Berhasil: ${doneItems.length}</span>
          ${errCount ? `<span class="badge" style="background:rgba(239,68,68,0.14);color:#dc2626;">Ditolak/Gagal: ${errCount}</span>` : ""}
        `;
      }
    }

    function renderQueue() {
      if (!queue.length) {
        listEl.classList.add("hidden");
        listEl.innerHTML = "";
        updateControls();
        return;
      }

      listEl.classList.remove("hidden");
      listEl.innerHTML = queue
        .map((it) => {
          let statusBadge = `<span class="badge badge-muted">Menunggu</span>`;
          if (it.status === "processing") {
            statusBadge = `<span class="badge badge-muted">⏳ Memproses...</span>`;
          } else if (it.status === "ok") {
            const outSz = formatBytes(it.outBytes.byteLength);
            statusBadge = `<span class="badge badge-success">✅ Dinormalisasi (${it.pages} hal • ${outSz})</span>`;
          } else if (it.status === "encrypted") {
            statusBadge = `<span class="badge" style="background:rgba(239,68,68,0.14);color:#dc2626;">🔒 Terenkripsi (Ditolak)</span>`;
          } else if (it.status === "error") {
            statusBadge = `<span class="badge" style="background:rgba(239,68,68,0.14);color:#dc2626;">❌ Gagal</span>`;
          }

          return `
            <div class="file-row">
              <div class="file-info">
                <div class="file-name">${escapeHtml(it.file.name)} <span class="muted tiny">(${formatBytes(it.file.size)})</span></div>
                <div class="file-size" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:3px;">
                  ${statusBadge}
                  ${it.msg ? `<span class="tiny muted">${escapeHtml(it.msg)}</span>` : ""}
                </div>
              </div>
              <div class="file-actions">
                ${
                  it.status === "ok" && it.outBytes
                    ? `<button type="button" class="mini-btn" data-rep-dl="${escapeHtml(it.id)}">⬇️ Unduh</button>`
                    : ""
                }
                <button type="button" class="mini-btn danger" data-rep-del="${escapeHtml(it.id)}" ${busy ? "disabled" : ""} aria-label="Hapus">✕</button>
              </div>
            </div>`;
        })
        .join("");

      updateControls();
    }

    async function processItem(item) {
      item.status = "processing";
      item.msg = "";
      renderQueue();

      try {
        const PDFLib = await loadLocalPdfLib();
        const arrayBuffer = await item.file.arrayBuffer();

        // Standard PDFDocument.load WITHOUT ignoreEncryption: true — strictly rejects any encrypted PDF
        const pdfDoc = await PDFLib.PDFDocument.load(arrayBuffer);
        if (pdfDoc.isEncrypted) {
          throw new Error("EncryptedPDF");
        }

        if (stripMetaCheck?.checked) {
          pdfDoc.setTitle("");
          pdfDoc.setAuthor("");
          pdfDoc.setSubject("");
          pdfDoc.setKeywords([]);
          pdfDoc.setProducer("MyToolz PDF Normalizer");
          pdfDoc.setCreator("MyToolz PDF Normalizer");
          pdfDoc.setModificationDate(new Date());
        }

        const useObjectStreams = modeSel?.value === "compact";
        const outBytes = await pdfDoc.save({ useObjectStreams });
        const stem = item.file.name.replace(/\.pdf$/i, "") || "dokumen";
        item.pages = pdfDoc.getPageCount();
        item.outBytes = outBytes;
        item.outName = `${stem}_normalized.pdf`;
        item.status = "ok";
        item.msg = useObjectStreams ? "Object streams dioptimalkan" : "Mode kompatibel maksimal";
      } catch (err) {
        const rawMsg = String(err?.message || err || "");
        if (/encrypt|password/i.test(rawMsg)) {
          item.status = "encrypted";
          item.msg = "PDF ini terenkripsi / memiliki sandi. Gunakan tab 🔒 Kunci & Buka jika memiliki password-nya.";
        } else {
          item.status = "error";
          item.msg = rawMsg.slice(0, 120) || "File bukan PDF valid atau tidak bisa diperbaiki.";
        }
        item.outBytes = null;
      }
    }

    async function runAll() {
      if (busy || !queue.length) return;
      busy = true;
      runBtn.textContent = "⏳ Menormalisasi...";
      updateControls();

      try {
        for (const item of queue) {
          await processItem(item);
        }
        renderQueue();
        const okCount = queue.filter((i) => i.status === "ok").length;
        const encCount = queue.filter((i) => i.status === "encrypted").length;
        if (okCount > 0 && encCount === 0) {
          showToast(`✅ ${okCount} PDF berhasil diperbaiki & siap diunduh!`, "success");
        } else if (okCount > 0 && encCount > 0) {
          showToast(`${okCount} PDF berhasil dinormalisasi, ${encCount} PDF terenkripsi ditolak.`, "info");
        } else if (encCount > 0) {
          showToast("PDF terenkripsi ditolak — alat ini hanya untuk PDF tanpa sandi.", "error");
        } else {
          showToast("Gagal menormalisasi file PDF yang dipilih.", "error");
        }
      } finally {
        busy = false;
        runBtn.textContent = "🛠️ Perbaiki & Normalisasi";
        renderQueue();
      }
    }

    bindDropzone(dropzone, fileInput, (picked) => {
      const pdfs = picked.filter((f) => /\.pdf$/i.test(f.name) || f.type === "application/pdf");
      if (pdfs.length !== picked.length) showToast("Hanya file .pdf yang diterima.", "error");
      if (!pdfs.length) return;

      pdfs.forEach((f) => {
        queue.push({
          id: `rep_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          file: f,
          status: "pending",
          msg: "",
          pages: 0,
          outBytes: null,
          outName: "",
        });
      });
      renderQueue();
    });

    listEl.addEventListener("click", (e) => {
      const dlBtn = e.target.closest("[data-rep-dl]");
      if (dlBtn) {
        const it = queue.find((x) => x.id === dlBtn.dataset.repDl);
        if (it?.outBytes) {
          triggerDownload(new Blob([it.outBytes], { type: "application/pdf" }), it.outName);
        }
        return;
      }
      const delBtn = e.target.closest("[data-rep-del]");
      if (delBtn && !busy) {
        queue = queue.filter((x) => x.id !== delBtn.dataset.repDel);
        renderQueue();
      }
    });

    clearBtn?.addEventListener("click", () => {
      if (busy) return;
      queue = [];
      renderQueue();
    });

    runBtn.addEventListener("click", runAll);

    zipBtn?.addEventListener("click", () => {
      const done = queue.filter((it) => it.status === "ok" && it.outBytes);
      if (!done.length) return showToast("Belum ada PDF hasil normalisasi untuk dikemas.", "info");
      const used = new Set();
      const entries = done.map((it) => {
        let name = it.outName || "normalized.pdf";
        let n = 2;
        while (used.has(name.toLowerCase())) {
          const base = it.outName.replace(/\.pdf$/i, "");
          name = `${base}-${n++}.pdf`;
        }
        used.add(name.toLowerCase());
        return { name, data: it.outBytes };
      });
      const zipBlob = buildClientZipBlob(entries);
      triggerDownload(zipBlob, "pdf-normalized-mytoolz.zip");
      showToast(`📦 ${entries.length} PDF dikemas ke ZIP secara lokal!`, "success");
    });

    updateControls();
  }

  /* ==================== LAZY REGISTRATION ==================== */
  document.addEventListener("DOMContentLoaded", () => {
    const reg = window.registerToolInit || ((_id, fn) => fn());
    reg("pdf-annotate", initPdfAnnotate);
    reg("pdf-chat", initPdfChat);
    reg("doc-templates", initDocTemplates);
    reg("chart-maker", initChartMaker);
    reg("latex-maker", initLatexMaker);
    reg("attendance", initAttendanceTracker);
    reg("budget-split", initBudgetSplit);
    reg("notes", initNotesTts);
    reg("flashcards", initFlashcardsTts);
    reg("pomodoro", initPomodoroWhiteNoise);
    reg("writing-studio", initWritingProofreaderAndDocx);
    reg("pdf-repair", initPdfRepair);
    initTodayAgenda();
    initLanTransferAndSync();
  });
})();
