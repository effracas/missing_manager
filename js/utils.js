/* ============================================================
   UTILS - Helpers generici
   v3.3 — Multi-Sede
============================================================ */

function escapeHtml(value) {
  var div = document.createElement('div');
  div.textContent = String(value != null ? value : '');
  return div.innerHTML;
}

function showToast(message, duration) {
  duration = duration || 3000;
  var toast = document.getElementById('toast');
  toast.textContent = message;
  toast.classList.add('show');
  setTimeout(function() { toast.classList.remove('show'); }, duration);
}

function validateColumns(data, required, fileName) {
  if (!data || data.length === 0) {
    alert('Il file ' + fileName + ' è vuoto o non leggibile.');
    return false;
  }
  var cols = Object.keys(data[0]);
  var missing = required.filter(function(c) { return !cols.includes(c); });
  if (missing.length > 0) {
    alert('File ' + fileName + ': colonne mancanti:\n- ' + missing.join('\n- ') + '\n\nColonne trovate:\n- ' + cols.join('\n- '));
    return false;
  }
  return true;
}

function getDateStamp() {
  var d = new Date();
  var pad = function(n) { return String(n).padStart(2, '0'); };
  return pad(d.getDate()) + '_' + pad(d.getMonth() + 1) + '_' + d.getFullYear();
}

function getYesterdayString() {
  var d = new Date();
  d.setDate(d.getDate() - 1);
  var pad = function(n) { return String(n).padStart(2, '0'); };
  return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear();
}

function isToday(dateString) {
  if (!dateString) return false;
  var datePart = String(dateString).trim().split(/[ T]/)[0];
  if (!datePart) return false;
  var today = new Date();
  var pad = function(n) { return String(n).padStart(2, '0'); };
  var todayStr = today.getFullYear() + '-' + pad(today.getMonth() + 1) + '-' + pad(today.getDate());
  return datePart === todayStr;
}

function formatBytes(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
}

function sanitizeKey(s) { return String(s || '').trim().toUpperCase(); }
function sleep(ms) { return new Promise(function(resolve) { setTimeout(resolve, ms); }); }

function detectWebhookType(url) {
  if (!url) return null;
  if (url.includes('/triggers/')) return 'workflow';
  if (url.includes('/services/')) return 'incoming';
  return null;
}

function isValidSlackWebhook(url) {
  return detectWebhookType(url) !== null;
}

function getWebhookTypeLabel(type) {
  if (type === 'workflow') return '🟣 Workflow Builder';
  if (type === 'incoming') return '🔵 Incoming Webhook';
  return '❓ Sconosciuto';
}

function getEffectiveCharLimit(webhookType) {
  return webhookType === 'workflow' ? WORKFLOW_VAR_LIMIT : SLACK_CHAR_LIMIT;
}

function renderSlackMrkdwn(text) {
  var html = escapeHtml(text);
  html = html.replace(/`([^`\n]+)`/g, '<span class="slack-code">$1</span>');
  html = html.replace(/(^|[\s(])\*([^\*\n]+)\*(?=[\s.,!?:;)]|$)/gm, '$1<span class="slack-bold">$2</span>');
  html = html.replace(/(^|[\s(])_([^_\n]+)_(?=[\s.,!?:;)]|$)/gm, '$1<span class="slack-italic">$2</span>');
  html = html.replace(/(^|[\s(])~([^~\n]+)~(?=[\s.,!?:;)]|$)/gm, '$1<span class="slack-strike">$2</span>');
  html = html.replace(/^─+$/gm, '<hr>');
  return html;
}

function parseCSV(file, callback) {
  Papa.parse(file, {
    header: true,
    skipEmptyLines: true,
    transformHeader: function(h) { return h.replace(/^\uFEFF/, '').trim(); },
    complete: function(results) { callback(results.data); },
    error: function(error) { alert('Errore parsing: ' + error.message); }
  });
}

function parseCSVAsync(file) {
  return new Promise(function(resolve, reject) {
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      transformHeader: function(h) { return h.replace(/^\uFEFF/, '').trim(); },
      complete: function(r) { resolve(r.data); },
      error: function(e) { reject(e); }
    });
  });
}

function exportToXlsx(data, filename, sheetName) {
  sheetName = sheetName || 'Dati';
  var ws = XLSX.utils.json_to_sheet(data);
  var keys = Object.keys(data[0] || {});
  var colWidths = keys.map(function(key) {
    var lengths = data.map(function(r) { return String(r[key] || '').length; });
    var maxLen = Math.max(key.length, Math.max.apply(null, lengths.length > 0 ? lengths : [0]));
    return { wch: Math.min(maxLen + 2, 50) };
  });
  ws['!cols'] = colWidths;
  var wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  XLSX.writeFile(wb, filename);
}

function formatDateTime(dateString) {
  if (!dateString) return '—';
  var d = new Date(dateString);
  if (isNaN(d.getTime())) return String(dateString);
  var pad = function(n) { return String(n).padStart(2, '0'); };
  return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

function daysSince(dateString) {
  if (!dateString) return null;
  var d = new Date(dateString);
  if (isNaN(d.getTime())) return null;
  var today = new Date();
  d.setHours(0, 0, 0, 0);
  today.setHours(0, 0, 0, 0);
  var diffMs = today.getTime() - d.getTime();
  return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
}

/**
 * 🆕 Modificato: legge da DS_STORAGE_KEY (v2 con sede)
 * Era: leggeva da mm_user_identity_v1 + PRESENCE_STATE
 */
function getCurrentUserName() {
  try {
    var stored = localStorage.getItem(DS_STORAGE_KEY);
    if (stored) {
      var parsed = JSON.parse(stored);
      if (parsed && parsed.name) return parsed.name;
    }
  } catch (e) {}
  return null;
}