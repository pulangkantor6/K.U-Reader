const STORAGE_KEY = "ku_reader_data_v1";

// State aplikasi
let currentDate = new Date().toISOString().split("T")[0];
let activeFilter = "ALL";
let loadedImage = null;
let allData = loadAllData();

// Elemen DOM
const elDate = document.getElementById("activeDate");
const elImageInput = document.getElementById("imageInput");
const elImageToolbar = document.getElementById("imageToolbar");
const elCanvas = document.getElementById("previewCanvas");
const elPlaceholder = document.getElementById("placeholderText");
const elChkContrast = document.getElementById("chkHighContrast");
const elOcrStatus = document.getElementById("ocrStatus");
const elProgressFill = document.getElementById("progressFill");
const elStatusText = document.getElementById("statusText");
const elTableBody = document.getElementById("tableBody");
const elTotalNominal = document.getElementById("totalNominal");
const elTotalRows = document.getElementById("totalRows");

// Inisialisasi
elDate.value = currentDate;
renderTable();

// Register Service Worker untuk PWA
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

// Event Listeners
elDate.addEventListener("change", (e) => {
  currentDate = e.target.value;
  renderTable();
});

elImageInput.addEventListener("change", handleImageUpload);
elChkContrast.addEventListener("change", drawImageToCanvas);

document.getElementById("btnScanLeft").addEventListener("click", () => runOCR("left"));
document.getElementById("btnScanRight").addEventListener("click", () => runOCR("right"));
document.getElementById("btnScanFull").addEventListener("click", () => runOCR("full"));

document.getElementById("btnAddRow").addEventListener("click", () => {
  const rows = getRowsForCurrentDate();
  rows.push({ id: Date.now() + Math.random(), nominal: 0, customer: "", dmdt: activeFilter === "ALL" ? "1" : activeFilter });
  saveAllData();
  renderTable();
});

document.getElementById("btnClearDate").addEventListener("click", () => {
  if (confirm(`Hapus semua data pada tanggal ${currentDate}?`)) {
    delete allData[currentDate];
    saveAllData();
    renderTable();
  }
});

document.getElementById("btnExportExcel").addEventListener("click", exportToExcel);

document.querySelectorAll("#dmdtPills .pill").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("#dmdtPills .pill").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    activeFilter = btn.dataset.dmdt;
    renderTable();
  });
});

// Penyimpanan Lokal
function loadAllData() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
  } catch {
    return {};
  }
}

function saveAllData() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(allData));
}

function getRowsForCurrentDate() {
  if (!allData[currentDate]) allData[currentDate] = [];
  return allData[currentDate];
}

// Handling Gambar & Filter Hitam-Putih
function handleImageUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    const img = new Image();
    img.onload = () => {
      loadedImage = img;
      elPlaceholder.style.display = "none";
      elCanvas.style.display = "block";
      elImageToolbar.style.display = "flex";
      drawImageToCanvas();
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

function drawImageToCanvas() {
  if (!loadedImage) return;
  const ctx = elCanvas.getContext("2d");
  elCanvas.width = loadedImage.width;
  elCanvas.height = loadedImage.height;
  ctx.drawImage(loadedImage, 0, 0);

  if (elChkContrast.checked) {
    applyHighContrast(ctx, elCanvas.width, elCanvas.height);
  }
}

function applyHighContrast(ctx, width, height) {
  const imgData = ctx.getImageData(0, 0, width, height);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const avg = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const val = avg > 145 ? 255 : 0; // Threshold hitam-putih
    d[i] = val;
    d[i + 1] = val;
    d[i + 2] = val;
  }
  ctx.putImageData(imgData, 0, 0);
}

// Proses OCR Lokal (Tesseract.js) dengan Opsi Crop Kiri/Kanan
async function runOCR(mode) {
  if (!loadedImage) return;
  elOcrStatus.style.display = "flex";
  elProgressFill.style.width = "0%";
  elStatusText.textContent = "Mempersiapkan engine OCR lokal...";

  // Potong area sesuai pilihan
  const cropCanvas = document.createElement("canvas");
  const cropCtx = cropCanvas.getContext("2d");
  const w = elCanvas.width;
  const h = elCanvas.height;

  let sx = 0, sw = w;
  if (mode === "left") {
    sx = 0;
    sw = Math.floor(w / 2);
  } else if (mode === "right") {
    sx = Math.floor(w / 2);
    sw = Math.ceil(w / 2);
  }

  cropCanvas.width = sw;
  cropCanvas.height = h;
  cropCtx.drawImage(elCanvas, sx, 0, sw, h, 0, 0, sw, h);

  try {
    const result = await Tesseract.recognize(cropCanvas, "ind+eng", {
      logger: (m) => {
        if (m.status === "recognizing text") {
          const pct = Math.round(m.progress * 100);
          elProgressFill.style.width = `${pct}%`;
          elStatusText.textContent = `Membaca teks (${mode}): ${pct}%`;
        } else {
          elStatusText.textContent = m.status;
        }
      },
    });

    const parsedRows = parseOcrText(result.data.text);
    const currentRows = getRowsForCurrentDate();
    parsedRows.forEach((r) => currentRows.push(r));
    saveAllData();
    renderTable();

    elProgressFill.style.width = "100%";
    elStatusText.textContent = `Selesai! ${parsedRows.length} baris ditambahkan. Silakan periksa & edit jika ada yang meleset.`;
  } catch (err) {
    elStatusText.textContent = "Gagal membaca gambar: " + err.message;
  }
}

// Parser sederhana: Nominal di kiri | Nama Customer | Kode DMDT 1-8 di kanan
function parseOcrText(text) {
  const lines = text.split("\n").map((l) => l.trim()).filter((l) => l.length > 2);
  const results = [];

  lines.forEach((line) => {
    // Cari nominal angka di awal baris (misal: 500.000, 1,250,000, 150000)
    const nomMatch = line.match(/^[\d.,]+/);
    let nominal = 0;
    let rest = line;

    if (nomMatch) {
      const cleanNum = nomMatch[0].replace(/[.,]/g, "");
      nominal = parseInt(cleanNum, 10) || 0;
      rest = line.slice(nomMatch[0].length).trim();
    }

    // Cari kode DMDT (angka 1-8 atau tanda / di paling akhir baris)
    let dmdt = "1";
    const dmdtMatch = rest.match(/([1-8]|\/)\s*$/);
    if (dmdtMatch) {
      dmdt = dmdtMatch[1] === "/" ? "1" : dmdtMatch[1];
      rest = rest.slice(0, rest.length - dmdtMatch[0].length).trim();
    }

    if (nominal > 0 || rest.length > 0) {
      results.push({
        id: Date.now() + Math.random(),
        nominal,
        customer: rest || "(Perlu dicek)",
        dmdt,
      });
    }
  });

  return results;
}

// Render Tabel & Rekap
function renderTable() {
  const rows = getRowsForCurrentDate();
  const filtered = activeFilter === "ALL" ? rows : rows.filter((r) => String(r.dmdt) === String(activeFilter));

  elTableBody.innerHTML = "";
  let total = 0;

  filtered.forEach((row) => {
    total += Number(row.nominal) || 0;
    const tr = document.createElement("tr");

    tr.innerHTML = `
      <td><input type="number" value="${row.nominal}" data-field="nominal" /></td>
      <td><input type="text" value="${escapeHtml(row.customer)}" data-field="customer" /></td>
      <td>
        <select data-field="dmdt">
          ${[1, 2, 3, 4, 5, 6, 7, 8]
            .map((n) => `<option value="${n}" ${String(row.dmdt) === String(n) ? "selected" : ""}>${n}</option>`)
            .join("")}
        </select>
      </td>
      <td><button class="btn-del" title="Hapus baris">×</button></td>
    `;

    tr.querySelectorAll("input, select").forEach((inp) => {
      inp.addEventListener("change", (e) => {
        const field = e.target.dataset.field;
        row[field] = field === "nominal" ? Number(e.target.value) || 0 : e.target.value;
        saveAllData();
        updateSummary();
      });
    });

    tr.querySelector(".btn-del").addEventListener("click", () => {
      const idx = rows.findIndex((r) => r.id === row.id);
      if (idx !== -1) rows.splice(idx, 1);
      saveAllData();
      renderTable();
    });

    elTableBody.appendChild(tr);
  });

  elTotalNominal.textContent = formatRupiah(total);
  elTotalRows.textContent = filtered.length;
}

function updateSummary() {
  const rows = getRowsForCurrentDate();
  const filtered = activeFilter === "ALL" ? rows : rows.filter((r) => String(r.dmdt) === String(activeFilter));
  const total = filtered.reduce((acc, r) => acc + (Number(r.nominal) || 0), 0);
  elTotalNominal.textContent = formatRupiah(total);
  elTotalRows.textContent = filtered.length;
}

// Export Excel (.xlsx)
function exportToExcel() {
  const rows = getRowsForCurrentDate();
  const filtered = activeFilter === "ALL" ? rows : rows.filter((r) => String(r.dmdt) === String(activeFilter));

  if (filtered.length === 0) {
    alert("Belum ada data untuk diexport.");
    return;
  }

  const sheetData = filtered.map((r, i) => ({
    No: i + 1,
    Tanggal: currentDate,
    "Nominal (Rp)": Number(r.nominal) || 0,
    "Nama Customer": r.customer,
    "Kode DMDT": `DMDT ${r.dmdt}`,
  }));

  const ws = XLSX.utils.json_to_sheet(sheetData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Rekap");

  const labelFilter = activeFilter === "ALL" ? "Semua_DMDT" : `DMDT_${activeFilter}`;
  XLSX.writeFile(wb, `KU_Reader_${currentDate}_${labelFilter}.xlsx`);
}

function formatRupiah(num) {
  return "Rp " + Number(num || 0).toLocaleString("id-ID");
}

function escapeHtml(str) {
  return String(str).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
