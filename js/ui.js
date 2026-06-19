/* ============================================================
   UI - Modali, chart canvas
============================================================ */

let modalContext = {
  mode: 'single', dsp: null, pendingDsps: [],
  currentText: '', webhookUrl: '', webhookType: 'incoming',
  rowCount: 0, formatMode: ''
};

const modal = document.getElementById('slackModal');
const modalTitle = document.getElementById('modalTitle');
const slackPreview = document.getElementById('slackPreview');
const slackEditArea = document.getElementById('slackEditArea');
const charCountEl = document.getElementById('charCount');
const rowCountEl = document.getElementById('rowCount');
const charLimitEl = document.getElementById('charLimit');
const webhookStatusEl = document.getElementById('webhookStatus');
const webhookTypeBadgeEl = document.getElementById('webhookTypeBadge');
const formatModeEl = document.getElementById('formatMode');
const modalSendBtn = document.getElementById('modalSendBtn');
const configModal = document.getElementById('configModal');
const configList = document.getElementById('configList');

function openSlackPreview(dsp, webhookUrl, webhookType, isBulk = false, pendingDsps = []) {
  const rows = window.invGroupedByDsp[dsp] || [];
  const result = buildSlackText(dsp, rows);
  const effectiveType = webhookType || detectWebhookType(webhookUrl) || 'incoming';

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
    ? `📤 Anteprima Bulk — ${dsp} (${pendingDsps.length} rimanenti)`
    : `📤 Anteprima Messaggio Slack — ${dsp}`;

  slackEditArea.value = result.text;
  slackEditArea.classList.remove('show');
  slackPreview.classList.remove('hide');
  document.getElementById('modalEditBtn').textContent = '✏️ Modifica testo';

  refreshPreview(result.text);
  updateFormatBadge(result.mode);
  updateWebhookTypeBadge(effectiveType);

  if (!webhookUrl) {
    webhookStatusEl.innerHTML = `🔗 <strong class="err">Webhook non configurato</strong>`;
    modalSendBtn.disabled = true;
  } else if (isValidSlackWebhook(webhookUrl)) {
    webhookStatusEl.innerHTML = `🔗 <strong class="ok">Webhook valido</strong>`;
    modalSendBtn.disabled = false;
  } else {
    webhookStatusEl.innerHTML = `🔗 <strong class="warn">Webhook non standard</strong>`;
    modalSendBtn.disabled = false;
  }

  modal.classList.add('show');
}

function updateFormatBadge(mode) {
  let label;
  switch (mode) {
    case 'detailed': label = `<strong class="ok">Dettagliato (≤${HYBRID_THRESHOLD})</strong>`; break;
    case 'compact':  label = `<strong class="warn">Compatto (>${HYBRID_THRESHOLD})</strong>`; break;
    case 'empty':    label = `<strong>Conferma giornaliera</strong>`; break;
    default:         label = `<strong>—</strong>`;
  }
  formatModeEl.innerHTML = `📝 ${label}`;
}

function updateWebhookTypeBadge(type) {
  let label;
  if (type === 'workflow') label = `<strong class="type-workflow">🟣 Workflow Builder</strong>`;
  else if (type === 'incoming') label = `<strong class="type-incoming">🔵 Incoming Webhook</strong>`;
  else label = `<strong>—</strong>`;
  webhookTypeBadgeEl.innerHTML = `🔌 ${label}`;
}

function refreshPreview(text) {
  slackPreview.innerHTML = renderSlackMrkdwn(text);
  modalContext.currentText = text;
  charCountEl.textContent = text.length.toLocaleString('it-IT');
  rowCountEl.textContent = modalContext.rowCount;

  const limit = getEffectiveCharLimit(modalContext.webhookType);
  if (text.length > limit) {
    charLimitEl.innerHTML = `⚠️ <strong class="warn">Supera limite ${modalContext.webhookType === 'workflow' ? 'Workflow' : 'Slack'} (${limit.toLocaleString('it-IT')})</strong>`;
  } else {
    charLimitEl.innerHTML = `✅ Limite: ${limit.toLocaleString('it-IT')}`;
  }
}

function closeModal() {
  modal.classList.remove('show');
  if (modalContext.mode === 'bulk' && modalContext.pendingDsps.length > 0) {
    if (confirm(`Vuoi interrompere l'invio bulk? Restano ${modalContext.pendingDsps.length} DSP da elaborare.`)) {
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
  const nextDsp = modalContext.pendingDsps.shift();
  const dspKey = sanitizeKey(nextDsp);
  const cfg = window.invWebhooks[dspKey];
  const url = cfg ? cfg.url : '';
  const type = cfg ? cfg.webhookType : 'incoming';
  openSlackPreview(nextDsp, url, type, true, modalContext.pendingDsps);
}

async function closeConfigModal() {
  configModal.classList.remove('show');
  window.invWebhooks = await webhookGetAll();
  if (typeof renderDspGroups === 'function') renderDspGroups();
  document.getElementById('invDspCount').textContent = `${getAllDspsToShow().length} DSP`;
}

function renderConfigList() {
  configList.innerHTML = '';
  const keys = Object.keys(window.invWebhooks).sort((a, b) => {
    return window.invWebhooks[a].displayName.localeCompare(window.invWebhooks[b].displayName);
  });

  if (keys.length === 0) {
    configList.innerHTML = `<div class="config-empty">Nessun DSP configurato. Aggiungine uno sopra.</div>`;
    return;
  }

  keys.forEach(key => {
    const cfg = window.invWebhooks[key];
    const row = document.createElement('div');
    row.className = 'config-row';
    row.innerHTML = `
      <input type="text" class="cfg-name" data-key="${escapeHtml(key)}" value="${escapeHtml(cfg.displayName)}">
      <input type="url" class="cfg-url" data-key="${escapeHtml(key)}" value="${escapeHtml(cfg.url)}" placeholder="https://hooks.slack.com/...">
      <select class="cfg-type" data-key="${escapeHtml(key)}">
        <option value="incoming" ${cfg.webhookType === 'incoming' ? 'selected' : ''}>🔵 Incoming</option>
        <option value="workflow" ${cfg.webhookType === 'workflow' ? 'selected' : ''}>🟣 Workflow</option>
      </select>
      <div class="row-actions">
        <button class="success" data-cfg-action="save" data-key="${escapeHtml(key)}">💾</button>
        <button class="danger" data-cfg-action="delete" data-key="${escapeHtml(key)}">🗑️</button>
      </div>
    `;
    configList.appendChild(row);
  });

  configList.querySelectorAll('button[data-cfg-action]').forEach(btn => {
    btn.addEventListener('click', handleConfigAction);
  });

  configList.querySelectorAll('input.cfg-url').forEach(input => {
    input.addEventListener('blur', function() {
      const key = this.dataset.key;
      const detected = detectWebhookType(this.value.trim());
      if (detected) {
        const select = configList.querySelector(`select.cfg-type[data-key="${CSS.escape(key)}"]`);
        if (select) select.value = detected;
      }
    });
  });
}

async function handleConfigAction(e) {
  const action = e.target.dataset.cfgAction;
  const key = e.target.dataset.key;

  if (action === 'save') {
    const nameInput = configList.querySelector(`input.cfg-name[data-key="${CSS.escape(key)}"]`);
    const urlInput = configList.querySelector(`input.cfg-url[data-key="${CSS.escape(key)}"]`);
    const typeSelect = configList.querySelector(`select.cfg-type[data-key="${CSS.escape(key)}"]`);
    const newName = nameInput.value.trim();
    const newUrl = urlInput.value.trim();
    const newType = typeSelect.value;

    if (!newName) { showToast('⚠️ Nome DSP obbligatorio'); return; }
    if (!newUrl) { showToast('⚠️ URL webhook obbligatorio'); return; }
    if (!isValidSlackWebhook(newUrl)) {
      if (!confirm('URL non sembra un webhook Slack valido. Salvare comunque?')) return;
    }

    const newKey = sanitizeKey(newName);
    if (newKey !== key) {
      await webhookDelete(key);
    }
    await webhookSet(newKey, newUrl, newName, newType);
    window.invWebhooks = await webhookGetAll();
    renderConfigList();
    showToast(`💾 ${newName} salvato`);
  }
  else if (action === 'delete') {
    const cfg = window.invWebhooks[key];
    if (!confirm(`Eliminare la configurazione di "${cfg.displayName}"?`)) return;
    await webhookDelete(key);
    window.invWebhooks = await webhookGetAll();
    renderConfigList();
    showToast('🗑️ DSP eliminato');
  }
}

/* ---------- TIMELINE CHART ---------- */

function drawTimelineChart() {
  const canvas = document.getElementById('logChart');
  if (!canvas) return;

  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  const W = rect.width;
  const H = rect.height;
  ctx.clearRect(0, 0, W, H);

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    days.push({
      date: d,
      label: d.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' }),
      success: 0, error: 0, total: 0
    });
  }

  const startTimestamp = days[0].date.getTime();
  (window.sendLogCache || []).forEach(log => {
    const logDate = new Date(log.timestamp);
    logDate.setHours(0, 0, 0, 0);
    if (logDate.getTime() < startTimestamp) return;
    const dayIndex = Math.floor((logDate.getTime() - startTimestamp) / (1000 * 60 * 60 * 24));
    if (dayIndex >= 0 && dayIndex < 7) {
      days[dayIndex].total++;
      if (log.status === 'success') days[dayIndex].success++;
      else days[dayIndex].error++;
    }
  });

  const padding = { top: 30, right: 60, bottom: 50, left: 50 };
  const chartW = W - padding.left - padding.right;
  const chartH = H - padding.top - padding.bottom;
  const maxCount = Math.max(1, ...days.map(d => Math.max(d.success, d.error)));
  const yScale = chartH / (maxCount * 1.2);

  ctx.strokeStyle = '#e5e7eb';
  ctx.fillStyle = '#6b7280';
  ctx.font = '11px Arial';
  ctx.textAlign = 'right';
  ctx.lineWidth = 1;
  const gridSteps = 5;
  for (let i = 0; i <= gridSteps; i++) {
    const y = padding.top + (chartH * i / gridSteps);
    const value = Math.round(maxCount * 1.2 * (1 - i / gridSteps));
    ctx.beginPath();
    ctx.moveTo(padding.left, y);
    ctx.lineTo(padding.left + chartW, y);
    ctx.stroke();
    ctx.fillText(value, padding.left - 8, y + 4);
  }

  ctx.textAlign = 'left';
  for (let i = 0; i <= gridSteps; i++) {
    const y = padding.top + (chartH * i / gridSteps);
    const pct = Math.round(100 * (1 - i / gridSteps));
    ctx.fillText(pct + '%', padding.left + chartW + 8, y + 4);
  }

  const groupW = chartW / days.length;
  const barW = groupW * 0.35;
  const barGap = 2;

  days.forEach((day, i) => {
    const groupX = padding.left + groupW * i;
    const cx = groupX + groupW / 2;

    const successH = day.success * yScale;
    const successX = cx - barW - barGap / 2;
    const successY = padding.top + chartH - successH;
    ctx.fillStyle = '#059669';
    ctx.fillRect(successX, successY, barW, successH);

    const errorH = day.error * yScale;
    const errorX = cx + barGap / 2;
    const errorY = padding.top + chartH - errorH;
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
      ctx.fillText(`tot ${day.total}`, cx, padding.top + chartH + 32);
    }
  });

  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  let firstPoint = true;
  days.forEach((day, i) => {
    if (day.total === 0) return;
    const errorRate = (day.error / day.total) * 100;
    const cx = padding.left + groupW * i + groupW / 2;
    const cy = padding.top + chartH - (errorRate / 100) * chartH;
    if (firstPoint) { ctx.moveTo(cx, cy); firstPoint = false; }
    else ctx.lineTo(cx, cy);
  });
  ctx.stroke();

  ctx.fillStyle = '#f59e0b';
  days.forEach((day, i) => {
    if (day.total === 0) return;
    const errorRate = (day.error / day.total) * 100;
    const cx = padding.left + groupW * i + groupW / 2;
    const cy = padding.top + chartH - (errorRate / 100) * chartH;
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
  const container = document.getElementById('excludedDriverList');
  if (!container) return;

  let list;
  try {
    list = await excludedDriverGetAll();
  } catch (e) {
    container.innerHTML = `<div class="config-empty">⚠️ Errore caricamento: ${e.message}</div>`;
    return;
  }

  if (list.length === 0) {
    container.innerHTML = `<div class="config-empty">Nessun Driver ID escluso. Aggiungine uno sopra.</div>`;
    return;
  }

  container.innerHTML = '';
  list.forEach(entry => {
    const dateStr = new Date(entry.createdAt).toLocaleDateString('it-IT', {
      day: '2-digit', month: '2-digit', year: 'numeric'
    });
    const row = document.createElement('div');
    row.className = 'config-row';
    row.innerHTML = `
      <div style="flex:1; display:flex; align-items:center; gap:12px;">
        <code style="background:#fee2e2; color:#991b1b; padding:2px 8px; border-radius:4px; font-weight:600;">
          ${escapeHtml(entry.driverId)}
        </code>
        <span style="color:#6b7280; font-size:0.85rem;">
          ${entry.reason ? escapeHtml(entry.reason) : '<em>Nessun motivo</em>'} · ${dateStr}
        </span>
      </div>
      <div class="row-actions">
        <button class="danger" data-excl-action="delete" data-excl-id="${entry.id}" data-excl-name="${escapeHtml(entry.driverId)}">🗑️</button>
      </div>
    `;
    container.appendChild(row);
  });

  container.querySelectorAll('button[data-excl-action="delete"]').forEach(btn => {
    btn.addEventListener('click', async function() {
      const id = parseInt(this.dataset.exclId);
      const name = this.dataset.exclName;
      if (!confirm(`Rimuovere ${name} dalla lista esclusi?\nI pacchi di questo driver torneranno visibili.`)) return;
      try {
        await excludedDriverDelete(id);
        await refreshExcludedDrivers();
        renderExcludedDriverList();
        showToast(`✅ ${name} rimosso dalla lista esclusi`);
      } catch (e) {
        showToast('❌ Errore: ' + e.message);
      }
    });
  });
}