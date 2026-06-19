/* ============================================================
   APP - Bootstrap + pagine Invio Missing & Log
   v4.0 — No Driver Id, Route-based, Copy TID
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
  const infoEl = document.getElementById('lastComparisonInfo');
  const btn = document.getElementById('loadFromHistoryBtn');
  if (!infoEl || !btn) return;

  try {
    const history = await dbGetAll();
    if (history.length === 0) {
      infoEl.innerHTML = '📭 Nessun confronto in cronologia.<br><small>Vai su <strong>Generatore CSV</strong> per crearne uno.</small>';
      btn.disabled = true;
      delete btn.dataset.comparisonId;
      return;
    }
    const last = history[0];
    const date = new Date(last.date);
    const dateStr = date.toLocaleString('it-IT', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit'
    });
    infoEl.innerHTML = `
      📅 <strong>${dateStr}</strong><br>
      📋 <strong>${last.matchCount}</strong> pacchi missing<br>
      📁 <small>${escapeHtml(last.file1Name)} ↔ ${escapeHtml(last.file2Name)}</small>
    `;
    btn.disabled = false;
    btn.dataset.comparisonId = last.id;
  } catch (e) {
    infoEl.textContent = '⚠️ Errore caricamento cronologia: ' + e.message;
    btn.disabled = true;
  }
}

document.getElementById('loadFromHistoryBtn')?.addEventListener('click', async function() {
  const id = parseInt(this.dataset.comparisonId);
  if (!id) {
    showToast('⚠️ Nessun confronto disponibile');
    return;
  }

  this.disabled = true;
  const originalText = this.textContent;
  this.textContent = '⏳ Caricamento...';

  try {
    const entry = await dbGet(id);
    if (!entry || !entry.results || entry.results.length === 0) {
      showToast('⚠️ Confronto vuoto o non trovato');
      return;
    }

    window.invMissingData = entry.results.map(r => ({
      'DSP Name': r['DSP Name'] || '',
      'Route Code': r['Route Code'] || '',
      'Tracking ID': r['Tracking ID'] || '',
      'Address': r['Address'] || '',
      'City': r['City'] || ''
    }));

    window.invSearchData = entry.results.map(r => ({
      'Tracking ID': r['Tracking ID'] || '',
      'Last Updated Time': r['Last Updated Time'] || '',
      'State': r['State'] || ''
    }));

    document.getElementById('invCountMissing').textContent = window.invMissingData.length;
    document.getElementById('invCountSearch').textContent = window.invSearchData.length;

    await invAutoCompare();
    const dateStr = new Date(entry.date).toLocaleDateString('it-IT');
    showToast(`📂 Caricati ${window.invMissingData.length} pacchi dal confronto del ${dateStr}`);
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

const invUploadZone = document.getElementById('invUploadZone');
const invMultiFileInput = document.getElementById('invMultiFileInput');
const invBrowseBtn = document.getElementById('invBrowseBtn');
const invUploadZoneStatus = document.getElementById('invUploadZoneStatus');

if (invUploadZone) {
  ['dragenter', 'dragover'].forEach(evt => {
    invUploadZone.addEventListener(evt, e => {
      e.preventDefault(); e.stopPropagation();
      invUploadZone.classList.add('drag-over');
    });
  });
  ['dragleave', 'drop'].forEach(evt => {
    invUploadZone.addEventListener(evt, e => {
      e.preventDefault(); e.stopPropagation();
      invUploadZone.classList.remove('drag-over');
    });
  });

  invUploadZone.addEventListener('drop', e => {
    const files = Array.from(e.dataTransfer.files).filter(f => f.name.toLowerCase().endsWith('.csv'));
    if (files.length === 0) {
      showToast('⚠️ Trascina file .csv');
      return;
    }
    handleInvMultiFiles(files);
  });

  invBrowseBtn.addEventListener('click', () => invMultiFileInput.click());
  invMultiFileInput.addEventListener('change', e => {
    handleInvMultiFiles(Array.from(e.target.files));
    e.target.value = '';
  });
}

async function handleInvMultiFiles(files) {
  invUploadZoneStatus.innerHTML = `<div class="status-row">⏳ Analisi di ${files.length} file...</div>`;

  const detected = { missing: null, search: null, unknown: [] };

  for (const file of files) {
    try {
      const data = await parseCSVAsync(file);
      const cols = Object.keys(data[0] || {});

      const isMissing = REQUIRED_INV_MISSING.every(c => cols.includes(c));
      const isSearch = REQUIRED_INV_SEARCH.every(c => cols.includes(c));

      if (isMissing && !isSearch) {
        detected.missing = { file, data };
      } else if (isSearch && !isMissing) {
        detected.search = { file, data };
      } else if (isMissing && isSearch) {
        if (cols.includes('Last Updated Time') && cols.includes('State')) {
          detected.search = { file, data };
        } else {
          detected.missing = { file, data };
        }
      } else {
        detected.unknown.push(file);
      }
    } catch (err) {
      detected.unknown.push(file);
    }
  }

  const statusRows = [];

  if (detected.missing) {
    window.invMissingData = detected.missing.data;
    document.getElementById('invCountMissing').textContent = window.invMissingData.length;
    statusRows.push(`<div class="status-row ok">✅ <strong>Missing</strong>: ${escapeHtml(detected.missing.file.name)} (${window.invMissingData.length} righe)</div>`);
  }

  if (detected.search) {
    window.invSearchData = detected.search.data;
    document.getElementById('invCountSearch').textContent = window.invSearchData.length;
    statusRows.push(`<div class="status-row ok">✅ <strong>SearchResults</strong>: ${escapeHtml(detected.search.file.name)} (${window.invSearchData.length} righe)</div>`);
  }

  if (detected.unknown.length > 0) {
    detected.unknown.forEach(f => {
      statusRows.push(`<div class="status-row err">❌ <strong>Non riconosciuto</strong>: ${escapeHtml(f.name)} — colonne mancanti</div>`);
    });
  }

  if (!window.invMissingData.length && !detected.missing) {
    statusRows.push(`<div class="status-row pending">⏳ In attesa: Missing (${REQUIRED_INV_MISSING.join(', ')})</div>`);
  }
  if (!window.invSearchData.length && !detected.search) {
    statusRows.push(`<div class="status-row pending">⏳ In attesa: SearchResults (${REQUIRED_INV_SEARCH.join(', ')})</div>`);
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
    document.getElementById('invDspCount').textContent = `${Object.keys(window.invWebhooks).length} DSP`;
    document.getElementById('invDownloadAllBtn').disabled = true;
    updateExcludedSubtext(0, 0);
    renderDspGroups();
    return;
  }

  const mapSearch = {};
  window.invSearchData.forEach(row => {
    const tid = String(row['Tracking ID'] || '').trim();
    if (tid) mapSearch[tid] = row;
  });

  window.invFinalResults = [];
  let excludedToday = 0;
  let excludedByState = 0;

  window.invMissingData.forEach(rowM => {
    const tid = String(rowM['Tracking ID'] || '').trim();
    const rowS = mapSearch[tid];
    if (!rowS) return;

    const lastUpdate = rowS['Last Updated Time'] || '';
    const state = String(rowS['State'] || '').trim().toLowerCase();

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
  window.invFinalResults.forEach(r => {
    const dsp = (r['DSP Name'] || 'SCONOSCIUTO').trim();
    if (!window.invGroupedByDsp[dsp]) window.invGroupedByDsp[dsp] = [];
    window.invGroupedByDsp[dsp].push(r);
  });

  const totalExcluded = excludedToday + excludedByState;
  document.getElementById('invCountExcluded').textContent = totalExcluded;
  document.getElementById('invCountFinal').textContent = window.invFinalResults.length;
  document.getElementById('invDspCount').textContent = `${getAllDspsToShow().length} DSP`;
  document.getElementById('invDownloadAllBtn').disabled = window.invFinalResults.length === 0;
  updateExcludedSubtext(excludedToday, excludedByState);
  renderDspGroups();
  showToast(
    `✅ ${window.invFinalResults.length} validi · ` +
    `❌ ${excludedToday} oggi · ❌ ${excludedByState} consegnati/ricevuti`
  );
}

function updateExcludedSubtext(byToday, byState) {
  const statCard = document.getElementById('invCountExcluded')?.closest('.stat-card');
  if (!statCard) return;

  let sub = statCard.querySelector('.stat-sub');
  if (!sub) {
    sub = document.createElement('div');
    sub.className = 'stat-sub';
    statCard.appendChild(sub);
  }

  if (byToday === 0 && byState === 0) {
    sub.textContent = 'Aggiornati oggi o Delivered/Received';
  } else {
    const parts = [];
    if (byToday > 0) parts.push(`${byToday} aggiornati oggi`);
    if (byState > 0) parts.push(`${byState} Delivered/Received`);
    sub.innerHTML = parts.join(' · ');
  }
}

function getAllDspsToShow() {
  const configured = Object.keys(window.invWebhooks).map(k => window.invWebhooks[k].displayName);
  const fromData = Object.keys(window.invGroupedByDsp);
  const map = new Map();
  configured.forEach(name => map.set(sanitizeKey(name), name));
  fromData.forEach(name => {
    const key = sanitizeKey(name);
    if (!map.has(key)) map.set(key, name);
  });
  return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
}

/* ============================================================
   RENDER: gruppi DSP con tabelle (no Driver Id) + copy TID
============================================================ */

function renderDspGroups() {
  const container = document.getElementById('invDspGroups');
  container.innerHTML = '';
  const dspNames = getAllDspsToShow();

  if (dspNames.length === 0) {
    container.innerHTML = `<div class="history-empty">
      Nessun DSP configurato e nessun dato caricato.<br>
      Apri <strong>⚙️ Configurazione</strong> per aggiungere webhook Slack,<br>
      oppure carica i dati da <strong>Generatore CSV</strong> o upload manuale.
    </div>`;
    return;
  }

  dspNames.forEach(dsp => {
    const dspKey = sanitizeKey(dsp);
    const rows = window.invGroupedByDsp[dsp] || [];
    const cfg = window.invWebhooks[dspKey];
    const isConfigured = !!cfg;
    const isEmpty = rows.length === 0;
    const formatLabel = isEmpty ? '' : (rows.length <= HYBRID_THRESHOLD ? 'Dettagliato' : 'Compatto');

    const group = document.createElement('div');
    group.className = 'dsp-group' + (isEmpty ? ' empty' : '') + (!isConfigured ? ' unconfigured' : '');

    const badge = isEmpty
      ? `<span class="dsp-badge empty">✅ Nessun missing</span>`
      : `<span class="dsp-badge">${rows.length} missing</span>`;

    const formatBadge = formatLabel ? `<span class="dsp-badge format">📝 ${formatLabel}</span>` : '';

    let typeBadge = '';
    if (isConfigured) {
      const typeClass = cfg.webhookType === 'workflow' ? 'type-workflow' : 'type-incoming';
      const typeIcon = cfg.webhookType === 'workflow' ? '🟣' : '🔵';
      const typeLabel = cfg.webhookType === 'workflow' ? 'Workflow' : 'Incoming';
      typeBadge = `<span class="dsp-badge ${typeClass}">${typeIcon} ${typeLabel}</span>`;
    }

    const configBadge = !isConfigured ? `<span class="dsp-badge warn">⚠️ Webhook non configurato</span>` : '';

    let content;
    if (isEmpty) {
      content = `<div class="dsp-empty-msg">
        ✅ Nessun pacco missing per ${escapeHtml(dsp)}. Puoi inviare il messaggio di conferma giornaliera.
      </div>`;
    } else {
      let warnMsg = '';
      if (!isConfigured) {
        warnMsg = `<div class="dsp-warn-msg">
          ⚠️ Questo DSP non ha un webhook Slack configurato. Apri <strong>⚙️ Configurazione</strong> per aggiungerlo.
        </div>`;
      }
      content = `${warnMsg}<div class="dsp-table-wrap">
        <table>
          <thead><tr>
            <th>Route Code</th>
            <th>Tracking ID</th>
            <th>State</th>
            <th>Address</th>
            <th>City</th>
            <th>Last Update</th>
            <th>Giorni</th>
          </tr></thead>
          <tbody>
            ${rows.map(r => {
              const days = r['Days Since Update'];
              const daysClass = days === null ? '' : (days >= 3 ? 'days-critical' : days >= 2 ? 'days-warn' : 'days-ok');
              const daysLabel = days === null ? '—' : (days === 0 ? 'oggi' : days === 1 ? 'ieri' : `${days}gg`);
              return `
                <tr>
                  <td>${escapeHtml(r['Route Code'])}</td>
                  <td class="tid-cell" data-tid="${escapeHtml(r['Tracking ID'])}" title="Click per copiare">${escapeHtml(r['Tracking ID'])}</td>
                  <td><span class="state-badge">${escapeHtml(r['State'])}</span></td>
                  <td>${escapeHtml(r['Address'])}</td>
                  <td>${escapeHtml(r['City'])}</td>
                  <td>${escapeHtml(r['Last Updated Formatted'])}</td>
                  <td class="${daysClass}">${daysLabel}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>`;
    }

    group.innerHTML = `
      <div class="dsp-header">
        <div class="dsp-title">
          <h3>🚚 ${escapeHtml(dsp)}</h3>
          ${badge}${formatBadge}${typeBadge}${configBadge}
        </div>
        <div class="dsp-actions">
          ${!isEmpty ? `<button data-action="copy-tids" data-dsp="${escapeHtml(dsp)}" title="Copia tutti i Tracking ID">📋 Copia TID</button>` : ''}
          <button data-action="preview-slack" data-dsp="${escapeHtml(dsp)}">
            👁️ Anteprima ${isConfigured ? '& Invia' : '(no invio)'}
          </button>
          ${!isEmpty ? `<button data-action="export-dsp" data-dsp="${escapeHtml(dsp)}">📊 Excel</button>` : ''}
        </div>
      </div>
      ${content}
    `;
    container.appendChild(group);
  });

  // Bind actions
  container.querySelectorAll('button[data-action]').forEach(btn => btn.addEventListener('click', handleDspAction));
  // Bind click-to-copy su TID cells
  container.querySelectorAll('.tid-cell').forEach(cell => cell.addEventListener('click', handleTidCellClick));
}

/* ============================================================
   ACTIONS: anteprima Slack + export Excel + copy TID
============================================================ */

async function handleDspAction(e) {
  const action = e.target.dataset.action;
  const dsp = e.target.dataset.dsp;
  const dspKey = sanitizeKey(dsp);

  if (action === 'preview-slack') {
    const cfg = window.invWebhooks[dspKey];
    const url = cfg ? cfg.url : '';
    const type = cfg ? cfg.webhookType : 'incoming';
    openSlackPreview(dsp, url, type);
  }
  else if (action === 'export-dsp') {
    const rows = window.invGroupedByDsp[dsp];
    if (!rows || rows.length === 0) return;

    const cleanRows = rows.map(r => ({
      'Route Code': r['Route Code'],
      'Tracking ID': r['Tracking ID'],
      'State': r['State'],
      'Address': r['Address'],
      'City': r['City'],
      'Last Updated': r['Last Updated Formatted'],
      'Days Since Update': r['Days Since Update']
    }));

    exportToXlsx(
      cleanRows,
      `Missing_${dsp.replace(/[^a-z0-9]/gi, '_')}_${getDateStamp()}.xlsx`,
      dsp.substring(0, 30)
    );
  }
  else if (action === 'copy-tids') {
    const rows = window.invGroupedByDsp[dsp];
    if (!rows || rows.length === 0) return;
    const tids = rows.map(r => r['Tracking ID']).filter(Boolean);
    navigator.clipboard.writeText(tids.join('\n')).then(() => {
      showToast(`📋 ${tids.length} Tracking ID copiati (${dsp})`);
    }).catch(() => {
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
    showToast(`⏭️ ${modalContext.dsp} saltato`);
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
  const isEditing = slackEditArea.classList.contains('show');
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
  const limit = getEffectiveCharLimit(modalContext.webhookType);
  if (this.value.length > limit) {
    charLimitEl.innerHTML = `⚠️ <strong class="warn">Supera limite</strong>`;
  } else {
    charLimitEl.innerHTML = `✅ Limite: ${limit.toLocaleString('it-IT')}`;
  }
});

document.getElementById('modalCopyBtn').addEventListener('click', async function() {
  const text = slackEditArea.classList.contains('show') ? slackEditArea.value : modalContext.currentText;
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
  const finalText = slackEditArea.classList.contains('show') ? slackEditArea.value : modalContext.currentText;
  if (!finalText.trim()) {
    showToast('⚠️ Messaggio vuoto');
    return;
  }

  const limit = getEffectiveCharLimit(modalContext.webhookType);
  if (finalText.length > limit) {
    if (!confirm(`Il messaggio supera il limite (${finalText.length} > ${limit}). Inviare comunque?`)) return;
  }

  this.disabled = true;
  this.textContent = '⏳ Invio...';

  const result = await sendToSlackWithRetry(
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
    const retryNote = result.attempts > 1 ? ` (dopo ${result.attempts} tentativi)` : '';
    showToast(`✅ Inviato a ${modalContext.dsp} [HTTP ${result.httpStatus}]${retryNote}`);
    modal.classList.remove('show');
    if (modalContext.mode === 'bulk') setTimeout(processNextBulk, BULK_DELAY_MS);
  } else {
    showToast(`❌ Errore ${modalContext.dsp}: ${result.error}`, 5000);
    this.disabled = false;
    this.textContent = '✅ Conferma Invio';
  }
});

document.getElementById('invSendAllBtn').addEventListener('click', function() {
  const allDsps = getAllDspsToShow();
  const withWebhook = allDsps.filter(d => window.invWebhooks[sanitizeKey(d)]);
  const noWebhook = allDsps.filter(d => !window.invWebhooks[sanitizeKey(d)]);

  if (withWebhook.length === 0) {
    showToast('⚠️ Nessun DSP configurato. Apri ⚙️ Configurazione');
    return;
  }

  let msg = `Procedere con anteprima e invio a ${withWebhook.length} DSP configurati?`;
  const withMissing = withWebhook.filter(d => (window.invGroupedByDsp[d] || []).length > 0).length;
  msg += `\n\n• ${withMissing} con pacchi missing\n• ${withWebhook.length - withMissing} senza missing`;
  if (noWebhook.length > 0) msg += `\n\n⚠️ ${noWebhook.length} DSP senza webhook saranno saltati`;
  msg += `\n\n⏱️ Delay: ${BULK_DELAY_MS}ms · 🔁 Retry: ${MAX_RETRY_ATTEMPTS}x`;
  if (!confirm(msg)) return;

  modalContext.pendingDsps = [...withWebhook];
  processNextBulk();
});

/* ============================================================
   EXPORT: Excel completo (tutti i DSP in un file)
============================================================ */

document.getElementById('invDownloadAllBtn').addEventListener('click', function() {
  if (window.invFinalResults.length === 0) return;

  const mapForExport = (rows, includeDsp) => rows.map(r => {
    const out = {};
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

  const wb = XLSX.utils.book_new();
  const wsAll = XLSX.utils.json_to_sheet(mapForExport(window.invFinalResults, true));
  XLSX.utils.book_append_sheet(wb, wsAll, 'Tutti');

  Object.keys(window.invGroupedByDsp).forEach(dsp => {
    const ws = XLSX.utils.json_to_sheet(mapForExport(window.invGroupedByDsp[dsp], false));
    const safeName = dsp.replace(/[\\/?*\[\]:]/g, '_').substring(0, 30);
    XLSX.utils.book_append_sheet(wb, ws, safeName);
  });

  XLSX.writeFile(wb, `InvioMissing_${getDateStamp()}.xlsx`);
});

/* ============================================================
   PAGE: LOG INVII — Unified UI
============================================================ */

async function renderSendLog() {
  try {
    window.sendLogCache = await logGetAll();
  } catch (e) {
    window.sendLogCache = [];
    console.error(e);
  }

  const total = window.sendLogCache.length;
  const successes = window.sendLogCache.filter(l => l.status === 'success').length;
  const errors = window.sendLogCache.filter(l => l.status === 'error').length;
  const lastDate = window.sendLogCache[0] ? new Date(window.sendLogCache[0].timestamp).toLocaleString('it-IT') : '—';

  document.getElementById('logTotalCount').textContent = total;
  document.getElementById('logSuccessCount').textContent = successes;
  document.getElementById('logErrorCount').textContent = errors;
  document.getElementById('logLastDate').textContent = lastDate;

  drawTimelineChart();

  const filter = document.getElementById('logSearch').value.toLowerCase().trim();
  const statusFilter = document.getElementById('logFilterStatus').value;

  let filtered = window.sendLogCache;
  if (statusFilter) filtered = filtered.filter(l => l.status === statusFilter);
  if (filter) {
    filtered = filtered.filter(l => {
      const dateStr = new Date(l.timestamp).toLocaleString('it-IT');
      return (l.dsp || '').toLowerCase().includes(filter) ||
             (l.status || '').toLowerCase().includes(filter) ||
             (l.error || '').toLowerCase().includes(filter) ||
             dateStr.toLowerCase().includes(filter);
    });
  }

  const meta = document.getElementById('logMeta');
  meta.textContent = (filter || statusFilter)
    ? `${filtered.length} di ${total} invii (filtrati)`
    : `${total} invii salvati su Supabase`;

  const container = document.getElementById('logList');
  if (filtered.length === 0) {
    container.innerHTML = `<div class="history-empty">${total === 0 ? 'Nessun invio registrato.' : 'Nessun risultato.'}</div>`;
    return;
  }

  container.innerHTML = '';
  filtered.forEach(entry => {
    const date = new Date(entry.timestamp);
    const dateStr = date.toLocaleString('it-IT', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit', second: '2-digit'
    });

    const statusBadge = entry.status === 'success'
      ? `<span class="status-badge status-success">✅ OK${entry.httpStatus ? ' ' + entry.httpStatus : ''}</span>`
      : `<span class="status-badge status-error">❌ ${entry.httpStatus || 'NET'}</span>`;

    const typeBadge = entry.webhookType === 'workflow'
      ? `<span class="dsp-badge type-workflow">🟣 Workflow</span>`
      : `<span class="dsp-badge type-incoming">🔵 Incoming</span>`;

    const retryBadge = (entry.attempts && entry.attempts > 1)
      ? `<span class="status-badge status-retry">🔁 ${entry.attempts}x</span>`
      : '';

    const errorRow = entry.error
      ? `<div class="log-item-error">⚠️ ${escapeHtml(entry.error)}</div>`
      : '';

    const item = document.createElement('div');
    item.className = 'log-item';
    item.innerHTML = `
      <div class="log-item-left">
        <span class="log-item-dsp">${escapeHtml(entry.dsp || 'N/A')}</span>
        ${statusBadge}
        ${typeBadge}
        ${retryBadge}
      </div>
      <div class="log-item-right">
        <span class="log-item-date">${dateStr}</span>
        <span class="log-item-meta">
          📋 ${entry.rowCount || 0} record · 📝 ${entry.formatMode || '—'} · 📤 ${entry.mode || 'single'}
        </span>
      </div>
      ${errorRow}
    `;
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
  const rows = window.sendLogCache.map(l => ({
    'Data': new Date(l.timestamp).toLocaleString('it-IT'),
    'DSP': l.dsp || '',
    'Esito': l.status || '',
    'HTTP Status': l.httpStatus || '',
    'Tipo Webhook': l.webhookType || '',
    'Record': l.rowCount || 0,
    'Formato': l.formatMode || '',
    'Modalità': l.mode || '',
    'Tentativi': l.attempts || 1,
    'Errore': l.error || ''
  }));
  exportToXlsx(rows, `LogInvii_${getDateStamp()}.xlsx`, 'Log Invii');
});

document.getElementById('logExportCsvBtn').addEventListener('click', function() {
  if (!window.sendLogCache || window.sendLogCache.length === 0) {
    showToast('⚠️ Nessun log da esportare');
    return;
  }
  const csv = Papa.unparse(window.sendLogCache.map(l => ({
    timestamp: l.timestamp,
    dsp: l.dsp,
    status: l.status,
    httpStatus: l.httpStatus,
    webhookType: l.webhookType,
    rowCount: l.rowCount,
    formatMode: l.formatMode,
    mode: l.mode,
    attempts: l.attempts,
    error: l.error
  })));
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `LogInvii_${getDateStamp()}.csv`;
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

document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', function() {
    const pageId = this.dataset.page;
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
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
  const name = document.getElementById('newDspName').value.trim();
  const url = document.getElementById('newDspWebhook').value.trim();
  let type = document.getElementById('newDspType').value;

  if (!name) { showToast('⚠️ Nome DSP obbligatorio'); return; }
  if (!url) { showToast('⚠️ URL webhook obbligatorio'); return; }
  if (type === 'auto') type = detectWebhookType(url) || 'incoming';
  if (!isValidSlackWebhook(url)) {
    if (!confirm('URL non sembra un webhook Slack valido. Salvare comunque?')) return;
  }

  const key = sanitizeKey(name);
  await webhookSet(key, url, name, type);
  window.invWebhooks = await webhookGetAll();
  renderConfigList();

  document.getElementById('newDspName').value = '';
  document.getElementById('newDspWebhook').value = '';
  document.getElementById('newDspType').value = 'auto';
  showToast(`✅ ${name} aggiunto`);
});

document.getElementById('clearConfigBtn').addEventListener('click', async function() {
  if (!confirm('Eliminare TUTTI i DSP configurati? Operazione irreversibile.')) return;
  const keys = Object.keys(window.invWebhooks);
  for (const k of keys) await webhookDelete(k);
  window.invWebhooks = {};
  renderConfigList();
  showToast('🗑️ Tutti i DSP eliminati');
});

/* ============================================================
   CONFIG: Backup / Restore JSON
============================================================ */

document.getElementById('exportConfigBtn').addEventListener('click', async function() {
  const data = await webhookGetAll();
  const exportPayload = {
    version: CONFIG_EXPORT_VERSION,
    exported_at: new Date().toISOString(),
    webhooks: data
  };
  const blob = new Blob([JSON.stringify(exportPayload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `MissingManager_DSPConfig_${getDateStamp()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('📤 Configurazione esportata');
});

document.getElementById('importConfigBtn').addEventListener('click', function() {
  document.getElementById('importConfigFile').click();
});

document.getElementById('importConfigFile').addEventListener('change', function(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async function(ev) {
    try {
      const parsed = JSON.parse(ev.target.result);
      const data = parsed.webhooks || parsed;
      if (!data || typeof data !== 'object') throw new Error('Formato non valido');
      const keys = Object.keys(data);
      if (keys.length === 0) throw new Error('Nessun DSP nel file');
      if (!confirm(`Importare ${keys.length} DSP? Sovrascrive eventuali duplicati.`)) return;
      for (const key of keys) {
        const cfg = data[key];
        if (cfg && cfg.url && cfg.displayName) {
          await webhookSet(key, cfg.url, cfg.displayName, cfg.webhookType || 'incoming');
        }
      }
      window.invWebhooks = await webhookGetAll();
      renderConfigList();
      showToast(`📥 ${keys.length} DSP importati`);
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
    document.getElementById('invDspCount').textContent =
      `${Object.keys(window.invWebhooks).length} DSP`;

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