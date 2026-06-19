/* ============================================================
   APP - Bootstrap + pagine Invio Missing & Log
   v4.0 — No Driver Id, Route-based, Copy TID, Author tracking
============================================================ */

window.invMissingData = [];
window.invSearchData = [];
window.invFinalResults = [];
window.invGroupedByDsp = {};
window.invWebhooks = {};
window.sendLogCache = [];

/* ============================================================
   CROSS-PAGE: carica dati da Generatore CSV (cronologia)
============================================================ */

async function updateLastComparisonInfo() {
  var infoEl = document.getElementById('lastComparisonInfo');
  var btn = document.getElementById('loadFromHistoryBtn');
  if (!infoEl || !btn) return;

  try {
    var history = await dbGetAll();
    if (history.length === 0) {
      infoEl.innerHTML = '📭 Nessun confronto in cronologia.<br><small>Vai su <strong>Generatore CSV</strong> per crearne uno.</small>';
      btn.disabled = true;
      delete btn.dataset.comparisonId;
      return;
    }
    var last = history[0];
    var date = new Date(last.date);
    var dateStr = date.toLocaleString('it-IT', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit'
    });
    var authorInfo = last.createdBy
      ? '<br>👤 Generato da: <strong>' + escapeHtml(last.createdBy) + '</strong>'
      : '';

    infoEl.innerHTML = ''
      + '📅 <strong>' + dateStr + '</strong><br>'
      + '📋 <strong>' + last.matchCount + '</strong> pacchi missing<br>'
      + '📁 <small>' + escapeHtml(last.file1Name) + ' ↔ ' + escapeHtml(last.file2Name) + '</small>'
      + authorInfo;

    btn.disabled = false;
    btn.dataset.comparisonId = last.id;
  } catch (e) {
    infoEl.textContent = '⚠️ Errore caricamento cronologia: ' + e.message;
    btn.disabled = true;
  }
}

document.getElementById('loadFromHistoryBtn').addEventListener('click', async function() {
  var id = parseInt(this.dataset.comparisonId);
  if (!id) {
    showToast('⚠️ Nessun confronto disponibile');
    return;
  }

  this.disabled = true;
  var originalText = this.textContent;
  this.textContent = '⏳ Caricamento...';

  try {
    var entry = await dbGet(id);
    if (!entry || !entry.results || entry.results.length === 0) {
      showToast('⚠️ Confronto vuoto o non trovato');
      return;
    }

    window.invMissingData = entry.results.map(function(r) {
      return {
        'DSP Name': r['DSP Name'] || '',
        'Route Code': r['Route Code'] || '',
        'Tracking ID': r['Tracking ID'] || '',
        'Address': r['Address'] || '',
        'City': r['City'] || ''
      };
    });

    window.invSearchData = entry.results.map(function(r) {
      return {
        'Tracking ID': r['Tracking ID'] || '',
        'Last Updated Time': r['Last Updated Time'] || '',
        'State': r['State'] || ''
      };
    });

    document.getElementById('invCountMissing').textContent = window.invMissingData.length;
    document.getElementById('invCountSearch').textContent = window.invSearchData.length;

    await invAutoCompare();
    var dateStr = new Date(entry.date).toLocaleDateString('it-IT');
    showToast('📂 Caricati ' + window.invMissingData.length + ' pacchi dal confronto del ' + dateStr);
  } catch (err) {
    console.error(err);
    showToast('⚠️ Errore: ' + err.message);
  } finally {
    this.disabled = false;
    this.textContent = originalText;
  }
});

/* ============================================================
   PAGE: INVIO MISSING — Drop Zone unificata (auto-detect)
============================================================ */

var invUploadZone = document.getElementById('invUploadZone');
var invMultiFileInput = document.getElementById('invMultiFileInput');
var invBrowseBtn = document.getElementById('invBrowseBtn');
var invUploadZoneStatus = document.getElementById('invUploadZoneStatus');

if (invUploadZone) {
  ['dragenter', 'dragover'].forEach(function(evt) {
    invUploadZone.addEventListener(evt, function(e) {
      e.preventDefault(); e.stopPropagation();
      invUploadZone.classList.add('drag-over');
    });
  });
  ['dragleave', 'drop'].forEach(function(evt) {
    invUploadZone.addEventListener(evt, function(e) {
      e.preventDefault(); e.stopPropagation();
      invUploadZone.classList.remove('drag-over');
    });
  });

  invUploadZone.addEventListener('drop', function(e) {
    var files = Array.from(e.dataTransfer.files).filter(function(f) { return f.name.toLowerCase().endsWith('.csv'); });
    if (files.length === 0) {
      showToast('⚠️ Trascina file .csv');
      return;
    }
    handleInvMultiFiles(files);
  });

  invBrowseBtn.addEventListener('click', function() { invMultiFileInput.click(); });
  invMultiFileInput.addEventListener('change', function(e) {
    handleInvMultiFiles(Array.from(e.target.files));
    e.target.value = '';
  });
}

async function handleInvMultiFiles(files) {
  invUploadZoneStatus.innerHTML = '<div class="status-row">⏳ Analisi di ' + files.length + ' file...</div>';

  var detected = { missing: null, search: null, unknown: [] };

  for (var fi = 0; fi < files.length; fi++) {
    var file = files[fi];
    try {
      var data = await parseCSVAsync(file);
      var cols = Object.keys(data[0] || {});

      var isMissing = REQUIRED_INV_MISSING.every(function(c) { return cols.includes(c); });
      var isSearch = REQUIRED_INV_SEARCH.every(function(c) { return cols.includes(c); });

      if (isMissing && !isSearch) {
        detected.missing = { file: file, data: data };
      } else if (isSearch && !isMissing) {
        detected.search = { file: file, data: data };
      } else if (isMissing && isSearch) {
        if (cols.includes('Last Updated Time') && cols.includes('State')) {
          detected.search = { file: file, data: data };
        } else {
          detected.missing = { file: file, data: data };
        }
      } else {
        detected.unknown.push(file);
      }
    } catch (err) {
      detected.unknown.push(file);
    }
  }

  var statusRows = [];

  if (detected.missing) {
    window.invMissingData = detected.missing.data;
    document.getElementById('invCountMissing').textContent = window.invMissingData.length;
    statusRows.push('<div class="status-row ok">✅ <strong>Missing</strong>: ' + escapeHtml(detected.missing.file.name) + ' (' + window.invMissingData.length + ' righe)</div>');
  }

  if (detected.search) {
    window.invSearchData = detected.search.data;
    document.getElementById('invCountSearch').textContent = window.invSearchData.length;
    statusRows.push('<div class="status-row ok">✅ <strong>SearchResults</strong>: ' + escapeHtml(detected.search.file.name) + ' (' + window.invSearchData.length + ' righe)</div>');
  }

  if (detected.unknown.length > 0) {
    detected.unknown.forEach(function(f) {
      statusRows.push('<div class="status-row err">❌ <strong>Non riconosciuto</strong>: ' + escapeHtml(f.name) + ' — colonne mancanti</div>');
    });
  }

  if (!window.invMissingData.length && !detected.missing) {
    statusRows.push('<div class="status-row pending">⏳ In attesa: Missing (' + REQUIRED_INV_MISSING.join(', ') + ')</div>');
  }
  if (!window.invSearchData.length && !detected.search) {
    statusRows.push('<div class="status-row pending">⏳ In attesa: SearchResults (' + REQUIRED_INV_SEARCH.join(', ') + ')</div>');
  }

  invUploadZoneStatus.innerHTML = statusRows.join('');

  if (window.invMissingData.length > 0 && window.invSearchData.length > 0) {
    await invAutoCompare();
  }
}

/* ============================================================
   COMPARE LOGIC — Filtri: oggi + State (no Driver)
============================================================ */

async function invAutoCompare() {
  window.invWebhooks = await webhookGetAll();

  if (window.invMissingData.length === 0 || window.invSearchData.length === 0) {
    window.invFinalResults = [];
    window.invGroupedByDsp = {};
    document.getElementById('invCountExcluded').textContent = '0';
    document.getElementById('invCountFinal').textContent = '0';
    document.getElementById('invDspCount').textContent = Object.keys(window.invWebhooks).length + ' DSP';
    document.getElementById('invDownloadAllBtn').disabled = true;
    updateExcludedSubtext(0, 0);
    renderDspGroups();
    return;
  }

  var mapSearch = {};
  window.invSearchData.forEach(function(row) {
    var tid = String(row['Tracking ID'] || '').trim();
    if (tid) mapSearch[tid] = row;
  });

  window.invFinalResults = [];
  var excludedToday = 0;
  var excludedByState = 0;

  window.invMissingData.forEach(function(rowM) {
    var tid = String(rowM['Tracking ID'] || '').trim();
    var rowS = mapSearch[tid];
    if (!rowS) return;

    var lastUpdate = rowS['Last Updated Time'] || '';
    var state = String(rowS['State'] || '').trim().toLowerCase();

    if (isToday(lastUpdate)) {
      excludedToday++;
      return;
    }

    if (EXCLUDED_STATES.includes(state)) {
      excludedByState++;
      return;
    }

    window.invFinalResults.push({
      'DSP Name': rowM['DSP Name'] || '',
      'Route Code': rowM['Route Code'] || '',
      'Tracking ID': tid,
      'Address': rowM['Address'] || '',
      'City': rowM['City'] || '',
      'State': rowS['State'] || '',
      'Last Updated Time': lastUpdate,
      'Last Updated Formatted': formatDateTime(lastUpdate),
      'Days Since Update': daysSince(lastUpdate)
    });
  });

  window.invGroupedByDsp = {};
  window.invFinalResults.forEach(function(r) {
    var dsp = (r['DSP Name'] || 'SCONOSCIUTO').trim();
    if (!window.invGroupedByDsp[dsp]) window.invGroupedByDsp[dsp] = [];
    window.invGroupedByDsp[dsp].push(r);
  });

  var totalExcluded = excludedToday + excludedByState;
  document.getElementById('invCountExcluded').textContent = totalExcluded;
  document.getElementById('invCountFinal').textContent = window.invFinalResults.length;
  document.getElementById('invDspCount').textContent = getAllDspsToShow().length + ' DSP';
  document.getElementById('invDownloadAllBtn').disabled = window.invFinalResults.length === 0;
  updateExcludedSubtext(excludedToday, excludedByState);
  renderDspGroups();
  showToast(
    '✅ ' + window.invFinalResults.length + ' validi · ' +
    '❌ ' + excludedToday + ' oggi · ❌ ' + excludedByState + ' consegnati/ricevuti'
  );
}

function updateExcludedSubtext(byToday, byState) {
  var statCard = document.getElementById('invCountExcluded');
  if (statCard) statCard = statCard.closest('.stat-card');
  if (!statCard) return;

  var sub = statCard.querySelector('.stat-sub');
  if (!sub) {
    sub = document.createElement('div');
    sub.className = 'stat-sub';
    statCard.appendChild(sub);
  }

  if (byToday === 0 && byState === 0) {
    sub.textContent = 'Aggiornati oggi o Delivered/Received';
  } else {
    var parts = [];
    if (byToday > 0) parts.push(byToday + ' aggiornati oggi');
    if (byState > 0) parts.push(byState + ' Delivered/Received');
    sub.innerHTML = parts.join(' · ');
  }
}

function getAllDspsToShow() {
  var configured = Object.keys(window.invWebhooks).map(function(k) { return window.invWebhooks[k].displayName; });
  var fromData = Object.keys(window.invGroupedByDsp);
  var map = new Map();
  configured.forEach(function(name) { map.set(sanitizeKey(name), name); });
  fromData.forEach(function(name) {
    var key = sanitizeKey(name);
    if (!map.has(key)) map.set(key, name);
  });
  return Array.from(map.values()).sort(function(a, b) { return a.localeCompare(b); });
}

/* ============================================================
   RENDER: gruppi DSP con tabelle + copy TID
============================================================ */

function renderDspGroups() {
  var container = document.getElementById('invDspGroups');
  container.innerHTML = '';
  var dspNames = getAllDspsToShow();

  if (dspNames.length === 0) {
    container.innerHTML = '<div class="history-empty">Nessun DSP configurato e nessun dato caricato.<br>Apri <strong>⚙️ Configurazione</strong> per aggiungere webhook Slack,<br>oppure carica i dati da <strong>Generatore CSV</strong> o upload manuale.</div>';
    return;
  }

  dspNames.forEach(function(dsp) {
    var dspKey = sanitizeKey(dsp);
    var rows = window.invGroupedByDsp[dsp] || [];
    var cfg = window.invWebhooks[dspKey];
    var isConfigured = !!cfg;
    var isEmpty = rows.length === 0;
    var formatLabel = isEmpty ? '' : (rows.length <= HYBRID_THRESHOLD ? 'Dettagliato' : 'Compatto');

    var group = document.createElement('div');
    group.className = 'dsp-group' + (isEmpty ? ' empty' : '') + (!isConfigured ? ' unconfigured' : '');

    var badge = isEmpty
      ? '<span class="dsp-badge empty">✅ Nessun missing</span>'
      : '<span class="dsp-badge">' + rows.length + ' missing</span>';

    var formatBadge = formatLabel ? '<span class="dsp-badge format">📝 ' + formatLabel + '</span>' : '';

    var typeBadge = '';
    if (isConfigured) {
      var typeClass = cfg.webhookType === 'workflow' ? 'type-workflow' : 'type-incoming';
      var typeIcon = cfg.webhookType === 'workflow' ? '🟣' : '🔵';
      var typeLabel = cfg.webhookType === 'workflow' ? 'Workflow' : 'Incoming';
      typeBadge = '<span class="dsp-badge ' + typeClass + '">' + typeIcon + ' ' + typeLabel + '</span>';
    }

    var configBadge = !isConfigured ? '<span class="dsp-badge warn">⚠️ Webhook non configurato</span>' : '';

    var content;
    if (isEmpty) {
      content = '<div class="dsp-empty-msg">✅ Nessun pacco missing per ' + escapeHtml(dsp) + '. Puoi inviare il messaggio di conferma giornaliera.</div>';
    } else {
      var warnMsg = '';
      if (!isConfigured) {
        warnMsg = '<div class="dsp-warn-msg">⚠️ Questo DSP non ha un webhook Slack configurato. Apri <strong>⚙️ Configurazione</strong> per aggiungerlo.</div>';
      }
      var tableRows = rows.map(function(r) {
        var days = r['Days Since Update'];
        var daysClass = days === null ? '' : (days >= 3 ? 'days-critical' : days >= 2 ? 'days-warn' : 'days-ok');
        var daysLabel = days === null ? '—' : (days === 0 ? 'oggi' : days === 1 ? 'ieri' : days + 'gg');
        return ''
          + '<tr>'
          + '<td>' + escapeHtml(r['Route Code']) + '</td>'
          + '<td class="tid-cell" data-tid="' + escapeHtml(r['Tracking ID']) + '" title="Click per copiare">' + escapeHtml(r['Tracking ID']) + '</td>'
          + '<td><span class="state-badge">' + escapeHtml(r['State']) + '</span></td>'
          + '<td>' + escapeHtml(r['Address']) + '</td>'
          + '<td>' + escapeHtml(r['City']) + '</td>'
          + '<td>' + escapeHtml(r['Last Updated Formatted']) + '</td>'
          + '<td class="' + daysClass + '">' + daysLabel + '</td>'
          + '</tr>';
      }).join('');

      content = warnMsg + '<div class="dsp-table-wrap"><table><thead><tr>'
        + '<th>Route Code</th><th>Tracking ID</th><th>State</th><th>Address</th><th>City</th><th>Last Update</th><th>Giorni</th>'
        + '</tr></thead><tbody>' + tableRows + '</tbody></table></div>';
    }

    group.innerHTML = ''
      + '<div class="dsp-header">'
      +   '<div class="dsp-title">'
      +     '<h3>🚚 ' + escapeHtml(dsp) + '</h3>'
      +     badge + formatBadge + typeBadge + configBadge
      +   '</div>'
      +   '<div class="dsp-actions">'
      +     (!isEmpty ? '<button data-action="copy-tids" data-dsp="' + escapeHtml(dsp) + '" title="Copia tutti i Tracking ID">📋 Copia TID</button>' : '')
      +     '<button data-action="preview-slack" data-dsp="' + escapeHtml(dsp) + '">👁️ Anteprima ' + (isConfigured ? '& Invia' : '(no invio)') + '</button>'
      +     (!isEmpty ? '<button data-action="export-dsp" data-dsp="' + escapeHtml(dsp) + '">📊 Excel</button>' : '')
      +   '</div>'
      + '</div>'
      + content;
    container.appendChild(group);
  });

  container.querySelectorAll('button[data-action]').forEach(function(btn) { btn.addEventListener('click', handleDspAction); });
  container.querySelectorAll('.tid-cell').forEach(function(cell) { cell.addEventListener('click', handleTidCellClick); });
}

/* ============================================================
   ACTIONS: anteprima Slack + export Excel + copy TID
============================================================ */

async function handleDspAction(e) {
  var action = e.target.dataset.action;
  var dsp = e.target.dataset.dsp;
  var dspKey = sanitizeKey(dsp);

  if (action === 'preview-slack') {
    var cfg = window.invWebhooks[dspKey];
    var url = cfg ? cfg.url : '';
    var type = cfg ? cfg.webhookType : 'incoming';
    openSlackPreview(dsp, url, type);
  }
  else if (action === 'export-dsp') {
    var rows = window.invGroupedByDsp[dsp];
    if (!rows || rows.length === 0) return;

    var cleanRows = rows.map(function(r) {
      return {
        'Route Code': r['Route Code'],
        'Tracking ID': r['Tracking ID'],
        'State': r['State'],
        'Address': r['Address'],
        'City': r['City'],
        'Last Updated': r['Last Updated Formatted'],
        'Days Since Update': r['Days Since Update']
      };
    });

    exportToXlsx(
      cleanRows,
      'Missing_' + dsp.replace(/[^a-z0-9]/gi, '_') + '_' + getDateStamp() + '.xlsx',
      dsp.substring(0, 30)
    );
  }
  else if (action === 'copy-tids') {
    var tidRows = window.invGroupedByDsp[dsp];
    if (!tidRows || tidRows.length === 0) return;
    var tids = tidRows.map(function(r) { return r['Tracking ID']; }).filter(Boolean);
    navigator.clipboard.writeText(tids.join('\n')).then(function() {
      showToast('📋 ' + tids.length + ' Tracking ID copiati (' + dsp + ')');
    }).catch(function() {
      showToast('⚠️ Impossibile copiare');
    });
  }
}

/* ============================================================
   MODAL: anteprima Slack + bulk send
============================================================ */

document.getElementById('modalClose').addEventListener('click', closeModal);

document.getElementById('modalCancelBtn').addEventListener('click', function() {
  if (modalContext.mode === 'bulk') {
    showToast('⏭️ ' + modalContext.dsp + ' saltato');
    modal.classList.remove('show');
    setTimeout(processNextBulk, 200);
  } else {
    closeModal();
  }
});

modal.addEventListener('click', function(e) {
  if (e.target === modal) closeModal();
});

document.getElementById('modalEditBtn').addEventListener('click', function() {
  var isEditing = slackEditArea.classList.contains('show');
  if (isEditing) {
    refreshPreview(slackEditArea.value);
    slackEditArea.classList.remove('show');
    slackPreview.classList.remove('hide');
    this.textContent = '✏️ Modifica testo';
  } else {
    slackEditArea.value = modalContext.currentText;
    slackEditArea.classList.add('show');
    slackPreview.classList.add('hide');
    this.textContent = '👁️ Mostra anteprima';
  }
});

slackEditArea.addEventListener('input', function() {
  charCountEl.textContent = this.value.length.toLocaleString('it-IT');
  var limit = getEffectiveCharLimit(modalContext.webhookType);
  if (this.value.length > limit) {
    charLimitEl.innerHTML = '⚠️ <strong class="warn">Supera limite</strong>';
  } else {
    charLimitEl.innerHTML = '✅ Limite: ' + limit.toLocaleString('it-IT');
  }
});

document.getElementById('modalCopyBtn').addEventListener('click', async function() {
  var text = slackEditArea.classList.contains('show') ? slackEditArea.value : modalContext.currentText;
  try {
    await navigator.clipboard.writeText(text);
    showToast('📋 Testo copiato');
  } catch (e) {
    showToast('⚠️ Impossibile copiare');
  }
});

modalSendBtn.addEventListener('click', async function() {
  if (!modalContext.webhookUrl) {
    showToast('⚠️ Webhook non configurato');
    return;
  }
  var finalText = slackEditArea.classList.contains('show') ? slackEditArea.value : modalContext.currentText;
  if (!finalText.trim()) {
    showToast('⚠️ Messaggio vuoto');
    return;
  }

  var limit = getEffectiveCharLimit(modalContext.webhookType);
  if (finalText.length > limit) {
    if (!confirm('Il messaggio supera il limite (' + finalText.length + ' > ' + limit + '). Inviare comunque?')) return;
  }

  this.disabled = true;
  this.textContent = '⏳ Invio...';

  var result = await sendToSlackWithRetry(
    modalContext.webhookUrl,
    modalContext.webhookType,
    finalText,
    modalContext.dsp,
    modalContext.rowCount
  );

  await recordSendAttempt({
    dsp: modalContext.dsp,
    webhookType: modalContext.webhookType,
    status: result.success ? 'success' : 'error',
    httpStatus: result.httpStatus,
    error: result.error,
    text: finalText,
    rowCount: modalContext.rowCount,
    formatMode: modalContext.formatMode,
    mode: modalContext.mode,
    attempts: result.attempts
  });

  if (result.success) {
    var retryNote = result.attempts > 1 ? ' (dopo ' + result.attempts + ' tentativi)' : '';
    showToast('✅ Inviato a ' + modalContext.dsp + ' [HTTP ' + result.httpStatus + ']' + retryNote);
    modal.classList.remove('show');
    if (modalContext.mode === 'bulk') setTimeout(processNextBulk, BULK_DELAY_MS);
  } else {
    showToast('❌ Errore ' + modalContext.dsp + ': ' + result.error, 5000);
    this.disabled = false;
    this.textContent = '✅ Conferma Invio';
  }
});

document.getElementById('invSendAllBtn').addEventListener('click', function() {
  var allDsps = getAllDspsToShow();
  var withWebhook = allDsps.filter(function(d) { return window.invWebhooks[sanitizeKey(d)]; });
  var noWebhook = allDsps.filter(function(d) { return !window.invWebhooks[sanitizeKey(d)]; });

  if (withWebhook.length === 0) {
    showToast('⚠️ Nessun DSP configurato. Apri ⚙️ Configurazione');
    return;
  }

  var withMissing = withWebhook.filter(function(d) { return (window.invGroupedByDsp[d] || []).length > 0; }).length;
  var msg = 'Procedere con anteprima e invio a ' + withWebhook.length + ' DSP configurati?';
  msg += '\n\n• ' + withMissing + ' con pacchi missing\n• ' + (withWebhook.length - withMissing) + ' senza missing';
  if (noWebhook.length > 0) msg += '\n\n⚠️ ' + noWebhook.length + ' DSP senza webhook saranno saltati';
  msg += '\n\n⏱️ Delay: ' + BULK_DELAY_MS + 'ms · 🔁 Retry: ' + MAX_RETRY_ATTEMPTS + 'x';
  if (!confirm(msg)) return;

  modalContext.pendingDsps = withWebhook.slice();
  processNextBulk();
});

/* ============================================================
   EXPORT: Excel completo (tutti i DSP in un file)
============================================================ */

document.getElementById('invDownloadAllBtn').addEventListener('click', function() {
  if (window.invFinalResults.length === 0) return;

  var mapForExport = function(rows, includeDsp) {
    return rows.map(function(r) {
      var out = {};
      if (includeDsp) out['DSP Name'] = r['DSP Name'];
      out['Route Code'] = r['Route Code'];
      out['Tracking ID'] = r['Tracking ID'];
      out['State'] = r['State'];
      out['Address'] = r['Address'];
      out['City'] = r['City'];
      out['Last Updated'] = r['Last Updated Formatted'];
      out['Days Since Update'] = r['Days Since Update'];
      return out;
    });
  };

  var wb = XLSX.utils.book_new();
  var wsAll = XLSX.utils.json_to_sheet(mapForExport(window.invFinalResults, true));
  XLSX.utils.book_append_sheet(wb, wsAll, 'Tutti');

  Object.keys(window.invGroupedByDsp).forEach(function(dsp) {
    var ws = XLSX.utils.json_to_sheet(mapForExport(window.invGroupedByDsp[dsp], false));
    var safeName = dsp.replace(/[\\/?*\[\]:]/g, '_').substring(0, 30);
    XLSX.utils.book_append_sheet(wb, ws, safeName);
  });

  XLSX.writeFile(wb, 'InvioMissing_' + getDateStamp() + '.xlsx');
});

/* ============================================================
   PAGE: LOG INVII
============================================================ */

async function renderSendLog() {
  try {
    window.sendLogCache = await logGetAll();
  } catch (e) {
    window.sendLogCache = [];
    console.error(e);
  }

  var total = window.sendLogCache.length;
  var successes = window.sendLogCache.filter(function(l) { return l.status === 'success'; }).length;
  var errors = window.sendLogCache.filter(function(l) { return l.status === 'error'; }).length;
  var lastDate = window.sendLogCache[0] ? new Date(window.sendLogCache[0].timestamp).toLocaleString('it-IT') : '—';

  document.getElementById('logTotalCount').textContent = total;
  document.getElementById('logSuccessCount').textContent = successes;
  document.getElementById('logErrorCount').textContent = errors;
  document.getElementById('logLastDate').textContent = lastDate;

  drawTimelineChart();

  var filter = document.getElementById('logSearch').value.toLowerCase().trim();
  var statusFilter = document.getElementById('logFilterStatus').value;

  var filtered = window.sendLogCache;
  if (statusFilter) filtered = filtered.filter(function(l) { return l.status === statusFilter; });
  if (filter) {
    filtered = filtered.filter(function(l) {
      var dateStr = new Date(l.timestamp).toLocaleString('it-IT');
      return (l.dsp || '').toLowerCase().includes(filter) ||
             (l.status || '').toLowerCase().includes(filter) ||
             (l.error || '').toLowerCase().includes(filter) ||
             (l.createdBy || '').toLowerCase().includes(filter) ||
             dateStr.toLowerCase().includes(filter);
    });
  }

  var metaEl = document.getElementById('logMeta');
  metaEl.textContent = (filter || statusFilter)
    ? filtered.length + ' di ' + total + ' invii (filtrati)'
    : total + ' invii salvati su Supabase';

  var container = document.getElementById('logList');
  if (filtered.length === 0) {
    container.innerHTML = '<div class="history-empty">' + (total === 0 ? 'Nessun invio registrato.' : 'Nessun risultato.') + '</div>';
    return;
  }

  container.innerHTML = '';
  filtered.forEach(function(entry) {
    var date = new Date(entry.timestamp);
    var dateStr = date.toLocaleString('it-IT', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit', second: '2-digit'
    });

    var statusBadge = entry.status === 'success'
      ? '<span class="status-badge status-success">✅ OK' + (entry.httpStatus ? ' ' + entry.httpStatus : '') + '</span>'
      : '<span class="status-badge status-error">❌ ' + (entry.httpStatus || 'NET') + '</span>';

    var typeBadge = entry.webhookType === 'workflow'
      ? '<span class="dsp-badge type-workflow">🟣 Workflow</span>'
      : '<span class="dsp-badge type-incoming">🔵 Incoming</span>';

    var retryBadge = (entry.attempts && entry.attempts > 1)
      ? '<span class="status-badge status-retry">🔁 ' + entry.attempts + 'x</span>'
      : '';

    var authorBadge = entry.createdBy
      ? '<span class="log-author-badge">👤 ' + escapeHtml(entry.createdBy) + '</span>'
      : '';

    var errorRow = entry.error
      ? '<div class="log-item-error">⚠️ ' + escapeHtml(entry.error) + '</div>'
      : '';

    var item = document.createElement('div');
    item.className = 'log-item';
    item.innerHTML = ''
      + '<div class="log-item-left">'
      +   '<span class="log-item-dsp">' + escapeHtml(entry.dsp || 'N/A') + '</span>'
      +   statusBadge
      +   typeBadge
      +   retryBadge
      +   authorBadge
      + '</div>'
      + '<div class="log-item-right">'
      +   '<span class="log-item-date">' + dateStr + '</span>'
      +   '<span class="log-item-meta">'
      +     '📋 ' + (entry.rowCount || 0) + ' record · 📝 ' + (entry.formatMode || '—') + ' · 📤 ' + (entry.mode || 'single')
      +   '</span>'
      + '</div>'
      + errorRow;
    container.appendChild(item);
  });
}

/* ============================================================
   LOG: event bindings
============================================================ */

document.getElementById('logSearch').addEventListener('input', renderSendLog);
document.getElementById('logFilterStatus').addEventListener('change', renderSendLog);

document.getElementById('logExportXlsxBtn').addEventListener('click', function() {
  if (!window.sendLogCache || window.sendLogCache.length === 0) {
    showToast('⚠️ Nessun log da esportare');
    return;
  }
  var rows = window.sendLogCache.map(function(l) {
    return {
      'Data': new Date(l.timestamp).toLocaleString('it-IT'),
      'DSP': l.dsp || '',
      'Inviato da': l.createdBy || '—',
      'Esito': l.status || '',
      'HTTP Status': l.httpStatus || '',
      'Tipo Webhook': l.webhookType || '',
      'Record': l.rowCount || 0,
      'Formato': l.formatMode || '',
      'Modalità': l.mode || '',
      'Tentativi': l.attempts || 1,
      'Errore': l.error || ''
    };
  });
  exportToXlsx(rows, 'LogInvii_' + getDateStamp() + '.xlsx', 'Log Invii');
});

document.getElementById('logExportCsvBtn').addEventListener('click', function() {
  if (!window.sendLogCache || window.sendLogCache.length === 0) {
    showToast('⚠️ Nessun log da esportare');
    return;
  }
  var csv = Papa.unparse(window.sendLogCache.map(function(l) {
    return {
      timestamp: l.timestamp,
      dsp: l.dsp,
      created_by: l.createdBy || '',
      status: l.status,
      httpStatus: l.httpStatus,
      webhookType: l.webhookType,
      rowCount: l.rowCount,
      formatMode: l.formatMode,
      mode: l.mode,
      attempts: l.attempts,
      error: l.error
    };
  }));
  var blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = 'LogInvii_' + getDateStamp() + '.csv';
  a.click();
  URL.revokeObjectURL(url);
});

document.getElementById('logClearBtn').addEventListener('click', async function() {
  if (!confirm('Svuotare tutto il log invii? Operazione irreversibile.')) return;
  await logClear();
  window.sendLogCache = [];
  await renderSendLog();
  showToast('🗑️ Log svuotato');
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

    if (pageId === 'page-log') renderSendLog();
    if (pageId === 'page-compare' && typeof renderHistory === 'function') renderHistory();
    if (pageId === 'page-invio') updateLastComparisonInfo();
  });
});

/* ============================================================
   CONFIG MODAL
============================================================ */

document.getElementById('openConfigBtn').addEventListener('click', async function() {
  window.invWebhooks = await webhookGetAll();
  renderConfigList();
  configModal.classList.add('show');
});

document.getElementById('configClose').addEventListener('click', closeConfigModal);
document.getElementById('configCloseBtn').addEventListener('click', closeConfigModal);

configModal.addEventListener('click', function(e) {
  if (e.target === configModal) closeConfigModal();
});

document.getElementById('addDspBtn').addEventListener('click', async function() {
  var name = document.getElementById('newDspName').value.trim();
  var url = document.getElementById('newDspWebhook').value.trim();
  var type = document.getElementById('newDspType').value;

  if (!name) { showToast('⚠️ Nome DSP obbligatorio'); return; }
  if (!url) { showToast('⚠️ URL webhook obbligatorio'); return; }
  if (type === 'auto') type = detectWebhookType(url) || 'incoming';
  if (!isValidSlackWebhook(url)) {
    if (!confirm('URL non sembra un webhook Slack valido. Salvare comunque?')) return;
  }

  var key = sanitizeKey(name);
  await webhookSet(key, url, name, type);
  window.invWebhooks = await webhookGetAll();
  renderConfigList();

  document.getElementById('newDspName').value = '';
  document.getElementById('newDspWebhook').value = '';
  document.getElementById('newDspType').value = 'auto';
  showToast('✅ ' + name + ' aggiunto');
});

document.getElementById('clearConfigBtn').addEventListener('click', async function() {
  if (!confirm('Eliminare TUTTI i DSP configurati? Operazione irreversibile.')) return;
  var keys = Object.keys(window.invWebhooks);
  for (var i = 0; i < keys.length; i++) {
    await webhookDelete(keys[i]);
  }
  window.invWebhooks = {};
  renderConfigList();
  showToast('🗑️ Tutti i DSP eliminati');
});

/* ============================================================
   CONFIG: Backup / Restore JSON
============================================================ */

document.getElementById('exportConfigBtn').addEventListener('click', async function() {
  var data = await webhookGetAll();
  var exportPayload = {
    version: CONFIG_EXPORT_VERSION,
    exported_at: new Date().toISOString(),
    webhooks: data
  };
  var blob = new Blob([JSON.stringify(exportPayload, null, 2)], { type: 'application/json' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = 'MissingManager_DSPConfig_' + getDateStamp() + '.json';
  a.click();
  URL.revokeObjectURL(url);
  showToast('📤 Configurazione esportata');
});

document.getElementById('importConfigBtn').addEventListener('click', function() {
  document.getElementById('importConfigFile').click();
});

document.getElementById('importConfigFile').addEventListener('change', function(e) {
  var file = e.target.files[0];
  if (!file) return;
  var reader = new FileReader();
  reader.onload = async function(ev) {
    try {
      var parsed = JSON.parse(ev.target.result);
      var data = parsed.webhooks || parsed;
      if (!data || typeof data !== 'object') throw new Error('Formato non valido');
      var keys = Object.keys(data);
      if (keys.length === 0) throw new Error('Nessun DSP nel file');
      if (!confirm('Importare ' + keys.length + ' DSP? Sovrascrive eventuali duplicati.')) return;
      for (var i = 0; i < keys.length; i++) {
        var cfg = data[keys[i]];
        if (cfg && cfg.url && cfg.displayName) {
          await webhookSet(keys[i], cfg.url, cfg.displayName, cfg.webhookType || 'incoming');
        }
      }
      window.invWebhooks = await webhookGetAll();
      renderConfigList();
      showToast('📥 ' + keys.length + ' DSP importati');
    } catch (err) {
      showToast('❌ Errore import: ' + err.message);
    }
  };
  reader.readAsText(file);
  e.target.value = '';
});

/* ============================================================
   BOOTSTRAP
============================================================ */

window.addEventListener('DOMContentLoaded', async function() {
  try {
    if (typeof supabaseClient === 'undefined') {
      throw new Error('Supabase client non inizializzato. Verifica config.js e CDN Supabase.');
    }

    window.invWebhooks = await webhookGetAll();
    document.getElementById('invDspCount').textContent = Object.keys(window.invWebhooks).length + ' DSP';

    if (typeof renderHistory === 'function') {
      await renderHistory();
    }

    await updateLastComparisonInfo();
    await renderSendLog();

    if (typeof startRealtimeSync === 'function') startRealtimeSync();
    if (typeof setupRtCounterClick === 'function') setupRtCounterClick();
    if (typeof startPresence === 'function') startPresence();

    showToast('✅ App pronta');
  } catch (e) {
    console.error('❌ Bootstrap error:', e);
    showToast('⚠️ Errore inizializzazione: ' + e.message, 5000);
  }
});