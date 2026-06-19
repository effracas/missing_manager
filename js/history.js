/* ============================================================
   HISTORY - Generatore CSV + recurrence + copy TID
   v4.0 — No Driver Id, Copy Tracking IDs
============================================================ */

let file1Data = [], file2Data = [], file1Name = '', file2Name = '';
let finalResults = [];
let historyCache = [];
let recurrenceMap = {};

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
        detected.file2 = { file, data };
      } else {
        detected.unknown.push(file);
      }
    } catch (err) {
      detected.unknown.push(file);
    }
  }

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

  if (!file1Data.length && !detected.file1) {
    statusRows.push(`<div class="status-row pending">⏳ In attesa: GCRS (${REQUIRED_FILE1.join(', ')})</div>`);
  }
  if (!file2Data.length && !detected.file2) {
    statusRows.push(`<div class="status-row pending">⏳ In attesa: SCC (${REQUIRED_FILE2.join(', ')})</div>`);
  }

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
        'Route Code': row2['Route Code'] || '',
        'Tracking ID': tracking,
        'Address': row1['Address_Line_1'] || '',
        'City': row1['City'] || '',
        'State': row2['State'] || '',
        'Reason': row2['Reason'] || '',
        'Last Updated Time': row2['Last Updated Time'] || ''
      });
    }
  });

  document.getElementById('countMatches').textContent = finalResults.length;

  await computeRecurrence();
  renderTable(finalResults);
  document.getElementById('downloadXlsxBtn').disabled = finalResults.length === 0;
  document.getElementById('downloadCsvBtn').disabled = finalResults.length === 0;
  document.getElementById('copyTidsBtn').disabled = finalResults.length === 0;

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

async function computeRecurrence() {
  try {
    const allHistory = await dbGetAll();
    const trackingMap = {};
    const todayKey = dayKey(new Date());

    allHistory.forEach(comparison => {
      const day = dayKey(new Date(comparison.date));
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

  if (!data || data.length === 0) {
    table.innerHTML = `<tr><td colspan="8" class="table-empty">Nessun match trovato</td></tr>`;
    return;
  }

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
      recurrenceBadge = `<span class="rec-badge critical" title="${rec.count} volte, ${rec.maxConsecutive} consecutivi">🔴 ${rec.count}× (${rec.maxConsecutive} cons.)</span>`;
    } else if (rec.count >= 3) {
      recurrenceBadge = `<span class="rec-badge warn" title="${rec.count} volte">🟠 ${rec.count}×</span>`;
    } else if (rec.count === 2) {
      recurrenceBadge = `<span class="rec-badge mild" title="Visto 2 volte">🟡 2×</span>`;
    } else {
      recurrenceBadge = `<span class="rec-badge new" title="Prima volta">🟢 Nuovo</span>`;
    }

    tr.innerHTML = `
      <td>${escapeHtml(row['DSP Name'])}</td>
      <td>${escapeHtml(row['Route Code'])}</td>
      <td class="tid-cell" data-tid="${escapeHtml(row['Tracking ID'])}" title="Click per copiare">${escapeHtml(row['Tracking ID'])}</td>
      <td>${escapeHtml(row['Address'])}</td>
      <td>${escapeHtml(row['City'])}</td>
      <td><span class="state-badge">${escapeHtml(row['State'])}</span></td>
      <td>${escapeHtml(row['Reason'])}</td>
      <td>${recurrenceBadge}</td>
    `;
    table.appendChild(tr);
  });

  // Bind click-to-copy su ogni Tracking ID
  table.querySelectorAll('.tid-cell').forEach(cell => {
    cell.addEventListener('click', handleTidCellClick);
  });
}

/* ---------- COPY TRACKING IDs ---------- */

function handleTidCellClick(e) {
  const tid = e.target.dataset.tid || e.target.closest('.tid-cell')?.dataset.tid;
  if (!tid) return;
  navigator.clipboard.writeText(tid).then(() => {
    const cell = e.target.closest('.tid-cell') || e.target;
    cell.classList.add('tid-copied');
    setTimeout(() => cell.classList.remove('tid-copied'), 1200);
    showToast(`📋 Copiato: ${tid}`, 1500);
  }).catch(() => {
    showToast('⚠️ Impossibile copiare');
  });
}

function copyAllTrackingIds(results) {
  if (!results || results.length === 0) {
    showToast('⚠️ Nessun Tracking ID da copiare');
    return;
  }
  const tids = results.map(r => r['Tracking ID']).filter(Boolean);
  const text = tids.join('\n');
  navigator.clipboard.writeText(text).then(() => {
    showToast(`📋 ${tids.length} Tracking ID copiati`);
  }).catch(() => {
    // Fallback
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    showToast(`📋 ${tids.length} Tracking ID copiati`);
  });
}

document.getElementById('copyTidsBtn')?.addEventListener('click', function() {
  copyAllTrackingIds(finalResults);
});

/* ---------- DOWNLOAD ---------- */

document.getElementById('downloadCsvBtn').addEventListener('click', function() {
  if (finalResults.length === 0) return;
  const exportData = finalResults.map(r => ({
    'DSP Name': r['DSP Name'],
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

/* ---------- HISTORY ---------- */

async function saveToHistory() {
  const entry = {
    date: new Date().toISOString(),
    file1Name, file2Name,
    file1Count: file1Data.length, file2Count: file2Data.length,
    matchCount: finalResults.length,
    results: finalResults.map(r => ({
      'DSP Name': r['DSP Name'],
      'Route Code': r['Route Code'],
      'Tracking ID': r['Tracking ID'],
      'Address': r['Address'],
      'City': r['City'],
      'State': r['State'],
      'Reason': r['Reason'],
      'Last Updated Time': r['Last Updated Time']
    }))
  };
  try {
    await dbAdd(entry);
    await renderHistory();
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
    container.innerHTML = `<div class="history-empty">${historyCache.length === 0 ? 'Nessun confronto salvato.' : 'Nessun risultato per la ricerca.'}</div>`;
    return;
  }

  container.innerHTML = '';
  filtered.forEach(entry => {
    const date = new Date(entry.date);
    const dateStr = date.toLocaleString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    const item = document.createElement('div');
    item.className = 'history-item';
    item.innerHTML = `
      <div class="history-item-left">
        <span class="history-item-date">📅 ${dateStr}</span>
        <span class="history-item-meta">
          📄 ${escapeHtml(entry.file1Name || '—')} ↔ ${escapeHtml(entry.file2Name || '—')}
        </span>
        <span class="history-item-stats">
          🎯 <strong>${entry.matchCount}</strong> match · 
          📄 ${entry.file1Count || 0} + ${entry.file2Count || 0} righe
        </span>
      </div>
      <div class="history-item-right">
        <button data-action="reload" data-id="${entry.id}" title="Ricarica nella tabella">🔄 Carica</button>
        <button data-action="export-xlsx" data-id="${entry.id}" title="Esporta in Excel">📊 Excel</button>
        <button data-action="delete" data-id="${entry.id}" class="danger" title="Elimina">🗑️</button>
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
      await computeRecurrence();
      renderTable(finalResults);
      document.getElementById('countMatches').textContent = finalResults.length;
      document.getElementById('countFile1').textContent = entry.file1Count;
      document.getElementById('countFile2').textContent = entry.file2Count;
      document.getElementById('downloadXlsxBtn').disabled = false;
      document.getElementById('downloadCsvBtn').disabled = false;
      document.getElementById('copyTidsBtn').disabled = finalResults.length === 0;
      showToast(`📂 Caricato: ${finalResults.length} match`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    else if (action === 'export-xlsx') {
      const d = new Date(entry.date);
      const pad = n => String(n).padStart(2, '0');
      const stamp = `${pad(d.getDate())}_${pad(d.getMonth() + 1)}_${d.getFullYear()}`;
      exportToXlsx(entry.results, `Missing_${stamp}.xlsx`);
    }
    else if (action === 'delete') {
      if (!confirm('Eliminare questo confronto?')) return;
      await dbDelete(id);
      await renderHistory();
      showToast('🗑️ Confronto eliminato');
    }
  } catch (err) {
    showToast('⚠️ Errore: ' + err.message);
  }
}

document.getElementById('clearHistoryBtn').addEventListener('click', async function() {
  if (!confirm('Eliminare TUTTA la cronologia da Supabase?')) return;
  await dbClear();
  await renderHistory();
  showToast('🗑️ Cronologia svuotata');
});

let searchTimeout;
document.getElementById('historySearch').addEventListener('input', function() {
  clearTimeout(searchTimeout);
  searchTimeout = setTimeout(() => renderHistory(), 200);
});