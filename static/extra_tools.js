/* MyToolz — 8 Extra Utility Tools (v5.0.0)
 * 1. PDF Sign, Watermark & Page Numbers (#panel-pdf-sign)
 * 2. PDF Protect & Unlock (#panel-pdf-security)
 * 3. ZIP Packer & Batch File Rename (#panel-zip-batch)
 * 4. Diagram, Flowchart & Mind Map Maker (#panel-diagram-maker)
 * 5. Text Diff Checker (#panel-diff-checker)
 * 6. Quick Statistics, Unit Converter & Hijri Calendar (#panel-stat-converter)
 * 7. Exam / Thesis / Deadline Countdown (#panel-countdown)
 * 8. Clean Table Maker (CSV/Excel -> Markdown / HTML / PNG) (#panel-table-maker)
 */
(function () {
  "use strict";

  const q = (sel, root = document) => root.querySelector(sel);
  const qa = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  /* ==================== 1. PDF SIGN, WATERMARK & PAGE NUMBERS ==================== */
  function initPdfSign() {
    const dropzone = q("#signPdfDropzone");
    const fileInput = q("#signPdfFileInput");
    const labelEl = q("#signPdfLabel");
    const canvas = q("#signPadCanvas");
    const clearBtn = q("#signCanvasClearBtn");
    const uploadImgInput = q("#signUploadImgInput");
    const uploadImgBtn = q("#signUploadImgBtn");
    const pagesSel = q("#signPagesSelect");
    const posSel = q("#signPosSelect");
    const wmInput = q("#signWatermarkInput");
    const pageNumCheck = q("#signPageNumCheck");
    const pageNumFmt = q("#signPageNumFmt");
    const pageNumPos = q("#signPageNumPos");
    const submitBtn = q("#signPdfSubmitBtn");
    if (!dropzone || !canvas || !submitBtn) return;

    const ctx = canvas.getContext("2d");
    canvas.width = 680;
    canvas.height = 220;

    let pdfFile = null;
    let sigColor = "#0f172a";
    let drawing = false;
    let hasSig = false;
    let lastPt = null;
    let uploadedSigBlob = null;

    function updateSubmitState() {
      const hasAction =
        hasSig ||
        Boolean(uploadedSigBlob) ||
        Boolean((wmInput?.value || "").trim()) ||
        Boolean(pageNumCheck?.checked);
      submitBtn.disabled = !(pdfFile && hasAction);
    }

    function clearSigCanvas() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      hasSig = false;
      uploadedSigBlob = null;
      updateSubmitState();
    }

    function getCanvasPt(e) {
      const rect = canvas.getBoundingClientRect();
      const scaleX = rect.width ? canvas.width / rect.width : 1;
      const scaleY = rect.height ? canvas.height / rect.height : 1;
      return {
        x: (e.clientX - rect.left) * scaleX,
        y: (e.clientY - rect.top) * scaleY,
      };
    }

    canvas.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      e.preventDefault();
      canvas.setPointerCapture?.(e.pointerId);
      drawing = true;
      uploadedSigBlob = null;
      lastPt = getCanvasPt(e);
      ctx.beginPath();
      ctx.arc(lastPt.x, lastPt.y, 1.8, 0, Math.PI * 2);
      ctx.fillStyle = sigColor;
      ctx.fill();
      hasSig = true;
      updateSubmitState();
    });

    canvas.addEventListener("pointermove", (e) => {
      if (!drawing || !lastPt) return;
      e.preventDefault();
      const pt = getCanvasPt(e);
      const pressure = e.pointerType === "pen" && e.pressure > 0 ? Math.max(0.4, Math.min(1.8, e.pressure * 1.6)) : 1;
      ctx.strokeStyle = sigColor;
      ctx.lineWidth = 3.2 * pressure;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(lastPt.x, lastPt.y);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
      lastPt = pt;
      hasSig = true;
    });

    const endDraw = () => {
      drawing = false;
      lastPt = null;
    };
    canvas.addEventListener("pointerup", endDraw);
    canvas.addEventListener("pointercancel", endDraw);

    qa("#panel-pdf-sign [data-sig-ink]").forEach((btn) => {
      btn.addEventListener("click", () => {
        sigColor = btn.dataset.sigInk || "#0f172a";
        qa("#panel-pdf-sign [data-sig-ink]").forEach((b) => b.classList.toggle("active", b === btn));
      });
    });

    clearBtn?.addEventListener("click", () => {
      clearSigCanvas();
      showToast("Kanvas tanda tangan dibersihkan.", "info");
    });

    uploadImgBtn?.addEventListener("click", () => uploadImgInput?.click());
    uploadImgInput?.addEventListener("change", () => {
      const f = uploadImgInput.files?.[0];
      uploadImgInput.value = "";
      if (!f) return;
      const url = URL.createObjectURL(f);
      const img = new Image();
      img.onload = () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const pad = 16;
        const scale = Math.min((canvas.width - pad * 2) / img.width, (canvas.height - pad * 2) / img.height, 1);
        const w = img.width * scale;
        const h = img.height * scale;
        ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
        URL.revokeObjectURL(url);
        uploadedSigBlob = f;
        hasSig = true;
        updateSubmitState();
        showToast(`Gambar tanda tangan dimuat: ${f.name}`, "success");
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        showToast("Gagal memuat gambar tanda tangan.", "error");
      };
      img.src = url;
    });

    bindDropzone(dropzone, fileInput, (files) => {
      const picked = files.find((f) => /\.pdf$/i.test(f.name) || f.type === "application/pdf") || files[0];
      if (!picked) return;
      pdfFile = picked;
      labelEl.textContent = `${picked.name} (${formatBytes(picked.size)})`;
      updateSubmitState();
    });

    wmInput?.addEventListener("input", updateSubmitState);
    pageNumCheck?.addEventListener("change", updateSubmitState);

    submitBtn.addEventListener("click", async () => {
      if (!pdfFile) return showToast("Pilih file PDF terlebih dahulu.", "error");
      submitBtn.disabled = true;
      submitBtn.textContent = "⏳ Memproses PDF...";
      try {
        const fd = new FormData();
        fd.append("file", pdfFile);
        if (uploadedSigBlob) {
          fd.append("signature", uploadedSigBlob, uploadedSigBlob.name || "signature.png");
        } else if (hasSig) {
          const pngBlob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
          if (pngBlob) fd.append("signature", pngBlob, "signature.png");
        }
        fd.append("sig_pages", pagesSel?.value || "last");
        fd.append("sig_pos", posSel?.value || "bottom-right");
        fd.append("sig_width", "150");
        fd.append("watermark_text", (wmInput?.value || "").trim());
        fd.append("add_page_numbers", pageNumCheck?.checked ? "true" : "false");
        fd.append("page_num_format", pageNumFmt?.value || "Halaman {n} dari {total}");
        fd.append("page_num_pos", pageNumPos?.value || "bottom-center");

        const res = await fetch("/api/pdf/annotate", { method: "POST", body: fd });
        if (!res.ok) throw new Error(await parseErrorResponse(res));
        const blob = await res.blob();
        const fallback = `${pdfFile.name.replace(/\.pdf$/i, "")}-signed.pdf`;
        const fname = filenameFromDisposition(res.headers.get("Content-Disposition"), fallback);
        triggerDownload(blob, fname);
        const pages = res.headers.get("X-Page-Count");
        showToast(`PDF berhasil diperbarui${pages ? ` (${pages} halaman)` : ""}!`, "success");
      } catch (err) {
        showToast(err.message || "Gagal memproses PDF.", "error");
      } finally {
        submitBtn.textContent = "✍️ Terapkan & Unduh PDF";
        updateSubmitState();
      }
    });
  }

  /* ==================== 2. PDF PROTECT & UNLOCK ==================== */
  function initPdfSecurity() {
    const lockZone = q("#lockPdfDropzone");
    const lockInput = q("#lockPdfFileInput");
    const lockLabel = q("#lockPdfLabel");
    const lockPass = q("#lockPdfPassInput");
    const lockBtn = q("#lockPdfBtn");

    const unlockZone = q("#unlockPdfDropzone");
    const unlockInput = q("#unlockPdfFileInput");
    const unlockLabel = q("#unlockPdfLabel");
    const unlockPass = q("#unlockPdfPassInput");
    const unlockBtn = q("#unlockPdfBtn");

    if (!lockZone || !unlockZone) return;

    let lockFile = null;
    let unlockFile = null;

    const syncLockBtn = () => {
      lockBtn.disabled = !(lockFile && (lockPass.value || "").length >= 3);
    };
    const syncUnlockBtn = () => {
      unlockBtn.disabled = !(unlockFile && (unlockPass.value || "").length >= 1);
    };

    bindDropzone(lockZone, lockInput, (files) => {
      const f = files[0];
      if (!f) return;
      lockFile = f;
      lockLabel.textContent = `${f.name} (${formatBytes(f.size)})`;
      syncLockBtn();
    });

    bindDropzone(unlockZone, unlockInput, (files) => {
      const f = files[0];
      if (!f) return;
      unlockFile = f;
      unlockLabel.textContent = `${f.name} (${formatBytes(f.size)})`;
      syncUnlockBtn();
    });

    lockPass.addEventListener("input", syncLockBtn);
    unlockPass.addEventListener("input", syncUnlockBtn);

    lockBtn.addEventListener("click", async () => {
      if (!lockFile) return;
      const pwd = lockPass.value;
      if (pwd.length < 3) return showToast("Password minimal 3 karakter.", "error");
      lockBtn.disabled = true;
      lockBtn.textContent = "⏳ Mengenkripsi PDF...";
      try {
        const fd = new FormData();
        fd.append("file", lockFile);
        fd.append("password", pwd);
        const res = await fetch("/api/pdf/protect", { method: "POST", body: fd });
        if (!res.ok) throw new Error(await parseErrorResponse(res));
        const blob = await res.blob();
        const fname = filenameFromDisposition(
          res.headers.get("Content-Disposition"),
          `${lockFile.name.replace(/\.pdf$/i, "")}-locked.pdf`
        );
        triggerDownload(blob, fname);
        showToast("PDF berhasil dikunci dengan password!", "success");
      } catch (err) {
        showToast(err.message || "Gagal mengunci PDF.", "error");
      } finally {
        lockBtn.textContent = "🔒 Enkripsi & Unduh PDF";
        syncLockBtn();
      }
    });

    unlockBtn.addEventListener("click", async () => {
      if (!unlockFile) return;
      const pwd = unlockPass.value;
      if (!pwd) return showToast("Masukkan password PDF terlebih dahulu.", "error");
      unlockBtn.disabled = true;
      unlockBtn.textContent = "⏳ Membuka kunci PDF...";
      try {
        const fd = new FormData();
        fd.append("file", unlockFile);
        fd.append("password", pwd);
        const res = await fetch("/api/pdf/unlock", { method: "POST", body: fd });
        if (!res.ok) throw new Error(await parseErrorResponse(res));
        const blob = await res.blob();
        const fname = filenameFromDisposition(
          res.headers.get("Content-Disposition"),
          `${unlockFile.name.replace(/\.pdf$/i, "")}-unlocked.pdf`
        );
        triggerDownload(blob, fname);
        showToast("Password PDF berhasil dibuka & diunduh!", "success");
      } catch (err) {
        showToast(err.message || "Gagal membuka kunci PDF.", "error");
      } finally {
        unlockBtn.textContent = "🔓 Buka Kunci & Unduh PDF";
        syncUnlockBtn();
      }
    });
  }

  /* ==================== 3. ZIP PACKER & BATCH FILE RENAME ==================== */
  function initZipBatch() {
    const dropzone = q("#zipBatchDropzone");
    const fileInput = q("#zipBatchFileInput");
    const labelEl = q("#zipBatchLabel");
    const patternInput = q("#zipRenamePattern");
    const startNumInput = q("#zipStartNum");
    const archiveInput = q("#zipArchiveName");
    const listEl = q("#zipBatchList");
    const clearBtn = q("#zipBatchClearBtn");
    const submitBtn = q("#zipBatchSubmitBtn");
    if (!dropzone || !listEl || !submitBtn) return;

    let files = [];

    function splitExt(name) {
      const idx = name.lastIndexOf(".");
      if (idx <= 0) return { stem: name, ext: "" };
      return { stem: name.slice(0, idx), ext: name.slice(idx) };
    }

    function computeNewName(file, idx) {
      const pat = (patternInput?.value || "").trim();
      if (!pat) return file.name;
      const start = Math.max(1, Number(startNumInput?.value) || 1);
      const num = start + idx;
      const padWidth = files.length + start - 1 >= 100 ? 3 : 2;
      const padded = String(num).padStart(padWidth, "0");
      const { ext } = splitExt(file.name);
      let out = pat;
      if (/\{num\}|\{n\}/i.test(out)) {
        out = out.replace(/\{num\}/gi, padded).replace(/\{n\}/gi, String(num));
      } else {
        out = `${out}_${padded}`;
      }
      if (ext && !/\.[a-z0-9]{1,8}$/i.test(out)) {
        out += ext;
      }
      return out.replace(/[\\/:*?"<>|]/g, "_");
    }

    function render() {
      const totalBytes = files.reduce((s, f) => s + f.size, 0);
      labelEl.textContent = files.length
        ? `${files.length} file dipilih • Total ${formatBytes(totalBytes)}`
        : "PDF, Word, PPT, Foto, Audio, dll.";
      clearBtn.disabled = !files.length;
      submitBtn.disabled = !files.length;

      if (!files.length) {
        listEl.classList.add("hidden");
        listEl.innerHTML = "";
        return;
      }

      listEl.classList.remove("hidden");
      listEl.innerHTML = files
        .map((f, idx) => {
          const renamed = computeNewName(f, idx);
          const changed = renamed !== f.name;
          return `
            <div class="file-row">
              <div class="file-info">
                <div class="file-name">${idx + 1}. ${escapeHtml(f.name)}${
            changed ? ` <span class="badge badge-success" style="margin-left:4px;">→ ${escapeHtml(renamed)}</span>` : ""
          }</div>
                <div class="file-size">${formatBytes(f.size)}</div>
              </div>
              <div class="file-actions">
                <button type="button" class="mini-btn" data-zip-act="up" data-idx="${idx}" ${idx === 0 ? "disabled" : ""}>↑</button>
                <button type="button" class="mini-btn" data-zip-act="down" data-idx="${idx}" ${idx === files.length - 1 ? "disabled" : ""}>↓</button>
                <button type="button" class="mini-btn danger" data-zip-act="del" data-idx="${idx}">✕</button>
              </div>
            </div>`;
        })
        .join("");
    }

    listEl.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-zip-act]");
      if (!btn) return;
      const idx = Number(btn.dataset.idx);
      const act = btn.dataset.zipAct;
      if (act === "up" && idx > 0) {
        [files[idx - 1], files[idx]] = [files[idx], files[idx - 1]];
      } else if (act === "down" && idx < files.length - 1) {
        [files[idx + 1], files[idx]] = [files[idx], files[idx + 1]];
      } else if (act === "del") {
        files.splice(idx, 1);
      }
      render();
    });

    bindDropzone(dropzone, fileInput, (picked) => {
      const combined = [...files, ...picked];
      if (combined.length > 60) {
        showToast("Maksimal 60 file per arsip ZIP — sisa file dilewati.", "info");
      }
      files = combined.slice(0, 60);
      render();
    });

    patternInput?.addEventListener("input", render);
    startNumInput?.addEventListener("input", render);

    clearBtn.addEventListener("click", () => {
      files = [];
      render();
    });

    submitBtn.addEventListener("click", async () => {
      if (!files.length) return;
      submitBtn.disabled = true;
      submitBtn.textContent = "⏳ Mengemas arsip .ZIP...";
      try {
        const fd = new FormData();
        const names = files.map((f, idx) => computeNewName(f, idx));
        files.forEach((f) => fd.append("files", f));
        fd.append("names_json", JSON.stringify(names));
        fd.append("zip_name", (archiveInput?.value || "tugas-kuliah.zip").trim() || "tugas-kuliah.zip");

        const res = await fetch("/api/files/zip-batch", { method: "POST", body: fd });
        if (!res.ok) throw new Error(await parseErrorResponse(res));
        const blob = await res.blob();
        const fname = filenameFromDisposition(res.headers.get("Content-Disposition"), "tugas-kuliah.zip");
        triggerDownload(blob, fname);
        showToast(`Berhasil mengemas ${files.length} file ke ${fname}!`, "success");
      } catch (err) {
        showToast(err.message || "Gagal mengemas ZIP.", "error");
      } finally {
        submitBtn.textContent = "📦 Kemas & Unduh .ZIP";
        submitBtn.disabled = !files.length;
      }
    });
  }

  /* ==================== 4. DIAGRAM, FLOWCHART & MIND MAP MAKER ==================== */
  function initDiagramMaker() {
    const promptEl = q("#diagPromptArea");
    const genBtn = q("#diagGenerateBtn");
    const codeEl = q("#diagCodeArea");
    const renderBtn = q("#diagRenderBtn");
    const dlSvgBtn = q("#diagDlSvgBtn");
    const dlPngBtn = q("#diagDlPngBtn");
    const previewBox = q("#diagPreviewBox");
    if (!promptEl || !genBtn || !codeEl || !previewBox) return;

    let diagType = "flowchart";
    let lastSvg = "";
    let mermaidPromise = null;
    let renderCounter = 0;

    qa("#diagTypeChips .chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        diagType = chip.dataset.diagType || "flowchart";
        qa("#diagTypeChips .chip").forEach((c) => c.classList.toggle("active", c === chip));
      });
    });

    function loadMermaid() {
      if (window.mermaid) return Promise.resolve(window.mermaid);
      if (mermaidPromise) return mermaidPromise;
      mermaidPromise = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.min.js";
        script.async = true;
        script.onload = () => {
          if (!window.mermaid) return reject(new Error("Mermaid gagal dimuat"));
          resolve(window.mermaid);
        };
        script.onerror = () => {
          mermaidPromise = null;
          reject(new Error("CDN Mermaid tidak terjangkau (offline)"));
        };
        document.head.appendChild(script);
      });
      return mermaidPromise;
    }

    function buildOfflineFallbackSvg(code) {
      // Clean pure-SVG flowchart fallback when offline / CDN blocked
      const lines = code
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !/^(flowchart|graph|mindmap|sequenceDiagram|participant)/i.test(l));
      const labels = [];
      for (const line of lines) {
        const m = line.match(/\["([^"]+)"\]|\(\["([^"]+)"\]\)|\(\(([^)]+)\)\)|->>[^:]+:\s*(.+)$|-->>[^:]+:\s*(.+)$/);
        const lbl = m ? m[1] || m[2] || m[3] || m[4] || m[5] : line.replace(/^[A-Za-z0-9_]+\s*-->\s*[A-Za-z0-9_]+$/, "").trim();
        if (lbl && !labels.includes(lbl)) labels.push(lbl.slice(0, 44));
      }
      if (!labels.length) labels.push("Mulai", "Proses", "Selesai");
      const boxW = 280;
      const boxH = 44;
      const gap = 28;
      const pad = 24;
      const w = boxW + pad * 2;
      const h = pad * 2 + labels.length * boxH + Math.max(0, labels.length - 1) * gap;
      const parts = [
        `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="font-family:system-ui,-apple-system,sans-serif;">`,
        `<rect width="100%" height="100%" fill="#ffffff" rx="12"/>`,
      ];
      labels.forEach((lbl, i) => {
        const x = pad;
        const y = pad + i * (boxH + gap);
        const rx = i === 0 || i === labels.length - 1 ? 22 : 10;
        const fill = i === 0 ? "#4f46e5" : i === labels.length - 1 ? "#059669" : "#eef2ff";
        const stroke = i === 0 ? "#4338ca" : i === labels.length - 1 ? "#047857" : "#6366f1";
        const textFill = i === 0 || i === labels.length - 1 ? "#ffffff" : "#1e1b4b";
        parts.push(`<rect x="${x}" y="${y}" width="${boxW}" height="${boxH}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`);
        parts.push(
          `<text x="${x + boxW / 2}" y="${y + boxH / 2 + 5}" text-anchor="middle" font-size="14" font-weight="600" fill="${textFill}">${escapeHtml(lbl)}</text>`
        );
        if (i < labels.length - 1) {
          const y1 = y + boxH;
          const y2 = y1 + gap - 4;
          parts.push(`<line x1="${w / 2}" y1="${y1}" x2="${w / 2}" y2="${y2}" stroke="#64748b" stroke-width="2"/>`);
          parts.push(`<polygon points="${w / 2 - 5},${y2 - 4} ${w / 2 + 5},${y2 - 4} ${w / 2},${y2 + 4}" fill="#64748b"/>`);
        }
      });
      parts.push("</svg>");
      return parts.join("");
    }

    async function renderDiagramCode() {
      const code = codeEl.value.trim();
      if (!code) {
        previewBox.innerHTML = `<div class="muted small">Diagram visual akan tampil di sini setelah dibuat.</div>`;
        lastSvg = "";
        dlSvgBtn.disabled = true;
        dlPngBtn.disabled = true;
        return;
      }
      previewBox.innerHTML = `<div class="muted small">⏳ Merender diagram...</div>`;
      try {
        const mmd = await loadMermaid();
        mmd.initialize({
          startOnLoad: false,
          securityLevel: "loose",
          theme: "default",
          flowchart: { htmlLabels: false, curve: "basis" },
        });
        const id = `mytoolz_diag_${++renderCounter}`;
        const { svg } = await mmd.render(id, code);
        lastSvg = svg;
        previewBox.innerHTML = svg;
        dlSvgBtn.disabled = false;
        dlPngBtn.disabled = false;
      } catch {
        // Clean up any error node Mermaid v10 may leave in document.body
        qa("[id^='dmytoolz_diag_']").forEach((el) => el.remove());
        const fallbackSvg = buildOfflineFallbackSvg(code);
        lastSvg = fallbackSvg;
        previewBox.innerHTML = fallbackSvg;
        dlSvgBtn.disabled = false;
        dlPngBtn.disabled = false;
      }
    }

    genBtn.addEventListener("click", async () => {
      const text = promptEl.value.trim();
      if (text.length < 4) return showToast("Masukkan topik atau daftar poin minimal 4 karakter.", "error");
      genBtn.disabled = true;
      genBtn.textContent = "⏳ Membuat diagram...";
      try {
        const res = await fetch("/api/study/diagram", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text,
            diagram_type: diagType,
            ...getGeminiPayload(),
          }),
        });
        if (!res.ok) throw new Error(await parseErrorResponse(res));
        const data = await res.json();
        codeEl.value = data.mermaid_code || "";
        codeEl.dispatchEvent(new Event("input", { bubbles: true }));
        await renderDiagramCode();
        showToast(
          data.engine === "gemini" ? `Diagram dibuat dengan Gemini (${data.model})!` : "Diagram siap diunduh!",
          "success"
        );
      } catch (err) {
        showToast(err.message || "Gagal membuat diagram.", "error");
      } finally {
        genBtn.disabled = false;
        genBtn.textContent = "✨ Buat Diagram Otomatis";
      }
    });

    renderBtn?.addEventListener("click", renderDiagramCode);

    dlSvgBtn?.addEventListener("click", () => {
      if (!lastSvg) return;
      triggerDownload(new Blob([lastSvg], { type: "image/svg+xml;charset=utf-8" }), `diagram-${diagType}.svg`);
      showToast("Diagram SVG diunduh!", "success");
    });

    dlPngBtn?.addEventListener("click", () => {
      if (!lastSvg) return;
      const svgEl = previewBox.querySelector("svg");
      const rect = svgEl?.getBoundingClientRect();
      const w = Math.max(320, Math.round(rect?.width || 720));
      const h = Math.max(200, Math.round(rect?.height || 420));

      // Ensure explicit width/height attributes for crisp Image rasterization
      const parser = new DOMParser();
      const doc = parser.parseFromString(lastSvg, "image/svg+xml");
      const root = doc.documentElement;
      if (!root.getAttribute("xmlns")) root.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      root.setAttribute("width", String(w));
      root.setAttribute("height", String(h));
      const serialized = new XMLSerializer().serializeToString(root);
      const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(serialized)}`;

      const img = new Image();
      img.onload = () => {
        const scale = 2;
        const c = document.createElement("canvas");
        c.width = (w + 32) * scale;
        c.height = (h + 32) * scale;
        const cctx = c.getContext("2d");
        cctx.fillStyle = "#ffffff";
        cctx.fillRect(0, 0, c.width, c.height);
        cctx.scale(scale, scale);
        cctx.drawImage(img, 16, 16, w, h);
        c.toBlob((blob) => {
          if (!blob) return showToast("Gagal mengonversi diagram ke PNG.", "error");
          triggerDownload(blob, `diagram-${diagType}.png`);
          showToast("Diagram PNG diunduh!", "success");
        }, "image/png");
      };
      img.onerror = () => showToast("Gagal merender PNG — silakan gunakan unduh SVG.", "error");
      img.src = dataUrl;
    });
  }

  /* ==================== 5. TEXT DIFF CHECKER ==================== */
  function initDiffChecker() {
    const leftEl = q("#diffLeftArea");
    const rightEl = q("#diffRightArea");
    const statsBar = q("#diffStatsBar");
    const swapBtn = q("#diffSwapBtn");
    const runBtn = q("#diffRunBtn");
    const outBox = q("#diffOutputBox");
    if (!leftEl || !rightEl || !runBtn || !outBox) return;

    function tokenize(str) {
      return str.match(/\S+|\s+/g) || [];
    }

    function lcsDiff(a, b) {
      const m = a.length;
      const n = b.length;
      // Guard against huge DP tables (fallback to line-level diff if > 1600 tokens)
      if (m * n > 2500000) {
        const aLines = a.join("").split("\n");
        const bLines = b.join("").split("\n");
        const ops = [];
        const maxL = Math.max(aLines.length, bLines.length);
        for (let i = 0; i < maxL; i++) {
          if (aLines[i] === bLines[i]) {
            ops.push({ type: "eq", val: (aLines[i] || "") + "\n" });
          } else {
            if (aLines[i] !== undefined) ops.push({ type: "del", val: aLines[i] + "\n" });
            if (bLines[i] !== undefined) ops.push({ type: "add", val: bLines[i] + "\n" });
          }
        }
        return ops;
      }

      const dp = Array.from({ length: m + 1 }, () => new Int32Array(n + 1));
      for (let i = m - 1; i >= 0; i--) {
        for (let j = n - 1; j >= 0; j--) {
          if (a[i] === b[j]) dp[i][j] = dp[i + 1][j + 1] + 1;
          else dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
        }
      }
      const ops = [];
      let i = 0;
      let j = 0;
      while (i < m && j < n) {
        if (a[i] === b[j]) {
          ops.push({ type: "eq", val: a[i++] });
          j++;
        } else if (dp[i + 1][j] >= dp[i][j + 1]) {
          ops.push({ type: "del", val: a[i++] });
        } else {
          ops.push({ type: "add", val: b[j++] });
        }
      }
      while (i < m) ops.push({ type: "del", val: a[i++] });
      while (j < n) ops.push({ type: "add", val: b[j++] });
      return ops;
    }

    function runDiff() {
      const left = leftEl.value;
      const right = rightEl.value;
      if (!left.trim() && !right.trim()) {
        return showToast("Masukkan dua teks yang ingin dibandingkan.", "error");
      }
      const ops = lcsDiff(tokenize(left), tokenize(right));
      let addedWords = 0;
      let deletedWords = 0;
      let sameWords = 0;

      const html = ops
        .map((op) => {
          const isWord = /\S/.test(op.val);
          if (op.type === "add") {
            if (isWord) addedWords++;
            return `<ins class="diff-add">${escapeHtml(op.val)}</ins>`;
          }
          if (op.type === "del") {
            if (isWord) deletedWords++;
            return `<del class="diff-del">${escapeHtml(op.val)}</del>`;
          }
          if (isWord) sameWords++;
          return escapeHtml(op.val);
        })
        .join("");

      const denom = sameWords + Math.max(addedWords, deletedWords);
      const sim = denom > 0 ? Math.round((sameWords / denom) * 100) : 100;

      statsBar.innerHTML = `
        <span class="badge badge-success">+${addedWords} kata ditambah</span>
        <span class="badge" style="background:rgba(239,68,68,0.14);color:#dc2626;">-${deletedWords} kata dihapus</span>
        <span class="badge badge-muted">${sim}% mirip</span>
      `;
      outBox.innerHTML = html || `<span class="muted">Kedua teks identik.</span>`;
      outBox.classList.remove("hidden");
    }

    runBtn.addEventListener("click", runDiff);
    swapBtn?.addEventListener("click", () => {
      const tmp = leftEl.value;
      leftEl.value = rightEl.value;
      rightEl.value = tmp;
      leftEl.dispatchEvent(new Event("input", { bubbles: true }));
      rightEl.dispatchEvent(new Event("input", { bubbles: true }));
      if (!outBox.classList.contains("hidden")) runDiff();
    });
  }

  /* ==================== 6. QUICK STATS, UNIT CONVERTER & HIJRI CALENDAR ==================== */
  function initStatConverter() {
    const tabBtns = qa("#panel-stat-converter [data-sc-tab]");
    const tabStats = q("#scTabStats");
    const tabUnits = q("#scTabUnits");
    const tabHijri = q("#scTabHijri");
    if (!tabStats || !tabUnits || !tabHijri) return;

    tabBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.scTab;
        tabBtns.forEach((b) => b.classList.toggle("active", b === btn));
        tabStats.classList.toggle("hidden", target !== "stats");
        tabUnits.classList.toggle("hidden", target !== "units");
        tabHijri.classList.toggle("hidden", target !== "hijri");
      });
    });

    /* --- 6a. Descriptive Statistics --- */
    const statInput = q("#statDataInput");
    const statGrid = q("#statResultGrid");
    const statCopyBtn = q("#statCopyBtn");
    let lastSummaryText = "";

    function parseNumbers(raw) {
      const txt = (raw || "").trim();
      if (!txt) return [];
      // If separated by newlines/tabs/semicolons (e.g. Excel column) and has decimal commas like 85,5
      const hasMultiLineOrSemi = /[\n\r\t;]/.test(txt);
      const tokens = hasMultiLineOrSemi
        ? txt.split(/[\s;]+/).map((t) => t.replace(/,(\d)/g, ".$1"))
        : txt.split(/[\s,;]+/);
      return tokens
        .map((t) => Number(t.replace(/[^\d.+-eE]/g, "")))
        .filter((n) => Number.isFinite(n));
    }

    function fmtNum(v) {
      if (!Number.isFinite(v)) return "—";
      return Number.isInteger(v) ? String(v) : Number(v.toFixed(4)).toString();
    }

    function quantile(sorted, p) {
      const pos = (sorted.length - 1) * p;
      const base = Math.floor(pos);
      const rest = pos - base;
      if (sorted[base + 1] !== undefined) {
        return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
      }
      return sorted[base];
    }

    function updateStats() {
      const nums = parseNumbers(statInput.value);
      if (!nums.length) {
        statGrid.innerHTML = `<div class="muted small" style="grid-column:1/-1;">Masukkan minimal 1 angka untuk menghitung statistik secara otomatis.</div>`;
        lastSummaryText = "";
        return;
      }
      const n = nums.length;
      const sorted = [...nums].sort((a, b) => a - b);
      const sum = nums.reduce((a, b) => a + b, 0);
      const mean = sum / n;
      const median = quantile(sorted, 0.5);
      const q1 = quantile(sorted, 0.25);
      const q3 = quantile(sorted, 0.75);
      const iqr = q3 - q1;
      const min = sorted[0];
      const max = sorted[n - 1];
      const range = max - min;

      // Mode
      const freq = new Map();
      let maxF = 0;
      nums.forEach((x) => {
        const c = (freq.get(x) || 0) + 1;
        freq.set(x, c);
        if (c > maxF) maxF = c;
      });
      const modes = [...freq.entries()].filter(([, c]) => c === maxF).map(([v]) => v);
      const modeStr = maxF === 1 ? "Tidak ada" : `${modes.slice(0, 3).map(fmtNum).join(", ")} (×${maxF})`;

      const sumSq = nums.reduce((acc, x) => acc + (x - mean) ** 2, 0);
      const varPop = sumSq / n;
      const sdPop = Math.sqrt(varPop);
      const varSample = n > 1 ? sumSq / (n - 1) : 0;
      const sdSample = Math.sqrt(varSample);

      const rows = [
        ["Jumlah Data (N)", String(n)],
        ["Total (Σx)", fmtNum(sum)],
        ["Rata-rata (Mean)", fmtNum(mean)],
        ["Median (Q2)", fmtNum(median)],
        ["Modus", modeStr],
        ["Min / Max", `${fmtNum(min)} / ${fmtNum(max)}`],
        ["Rentang (Range)", fmtNum(range)],
        ["SD Sampel (s)", n > 1 ? fmtNum(sdSample) : "—"],
        ["Varians Sampel (s²)", n > 1 ? fmtNum(varSample) : "—"],
        ["SD Populasi (σ)", fmtNum(sdPop)],
        ["Kuartil Q1 / Q3", `${fmtNum(q1)} / ${fmtNum(q3)}`],
        ["IQR (Q3 - Q1)", fmtNum(iqr)],
      ];

      statGrid.innerHTML = rows
        .map(([lbl, val]) => `<div class="sync-stat"><span>${escapeHtml(lbl)}</span><strong>${escapeHtml(val)}</strong></div>`)
        .join("");

      lastSummaryText = rows.map(([l, v]) => `${l}: ${v}`).join("\n");
    }

    statInput.addEventListener("input", updateStats);
    statCopyBtn?.addEventListener("click", () => {
      if (!lastSummaryText) return showToast("Belum ada data angka untuk disalin.", "info");
      navigator.clipboard.writeText(lastSummaryText);
      showToast("Ringkasan statistik disalin!", "success");
    });
    updateStats();

    /* --- 6b. Unit Converter --- */
    const catSel = q("#unitCatSelect");
    const valIn = q("#unitValInput");
    const fromSel = q("#unitFromSelect");
    const toSel = q("#unitToSelect");
    const unitOut = q("#unitResultBanner");

    const UNITS = {
      data: [
        { id: "B", label: "Byte (B)", factor: 1 },
        { id: "KB", label: "Kilobyte (KB)", factor: 1024 },
        { id: "MB", label: "Megabyte (MB)", factor: 1024 ** 2 },
        { id: "GB", label: "Gigabyte (GB)", factor: 1024 ** 3 },
        { id: "TB", label: "Terabyte (TB)", factor: 1024 ** 4 },
      ],
      length: [
        { id: "mm", label: "Milimeter (mm)", factor: 0.001 },
        { id: "cm", label: "Sentimeter (cm)", factor: 0.01 },
        { id: "m", label: "Meter (m)", factor: 1 },
        { id: "km", label: "Kilometer (km)", factor: 1000 },
        { id: "in", label: "Inci (in)", factor: 0.0254 },
        { id: "ft", label: "Kaki (ft)", factor: 0.3048 },
      ],
      weight: [
        { id: "mg", label: "Miligram (mg)", factor: 0.000001 },
        { id: "g", label: "Gram (g)", factor: 0.001 },
        { id: "kg", label: "Kilogram (kg)", factor: 1 },
        { id: "ton", label: "Ton (t)", factor: 1000 },
        { id: "lb", label: "Pon (lb)", factor: 0.45359237 },
      ],
      temp: [
        { id: "C", label: "Celcius (°C)" },
        { id: "F", label: "Fahrenheit (°F)" },
        { id: "K", label: "Kelvin (K)" },
      ],
      time: [
        { id: "s", label: "Detik", factor: 1 },
        { id: "m", label: "Menit", factor: 60 },
        { id: "h", label: "Jam", factor: 3600 },
        { id: "d", label: "Hari", factor: 86400 },
      ],
    };

    function populateUnits() {
      const list = UNITS[catSel.value] || UNITS.data;
      const opts = list.map((u) => `<option value="${u.id}">${u.label}</option>`).join("");
      fromSel.innerHTML = opts;
      toSel.innerHTML = opts;
      if (list.length > 1) {
        fromSel.selectedIndex = Math.min(2, list.length - 1);
        toSel.selectedIndex = Math.min(1, list.length - 1);
      }
      convertUnits();
    }

    function convertUnits() {
      const v = Number(valIn.value);
      if (!Number.isFinite(v)) {
        unitOut.textContent = "Masukkan angka valid.";
        return;
      }
      const cat = catSel.value;
      const fId = fromSel.value;
      const tId = toSel.value;
      let res = v;
      if (cat === "temp") {
        let c = v;
        if (fId === "F") c = ((v - 32) * 5) / 9;
        else if (fId === "K") c = v - 273.15;
        if (tId === "C") res = c;
        else if (tId === "F") res = (c * 9) / 5 + 32;
        else if (tId === "K") res = c + 273.15;
      } else {
        const list = UNITS[cat] || [];
        const fUnit = list.find((u) => u.id === fId);
        const tUnit = list.find((u) => u.id === tId);
        if (fUnit && tUnit) res = (v * fUnit.factor) / tUnit.factor;
      }
      const pretty = Math.abs(res) >= 0.0001 && Math.abs(res) < 1e12 ? Number(res.toFixed(6)).toString() : res.toExponential(4);
      unitOut.innerHTML = `<strong>${escapeHtml(String(v))} ${escapeHtml(fId)}</strong> = <strong>${escapeHtml(pretty)} ${escapeHtml(tId)}</strong>`;
    }

    catSel.addEventListener("change", populateUnits);
    valIn.addEventListener("input", convertUnits);
    fromSel.addEventListener("change", convertUnits);
    toSel.addEventListener("change", convertUnits);
    populateUnits();

    /* --- 6c. Masehi <-> Hijriah Calendar --- */
    const gregIn = q("#hijriGregInput");
    const hijriRes = q("#hijriResultBox");
    const hDayIn = q("#hijriDayIn");
    const hMonthIn = q("#hijriMonthIn");
    const hYearIn = q("#hijriYearIn");
    const hToGregRes = q("#hijriToGregBox");

    const HIJRI_MONTHS = [
      "Muharram", "Safar", "Rabiul Awal", "Rabiul Akhir",
      "Jumadil Awal", "Jumadil Akhir", "Rajab", "Syaban",
      "Ramadan", "Syawal", "Zulkaidah", "Zulhijah",
    ];

    function getHijriParts(dateObj) {
      try {
        const fmt = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura", {
          day: "numeric",
          month: "numeric",
          year: "numeric",
          timeZone: "UTC",
        });
        const parts = fmt.formatToParts(dateObj);
        const day = Number(parts.find((p) => p.type === "day")?.value);
        const month = Number(parts.find((p) => p.type === "month")?.value);
        const year = Number(parts.find((p) => p.type === "year")?.value);
        if (day && month && year) return { day, month, year };
      } catch {
        /* fallback below */
      }
      // Tabular Islamic fallback
      const jd = Math.floor(dateObj.getTime() / 86400000) + 2440588;
      const l = jd - 1948440 + 10632;
      const n = Math.floor((l - 1) / 10631);
      const l2 = l - 10631 * n + 354;
      const j = Math.floor((10985 - l2) / 5316) * Math.floor((50 * l2) / 17719) + Math.floor(l2 / 5670) * Math.floor((43 * l2) / 15238);
      const l3 = l2 - Math.floor((30 - j) / 15) * Math.floor((17719 * j) / 50) - Math.floor(j / 16) * Math.floor((15238 * j) / 43) + 29;
      const month = Math.floor((24 * l3) / 709);
      const day = l3 - Math.floor((709 * month) / 24);
      const year = 30 * n + j - 30;
      return { day, month, year };
    }

    function updateGregToHijri() {
      const val = gregIn.value;
      if (!val) return;
      const [y, m, d] = val.split("-").map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
      const h = getHijriParts(dt);
      const weekday = new Intl.DateTimeFormat("id-ID", { weekday: "long", timeZone: "UTC" }).format(dt);
      const mName = HIJRI_MONTHS[(h.month - 1) % 12] || `Bulan ${h.month}`;
      hijriRes.innerHTML = `🌙 <strong>${weekday}, ${h.day} ${mName} ${h.year} H</strong>`;
    }

    function hijriApproxUtcMs(y, m, d) {
      // Tabular Islamic to Julian Day -> UTC ms
      const jd =
        Math.floor((11 * y + 3) / 30) +
        354 * y +
        30 * m -
        Math.floor((m - 1) / 2) +
        d +
        1948440 -
        385;
      return (jd - 2440588) * 86400000 + 43200000;
    }

    function updateHijriToGreg() {
      const d = Math.max(1, Math.min(30, Number(hDayIn.value) || 1));
      const m = Math.max(1, Math.min(12, Number(hMonthIn.value) || 1));
      const y = Math.max(1300, Math.min(1600, Number(hYearIn.value) || 1448));
      const baseMs = hijriApproxUtcMs(y, m, d);
      let matched = new Date(baseMs);
      for (let offset = 0; offset <= 15; offset++) {
        const candidates = offset === 0 ? [0] : [offset, -offset];
        let found = false;
        for (const off of candidates) {
          const probe = new Date(baseMs + off * 86400000);
          const p = getHijriParts(probe);
          if (p.year === y && p.month === m && p.day === d) {
            matched = probe;
            found = true;
            break;
          }
        }
        if (found) break;
      }
      const formatted = new Intl.DateTimeFormat("id-ID", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }).format(matched);
      hToGregRes.innerHTML = `📅 <strong>${formatted}</strong>`;
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    if (!gregIn.value) gregIn.value = todayIso;
    gregIn.addEventListener("change", updateGregToHijri);
    [hDayIn, hMonthIn, hYearIn].forEach((el) => {
      el?.addEventListener("input", updateHijriToGreg);
      el?.addEventListener("change", updateHijriToGreg);
    });
    updateGregToHijri();
    updateHijriToGreg();
  }

  /* ==================== 7. EXAM / THESIS / DEADLINE COUNTDOWN ==================== */
  function initCountdownTool() {
    const STORAGE_KEY = "mytool_countdowns_v1";
    const form = q("#cdForm");
    const titleIn = q("#cdTitleInput");
    const dateIn = q("#cdDateInput");
    const timeIn = q("#cdTimeInput");
    const tagSel = q("#cdTagSelect");
    const progIn = q("#cdProgressInput");
    const progVal = q("#cdProgressVal");
    const countBadge = q("#cdCountBadge");
    const listEl = q("#cdList");
    if (!form || !listEl) return;

    let items = [];
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      if (Array.isArray(parsed)) items = parsed;
    } catch {
      items = [];
    }

    // Default target date: +7 days
    if (dateIn && !dateIn.value) {
      const nextWeek = new Date(Date.now() + 7 * 86400000);
      dateIn.value = nextWeek.toISOString().slice(0, 10);
    }

    progIn?.addEventListener("input", () => {
      if (progVal) progVal.textContent = progIn.value;
    });

    function persist() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
      } catch {
        /* ignore */
      }
    }

    function formatRemaining(targetMs) {
      const diff = targetMs - Date.now();
      if (diff <= 0) {
        return { d: 0, h: 0, m: 0, s: 0, urgent: "passed" };
      }
      const sec = Math.floor(diff / 1000);
      const d = Math.floor(sec / 86400);
      const h = Math.floor((sec % 86400) / 3600);
      const m = Math.floor((sec % 3600) / 60);
      const s = sec % 60;
      const urgent = d < 3 ? "high" : d < 14 ? "med" : "ok";
      return { d, h, m, s, urgent };
    }

    function render() {
      const now = Date.now();
      const sorted = [...items].sort((a, b) => {
        const ta = new Date(a.targetIso).getTime();
        const tb = new Date(b.targetIso).getTime();
        const aPast = ta <= now;
        const bPast = tb <= now;
        if (aPast !== bPast) return aPast ? 1 : -1;
        return ta - tb;
      });
      if (countBadge) countBadge.textContent = String(sorted.length);

      if (!sorted.length) {
        listEl.innerHTML = `<div class="muted small" style="padding: 12px 0;">Belum ada target ujian atau deadline. Tambahkan di formulir sebelah kiri!</div>`;
        return;
      }

      listEl.innerHTML = sorted
        .map((it) => {
          const targetMs = new Date(it.targetIso).getTime();
          const rem = formatRemaining(targetMs);
          const dateLabel = new Date(targetMs).toLocaleString("id-ID", {
            weekday: "short",
            day: "numeric",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          });
          const gridCls = rem.urgent === "high" ? "is-urgent" : rem.urgent === "passed" ? "is-passed" : "";
          const statusTag =
            rem.urgent === "passed"
              ? `<span class="badge badge-muted">Selesai / Lewat</span>`
              : rem.urgent === "high"
              ? `<span class="badge" style="background:rgba(239,68,68,0.14);color:#dc2626;">🔥 Mendesak</span>`
              : "";
          return `
            <div class="cd-card">
              <div class="cd-card-top">
                <div style="min-width:0;">
                  <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                    <span class="badge badge-muted">${escapeHtml(it.tag || "Target")}</span>
                    ${statusTag}
                    <strong style="font-size:0.95rem;">${escapeHtml(it.title)}</strong>
                  </div>
                  <div class="muted tiny" style="margin-top:2px;">📅 ${escapeHtml(dateLabel)}</div>
                </div>
                <button type="button" class="mini-btn danger" data-cd-del="${escapeHtml(it.id)}" title="Hapus">✕</button>
              </div>
              <div class="cd-timer-grid ${gridCls}" data-cd-timer="${escapeHtml(it.id)}">
                <div class="cd-unit"><strong data-cd-u="d">${rem.d}</strong><span>Hari</span></div>
                <div class="cd-unit"><strong data-cd-u="h">${String(rem.h).padStart(2, "0")}</strong><span>Jam</span></div>
                <div class="cd-unit"><strong data-cd-u="m">${String(rem.m).padStart(2, "0")}</strong><span>Menit</span></div>
                <div class="cd-unit"><strong data-cd-u="s">${String(rem.s).padStart(2, "0")}</strong><span>Detik</span></div>
              </div>
              <div class="cd-prog-row">
                <span class="tiny muted">Kesiapan: <strong data-cd-plbl="${escapeHtml(it.id)}">${Number(it.progress || 0)}%</strong></span>
                <input type="range" min="0" max="100" step="5" value="${Number(it.progress || 0)}" data-cd-prog="${escapeHtml(it.id)}" style="flex:1;accent-color:var(--primary);" />
              </div>
            </div>`;
        })
        .join("");
    }

    function tickTimers(force = false) {
      if (!items.length) return;
      if (!force && (document.hidden || !q("#panel-countdown")?.classList.contains("active"))) return;
      items.forEach((it) => {
        const box = listEl.querySelector(`[data-cd-timer="${CSS.escape(it.id)}"]`);
        if (!box) return;
        const rem = formatRemaining(new Date(it.targetIso).getTime());
        const dEl = box.querySelector('[data-cd-u="d"]');
        const hEl = box.querySelector('[data-cd-u="h"]');
        const mEl = box.querySelector('[data-cd-u="m"]');
        const sEl = box.querySelector('[data-cd-u="s"]');
        if (dEl) dEl.textContent = String(rem.d);
        if (hEl) hEl.textContent = String(rem.h).padStart(2, "0");
        if (mEl) mEl.textContent = String(rem.m).padStart(2, "0");
        if (sEl) sEl.textContent = String(rem.s).padStart(2, "0");
      });
    }

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const title = titleIn.value.trim();
      const dateStr = dateIn.value;
      const timeStr = timeIn.value || "09:00";
      if (!title || !dateStr) return showToast("Isi nama agenda dan tanggal target.", "error");
      const targetIso = `${dateStr}T${timeStr}:00`;
      items.push({
        id: `cd_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title,
        targetIso,
        tag: tagSel?.value || "UTS",
        progress: Number(progIn?.value || 0),
      });
      persist();
      titleIn.value = "";
      titleIn.dispatchEvent(new Event("input", { bubbles: true }));
      render();
      showToast(`Countdown "${title}" ditambahkan!`, "success");
    });

    listEl.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-cd-del]");
      if (!btn) return;
      const id = btn.dataset.cdDel;
      items = items.filter((it) => it.id !== id);
      persist();
      render();
    });

    listEl.addEventListener("input", (e) => {
      const slider = e.target.closest("[data-cd-prog]");
      if (!slider) return;
      const id = slider.dataset.cdProg;
      const item = items.find((it) => it.id === id);
      if (!item) return;
      item.progress = Number(slider.value);
      const lbl = listEl.querySelector(`[data-cd-plbl="${CSS.escape(id)}"]`);
      if (lbl) lbl.textContent = `${item.progress}%`;
      persist();
    });

    render();
    setInterval(() => tickTimers(false), 1000);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && q("#panel-countdown")?.classList.contains("active")) tickTimers(true);
    });
    window.addEventListener("mytool:panel-change", (ev) => {
      if (ev.detail?.toolId === "countdown") tickTimers(true);
    });
  }

  /* ==================== 8. CLEAN TABLE MAKER (CSV / EXCEL -> MD / HTML / PNG) ==================== */
  function initTableMaker() {
    const fileIn = q("#tblCsvFileInput");
    const uploadBtn = q("#tblUploadCsvBtn");
    const sampleBtn = q("#tblSampleBtn");
    const rawEl = q("#tblRawInput");
    const copyMdBtn = q("#tblCopyMdBtn");
    const copyHtmlBtn = q("#tblCopyHtmlBtn");
    const dlPngBtn = q("#tblDlPngBtn");
    const toNotesBtn = q("#tblToNotesBtn");
    const previewWrap = q("#tblPreviewWrap");
    if (!rawEl || !previewWrap) return;

    let parsedRows = [];

    function detectDelimiter(text) {
      const firstLine = text.split(/\r?\n/).find((l) => l.trim()) || "";
      if (firstLine.includes("\t")) return "\t";
      const commas = (firstLine.match(/,/g) || []).length;
      const semis = (firstLine.match(/;/g) || []).length;
      return semis > commas ? ";" : ",";
    }

    function parseDelimited(text) {
      const clean = (text || "").trim();
      if (!clean) return [];
      const delim = detectDelimiter(clean);
      const rows = [];
      let row = [];
      let cell = "";
      let inQuotes = false;

      for (let i = 0; i < clean.length; i++) {
        const ch = clean[i];
        const next = clean[i + 1];
        if (inQuotes) {
          if (ch === '"' && next === '"') {
            cell += '"';
            i++;
          } else if (ch === '"') {
            inQuotes = false;
          } else {
            cell += ch;
          }
        } else if (ch === '"') {
          inQuotes = true;
        } else if (ch === delim) {
          row.push(cell.trim());
          cell = "";
        } else if (ch === "\n" || ch === "\r") {
          if (ch === "\r" && next === "\n") i++;
          row.push(cell.trim());
          if (row.some((c) => c !== "")) rows.push(row);
          row = [];
          cell = "";
        } else {
          cell += ch;
        }
      }
      row.push(cell.trim());
      if (row.some((c) => c !== "")) rows.push(row);

      const cols = Math.max(...rows.map((r) => r.length), 0);
      return rows.map((r) => {
        const padded = [...r];
        while (padded.length < cols) padded.push("");
        return padded;
      });
    }

    function buildMarkdown(rows) {
      if (!rows.length) return "";
      const head = rows[0];
      const sep = head.map(() => "---");
      const body = rows.slice(1);
      const fmt = (r) => `| ${r.map((c) => c.replace(/\|/g, "\\|")).join(" | ")} |`;
      return [fmt(head), fmt(sep), ...body.map(fmt)].join("\n");
    }

    function buildHtmlTable(rows) {
      if (!rows.length) return "";
      const ths = rows[0].map((c) => `<th>${escapeHtml(c)}</th>`).join("");
      const trs = rows
        .slice(1)
        .map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join("")}</tr>`)
        .join("\n    ");
      return `<table class="clean-table">\n  <thead><tr>${ths}</tr></thead>\n  <tbody>\n    ${trs}\n  </tbody>\n</table>`;
    }

    function renderTable() {
      parsedRows = parseDelimited(rawEl.value);
      if (!parsedRows.length) {
        previewWrap.innerHTML = `<div class="muted small">Tempel data di atas untuk melihat pratinjau tabel otomatis.</div>`;
        return;
      }
      previewWrap.innerHTML = buildHtmlTable(parsedRows);
    }

    function exportTablePng() {
      if (!parsedRows.length) return showToast("Tempel data tabel terlebih dahulu.", "error");
      const scale = 2;
      const font = "14px system-ui, -apple-system, 'Segoe UI', sans-serif";
      const boldFont = "700 14px system-ui, -apple-system, 'Segoe UI', sans-serif";
      const probe = document.createElement("canvas").getContext("2d");
      const cols = parsedRows[0].length;
      const colWidths = Array(cols).fill(90);

      parsedRows.forEach((row, rIdx) => {
        probe.font = rIdx === 0 ? boldFont : font;
        row.forEach((cell, cIdx) => {
          const w = Math.min(320, Math.ceil(probe.measureText(cell || "").width) + 28);
          if (w > colWidths[cIdx]) colWidths[cIdx] = w;
        });
      });

      const pad = 20;
      const rowH = 38;
      const totalW = colWidths.reduce((a, b) => a + b, 0) + pad * 2;
      const totalH = parsedRows.length * rowH + pad * 2;

      const c = document.createElement("canvas");
      c.width = totalW * scale;
      c.height = totalH * scale;
      const ctx = c.getContext("2d");
      ctx.scale(scale, scale);

      // Background
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, totalW, totalH);

      parsedRows.forEach((row, rIdx) => {
        const y = pad + rIdx * rowH;
        const isHead = rIdx === 0;
        ctx.fillStyle = isHead ? "#4f46e5" : rIdx % 2 === 0 ? "#f8fafc" : "#ffffff";
        ctx.fillRect(pad, y, totalW - pad * 2, rowH);

        let x = pad;
        row.forEach((cell, cIdx) => {
          const cw = colWidths[cIdx];
          ctx.strokeStyle = isHead ? "#4338ca" : "#e2e8f0";
          ctx.lineWidth = 1;
          ctx.strokeRect(x, y, cw, rowH);

          ctx.font = isHead ? boldFont : font;
          ctx.fillStyle = isHead ? "#ffffff" : "#0f172a";
          ctx.textBaseline = "middle";
          let txt = String(cell || "");
          while (txt.length > 3 && ctx.measureText(txt).width > cw - 20) {
            txt = txt.slice(0, -2) + "…";
          }
          ctx.fillText(txt, x + 12, y + rowH / 2);
          x += cw;
        });
      });

      c.toBlob((blob) => {
        if (!blob) return showToast("Gagal membuat PNG tabel.", "error");
        triggerDownload(blob, "tabel-mytoolz.png");
        showToast("Gambar PNG tabel diunduh!", "success");
      }, "image/png");
    }

    uploadBtn?.addEventListener("click", () => fileIn?.click());
    fileIn?.addEventListener("change", async () => {
      const f = fileIn.files?.[0];
      fileIn.value = "";
      if (!f) return;
      rawEl.value = await f.text();
      rawEl.dispatchEvent(new Event("input", { bubbles: true }));
      renderTable();
      showToast(`File ${f.name} dimuat ke tabel!`, "success");
    });

    sampleBtn?.addEventListener("click", () => {
      rawEl.value = [
        "Mata Kuliah,SKS,UTS,UAS,Nilai Akhir",
        "Algoritma & Struktur Data,3,88,92,A",
        "Basis Data Lanjut,3,84,86,A-",
        "Jaringan Komputer,2,80,84,B+",
        "Metodologi Penelitian,2,90,94,A",
      ].join("\n");
      rawEl.dispatchEvent(new Event("input", { bubbles: true }));
      renderTable();
    });

    rawEl.addEventListener("input", renderTable);

    copyMdBtn?.addEventListener("click", () => {
      const md = buildMarkdown(parsedRows);
      if (!md) return showToast("Belum ada data tabel untuk disalin.", "info");
      navigator.clipboard.writeText(md);
      showToast("Tabel Markdown disalin!", "success");
    });

    copyHtmlBtn?.addEventListener("click", () => {
      const html = buildHtmlTable(parsedRows);
      if (!html) return showToast("Belum ada data tabel untuk disalin.", "info");
      navigator.clipboard.writeText(html);
      showToast("Kode HTML tabel disalin!", "success");
    });

    dlPngBtn?.addEventListener("click", exportTablePng);

    toNotesBtn?.addEventListener("click", () => {
      const md = buildMarkdown(parsedRows);
      if (!md) return showToast("Belum ada data tabel untuk dikirim.", "info");
      window.createSmartNote?.("Tabel Data", md, "Tugas");
    });
  }

  /* ==================== BOOTSTRAP (LAZY PER-TOOL INIT) ==================== */
  document.addEventListener("DOMContentLoaded", () => {
    const countEl = q("#toolCountLabel");
    if (countEl) {
      const totalCards = qa("#dashboardGrid .tool-card").length;
      if (totalCards > 0) countEl.textContent = `${totalCards} Hub • 46 fitur siap pakai`;
    }
    const reg = window.registerToolInit || ((_id, fn) => fn());
    reg("pdf-sign", initPdfSign);
    reg("pdf-security", initPdfSecurity);
    reg("zip-batch", initZipBatch);
    reg("diagram-maker", initDiagramMaker);
    reg("diff-checker", initDiffChecker);
    reg("stat-converter", initStatConverter);
    reg("countdown", initCountdownTool);
    reg("table-maker", initTableMaker);
  });
})();
