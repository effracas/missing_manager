/* ============================================================
   UI - Modali, chart canvas, config list
============================================================ */

var modalContext = {
  mode: 'single', dsp: null, pendingDsps: [],
  currentText: '', webhookUrl: '', webhookType: 'incoming',
  rowCount: 0, formatMode: ''
};

var modal = document.getElementById('slackModal');
var modalTitle = document.getElementById('modalTitle');
var slackPreview = document.getElementById('slackPreview');
var slackEditArea = document.getElementById('slackEditArea');
var charCountEl = document.getElementById('charCount');
var rowCountEl = document.getElementById('rowCount');
var charLimitEl = document.getElementById('charLimit');
var webhookStatusEl = document.getElementById('webhookStatus');
var webhookTypeBadgeEl = document.getElementById('webhookTypeBadge');
var formatModeEl = document.getElementById('formatMode');
var modalSendBtn = document.getElementById('modalSendBtn');
var configModal = document.getElementById('configModal');
var configList = document.getElementById('configList');

function openSlackPreview(dsp, webhookUrl, webhookType, isBulk, pendingDsps) {
  isBulk = isBulk || false;
  pendingDsps = pendingDsps || [];
  var rows = window.invGroupedByDsp[dsp] || [];
  var result = buildSlackText(dsp, rows);
  var effectiveType = webhookType || detectWebhookType(webhookUrl) || 'incoming';

  modalContext = {
    mode: isBulk ? 'bulk' : 'single',
    dsp: dsp,
    pendingDsps: pendingDsps,
    currentText: result.text,
    webhookUrl: webhookUrl,
    webhookType: effectiveType,
    rowCount: rows.length,
    formatMode: result.mode
  };

  modalTitle.textContent = isBulk
    ? '📤 Anteprima Bulk — ' + dsp + ' (' + pendingDsps.length + ' rimanenti)'
    : '📤 Anteprima Messaggio Slack — ' + dsp;

  slackEditArea.value = result.text;
  slackEditArea.classList.remove('show');
  slackPreview.classList.remove('hide');
  document.getElementById('modalEditBtn').textContent = '✏️ Modifica testo';

  refreshPreview(result.text);
  updateFormatBadge(result.mode);
  updateWebhookTypeBadge(effectiveType);

  if (!webhookUrl) {
    webhookStatusEl.innerHTML = '🔗 <strong class="err">Webhook non configurato</strong>';
    modalSendBtn.disabled = true;
  } else if (isValidSlackWebhook(webhookUrl)) {
    webhookStatusEl.innerHTML = '🔗 <strong class="ok">Webhook valido</strong>';
    modalSendBtn.disabled = false;
  } else {
    webhookStatusEl.innerHTML = '🔗 <strong class="warn">Webhook non standard</strong>';
    modalSendBtn.disabled = false;
  }

  modal.classList.add('show');
}

function updateFormatBadge(mode) {
  var label;
  switch (mode) {
    case 'detailed': label = '<strong class="ok">Dettagliato (\u2264' + HYBRID_THRESHOLD + ')</strong>'; break;
    case 'compact':  label = '<strong class="warn">Compatto (>' + HYBRID_THRESHOLD + ')</strong>'; break;
    case 'empty':    label = '<strong>Conferma giornaliera</strong>'; break;
    default:         label = '<strong>\u2014</strong>';
  }
  formatModeEl.innerHTML = '📝 ' + label;
}

function updateWebhookTypeBadge(type) {
  var label;
  if (type === 'workflow') label = '<strong class="type-workflow">🟣 Workflow Builder</strong>';
  else if (type === 'incoming') label = '<strong class="type-incoming">🔵 Incoming Webhook</strong>';
  else label = '<strong>\u2014</strong>';
  webhookTypeBadgeEl.innerHTML = '🔌 ' + label;
}

function refreshPreview(text) {
  slackPreview.innerHTML = renderSlackMrkdwn(text);
  modalContext.currentText = text;
  charCountEl.textContent = text.length.toLocaleString('it-IT');
  rowCountEl.textContent = modalContext.rowCount;

  var limit = getEffectiveCharLimit(modalContext.webhookType);
  if (text.length > limit) {
    charLimitEl.innerHTML = '⚠️ <strong class="warn">Supera limite ' + (modalContext.webhookType === 'workflow' ? 'Workflow' : 'Slack') + ' (' + limit.toLocaleString('it-IT') + ')</strong>';
  } else {
    charLimitEl.innerHTML = '✅ Limite: ' + limit.toLocaleString('it-IT');
  }
}

function closeModal() {
  modal.classList.remove('show');
  if (modalContext.mode === 'bulk' && modalContext.pendingDsps.length > 0) {
    if (confirm('Vuoi interrompere l\'invio bulk? Restano ' + modalContext.pendingDsps.length + ' DSP da elaborare.')) {
      modalContext.pendingDsps = [];
      showToast('⏹️ Invio bulk interrotto');
    } else {
      processNextBulk();
      return;
    }
  }
  modalContext = { mode: 'single', dsp: null, pendingDsps: [], currentText: '', webhookUrl: '', webhookType: 'incoming', rowCount: 0, formatMode: '' };
}

function processNextBulk() {
  if (!modalContext.pendingDsps || modalContext.pendingDsps.length === 0) {
    showToast('✅ Invio bulk completato');
    modalContext = { mode: 'single', dsp: null, pendingDsps: [], currentText: '', webhookUrl: '', webhookType: 'incoming', rowCount: 0, formatMode: '' };
    return;
  }
  var nextDsp = modalContext.pendingDsps.shift();
  var dspKey = sanitizeKey(nextDsp);
  var cfg = window.invWebhooks[dspKey];
  var url = cfg ? cfg.url : '';
  var type = cfg ? cfg.webhookType : 'incoming';
  openSlackPreview(nextDsp, url, type, true, modalContext.pendingDsps);
}

async function closeConfigModal() {
  configModal.classList.remove('show');
  window.invWebhooks = await webhookGetAll();
  if (typeof renderDspGroups === 'function') renderDspGroups();
  document.getElementById('invDspCount').textContent = getAllDspsToShow().length + ' DSP';
}

function renderConfigList() {
  configList.innerHTML = '';
  var keys = Object.keys(window.invWebhooks).sort(function(a, b) {
    return window.invWebhooks[a].displayName.localeCompare(window.invWebhooks[b].displayName);
  });

  if (keys.length === 0) {
    configList.innerHTML = '<div class="config-empty">Nessun DSP configurato. Aggiungine uno sopra.</div>';
    return;
  }

  keys.forEach(function(key) {
    var cfg = window.invWebhooks[key];
    var row = document.createElement('div');
    row.className = 'config-row';
    row.innerHTML = ''
      + '<input type="text" class="cfg-name" data-key="' + escapeHtml(key) + '" value="' + escapeHtml(cfg.displayName) + '">'
      + '<input type="url" class="cfg-url" data-key="' + escapeHtml(key) + '" value="' + escapeHtml(cfg.url) + '" placeholder="https://hooks.slack.com/...">'
      + '<select class="cfg-type" data-key="' + escapeHtml(key) + '">'
      +   '<option value="incoming"' + (cfg.webhookType === 'incoming' ? ' selected' : '') + '>🔵 Incoming</option>'
      +   '<option value="workflow"' + (cfg.webhookType === 'workflow' ? ' selected' : '') + '>🟣 Workflow</option>'
      + '</select>'
      + '<div class="row-actions">'
      +   '<button class="success" data-cfg-action="save" data-key="' + escapeHtml(key) + '">💾</button>'
      +   '<button class="danger" data-cfg-action="delete" data-key="' + escapeHtml(key) + '">🗑️</button>'
      + '</div>';
    configList.appendChild(row);
  });

  configList.querySelectorAll('button[data-cfg-action]').forEach(function(btn) {
    btn.addEventListener('click', handleConfigAction);
  });

  configList.querySelectorAll('input.cfg-url').forEach(function(input) {
    input.addEventListener('blur', function() {
      var key = this.dataset.key;
      var detected = detectWebhookType(this.value.trim());
      if (detected) {
        var select = configList.querySelector('select.cfg-type[data-key="' + CSS.escape(key) + '"]');
        if (select) select.value = detected;
      }
    });
  });
}

async function handleConfigAction(e) {
  var action = e.target.dataset.cfgAction;
  var key = e.target.dataset.key;

  if (action === 'save') {
    var nameInput = configList.querySelector('input.cfg-name[data-key="' + CSS.escape(key) + '"]');
    var urlInput = configList.querySelector('input.cfg-url[data-key="' + CSS.escape(key) + '"]');
    var typeSelect = configList.querySelector('select.cfg-type[data-key="' + CSS.escape(key) + '"]');
    var newName = nameInput.value.trim();
    var newUrl = urlInput.value.trim();
    var newType = typeSelect.value;

    if (!newName) { showToast('⚠️ Nome DSP obbligatorio'); return; }
    if (!newUrl) { showToast('⚠️ URL webhook obbligatorio'); return; }
    if (!isValidSlackWebhook(newUrl)) {
      if (!confirm('URL non sembra un webhook Slack valido. Salvare comunque?')) return;
    }

    var newKey = sanitizeKey(newName);
    if (newKey !== key) {
      await webhookDelete(key);
    }
    await webhookSet(newKey, newUrl, newName, newType);
    window.invWebhooks = await webhookGetAll();
    renderConfigList();
    showToast('💾 ' + newName + ' salvato');
  }
  else if (action === 'delete') {
    var cfg = window.invWebhooks[key];
    if (!confirm('Eliminare la configurazione di "' + cfg.displayName + '"?')) return;
    await webhookDelete(key);
    window.invWebhooks = await webhookGetAll();
    renderConfigList();
    showToast('🗑️ DSP eliminato');
  }
}

/* ---------- TIMELINE CHART ---------- */

function drawTimelineChart() {
  var canvas = document.getElementById('logChart');
  if (!canvas) return;

  var dpr = window.devicePixelRatio || 1;
  var rect = canvas.getBoundingClientRect();
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  var ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  var W = rect.width;
  var H = rect.height;
  ctx.clearRect(0, 0, W, H);

  var today = new Date();
  today.setHours(0, 0, 0, 0);
  var days = [];
  for (var i = 6; i >= 0; i--) {
    var d = new Date(today);
    d.setDate(today.getDate() - i);
    days.push({
      date: d,
      label: d.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' }),
      success: 0, error: 0, total: 0
    });
  }

  var startTimestamp = days[0].date.getTime();
  (window.sendLogCache || []).forEach(function(log) {
    var logDate = new Date(log.timestamp);
    logDate.setHours(0, 0, 0, 0);
    if (logDate.getTime() < startTimestamp) return;
    var dayIndex = Math.floor((logDate.getTime() - startTimestamp) / (1000 * 60 * 60 * 24));
    if (dayIndex >= 0 && dayIndex < 7) {
      days[dayIndex].total++;
      if (log.status === 'success') days[dayIndex].success++;
      else days[dayIndex].error++;
    }
  });

  var padding = { top: 30, right: 60, bottom: 50, left: 50 };
  var chartW = W - padding.left - padding.right;
  var chartH = H - padding.top - padding.bottom;
  var maxCount = Math.max(1, Math.max.apply(null, days.map(function(d) { return Math.max(d.success, d.error); })));
  var yScale = chartH / (maxCount * 1.2);

  // Grid
  ctx.strokeStyle = '#e5e7eb';
  ctx.fillStyle = '#6b7280';
  ctx.font = '11px Arial';
  ctx.textAlign = 'right';
  ctx.lineWidth = 1;
  var gridSteps = 5;
  for (var gi = 0; gi <= gridSteps; gi++) {
    var gy = padding.top + (chartH * gi / gridSteps);
    var gValue = Math.round(maxCount * 1.2 * (1 - gi / gridSteps));
    ctx.beginPath();
    ctx.moveTo(padding.left, gy);
    ctx.lineTo(padding.left + chartW, gy);
    ctx.stroke();
    ctx.fillText(gValue, padding.left - 8, gy + 4);
  }

  ctx.textAlign = 'left';
  for (var pi = 0; pi <= gridSteps; pi++) {
    var py = padding.top + (chartH * pi / gridSteps);
    var pct = Math.round(100 * (1 - pi / gridSteps));
    ctx.fillText(pct + '%', padding.left + chartW + 8, py + 4);
  }

  var groupW = chartW / days.length;
  var barW = groupW * 0.35;
  var barGap = 2;

  days.forEach(function(day, idx) {
    var groupX = padding.left + groupW * idx;
    var cx = groupX + groupW / 2;

    var successH = day.success * yScale;
    var successX = cx - barW - barGap / 2;
    var successY = padding.top + chartH - successH;
    ctx.fillStyle = '#059669';
    ctx.fillRect(successX, successY, barW, successH);

    var errorH = day.error * yScale;
    var errorX = cx + barGap / 2;
    var errorY = padding.top + chartH - errorH;
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(errorX, errorY, barW, errorH);

    ctx.fillStyle = '#111827';
    ctx.font = 'bold 11px Arial';
    ctx.textAlign = 'center';
    if (day.success > 0) ctx.fillText(day.success, successX + barW / 2, successY - 4);
    if (day.error > 0) ctx.fillText(day.error, errorX + barW / 2, errorY - 4);

    ctx.fillStyle = '#6b7280';
    ctx.font = '11px Arial';
    ctx.fillText(day.label, cx, padding.top + chartH + 18);

    if (day.total > 0) {
      ctx.fillStyle = '#9ca3af';
      ctx.font = '10px Arial';
      ctx.fillText('tot ' + day.total, cx, padding.top + chartH + 32);
    }
  });

  // Error rate line
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  var firstPoint = true;
  days.forEach(function(day, idx) {
    if (day.total === 0) return;
    var errorRate = (day.error / day.total) * 100;
    var cx = padding.left + groupW * idx + groupW / 2;
    var cy = padding.top + chartH - (errorRate / 100) * chartH;
    if (firstPoint) { ctx.moveTo(cx, cy); firstPoint = false; }
    else ctx.lineTo(cx, cy);
  });
  ctx.stroke();

  ctx.fillStyle = '#f59e0b';
  days.forEach(function(day, idx) {
    if (day.total === 0) return;
    var errorRate = (day.error / day.total) * 100;
    var cx = padding.left + groupW * idx + groupW / 2;
    var cy = padding.top + chartH - (errorRate / 100) * chartH;
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.fill();

    if (errorRate > 0) {
      ctx.fillStyle = '#b45309';
      ctx.font = 'bold 10px Arial';
      ctx.textAlign = 'center';
      ctx.fillText(errorRate.toFixed(0) + '%', cx, cy - 8);
      ctx.fillStyle = '#f59e0b';
    }
  });

  ctx.fillStyle = '#6b7280';
  ctx.font = 'bold 11px Arial';
  ctx.textAlign = 'left';
  ctx.fillText('Invii', padding.left - 10, padding.top - 10);
  ctx.textAlign = 'right';
  ctx.fillText('Tasso errore', W - padding.right + 50, padding.top - 10);
}

/* ---------- EXCLUDED DRIVERS UI ---------- */

async function renderExcludedDriverList() {
  var container = document.getElementById('excludedDriverList');
  if (!container) return;

  var list;
  try {
    list = await excludedDriverGetAll();
  } catch (e) {
    container.innerHTML = '<div class="config-empty">⚠️ Errore caricamento: ' + e.message + '</div>';
    return;
  }

  if (list.length === 0) {
    container.innerHTML = '<div class="config-empty">Nessun Driver ID escluso. Aggiungine uno sopra.</div>';
    return;
  }

  container.innerHTML = '';
  list.forEach(function(entry) {
    var dateStr = new Date(entry.createdAt).toLocaleDateString('it-IT', {
      day: '2-digit', month: '2-digit', year: 'numeric'
    });
    var row = document.createElement('div');
    row.className = 'config-row';
    row.innerHTML = ''
      + '<div style="flex:1; display:flex; align-items:center; gap:12px;">'
      +   '<code style="background:#fee2e2; color:#991b1b; padding:2px 8px; border-radius:4px; font-weight:600;">'
      +     escapeHtml(entry.driverId)
      +   '</code>'
      +   '<span style="color:#6b7280; font-size:0.85rem;">'
      +     (entry.reason ? escapeHtml(entry.reason) : '<em>Nessun motivo</em>') + ' · ' + dateStr
      +   '</span>'
      + '</div>'
      + '<div class="row-actions">'
      +   '<button class="danger" data-excl-action="delete" data-excl-id="' + entry.id + '" data-excl-name="' + escapeHtml(entry.driverId) + '">🗑️</button>'
      + '</div>';
    container.appendChild(row);
  });

  container.querySelectorAll('button[data-excl-action="delete"]').forEach(function(btn) {
    btn.addEventListener('click', async function() {
      var id = parseInt(this.dataset.exclId);
      var name = this.dataset.exclName;
      if (!confirm('Rimuovere ' + name + ' dalla lista esclusi?\nI pacchi di questo driver torneranno visibili.')) return;
      try {
        await excludedDriverDelete(id);
        await refreshExcludedDrivers();
        renderExcludedDriverList();
        showToast('✅ ' + name + ' rimosso dalla lista esclusi');
      } catch (e) {
        showToast('❌ Errore: ' + e.message);
      }
    });
  });
}