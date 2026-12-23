import { cleanNominal, cleanDMDT, matchCustomer } from './ocrCleaner.js';

const STORAGE_DATA_KEY = 'ku_reader_data_by_date';
const STORAGE_MASTER_KEY = 'ku_reader_master_customers';

let currentScanMode = 'free';
let allData = loadAllData();

// --- Elemen DOM ---
const inputDate = document.getElementById('input-date');
const inputFile = document.getElementById('input-file');
const imageStage = document.getElementById('image-stage');
const previewImg = document.getElementById('preview-img');
const cropBox = document.getElementById('free-crop-box');
const resizeHandle = document.getElementById('resize-handle');
const btnScan = document.getElementById('btn-scan');
const btnAddManual = document.getElementById('btn-add-manual');
const statusBar = document.getElementById('status-bar');
const statusText = document.getElementById('status-text');
const filterDmdt = document.getElementById('filter-dmdt');
const tableBody = document.getElementById('table-body');
const sumRows = document.getElementById('sum-rows');
const sumNominal = document.getElementById('sum-nominal');
const btnExport = document.getElementById('btn-export-xlsx');
const btnClearDate = document.getElementById('btn-clear-date');

// Modal Master Customer
const masterModal = document.getElementById('master-modal');
const btnOpenMaster = document.getElementById('btn-open-master');
const btnCloseMaster = document.getElementById('btn-close-master');
const inputMasterName = document.getElementById('input-master-name');
const btnAddMaster = document.getElementById('btn-add-master');
const masterListEl = document.getElementById('master-list');

// --- Init Tanggal Hari Ini ---
const todayStr = new Date().toISOString().split('T')[0];
inputDate.value = todayStr;
renderTable();

// --- Register Service Worker ---
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

// --- Helper Storage ---
function loadAllData() {
  try { return JSON.parse(localStorage.getItem(STORAGE_DATA_KEY)) || {}; }
  catch { return {}; }
}
function saveAllData() {
  localStorage.setItem(STORAGE_DATA_KEY, JSON.stringify(allData));
}
function getMasterCustomers() {
  try { return JSON.parse(localStorage.getItem(STORAGE_MASTER_KEY)) || []; }
  catch { return []; }
}
function saveMasterCustomers(list) {
  localStorage.setItem(STORAGE_MASTER_KEY, JSON.stringify(list));
}
function addCustomerToMaster(name) {
  const clean = String(name || '').trim().toUpperCase();
  if (clean.length < 3) return;
  const list = getMasterCustomers();
  if (!list.includes(clean)) {
    list.push(clean);
    saveMasterCustomers(list);
  }
}

function getDateRows() {
  const d = inputDate.value || todayStr;
  if (!allData[d]) allData[d] = [];
  return allData[d];
}

function setStatus(msg, show = true) {
  statusText.textContent = msg;
  statusBar.classList.toggle('hidden', !show);
}

// --- Upload Gambar ---
inputFile.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const url = URL.createObjectURL(file);
  previewImg.onload = () => {
    imageStage.classList.remove('hidden');
    btnScan.disabled = false;
    cropBox.style.display = currentScanMode === 'free' ? 'block' : 'none';
  };
  previewImg.src = url;
});

// --- Mode Scan ---
document.querySelectorAll('.scan-modes button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.scan-modes button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    currentScanMode = btn.dataset.mode;
    cropBox.style.display = currentScanMode === 'free' ? 'block' : 'none';
  });
});

// --- Free Crop Box Drag & Resize ---
let action = null;
let startX = 0, startY = 0, startL = 0, startT = 0, startW = 0, startH = 0;

function getPos(e) {
  return e.touches ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : { x: e.clientX, y: e.clientY };
}

function startAction(e, type) {
  e.preventDefault();
  e.stopPropagation();
  action = type;
  const p = getPos(e);
  startX = p.x; startY = p.y;
  startL = cropBox.offsetLeft; startT = cropBox.offsetTop;
  startW = cropBox.offsetWidth; startH = cropBox.offsetHeight;
}

function moveAction(e) {
  if (!action) return;
  e.preventDefault();
  const p = getPos(e);
  const dx = p.x - startX;
  const dy = p.y - startY;
  const maxW = imageStage.clientWidth;
  const maxH = imageStage.clientHeight;

  if (action === 'drag') {
    cropBox.style.left = `${Math.max(0, Math.min(startL + dx, maxW - cropBox.offsetWidth))}px`;
    cropBox.style.top = `${Math.max(0, Math.min(startT + dy, maxH - cropBox.offsetHeight))}px`;
  } else if (action === 'resize') {
    cropBox.style.width = `${Math.max(40, Math.min(startW + dx, maxW - cropBox.offsetLeft))}px`;
    cropBox.style.height = `${Math.max(30, Math.min(startH + dy, maxH - cropBox.offsetTop))}px`;
  }
}

function endAction() { action = null; }

cropBox.addEventListener('mousedown', (e) => { if (e.target !== resizeHandle) startAction(e, 'drag'); });
resizeHandle.addEventListener('mousedown', (e) => startAction(e, 'resize'));
window.addEventListener('mousemove', moveAction);
window.addEventListener('mouseup', endAction);

cropBox.addEventListener('touchstart', (e) => { if (e.target !== resizeHandle) startAction(e, 'drag'); }, { passive: false });
resizeHandle.addEventListener('touchstart', (e) => startAction(e, 'resize'), { passive: false });
window.addEventListener('touchmove', moveAction, { passive: false });
window.addEventListener('touchend', endAction);

// --- Crop & Pre-processing Hitam Putih ---
function getCroppedCanvas() {
  const natW = previewImg.naturalWidth;
  const natH = previewImg.naturalHeight;
  let sx = 0, sy = 0, sw = natW, sh = natH;

  if (currentScanMode === 'left') {
    sw = natW * 0.5;
  } else if (currentScanMode === 'right') {
    sx = natW * 0.5;
    sw = natW * 0.5;
  } else if (currentScanMode === 'free') {
    const scaleX = natW / previewImg.clientWidth;
    const scaleY = natH / previewImg.clientHeight;
    sx = cropBox.offsetLeft * scaleX;
    sy = cropBox.offsetTop * scaleY;
    sw = cropBox.offsetWidth * scaleX;
    sh = cropBox.offsetHeight * scaleY;
  }

  const canvas = document.createElement('canvas');
  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(previewImg, sx, sy, sw, sh, 0, 0, sw, sh);

  // Threshold hitam-putih kontras tinggi
  const imgData = ctx.getImageData(0, 0, sw, sh);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const v = gray > 140 ? 255 : 0;
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

// --- Parsing Hasil OCR ---
function parseOcrTextToRows(rawText) {
  const master = getMasterCustomers();
  const lines = rawText.split('\n').map((l) => l.trim()).filter((l) => l.length > 2);

  return lines.map((line) => {
    const dmdt = cleanDMDT(line);
    const nominalMatch = line.match(/(?:RP\.?\s*)?([\dOIl|!SZGB.,]{3,})$/i);
    const nominal = nominalMatch ? cleanNominal(nominalMatch[1]) : 0;

    let rawCustomer = line;
    if (nominalMatch) rawCustomer = rawCustomer.replace(nominalMatch[0], '');
    rawCustomer = rawCustomer.replace(/DMDT[\s.:]*[1-8\/\-lI]+/gi, '').trim();

    return {
      customer: matchCustomer(rawCustomer, master, 0.35),
      dmdt,
      nominal
    };
  });
}

// --- Eksekusi Scan ---
btnScan.addEventListener('click', async () => {
  if (!previewImg.src) return;
  btnScan.disabled = true;
  setStatus('Memproses OCR...');

  try {
    const canvas = getCroppedCanvas();
    const { data: { text } } = await Tesseract.recognize(canvas, 'ind+eng', {
      logger: (m) => {
        if (m.status === 'recognizing text') {
          setStatus(`Membaca teks... ${Math.round(m.progress * 100)}%`);
        }
      }
    });

    const parsed = parseOcrTextToRows(text);
    const rows = getDateRows();
    parsed.forEach((p) => {
      if (p.customer || p.nominal > 0 || p.dmdt) rows.push(p);
    });
    saveAllData();
    renderTable();
    setStatus(`Selesai! Ditambahkan ${parsed.length} baris.`);
  } catch (err) {
    setStatus('Gagal membaca gambar: ' + err.message);
  } finally {
    btnScan.disabled = false;
  }
});

// --- Tambah Baris Manual ---
btnAddManual.addEventListener('click', () => {
  getDateRows().push({ customer: '', dmdt: '', nominal: 0 });
  saveAllData();
  renderTable();
});

// --- Render Tabel & Filter ---
inputDate.addEventListener('change', renderTable);
filterDmdt.addEventListener('change', renderTable);

function renderTable() {
  const rows = getDateRows();
  const filter = filterDmdt.value;
  tableBody.innerHTML = '';

  let count = 0;
  let total = 0;

  rows.forEach((row, idx) => {
    if (filter !== 'ALL' && !String(row.dmdt || '').includes(filter)) return;
    count++;
    total += Number(row.nominal || 0);

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${count}</td>
      <td><input type="text" class="cell-input" value="${row.customer || ''}" data-idx="${idx}" data-field="customer" placeholder="Nama customer" /></td>
      <td><input type="text" class="cell-input" value="${row.dmdt || ''}" data-idx="${idx}" data-field="dmdt" placeholder="DMDT 1/2" /></td>
      <td><input type="number" class="cell-input" value="${row.nominal || 0}" data-idx="${idx}" data-field="nominal" /></td>
      <td><button type="button" class="btn-danger" data-del="${idx}" style="padding:4px 8px;">Hapus</button></td>
    `;
    tableBody.appendChild(tr);
  });

  sumRows.textContent = count;
  sumNominal.textContent = 'Rp ' + total.toLocaleString('id-ID');

  // Event edit sel
  tableBody.querySelectorAll('.cell-input').forEach((input) => {
    input.addEventListener('change', (e) => {
      const i = Number(e.target.dataset.idx);
      const field = e.target.dataset.field;
      const val = field === 'nominal' ? Number(e.target.value || 0) : e.target.value.trim();
      rows[i][field] = field === 'dmdt' ? (cleanDMDT(val) || val.toUpperCase()) : val;
      if (field === 'customer') addCustomerToMaster(val);
      saveAllData();
      renderTable();
    });
  });

  // Event hapus baris
  tableBody.querySelectorAll('[data-del]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const i = Number(e.target.dataset.del);
      rows.splice(i, 1);
      saveAllData();
      renderTable();
    });
  });
}

// --- Hapus Data Tanggal Aktif ---
btnClearDate.addEventListener('click', () => {
  if (!confirm(`Hapus semua data untuk tanggal ${inputDate.value}?`)) return;
  allData[inputDate.value] = [];
  saveAllData();
  renderTable();
});

// --- Ekspor Excel (.xlsx) ---
btnExport.addEventListener('click', () => {
  const rows = getDateRows();
  if (rows.length === 0) return alert('Belum ada data pada tanggal ini.');
  const sheetData = rows.map((r, i) => ({
    No: i + 1,
    Tanggal: inputDate.value,
    Customer: r.customer,
    'Kode DMDT': r.dmdt,
    Nominal: Number(r.nominal || 0)
  }));
  const ws = XLSX.utils.json_to_sheet(sheetData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'KU_Reader');
  XLSX.writeFile(wb, `KU_Reader_${inputDate.value}.xlsx`);
});

// --- Kelola Master Customer ---
function renderMasterList() {
  const list = getMasterCustomers();
  masterListEl.innerHTML = '';
  list.forEach((name, idx) => {
    const li = document.createElement('li');
    li.innerHTML = `<span>${name}</span><button type="button" class="btn-danger" data-mdel="${idx}" style="padding:3px 8px;">Hapus</button>`;
    masterListEl.appendChild(li);
  });
  masterListEl.querySelectorAll('[data-mdel]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const i = Number(e.target.dataset.mdel);
      const updated = getMasterCustomers();
      updated.splice(i, 1);
      saveMasterCustomers(updated);
      renderMasterList();
    });
  });
}

btnOpenMaster.addEventListener('click', () => {
  renderMasterList();
  masterModal.classList.remove('hidden');
});
btnCloseMaster.addEventListener('click', () => masterModal.classList.add('hidden'));
btnAddMaster.addEventListener('click', () => {
  addCustomerToMaster(inputMasterName.value);
  inputMasterName.value = '';
  renderMasterList();
});
