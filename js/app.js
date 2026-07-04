/* ============================================================
   APP - Bootstrap Multi-Sede + Invio Missing + Log
   v3.5.1 — Admin auto-link + refresh UI post-login/logout
============================================================ */

window.invMissingData = [];
window.invSearchData = [];
window.invFinalResults = [];
window.invGroupedByDsp = {};
window.invWebhooks = {};
window.sendLogCache = [];

/* ============================================================
   BOOTSTRAP — 🆕 v3.5.1: chiama bootstrapAdmin()
============================================================ */

window.addEventListener('DOMContentLoaded', async function() {
  try {
    if (typeof supabaseClient === 'undefined') throw new Error('Supabase client non inizializzato.');

    var identity = await initIdentity();
    updateSiteHeader();

    window.invWebhooks = await webhookGetAll();
    document.getElementById('invDspCount').textContent = Object.keys(window.invWebhooks).length + ' DSP';

    if (typeof renderHistory === 'function') await renderHistory();
    await updateLastComparisonInfo();
    await renderSendLog();

    if (typeof startRealtimeSync === 'function') startRealtimeSync();
    if (typeof setupRtCounterClick === 'function') setupRtCounterClick();
    if (typeof startPresence === 'function') startPresence();

    // 🆕 v3.5.1: Bootstrap admin (auto-link + init UI)
    if (typeof bootstrapAdmin === 'function') {
      await bootstrapAdmin();
    }

    showToast('✅ ' + identity.site + ' — App pronta');
  } catch (e) {
    console.error('❌ Bootstrap error:', e);
    showToast('⚠️ Errore: ' + e.message, 5000);
  }
});

/* ============================================================
   CROSS-PAGE: carica dati da cronologia
============================================================ */

async function updateLastComparisonInfo() {
  var infoEl = document.getElementById('lastComparisonInfo');
  var btn = document.getElementById('loadFromHistoryBtn');
  if (!infoEl || !btn) return;

  try {
    var history = await dbGetAll();
    if (history.length === 0) {
      infoEl.innerHTML = '📭 Nessun confronto in cronologia per <strong>' + escapeHtml(getCurrentSite()) + '</strong>.';
      btn.disabled = true;
      return;
    }
    var last = history[0];
    var dateStr = new Date(last.date).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    var authorInfo = last.createdBy ? '<br>👤 Generato da: <strong>' + escapeHtml(last.createdBy) + '</strong>' : '';
    infoEl.innerHTML = '📅 <strong>' + dateStr + '</strong><br>📋 <strong>' + last.matchCount + '</strong> pacchi missing<br>📁 <small>' + escapeHtml(last.file1Name) + ' ↔ ' + escapeHtml(last.file2Name) + '</small>' + authorInfo;
    btn.disabled = false;
    btn.dataset.comparisonId = last.id;
  } catch (e) {
    infoEl.textContent = '⚠️ Errore: ' + e.message;
    btn.disabled = true;
  }
}

document.getElementById('loadFromHistoryBtn').addEventListener('click', async function() {
  var id = parseInt(this.dataset.comparisonId);
  if (!id) { showToast('⚠️ Nessun confronto disponibile'); return; }
  this.disabled = true;
  this.textContent = '⏳ Caricamento...';
  try {
    var entry = await dbGet(id);
    if (!entry || !entry.results || entry.results.length === 0) { showToast('⚠️ Confronto vuoto'); return; }
    window.invMissingData = entry.results.map(function(r) {
      return { 'DSP Name': r['DSP Name'] || '', 'Route Code': r['Route Code'] || '', 'Tracking ID': r['Tracking ID'] || '', 'Address': r['Address'] || '', 'City': r['City'] || '' };
    });
    window.invSearchData = entry.results.map(function(r) {
      return { 'Tracking ID': r['Tracking ID'] || '', 'Last Updated Time': r['Last Updated Time'] || '', 'State': r['State'] || '' };
    });
    document.getElementById('invCountMissing').textContent = window.invMissingData.length;
    document.getElementById('invCountSearch').textContent = window.invSearchData.length;
    await invAutoCompare();
    showToast('📂 Caricati ' + window.invMissingData.length + ' pacchi');
  } catch (err) { showToast('⚠️ ' + err.message); }
  finally { this.disabled = false; this.textContent = '🔁 Carica ultimo confronto'; }
});

/* ============================================================
   INVIO MISSING — Drop Zone
============================================================ */

var invUploadZone = document.getElementById('invUploadZone');
var invMultiFileInput = document.getElementById('invMultiFileInput');
var invBrowseBtn = document.getElementById('invBrowseBtn');
var invUploadZoneStatus = document.getElementById('invUploadZoneStatus');

if (invUploadZone) {
  ['dragenter', 'dragover'].forEach(function(evt) {
    invUploadZone.addEventListener(evt, function(e) { e.preventDefault(); e.stopPropagation(); invUploadZone.classList.add('drag-over'); });
  });
  ['dragleave', 'drop'].forEach(function(evt) {
    invUploadZone.addEventListener(evt, function(e) { e.preventDefault(); e.stopPropagation(); invUploadZone.classList.remove('drag-over'); });
  });
  invUploadZone.addEventListener('drop', function(e) {
    var files = Array.from(e.dataTransfer.files).filter(function(f) { return f.name.toLowerCase().endsWith('.csv'); });
    if (files.length === 0) { showToast('⚠️ Trascina file .csv'); return; }
    handleInvMultiFiles(files);
  });
  invBrowseBtn.addEventListener('click', function() { invMultiFileInput.click(); });
  invMultiFileInput.addEventListener('change', function(e) { handleInvMultiFiles(Array.from(e.target.files)); e.target.value = ''; });
}

async function handleInvMultiFiles(files) {
  invUploadZoneStatus.innerHTML = '<div class="status-row">⏳ Analisi...</div>';
  var detected = { missing: null, search: null, unknown: [] };

  for (var fi = 0; fi < files.length; fi++) {
    var file = files[fi];
    try {
      var data = await parseCSVAsync(file);
      var cols = Object.keys(data[0] || {});
      var isMissing = REQUIRED_INV_MISSING.every(function(c) { return cols.includes(c); });
      var isSearch = REQUIRED_INV_SEARCH.every(function(c) { return cols.includes(c); });
      if (isMissing && !isSearch) detected.missing = { file: file, data: data };
      else if (isSearch && !isMissing) detected.search = { file: file, data: data };
      else if (isMissing && isSearch) {
        if (cols.includes('Last Updated Time') && cols.includes('State')) detected.search = { file: file, data: data };
        else detected.missing = { file: file, data: data };
      } else detected.unknown.push(file);
    } catch (err) { detected.unknown.push(file); }
  }

  var statusRows = [];
  if (detected.missing) { window.invMissingData = detected.missing.data; document.getElementById('invCountMissing').textContent = window.invMissingData.length; statusRows.push('<div class="status-row ok">✅ Missing: ' + escapeHtml(detected.missing.file.name) + '</div>'); }
  if (detected.search) { window.invSearchData = detected.search.data; document.getElementById('invCountSearch').textContent = window.invSearchData.length; statusRows.push('<div class="status-row ok">✅ SearchResults: ' + escapeHtml(detected.search.file.name) + '</div>'); }
  detected.unknown.forEach(function(f) { statusRows.push('<div class="status-row err">❌ Non riconosciuto: ' + escapeHtml(f.name) + '</div>'); });
  invUploadZoneStatus.innerHTML = statusRows.join('');
  if (window.invMissingData.length > 0 && window.invSearchData.length > 0) await invAutoCompare();
}

/* ============================================================
   COMPARE LOGIC
============================================================ */

async function invAutoCompare() {
  window.invWebhooks = await webhookGetAll();
  if (window.invMissingData.length === 0 || window.invSearchData.length === 0) {
    window.invFinalResults = []; window.invGroupedByDsp = {};
    document.getElementById('invCountExcluded').textContent = '0';
    document.getElementById('invCountFinal').textContent = '0';
    document.getElementById('invDspCount').textContent = Object.keys(window.invWebhooks).length + ' DSP';
    document.getElementById('invDownloadAllBtn').disabled = true;
    renderDspGroups(); return;
  }

  var mapSearch = {};
  window.invSearchData.forEach(function(row) { var tid = String(row['Tracking ID'] || '').trim(); if (tid) mapSearch[tid] = row; });

  window.invFinalResults = [];
  var excludedToday = 0, excludedByState = 0;

  window.invMissingData.forEach(function(rowM) {
    var tid = String(rowM['Tracking ID'] || '').trim();
    var rowS = mapSearch[tid];
    if (!rowS) return;
    var lastUpdate = rowS['Last Updated Time'] || '';
    var state = String(rowS['State'] || '').trim().toLowerCase();
    if (isToday(lastUpdate)) { excludedToday++; return; }
    if (EXCLUDED_STATES.includes(state)) { excludedByState++; return; }
    window.invFinalResults.push({
      'DSP Name': rowM['DSP Name'] || '', 'Route Code': rowM['Route Code'] || '',
      'Tracking ID': tid, 'Address': rowM['Address'] || '', 'City': rowM['City'] || '',
      'State': rowS['State'] || '', 'Last Updated Time': lastUpdate,
      'Last Updated Formatted': formatDateTime(lastUpdate), 'Days Since Update': daysSince(lastUpdate)
    });
  });

  window.invGroupedByDsp = {};
  window.invFinalResults.forEach(function(r) {
    var dsp = (r['DSP Name'] || 'SCONOSCIUTO').trim();
    if (!window.invGroupedByDsp[dsp]) window.invGroupedByDsp[dsp] = [];
    window.invGroupedByDsp[dsp].push(r);
  });

  document.getElementById('invCountExcluded').textContent = excludedToday + excludedByState;
  document.getElementById('invCountFinal').textContent = window.invFinalResults.length;
  document.getElementById('invDspCount').textContent = getAllDspsToShow().length + ' DSP';
  document.getElementById('invDownloadAllBtn').disabled = window.invFinalResults.length === 0;
  renderDspGroups();
  showToast('✅ ' + window.invFinalResults.length + ' validi · ❌ ' + excludedToday + ' oggi · ❌ ' + excludedByState + ' consegnati');
}

function getAllDspsToShow() {
  var configured = Object.keys(window.invWebhooks).map(function(k) { return window.invWebhooks[k].displayName; });
  var fromData = Object.keys(window.invGroupedByDsp);
  var map = new Map();
  configured.forEach(function(name) { map.set(sanitizeKey(name), name); });
  fromData.forEach(function(name) { var key = sanitizeKey(name); if (!map.has(key)) map.set(key, name); });
  return Array.from(map.values()).sort(function(a, b) { return a.localeCompare(b); });
}

/* ============================================================
   RENDER DSP GROUPS
============================================================ */

function renderDspGroups() {
  var container = document.getElementById('invDspGroups');
  container.innerHTML = '';
  var dspNames = getAllDspsToShow();
  if (dspNames.length === 0) {
    container.innerHTML = '<div class="history-empty">Nessun DSP configurato per <strong>' + escapeHtml(getCurrentSite()) + '</strong>.</div>';
    return;
  }

  dspNames.forEach(function(dsp) {
    var dspKey = sanitizeKey(dsp);
    var rows = window.invGroupedByDsp[dsp] || [];
    var cfg = window.invWebhooks[dspKey];
    var isConfigured = !!cfg;
    var isEmpty = rows.length === 0;

    var group = document.createElement('div');
    group.className = 'dsp-group' + (isEmpty ? ' empty' : '') + (!isConfigured ? ' unconfigured' : '');

    var badge = isEmpty ? '<span class="dsp-badge empty">✅ Nessun missing</span>' : '<span class="dsp-badge">' + rows.length + ' missing</span>';
    var typeBadge = '';
    if (isConfigured) {
      typeBadge = cfg.webhookType === 'workflow'
        ? '<span class="dsp-badge type-workflow">🟣 Workflow</span>'
        : '<span class="dsp-badge type-incoming">🔵 Incoming</span>';
    }
    var configBadge = !isConfigured ? '<span class="dsp-badge warn">⚠️ Non configurato</span>' : '';

    var content;
    if (isEmpty) {
      content = '<div class="dsp-empty-msg">✅ Nessun pacco missing per ' + escapeHtml(dsp) + '.</div>';
    } else {
      var tableRows = rows.map(function(r) {
        var days = r['Days Since Update'];
        var daysClass = days === null ? '' : (days >= 3 ? 'days-critical' : days >= 2 ? 'days-warn' : 'days-ok');
        var daysLabel = days === null ? '—' : (days === 0 ? 'oggi' : days === 1 ? 'ieri' : days + 'gg');
        return '<tr><td>' + escapeHtml(r['Route Code']) + '</td><td class="tid-cell" data-tid="' + escapeHtml(r['Tracking ID']) + '">' + escapeHtml(r['Tracking ID']) + '</td><td><span class="state-badge">' + escapeHtml(r['State']) + '</span></td><td>' + escapeHtml(r['Address']) + '</td><td>' + escapeHtml(r['City']) + '</td><td>' + escapeHtml(r['Last Updated Formatted']) + '</td><td class="' + daysClass + '">' + daysLabel + '</td></tr>';
      }).join('');
      content = (!isConfigured ? '<div class="dsp-warn-msg">⚠️ Webhook non configurato.</div>' : '') + '<div class="dsp-table-wrap"><table><thead><tr><th>Route</th><th>Tracking ID</th><th>State</th><th>Address</th><th>City</th><th>Last Update</th><th>Giorni</th></tr></thead><tbody>' + tableRows + '</tbody></table></div>';
    }

    group.innerHTML = '<div class="dsp-header"><div class="dsp-title"><h3>🚚 ' + escapeHtml(dsp) + '</h3>' + badge + typeBadge + configBadge + '</div><div class="dsp-actions">' + (!isEmpty ? '<button data-action="copy-tids" data-dsp="' + escapeHtml(dsp) + '">📋 TID</button>' : '') + '<button data-action="preview-slack" data-dsp="' + escapeHtml(dsp) + '">👁️ Anteprima</button>' + (!isEmpty ? '<button data-action="export-dsp" data-dsp="' + escapeHtml(dsp) + '">📊 Excel</button>' : '') + '</div></div>' + content;
    container.appendChild(group);
  });

  container.querySelectorAll('button[data-action]').forEach(function(btn) { btn.addEventListener('click', handleDspAction); });
  container.querySelectorAll('.tid-cell').forEach(function(cell) { cell.addEventListener('click', handleTidCellClick); });
}

/* ============================================================
   DSP ACTIONS
============================================================ */

async function handleDspAction(e) {
  var action = e.target.dataset.action;
  var dsp = e.target.dataset.dsp;
  var dspKey = sanitizeKey(dsp);

  if (action === 'preview-slack') {
    var cfg = window.invWebhooks[dspKey];
    openSlackPreview(dsp, cfg ? cfg.url : '', cfg ? cfg.webhookType : 'incoming');
  } else if (action === 'export-dsp') {
    var rows = window.invGroupedByDsp[dsp];
    if (!rows || rows.length === 0) return;
    var site = getCurrentSite();
    exportToXlsx(rows.map(function(r) { return { 'Route Code': r['Route Code'], 'Tracking ID': r['Tracking ID'], 'State': r['State'], 'Address': r['Address'], 'City': r['City'], 'Last Updated': r['Last Updated Formatted'], 'Days': r['Days Since Update'] }; }), 'Missing_' + site + '_' + dsp.replace(/[^a-z0-9]/gi, '_') + '_' + getDateStamp() + '.xlsx', dsp.substring(0, 30));
  } else if (action === 'copy-tids') {
    var tidRows = window.invGroupedByDsp[dsp];
    if (!tidRows || tidRows.length === 0) return;
    var tids = tidRows.map(function(r) { return r['Tracking ID']; }).filter(Boolean);
    navigator.clipboard.writeText(tids.join('\n')).then(function() { showToast('📋 ' + tids.length + ' TID copiati'); });
  }
}

/* ============================================================
   MODAL EVENTS - SLACK
============================================================ */

document.getElementById('modalClose').addEventListener('click', closeModal);
document.getElementById('modalCancelBtn').addEventListener('click', function() {
  if (modalContext.mode === 'bulk') { showToast('⏭️ Saltato'); modal.classList.remove('show'); setTimeout(processNextBulk, 200); }
  else closeModal();
});
modal.addEventListener('click', function(e) { if (e.target === modal) closeModal(); });

document.getElementById('modalEditBtn').addEventListener('click', function() {
  var isEditing = slackEditArea.classList.contains('show');
  if (isEditing) { refreshPreview(slackEditArea.value); slackEditArea.classList.remove('show'); slackPreview.classList.remove('hide'); this.textContent = '✏️ Modifica testo'; }
  else { slackEditArea.value = modalContext.currentText; slackEditArea.classList.add('show'); slackPreview.classList.add('hide'); this.textContent = '👁️ Anteprima'; }
});

slackEditArea.addEventListener('input', function() {
  charCountEl.textContent = this.value.length.toLocaleString('it-IT');
  var limit = getEffectiveCharLimit(modalContext.webhookType);
  charLimitEl.innerHTML = this.value.length > limit ? '⚠️ <strong class="warn">Supera limite</strong>' : '✅ Limite: ' + limit.toLocaleString('it-IT');
});

document.getElementById('modalCopyBtn').addEventListener('click', async function() {
  var text = slackEditArea.classList.contains('show') ? slackEditArea.value : modalContext.currentText;
  try { await navigator.clipboard.writeText(text); showToast('📋 Copiato'); } catch (e) { showToast('⚠️ Errore copia'); }
});

modalSendBtn.addEventListener('click', async function() {
  if (!modalContext.webhookUrl) { showToast('⚠️ Webhook non configurato'); return; }
  var finalText = slackEditArea.classList.contains('show') ? slackEditArea.value : modalContext.currentText;
  if (!finalText.trim()) { showToast('⚠️ Vuoto'); return; }
  var limit = getEffectiveCharLimit(modalContext.webhookType);
  if (finalText.length > limit && !confirm('Supera limite. Inviare?')) return;

  this.disabled = true; this.textContent = '⏳ Invio...';
  var result = await sendToSlackWithRetry(modalContext.webhookUrl, modalContext.webhookType, finalText, modalContext.dsp, modalContext.rowCount);
  await recordSendAttempt({ dsp: modalContext.dsp, webhookType: modalContext.webhookType, status: result.success ? 'success' : 'error', httpStatus: result.httpStatus, error: result.error, text: finalText, rowCount: modalContext.rowCount, formatMode: modalContext.formatMode, mode: modalContext.mode, attempts: result.attempts });

  if (result.success) {
    showToast('✅ Inviato a ' + modalContext.dsp + ' [HTTP ' + result.httpStatus + ']');
    modal.classList.remove('show');
    if (modalContext.mode === 'bulk') setTimeout(processNextBulk, BULK_DELAY_MS);
  } else {
    showToast('❌ Errore: ' + result.error, 5000);
    this.disabled = false; this.textContent = '✅ Conferma Invio';
  }
});

document.getElementById('invSendAllBtn').addEventListener('click', function() {
  var allDsps = getAllDspsToShow();
  var withWebhook = allDsps.filter(function(d) { return window.invWebhooks[sanitizeKey(d)]; });
  if (withWebhook.length === 0) { showToast('⚠️ Nessun DSP configurato'); return; }
  if (!confirm('[' + getCurrentSite() + '] Inviare a ' + withWebhook.length + ' DSP?')) return;
  modalContext.pendingDsps = withWebhook.slice();
  processNextBulk();
});

document.getElementById('invDownloadAllBtn').addEventListener('click', function() {
  if (window.invFinalResults.length === 0) return;
  var site = getCurrentSite();
  var wb = XLSX.utils.book_new();
  var wsAll = XLSX.utils.json_to_sheet(window.invFinalResults.map(function(r) { return { 'DSP Name': r['DSP Name'], 'Route Code': r['Route Code'], 'Tracking ID': r['Tracking ID'], 'State': r['State'], 'Address': r['Address'], 'City': r['City'], 'Last Updated': r['Last Updated Formatted'], 'Days': r['Days Since Update'] }; }));
  XLSX.utils.book_append_sheet(wb, wsAll, 'Tutti');
  Object.keys(window.invGroupedByDsp).forEach(function(dsp) {
    var ws = XLSX.utils.json_to_sheet(window.invGroupedByDsp[dsp].map(function(r) { return { 'Route Code': r['Route Code'], 'Tracking ID': r['Tracking ID'], 'State': r['State'], 'Address': r['Address'], 'City': r['City'], 'Last Updated': r['Last Updated Formatted'], 'Days': r['Days Since Update'] }; }));
    XLSX.utils.book_append_sheet(wb, ws, dsp.replace(/[\\/?*\[\]:]/g, '_').substring(0, 30));
  });
  XLSX.writeFile(wb, 'InvioMissing_' + site + '_' + getDateStamp() + '.xlsx');
});

/* ============================================================
   PAGE: LOG INVII
============================================================ */

async function renderSendLog() {
  try { window.sendLogCache = await logGetAll(); } catch (e) { window.sendLogCache = []; }

  var total = window.sendLogCache.length;
  var successes = window.sendLogCache.filter(function(l) { return l.status === 'success'; }).length;
  var errors = window.sendLogCache.filter(function(l) { return l.status === 'error'; }).length;
  var lastDate = window.sendLogCache[0] ? new Date(window.sendLogCache[0].timestamp).toLocaleString('it-IT') : '—';

  document.getElementById('logTotalCount').textContent = total;
  document.getElementById('logSuccessCount').textContent = successes;
  document.getElementById('logErrorCount').textContent = errors;
  document.getElementById('logLastDate').textContent = lastDate;

  if (typeof drawTimelineChart === 'function') drawTimelineChart();

  var filter = document.getElementById('logSearch').value.toLowerCase().trim();
  var statusFilter = document.getElementById('logFilterStatus').value;
  var filtered = window.sendLogCache;

  if (statusFilter) filtered = filtered.filter(function(l) { return l.status === statusFilter; });
  if (filter) {
    filtered = filtered.filter(function(l) {
      return (l.dsp || '').toLowerCase().includes(filter) ||
             (l.status || '').toLowerCase().includes(filter) ||
             (l.error || '').toLowerCase().includes(filter) ||
             (l.createdBy || '').toLowerCase().includes(filter) ||
             new Date(l.timestamp).toLocaleString('it-IT').toLowerCase().includes(filter);
    });
  }

  var meta = document.getElementById('logMeta');
  meta.textContent = (filter || statusFilter)
    ? filtered.length + ' di ' + total + ' invii (filtrati)'
    : total + ' invii salvati su Supabase';

  var container = document.getElementById('logList');
  if (filtered.length === 0) {
    container.innerHTML = '<div class="history-empty">' + (total === 0 ? 'Nessun invio registrato.' : 'Nessun risultato per i filtri.') + '</div>';
    return;
  }

  container.innerHTML = '';
  filtered.forEach(function(entry) {
    var date = new Date(entry.timestamp);
    var dateStr = date.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' });
    var timeStr = date.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    var statusClass = entry.status === 'success' ? 'log-badge-success' : 'log-badge-error';
    var statusIcon = entry.status === 'success' ? '✅' : '❌';
    var statusLabel = entry.status === 'success' ? 'OK ' + (entry.httpStatus || '200') : 'ERR ' + (entry.httpStatus || '');
    var typeClass = entry.webhookType === 'workflow' ? 'log-badge-workflow' : 'log-badge-incoming';
    var typeLabel = entry.webhookType === 'workflow' ? 'Workflow' : 'Incoming';
    var authorHtml = entry.createdBy ? '<span class="log-badge log-badge-author">👤 ' + escapeHtml(entry.createdBy) + '</span>' : '';
    var recordCount = entry.rowCount || 0;
    var formatLabel = entry.formatMode || '—';
    var modeLabel = entry.mode || 'single';
    var modeIcon = modeLabel === 'bulk' ? '👥' : '👤';
    var errorHtml = entry.error ? '<div class="log-item-error-msg">⚠️ ' + escapeHtml(entry.error) + '</div>' : '';

    var item = document.createElement('div');
    item.className = 'log-item' + (entry.status === 'error' ? ' log-item-has-error' : '');
    item.innerHTML = ''
      + '<div class="log-item-left">'
      +   '<span class="log-item-dsp">' + escapeHtml(entry.dsp || 'N/A') + '</span>'
      +   '<span class="log-badge ' + statusClass + '">' + statusIcon + ' ' + statusLabel + '</span>'
      +   '<span class="log-badge ' + typeClass + '">● ' + typeLabel + '</span>'
      +   authorHtml
      + '</div>'
      + '<div class="log-item-right">'
      +   '<span class="log-item-date">' + dateStr + ', ' + timeStr + '</span>'
      +   '<span class="log-item-meta">📋 ' + recordCount + ' record · 📝 ' + formatLabel + ' · ' + modeIcon + ' ' + modeLabel + '</span>'
      + '</div>'
      + errorHtml;
    container.appendChild(item);
  });
}

document.getElementById('logSearch').addEventListener('input', renderSendLog);
document.getElementById('logFilterStatus').addEventListener('change', renderSendLog);

document.getElementById('logExportXlsxBtn').addEventListener('click', function() {
  if (!window.sendLogCache.length) { showToast('⚠️ Nessun log'); return; }
  var site = getCurrentSite();
  exportToXlsx(window.sendLogCache.map(function(l) { return { 'Data': new Date(l.timestamp).toLocaleString('it-IT'), 'DSP': l.dsp, 'Autore': l.createdBy || '—', 'Esito': l.status, 'HTTP': l.httpStatus || '', 'Tipo': l.webhookType, 'Record': l.rowCount, 'Formato': l.formatMode, 'Modalità': l.mode, 'Tentativi': l.attempts, 'Errore': l.error || '' }; }), 'LogInvii_' + site + '_' + getDateStamp() + '.xlsx', 'Log ' + site);
});

document.getElementById('logExportCsvBtn').addEventListener('click', function() {
  if (!window.sendLogCache.length) { showToast('⚠️ Nessun log'); return; }
  var site = getCurrentSite();
  var csv = Papa.unparse(window.sendLogCache.map(function(l) { return { timestamp: l.timestamp, dsp: l.dsp, created_by: l.createdBy || '', status: l.status, httpStatus: l.httpStatus, webhookType: l.webhookType, rowCount: l.rowCount, formatMode: l.formatMode, mode: l.mode, attempts: l.attempts, error: l.error }; }));
  var blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a'); a.href = url; a.download = 'LogInvii_' + site + '_' + getDateStamp() + '.csv'; a.click();
  URL.revokeObjectURL(url);
});

document.getElementById('logClearBtn').addEventListener('click', async function() {
  var site = getCurrentSite();
  if (!confirm('Svuotare log per ' + site + '?')) return;
  await logClear(); window.sendLogCache = []; await renderSendLog(); showToast('🗑️ Log svuotato');
});

/* ============================================================
   TAB SWITCHING
============================================================ */

document.querySelectorAll('.tab').forEach(function(tab) {
  tab.addEventListener('click', function() {
    var pageId = this.dataset.page;
    document.querySelectorAll('.tab').forEach(function(t) { t.classList.remove('active'); });
    document.querySelectorAll('.page').forEach(function(p) { p.classList.remove('active'); });
    this.classList.add('active');
    document.getElementById(pageId).classList.add('active');
    if (pageId === 'page-log') { renderSendLog(); if (typeof resetRtCounter === 'function') resetRtCounter(); }
    if (pageId === 'page-compare' && typeof renderHistory === 'function') renderHistory();
    if (pageId === 'page-invio') updateLastComparisonInfo();
    if (pageId === 'page-dashboard' && typeof dashRefresh === 'function') dashRefresh();
  });
});

/* ============================================================
   CONFIG MODAL — 🆕 v3.5.1: chiama initAdminUI ad ogni apertura
============================================================ */

document.getElementById('openConfigBtn').addEventListener('click', async function() {
  window.invWebhooks = await webhookGetAll();
  renderConfigList();
  if (typeof initAdminUI === 'function') await initAdminUI();
  configModal.classList.add('show');
});

document.getElementById('configClose').addEventListener('click', closeConfigModal);
document.getElementById('configCloseBtn').addEventListener('click', closeConfigModal);
configModal.addEventListener('click', function(e) { if (e.target === configModal) closeConfigModal(); });

document.getElementById('addDspBtn').addEventListener('click', async function() {
  var name = document.getElementById('newDspName').value.trim();
  var url = document.getElementById('newDspWebhook').value.trim();
  var type = document.getElementById('newDspType').value;
  if (!name) { showToast('⚠️ Nome obbligatorio'); return; }
  if (!url) { showToast('⚠️ URL obbligatorio'); return; }
  if (type === 'auto') type = detectWebhookType(url) || 'incoming';
  if (!isValidSlackWebhook(url) && !confirm('URL non standard. Salvare?')) return;
  await webhookSet(sanitizeKey(name), url, name, type);
  window.invWebhooks = await webhookGetAll();
  renderConfigList();
  document.getElementById('newDspName').value = '';
  document.getElementById('newDspWebhook').value = '';
  document.getElementById('newDspType').value = 'auto';
  showToast('✅ ' + name + ' aggiunto');
});

document.getElementById('clearConfigBtn').addEventListener('click', async function() {
  var site = getCurrentSite();
  if (!confirm('Eliminare TUTTI i DSP per ' + site + '?')) return;
  var keys = Object.keys(window.invWebhooks);
  for (var i = 0; i < keys.length; i++) await webhookDelete(keys[i]);
  window.invWebhooks = {};
  renderConfigList();
  showToast('🗑️ DSP eliminati');
});

/* ============================================================
   CONFIG: Backup / Restore
============================================================ */

document.getElementById('exportConfigBtn').addEventListener('click', async function() {
  var data = await webhookGetAll();
  var identity = getCurrentIdentity();
  var site = getCurrentSite();
  var blob = new Blob([JSON.stringify({ version: CONFIG_EXPORT_VERSION, ds_site: site, exported_at: new Date().toISOString(), exported_by: identity ? identity.name : '', webhooks: data }, null, 2)], { type: 'application/json' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a'); a.href = url; a.download = 'MissingManager_' + site + '_Config_' + getDateStamp() + '.json'; a.click();
  URL.revokeObjectURL(url);
  showToast('📤 Config ' + site + ' esportata');
});

document.getElementById('importConfigBtn').addEventListener('click', function() { document.getElementById('importConfigFile').click(); });
document.getElementById('importConfigFile').addEventListener('change', function(e) {
  var file = e.target.files[0]; if (!file) return;
  var reader = new FileReader();
  reader.onload = async function(ev) {
    try {
      var parsed = JSON.parse(ev.target.result);
      var data = parsed.webhooks || parsed;
      if (!data || typeof data !== 'object') throw new Error('Formato non valido');
      var keys = Object.keys(data);
      if (keys.length === 0) throw new Error('Nessun DSP');
      var site = getCurrentSite();
      var msg = 'Importare ' + keys.length + ' DSP in ' + site + '?';
      if (parsed.ds_site && parsed.ds_site !== site) msg += '\n⚠️ File da sede ' + parsed.ds_site;
      if (!confirm(msg)) return;
      for (var i = 0; i < keys.length; i++) {
        var cfg = data[keys[i]];
        if (cfg && cfg.url && cfg.displayName) await webhookSet(keys[i], cfg.url, cfg.displayName, cfg.webhookType || 'incoming');
      }
      window.invWebhooks = await webhookGetAll();
      renderConfigList();
      showToast('📥 ' + keys.length + ' DSP importati');
    } catch (err) { showToast('❌ ' + err.message); }
  };
  reader.readAsText(file);
  e.target.value = '';
});

/* ============================================================
   GESTIONE SEDI (in Area Admin)
============================================================ */

var addSiteBtn = document.getElementById('addSiteBtn');
if (addSiteBtn) {
  addSiteBtn.addEventListener('click', async function() {
    var code = document.getElementById('newSiteCode').value.trim().toUpperCase();
    var label = document.getElementById('newSiteLabel').value.trim();
    var country = document.getElementById('newSiteCountry').value;

    if (!code || code.length < 2) { showToast('⚠️ Codice min 2 caratteri'); return; }
    if (!/^[A-Z0-9]+$/.test(code)) { showToast('⚠️ Solo lettere/numeri maiuscoli'); return; }

    try {
      await siteAdd(code, label || code, country);
      document.getElementById('newSiteCode').value = '';
      document.getElementById('newSiteLabel').value = '';
      if (typeof renderSitesList === 'function') await renderSitesList();
      showToast('✅ Sede ' + code + ' aggiunta');
    } catch (err) {
      if (err.code === '23505') showToast('⚠️ Sede "' + code + '" già esistente');
      else showToast('❌ ' + err.message);
    }
  });
}

/* ============================================================
   🆕 v3.5.1 - ADMIN AREA HANDLERS (con refresh UI automatico)
============================================================ */

// Apri Area Admin (dal menu Config)
var openAdminAreaBtn = document.getElementById('openAdminAreaBtn');
if (openAdminAreaBtn) {
  openAdminAreaBtn.addEventListener('click', function() {
    configModal.classList.remove('show');
    if (typeof openAdminArea === 'function') openAdminArea();
  });
}

// Chiudi Area Admin (con refresh UI)
var adminAreaClose = document.getElementById('adminAreaClose');
var adminAreaCloseBtn = document.getElementById('adminAreaCloseBtn');
if (adminAreaClose) adminAreaClose.addEventListener('click', async function() {
  if (typeof closeAdminArea === 'function') closeAdminArea();
  // 🆕 Re-init UI (nel caso bottone si sia perso)
  if (typeof initAdminUI === 'function') await initAdminUI();
});
if (adminAreaCloseBtn) adminAreaCloseBtn.addEventListener('click', async function() {
  if (typeof closeAdminArea === 'function') closeAdminArea();
  if (typeof initAdminUI === 'function') await initAdminUI();
});

// Chiusura Area Admin cliccando fuori
var adminAreaModal = document.getElementById('adminAreaModal');
if (adminAreaModal) {
  adminAreaModal.addEventListener('click', async function(e) {
    if (e.target === adminAreaModal) {
      if (typeof closeAdminArea === 'function') closeAdminArea();
      if (typeof initAdminUI === 'function') await initAdminUI();
    }
  });
}

// Logout admin (con refresh UI)
var adminLogoutBtn = document.getElementById('adminLogoutBtn');
if (adminLogoutBtn) adminLogoutBtn.addEventListener('click', async function() {
  if (typeof handleAdminLogout === 'function') {
    await handleAdminLogout();
    // 🆕 Aggiorna UI dopo logout (già chiamata in handleAdminLogout, ma sicurezza extra)
    if (typeof initAdminUI === 'function') await initAdminUI();
  }
});

// Cambia LA MIA Password (admin loggato)
var changePasswordBtn = document.getElementById('changePasswordBtn');
if (changePasswordBtn) changePasswordBtn.addEventListener('click', function() {
  if (typeof showChangePasswordModal === 'function') showChangePasswordModal();
});

var changePwdSubmit = document.getElementById('changePwdSubmit');
var changePwdCancel = document.getElementById('changePwdCancel');
var changePwdCancelX = document.getElementById('changePwdCancelX');
if (changePwdSubmit) changePwdSubmit.addEventListener('click', function() {
  if (typeof handleChangePasswordSubmit === 'function') handleChangePasswordSubmit();
});
if (changePwdCancel) changePwdCancel.addEventListener('click', function() {
  document.getElementById('changePasswordModal').classList.remove('show');
});
if (changePwdCancelX) changePwdCancelX.addEventListener('click', function() {
  document.getElementById('changePasswordModal').classList.remove('show');
});

// Grant Admin (crea nuovo admin con user+password)
var grantAdminBtn = document.getElementById('grantAdminBtn');
if (grantAdminBtn) grantAdminBtn.addEventListener('click', function() {
  if (typeof showGrantAdminModal === 'function') showGrantAdminModal();
});

var grantAdminConfirm = document.getElementById('grantAdminConfirm');
var grantAdminCancel = document.getElementById('grantAdminCancel');
var grantAdminCancelBtn = document.getElementById('grantAdminCancelBtn');
if (grantAdminConfirm) grantAdminConfirm.addEventListener('click', function() {
  if (typeof handleGrantAdminConfirm === 'function') handleGrantAdminConfirm();
});
if (grantAdminCancel) grantAdminCancel.addEventListener('click', function() {
  document.getElementById('grantAdminModal').classList.remove('show');
});
if (grantAdminCancelBtn) grantAdminCancelBtn.addEventListener('click', function() {
  document.getElementById('grantAdminModal').classList.remove('show');
});

// Enter key su grant admin form (submit automatico)
var grantAdminPwdConfirmInput = document.getElementById('grantAdminPasswordConfirm');
if (grantAdminPwdConfirmInput) {
  grantAdminPwdConfirmInput.addEventListener('keydown', function(e) {
    if (e.key === 'Enter' && typeof handleGrantAdminConfirm === 'function') {
      handleGrantAdminConfirm();
    }
  });
}

// Enter key su change password
var changePwdConfirmInput = document.getElementById('changePwdConfirm');
if (changePwdConfirmInput) {
  changePwdConfirmInput.addEventListener('keydown', function(e) {
    if (e.key === 'Enter' && typeof handleChangePasswordSubmit === 'function') {
      handleChangePasswordSubmit();
    }
  });
}

// Refresh Dashboard Cross-Site
var refreshCrossSiteBtn = document.getElementById('refreshCrossSiteBtn');
if (refreshCrossSiteBtn) {
  refreshCrossSiteBtn.addEventListener('click', async function() {
    this.disabled = true;
    var originalHtml = this.innerHTML;
    this.textContent = '⏳';
    try {
      if (typeof renderCrossSiteDashboard === 'function') {
        await renderCrossSiteDashboard();
        showToast('✅ Dashboard aggiornata');
      }
    } catch (e) {
      showToast('❌ ' + e.message);
    }
    this.disabled = false;
    this.innerHTML = originalHtml;
  });
}