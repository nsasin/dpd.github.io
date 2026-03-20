/* ============================================================
   DPD Tracker — Frontend Logic
   ============================================================ */

(function () {
  "use strict";

  // ── State ────────────────────────────────────────────────
  let selectedFile = null;
  let allResults = [];

  // ── DOM refs ─────────────────────────────────────────────
  const fileInput     = document.getElementById("fileInput");
  const dropZone      = document.getElementById("dropZone");
  const fileInfo      = document.getElementById("fileInfo");
  const fileNameEl    = document.getElementById("fileName");
  const clearFileBtn  = document.getElementById("clearFile");
  const checkBtn      = document.getElementById("checkBtn");
  const hintText      = document.getElementById("hintText");
  const progressWrap  = document.getElementById("progressWrap");
  const progressLabel = document.getElementById("progressLabel");
  const progressBar   = document.getElementById("progressBar");
  const errorAlert    = document.getElementById("errorAlert");
  const errorMsg      = document.getElementById("errorMsg");
  const resultsSection = document.getElementById("resultsSection");
  const resultsSummary = document.getElementById("resultsSummary");
  const statsRow      = document.getElementById("statsRow");
  const resultsBody   = document.getElementById("resultsBody");
  const exportBtn     = document.getElementById("exportBtn");
  const searchInput   = document.getElementById("searchInput");
  const filterSelect  = document.getElementById("filterSelect");

  // ── File Handling ─────────────────────────────────────────
  dropZone.addEventListener("click", () => fileInput.click());

  dropZone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropZone.classList.add("drag-over");
  });
  dropZone.addEventListener("dragleave", () => dropZone.classList.remove("drag-over"));
  dropZone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropZone.classList.remove("drag-over");
    const file = e.dataTransfer.files[0];
    if (file) setFile(file);
  });

  fileInput.addEventListener("change", () => {
    if (fileInput.files[0]) setFile(fileInput.files[0]);
  });

  clearFileBtn.addEventListener("click", clearFile);

  function setFile(file) {
    if (!file.name.match(/\.(xlsx|xls)$/i)) {
      showError("Nieprawidłowy format. Wgraj plik .xlsx lub .xls");
      return;
    }
    selectedFile = file;
    fileNameEl.textContent = file.name;
    fileInfo.classList.remove("hidden");
    checkBtn.disabled = false;
    hintText.textContent = `${formatSize(file.size)} · Gotowy do sprawdzenia`;
    hideError();
  }

  function clearFile() {
    selectedFile = null;
    fileInput.value = "";
    fileInfo.classList.add("hidden");
    checkBtn.disabled = true;
    hintText.textContent = "Brak wybranego pliku";
  }

  function formatSize(bytes) {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  }

  // ── Check Button ──────────────────────────────────────────
  checkBtn.addEventListener("click", async () => {
    if (!selectedFile) return;
    await runCheck();
  });

  async function runCheck() {
    hideError();
    hideResults();
    showProgress("Wysyłanie pliku…");

    const formData = new FormData();
    formData.append("file", selectedFile);

    // Animate progress (indeterminate-style)
    let fakeProgress = 5;
    const progressTick = setInterval(() => {
      fakeProgress = Math.min(fakeProgress + Math.random() * 3, 85);
      setProgress(fakeProgress, "Pobieranie statusów z DPD…");
    }, 600);

    try {
      const response = await fetch("/api/check", {
        method: "POST",
        body: formData,
      });

      clearInterval(progressTick);

      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error || "Błąd serwera");
      }

      const data = await response.json();
      setProgress(100, "Gotowe!");

      setTimeout(() => {
        hideProgress();
        allResults = data.results;
        renderResults(data.results);
      }, 400);

    } catch (err) {
      clearInterval(progressTick);
      hideProgress();
      showError(err.message || "Nieoczekiwany błąd. Spróbuj ponownie.");
    }
  }

  // ── Progress ──────────────────────────────────────────────
  function showProgress(msg) {
    progressLabel.textContent = msg;
    progressBar.style.width = "0%";
    progressWrap.classList.remove("hidden");
  }
  function setProgress(pct, msg) {
    progressBar.style.width = pct + "%";
    if (msg) progressLabel.textContent = msg;
  }
  function hideProgress() {
    progressWrap.classList.add("hidden");
  }

  // ── Error ─────────────────────────────────────────────────
  function showError(msg) {
    errorMsg.textContent = msg;
    errorAlert.classList.remove("hidden");
  }
  function hideError() {
    errorAlert.classList.add("hidden");
  }

  // ── Results ───────────────────────────────────────────────
  function renderResults(results) {
    const total   = results.length;
    const errors  = results.filter((r) => r.error).length;
    const ok      = total - errors;

    // Summary text
    resultsSummary.textContent = `Sprawdzono ${total} przesyłek`;

    // Stats pills
    statsRow.innerHTML = `
      <div class="stat-pill stat-pill-total">
        <span class="stat-pill-count">${total}</span> Łącznie
      </div>
      <div class="stat-pill stat-pill-ok">
        <span class="stat-pill-count">${ok}</span> OK
      </div>
      ${errors > 0 ? `<div class="stat-pill stat-pill-error">
        <span class="stat-pill-count">${errors}</span> Błędów
      </div>` : ""}
    `;

    renderTable(results);
    resultsSection.classList.remove("hidden");
    resultsSection.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function renderTable(results) {
    resultsBody.innerHTML = "";

    if (results.length === 0) {
      resultsBody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:32px;color:var(--gray-400)">Brak wyników do wyświetlenia</td></tr>`;
      return;
    }

    results.forEach((r, i) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${i + 1}</td>
        <td><span class="tracking-num">${escHtml(r.tracking_number)}</span></td>
        <td>${statusBadge(r)}</td>
        <td><span class="date-cell">${escHtml(r.last_update)}</span></td>
        <td><span class="details-cell" title="${escHtml(r.details)}">${escHtml(r.details) || "—"}</span></td>
      `;
      resultsBody.appendChild(tr);
    });
  }

  function statusBadge(r) {
    let cls = "unknown";
    const s = r.status.toLowerCase();
    if (r.error || s.includes("błąd") || s.includes("nieprawidłowy")) {
      cls = "error";
    } else if (
      s.includes("doręczono") || s.includes("dostarczon") ||
      s.includes("odebrano") || s.includes("delivered")
    ) {
      cls = "ok";
    } else if (s.includes("w drodze") || s.includes("nadano") || s.includes("magazyn")) {
      cls = "ok";
    }
    return `<span class="status-badge ${cls}"><span class="status-dot"></span>${escHtml(r.status)}</span>`;
  }

  function hideResults() {
    resultsSection.classList.add("hidden");
  }

  // ── Search & Filter ───────────────────────────────────────
  searchInput.addEventListener("input", applyFilter);
  filterSelect.addEventListener("change", applyFilter);

  function applyFilter() {
    const query  = searchInput.value.toLowerCase().trim();
    const filter = filterSelect.value;

    let filtered = allResults.filter((r) => {
      if (filter === "ok" && r.error)  return false;
      if (filter === "error" && !r.error) return false;
      if (query) {
        const hay = (r.tracking_number + r.status + r.details).toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    renderTable(filtered);
  }

  // ── Export ────────────────────────────────────────────────
  exportBtn.addEventListener("click", async () => {
    try {
      const response = await fetch("/api/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ results: allResults }),
      });

      if (!response.ok) throw new Error("Błąd eksportu");

      const blob = await response.blob();
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement("a");
      a.href     = url;
      a.download = `dpd_statusy_${timestamp()}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      showError("Nie udało się pobrać pliku Excel: " + err.message);
    }
  });

  // ── Utils ─────────────────────────────────────────────────
  function escHtml(str) {
    if (!str) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function timestamp() {
    const d = new Date();
    return (
      d.getFullYear() +
      String(d.getMonth() + 1).padStart(2, "0") +
      String(d.getDate()).padStart(2, "0") +
      "_" +
      String(d.getHours()).padStart(2, "0") +
      String(d.getMinutes()).padStart(2, "0")
    );
  }
})();
