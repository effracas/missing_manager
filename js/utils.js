/* ============================================================
   UTILS - Helpers generici
============================================================ */

function escapeHtml(value) {
  const div = document.createElement('div');
  div.textContent = String(value ?? '');
  return div.innerHTML;
}

function showToast(message, duration = 3000) {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), duration);
}

function validateColumns(data, required, fileName) {
  if (!data || data.length === 0) {
    alert(`Il file ${fileName} è vuoto o non leggibile.`);
    return false;
  }
  const cols = Object.keys(data[0]);
  const missing = required.filter(c => !cols.includes(c));
  if (missing.length > 0) {
    alert(`File ${fileName}: colonne mancanti:\n- ${missing.join('\n- ')}\n\nColonne trovate:\n- ${cols.join('\n- ')}`);
    return false;
  }
  return true;
}

function getDateStamp() {
  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `${pad(d.getDate())}_${pad(d.getMonth()+1)}_${d.getFullYear()}`;
}

function getYesterdayString() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const pad = n => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth()+1)}/${d.getFullYear()}`;
}

function isToday(dateString) {
  if (!dateString) return false;
  const datePart = String(dateString).trim().split(/[ T]/)[0];
  if (!datePart) return false;
  const today = new Date();
  const pad = n => String(n).padStart(2, '0');
  const todayStr = `${today.getFullYear()}-${pad(today.getMonth()+1)}-${pad(today.getDate())}`;
  return datePart === todayStr;
}

function formatBytes(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
}

function sanitizeKey(s) { return String(s || '').trim().toUpperCase(); }
function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }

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
  let html = escapeHtml(text);
  html = html.replace(/`([^`\n]+)`/g, '<span class="slack-code">$1</span>');
  html = html.replace(/(^|[\s(])\*([^\*\n]+)\*(?=[\s.,!?:;)]|$)/g, '$1<span class="slack-bold">$2</span>');
  html = html.replace(/(^|[\s(])_([^_\n]+)_(?=[\s.,!?:;)]|$)/g, '$1<span class="slack-italic">$2</span>');
  html = html.replace(/(^|[\s(])~([^~\n]+)~(?=[\s.,!?:;)]|$)/g, '$1<span class="slack-strike">$2</span>');
  html = html.replace(/^─+$/gm, '<hr>');
  return html;
}

function parseCSV(file, callback) {
  Papa.parse(file, {
    header: true,
    skipEmptyLines: true,
    transformHeader: h => h.replace(/^\uFEFF/, '').trim(),
    complete: function(results) { callback(results.data); },
    error: function(error) { alert('Errore parsing: ' + error.message); }
  });
}

function exportToXlsx(data, filename, sheetName = 'Confronto Tracking') {
  const ws = XLSX.utils.json_to_sheet(data);
  const colWidths = Object.keys(data[0] || {}).map(key => {
    const maxLen = Math.max(key.length, ...data.map(r => String(r[key] || '').length));
    return { wch: Math.min(maxLen + 2, 50) };
  });
  ws['!cols'] = colWidths;
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  XLSX.writeFile(wb, filename);
}

function formatDateTime(dateString) {
  if (!dateString) return '—';
  const d = new Date(dateString);
  if (isNaN(d.getTime())) return String(dateString);
  const pad = n => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function daysSince(dateString) {
  if (!dateString) return null;
  const d = new Date(dateString);
  if (isNaN(d.getTime())) return null;
  const today = new Date();
  d.setHours(0, 0, 0, 0);
  today.setHours(0, 0, 0, 0);
  const diffMs = today.getTime() - d.getTime();
  return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
}