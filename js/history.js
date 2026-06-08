/* ============================================================
   HISTORY - Generatore CSV con drop zone unificata + recurrence
   v3.3 — Auto-detect, persistenza, alert ricorrenze
============================================================ */

let file1Data = [], file2Data = [], file1Name = '', file2Name = '';
let finalResults = [];
let historyCache = [];
let recurrenceMap = {}; // tracking_id -> { count, days[], maxConsecutive }

/* ---------- DROP ZONE UNIFICATA ---------- */

const uploadZone = document.getElementById('uploadZone');
const multiFileInput = document.getElementById('multiFileInput');
const browseBtn = document.getElementById('browseBtn');
const uploadZoneStatus = document.getElementById('uploadZoneStatus');

if (uploadZone) {
  ['dragenter', 'dragover'].forEach(evt => {
    uploadZone.addEventListener(evt, e => {
      e.preventDefault(); e.stopPropagation();
      uploadZone.classList.add('drag-over');
    });
  });
  ['dragleave', 'drop'].forEach(evt => {
    uploadZone.addEventListener(evt, e => {
      e.preventDefault(); e.stopPropagation();
      uploadZone.classList.remove('drag-over');
    });
  });
  uploadZone.addEventListener('drop', e => {
    const files = Array.from(e.dataTransfer.files).filter(f => f.name.toLowerCase().endsWith('.csv'));
    if (files.length === 0) {
      showToast('⚠️ Trascina file .csv');
      return;
    }
    handleMultiFiles(files);
  });
  browseBtn.addEventListener('click', () => multiFileInput.click());
  multiFileInput.addEventListener('change', e => {
    handleMultiFiles(Array.from(e.target.files));
    e.target.value = '';
  });
}

/**
 * Riceve 1+ file e li smista per tipo via auto-detection
 */
async function handleMultiFiles(files) {
  uploadZoneStatus.innerHTML = `<div class="status-row">⏳ Analisi di ${files.length} file...</div>`;
  const detected = { file1: null, file2: null, unknown: [] };

  for (const file of files) {
    try {
      const data = await parseCSVAsync(file);
      const cols = Object.keys(data[0] || {});
      const isFile1 = REQUIRED_FILE1.every(c => cols.includes(c));
      const isFile2 = REQUIRED_FILE2.every(c => cols.includes(c));

      if (isFile1 && !isFile2) {
        detected.file1 = { file, data };
      } else if (isFile2 && !isFile1) {
        detected.file2 = { file, data };
      } else if (isFile1 && isFile2) {
        // Improbabile, ma se entrambi: priorità a file2 (SCC)
        detected.file2 = { file, data };
      } else {
        detected.unknown.push(file);
      }
    } catch (err) {
      detected.unknown.push(file);
    }
  }

  // Aggiorna stato visivo
  const statusRows = [];
  if (detected.file1) {
    file1Data = detected.file1.data;
    file1Name = detected.file1.file.name;
    document.getElementById('countFile1').textContent = file1Data.length;
    statusRows.push(`<div class="status-row ok">✅ <strong>GCRS</strong>: ${escapeHtml(file1Name)} (${file1Data.length} righe)</div>`);
  }
  if (detected.file2) {
    file2Data = detected.file2.data;
    file2Name = detected.file2.file.name;
    document.getElementById('countFile2').textContent = file2Data.length;
    statusRows.push(`<div class="status-row ok">✅ <strong>SCC</strong>: ${escapeHtml(file2Name)} (${file2Data.length} righe)</div>`);
  }
  if (detected.unknown.length > 0) {
    detected.unknown.forEach(f => {
      statusRows.push(`<div class="status-row err">❌ <strong>Non riconosciuto</strong>: ${escapeHtml(f.name)} — colonne mancanti</div>`);
    });
  }

  // Stato "in attesa"
  if (!file1Data.length) statusRows.push(`<div class="status-row pending">⏳ In attesa: GCRS (cerca colonne ${REQUIRED_FILE1.join(', ')})</div>`);
  if (!file2Data.length) statusRows.push(`<div class="status-row pending">⏳ In attesa: SCC (cerca colonne ${REQUIRED_FILE2.join(', ')})</div>`);

  uploadZoneStatus.innerHTML = statusRows.join('');

  if (file1Data.length && file2Data.length) {
    await autoCompare();
  }
}

function parseCSVAsync(file) {
  return new Promise((resolve, reject) => {
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      transformHeader: h => h.replace(/^\uFEFF/, '').trim(),
      complete: r => resolve(r.data),
      error: e => reject(e)
    });
  });
}

/* ---------- COMPARE + RECURRENCE ---------- */

async function autoCompare() {
  if (file1Data.length === 0 || file2Data.length === 0) return;

  finalResults = [];
  const mapFile1 = {};
  file1Data.forEach(row => {
    const key = String(row.Query_Item || '').trim();
    if (key) mapFile1[key] = row;
  });

  file2Data.forEach(row2 => {
    const tracking = String(row2['Tracking ID'] || '').trim();
    const row1 = mapFile1[tracking];
    if (row1) {
      finalResults.push({
        'DSP Name': row2['DSP Name'] || '',
        'Driver Id': row2['Last Scan By'] || '',
        'Route Code': row2['Route Code'] || '',
        'Tracking ID': tracking,
        'Address': row1['Address_Line_1'] || '',
        'City': row1['City'] || '',
        'State': row2['State'] || '',
        'Reason': row2['Reason'] || '',
        // ✅ NUOVO: include Last Updated Time se presente in SCC
        'Last Updated Time': row2['Last Updated Time'] || ''
      });
    }
  });

  document.getElementById('countMatches').textContent = finalResults.length;

  // 🔁 Calcola recurrence prima del rendering
  await computeRecurrence();

  renderTable(finalResults);
  document.getElementById('downloadXlsxBtn').disabled = finalResults.length === 0;
  document.getElementById('downloadCsvBtn').disabled = finalResults.length === 0;

  if (finalResults.length > 0) {
    await saveToHistory();
    const recurrent = finalResults.filter(r => r._recurrence && r._recurrence.count > 1).length;
    const msg = recurrent > 0
      ? `✅ ${finalResults.length} match · 🔁 ${recurrent} ricorrenti`
      : `✅ ${finalResults.length} match trovati`;
    showToast(msg);
  } else {
    showToast(`⚠️ Nessun match trovato`);
  }
}

/**
 * Calcola per ogni tracking ID quante volte è apparso in confronti precedenti
 * e qual è il massimo streak di giorni consecutivi.
 */
async function computeRecurrence() {
  try {
    const allHistory = await dbGetAll(); // ultimi 100 confronti
    const trackingMap = {};
    const todayKey = dayKey(new Date());

    allHistory.forEach(comparison => {
      const day = dayKey(new Date(comparison.date));
      // Salta i confronti di oggi (è quello che stiamo facendo o appena fatto)
      if (day === todayKey) return;
      (comparison.results || []).forEach(r => {
        const tid = r['Tracking ID'];
        if (!tid) return;
        if (!trackingMap[tid]) trackingMap[tid] = new Set();
        trackingMap[tid].add(day);
      });
    });

    recurrenceMap = {};
    Object.keys(trackingMap).forEach(tid => {
      const days = Array.from(trackingMap[tid]).sort();
      recurrenceMap[tid] = {
        count: days.length,
        days: days,
        maxConsecutive: maxConsecutiveStreak(days)
      };
    });

    // Annota i risultati correnti
    finalResults.forEach(r => {
      const tid = r['Tracking ID'];
      const rec = recurrenceMap[tid];
      r._recurrence = rec
        ? { count: rec.count + 1, days: [...rec.days, todayKey], maxConsecutive: maxConsecutiveStreak([...rec.days, todayKey]) }
        : { count: 1, days: [todayKey], maxConsecutive: 1 };
    });
  } catch (e) {
    console.warn('Errore calcolo recurrence:', e);
    finalResults.forEach(r => { r._recurrence = { count: 1, days: [], maxConsecutive: 1 }; });
  }
}

function dayKey(date) {
  const pad = n => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function maxConsecutiveStreak(sortedDayKeys) {
  if (sortedDayKeys.length === 0) return 0;
  let max = 1, current = 1;
  for (let i = 1; i < sortedDayKeys.length; i++) {
    const prev = new Date(sortedDayKeys[i - 1]);
    const curr = new Date(sortedDayKeys[i]);
    const diffDays = Math.round((curr - prev) / (1000 * 60 * 60 * 24));
    if (diffDays === 1) {
      current++;
      max = Math.max(max, current);
    } else {
      current = 1;
    }
  }
  return max;
}

/* ---------- RENDER TABLE ---------- */

function renderTable(data) {
  const table = document.getElementById('resultsTable');
  table.innerHTML = '';
  if (data.length === 0) {
    table.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:20px; color:#6b7280;">Nessun match trovato</td></tr>`;
    return;
  }

  // Aggiorna l'header se serve (aggiungiamo "Ricorrenza")
  const thead = table.closest('table').querySelector('thead tr');
  if (thead && !thead.querySelector('.th-recurrence')) {
    const th = document.createElement('th');
    th.className = 'th-recurrence';
    th.textContent = 'Ricorrenza';
    thead.appendChild(th);
  }

  // Ordina: prima i ricorrenti (count desc), poi alfabetico DSP
  const sorted = [...data].sort((a, b) => {
    const ra = a._recurrence?.count || 1;
    const rb = b._recurrence?.count || 1;
    if (rb !== ra) return rb - ra;
    return (a['DSP Name'] || '').localeCompare(b['DSP Name'] || '');
  });

  sorted.forEach(row => {
    const rec = row._recurrence || { count: 1, maxConsecutive: 1 };
    const tr = document.createElement('tr');
    if (rec.maxConsecutive >= 3) tr.classList.add('row-critical');
    else if (rec.count >= 3) tr.classList.add('row-warn');

    let recurrenceBadge;
    if (rec.maxConsecutive >= 3) {
      recurrenceBadge = `<span class="rec-badge rec-critical" title="${rec.count} occorrenze, ${rec.maxConsecutive} giorni consecutivi">🔥 ${rec.maxConsecutive}gg consecutivi</span>`;
    } else if (rec.count >= 3) {
      recurrenceBadge = `<span class="rec-badge rec-warn" title="Visto in ${rec.count} confronti">⚠️ ${rec.count}× visto</span>`;
    } else if (rec.count === 2) {
      recurrenceBadge = `<span class="rec-badge rec-info">🔁 2× visto</span>`;
    } else {
      recurrenceBadge = `<span class="rec-badge rec-new">✨ Nuovo</span>`;
    }

    tr.innerHTML = `
      <td>${escapeHtml(row['DSP Name'])}</td>
      <td>${escapeHtml(row['Driver Id'])}</td>
      <td>${escapeHtml(row['Route Code'])}</td>
      <td>${escapeHtml(row['Tracking ID'])}</td>
      <td>${escapeHtml(row['Address'])}</td>
      <td>${escapeHtml(row['City'])}</td>
      <td>${escapeHtml(row['State'])}</td>
      <td>${escapeHtml(row['Reason'])}</td>
      <td>${recurrenceBadge}</td>
    `;
    table.appendChild(tr);
  });
}

/* ---------- DOWNLOAD ---------- */

document.getElementById('downloadCsvBtn').addEventListener('click', function() {
  if (finalResults.length === 0) return;
  const exportData = finalResults.map(r => ({
    'DSP Name': r['DSP Name'],
    'Driver Id': r['Driver Id'],
    'Route Code': r['Route Code'],
    'Tracking ID': r['Tracking ID'],
    'Address': r['Address'],
    'City': r['City'],
    'State': r['State'],
    'Reason': r['Reason'],
    'Last Updated Time': r['Last Updated Time'],
    'Recurrence Count': r._recurrence?.count || 1,
    'Max Consecutive Days': r._recurrence?.maxConsecutive || 1
  }));
  const csv = Papa.unparse(exportData);
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Missing_${getDateStamp()}.csv`;
  document.body.appendChild(link); link.click(); document.body.removeChild(link);
  URL.revokeObjectURL(url);
});

document.getElementById('downloadXlsxBtn').addEventListener('click', function() {
  if (finalResults.length === 0) return;
  const exportData = finalResults.map(r => ({
    'DSP Name': r['DSP Name'],
    'Driver Id': r['Driver Id'],
    'Route Code': r['Route Code'],
    'Tracking ID': r['Tracking ID'],
    'Address': r['Address'],
    'City': r['City'],
    'State': r['State'],
    'Reason': r['Reason'],
    'Last Updated Time': r['Last Updated Time'],
    'Recurrence': r._recurrence?.count || 1,
    'Consecutive Days': r._recurrence?.maxConsecutive || 1
  }));
  exportToXlsx(exportData, `Missing_${getDateStamp()}.xlsx`);
});

/* ---------- HISTORY (resto invariato) ---------- */

async function saveToHistory() {
  const entry = {
    date: new Date().toISOString(),
    file1Name, file2Name,
    file1Count: file1Data.length, file2Count: file2Data.length,
    matchCount: finalResults.length,
    // Salva risultati con Last Updated Time per cross-page
    results: finalResults.map(r => ({
      'DSP Name': r['DSP Name'], 'Driver Id': r['Driver Id'],
      'Route Code': r['Route Code'], 'Tracking ID': r['Tracking ID'],
      'Address': r['Address'], 'City': r['City'],
      'State': r['State'], 'Reason': r['Reason'],
      'Last Updated Time': r['Last Updated Time']
    }))
  };
  try {
    await dbAdd(entry);
    await renderHistory();
    // Notifica anche la pagina Invio Missing che c'è un nuovo confronto
    if (typeof updateLastComparisonInfo === 'function') {
      updateLastComparisonInfo();
    }
  } catch (e) {
    console.error(e);
    showToast('⚠️ Errore salvataggio Supabase: ' + e.message);
  }
}

async function renderHistory() {
  try { historyCache = await dbGetAll(); }
  catch (e) { historyCache = []; console.error(e); }

  document.getElementById('historyCount').textContent = historyCache.length;
  const filter = document.getElementById('historySearch').value.toLowerCase().trim();
  const filtered = filter
    ? historyCache.filter(h => {
        const dateStr = new Date(h.date).toLocaleString('it-IT');
        return (h.file1Name || '').toLowerCase().includes(filter) ||
               (h.file2Name || '').toLowerCase().includes(filter) ||
               dateStr.toLowerCase().includes(filter);
      })
    : historyCache;
  const meta = document.getElementById('historyMeta');
  meta.textContent = filter
    ? `${filtered.length} di ${historyCache.length} confronti (filtrati per "${filter}")`
    : `${historyCache.length} confronti salvati su Supabase`;
  const container = document.getElementById('historyList');
  if (filtered.length === 0) {
    container.innerHTML = `<div class="history-empty">${historyCache.length === 0 ? 'Nessun confronto salvato.' : 'Nessun risultato per il filtro.'}</div>`;
    return;
  }
  container.innerHTML = '';
  filtered.forEach(entry => {
    const date = new Date(entry.date);
    const dateStr = date.toLocaleString('it-IT', { day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit' });
    const item = document.createElement('div');
    item.className = 'history-item';
    item.innerHTML = `
      <div class="info">
        <span class="date">${escapeHtml(dateStr)}</span>
        <span class="files">📁 ${escapeHtml(entry.file1Name)} ↔ ${escapeHtml(entry.file2Name)}</span>
        <span class="files">${entry.file1Count} righe × ${entry.file2Count} righe</span>
      </div>
      <span class="badge">${entry.matchCount} match</span>
      <div style="display:flex; gap:8px; flex-wrap:wrap;">
        <button class="secondary" data-action="reload" data-id="${entry.id}">Ricarica</button>
        <button class="secondary" data-action="export-xlsx" data-id="${entry.id}">📊 Excel</button>
        <button class="danger" data-action="delete" data-id="${entry.id}">🗑️</button>
      </div>
    `;
    container.appendChild(item);
  });
  container.querySelectorAll('button').forEach(btn => btn.addEventListener('click', handleHistoryAction));
}

async function handleHistoryAction(e) {
  const action = e.target.dataset.action;
  const id = parseInt(e.target.dataset.id);
  try {
    const entry = await dbGet(id);
    if (!entry) { showToast('⚠️ Voce non trovata'); return; }
    if (action === 'reload') {
      finalResults = entry.results || [];
      // Ricalcola recurrence anche per dati storici ricaricati
      await computeRecurrence();
      renderTable(finalResults);
      document.getElementById('countMatches').textContent = finalResults.length;
      document.getElementById('countFile1').textContent = entry.file1Count;
      document.getElementById('countFile2').textContent = entry.file2Count;
      document.getElementById('downloadXlsxBtn').disabled = false;
      document.getElementById('downloadCsvBtn').disabled = false;
      showToast(`📂 Caricato: ${entry.matchCount} match`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    else if (action === 'export-xlsx') {
      const d = new Date(entry.date);
      const pad = n => String(n).padStart(2, '0');
      const stamp = `${pad(d.getDate())}_${pad(d.getMonth()+1)}_${d.getFullYear()}`;
      exportToXlsx(entry.results, `Missing_${stamp}.xlsx`);
    }
    else if (action === 'delete') {
      if (!confirm('Eliminare questo confronto?')) return;
      await dbDelete(id); await renderHistory();
      showToast('🗑️ Confronto eliminato');
    }
  } catch (err) { showToast('⚠️ Errore: ' + err.message); }
}

document.getElementById('clearHistoryBtn').addEventListener('click', async function() {
  if (!confirm('Eliminare TUTTA la cronologia da Supabase?')) return;
  await dbClear(); await renderHistory();
  showToast('🗑️ Cronologia svuotata');
});

let searchTimeout;
document.getElementById('historySearch').addEventListener('input', function() {
  clearTimeout(searchTimeout);
  searchTimeout = setTimeout(() => renderHistory(), 200);
});