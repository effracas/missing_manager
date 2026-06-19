/* ============================================================
   DB - Supabase client + CRUD per tutte le tabelle
============================================================ */

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

/* ---------- COMPARISONS ---------- */

async function dbAdd(entry) {
  const payload = {
    date: entry.date || new Date().toISOString(),
    file1_name: entry.file1Name,
    file2_name: entry.file2Name,
    file1_count: entry.file1Count || 0,
    file2_count: entry.file2Count || 0,
    match_count: entry.matchCount || 0,
    results: entry.results || []
  };
  const { data, error } = await supabaseClient
    .from('comparisons')
    .insert(payload)
    .select()
    .single();
  if (error) throw error;
  return data.id;
}

async function dbGetAll() {
  const { data, error } = await supabaseClient
    .from('comparisons')
    .select('*')
    .order('date', { ascending: false })
    .limit(MAX_HISTORY);
  if (error) throw error;
  return (data || []).map(row => ({
    id: row.id,
    date: row.date,
    file1Name: row.file1_name,
    file2Name: row.file2_name,
    file1Count: row.file1_count,
    file2Count: row.file2_count,
    matchCount: row.match_count,
    results: row.results || []
  }));
}

async function dbGet(id) {
  const { data, error } = await supabaseClient
    .from('comparisons')
    .select('*')
    .eq('id', id)
    .single();
  if (error) throw error;
  return {
    id: data.id,
    date: data.date,
    file1Name: data.file1_name,
    file2Name: data.file2_name,
    file1Count: data.file1_count,
    file2Count: data.file2_count,
    matchCount: data.match_count,
    results: data.results || []
  };
}

async function dbDelete(id) {
  const { error } = await supabaseClient.from('comparisons').delete().eq('id', id);
  if (error) throw error;
}

async function dbClear() {
  const { error } = await supabaseClient.from('comparisons').delete().neq('id', 0);
  if (error) throw error;
}

/* ---------- WEBHOOKS ---------- */

async function webhookGetAll() {
  const { data, error } = await supabaseClient.from('slack_webhooks').select('*');
  if (error) throw error;
  const map = {};
  (data || []).forEach(r => {
    map[r.dsp] = {
      url: r.url,
      displayName: r.display_name || r.dsp,
      webhookType: r.webhook_type || 'incoming'
    };
  });
  return map;
}

async function webhookSet(dspKey, url, displayName, webhookType) {
  const payload = {
    dsp: dspKey,
    url: url,
    display_name: displayName || dspKey,
    webhook_type: webhookType || detectWebhookType(url) || 'incoming',
    updated_at: new Date().toISOString()
  };
  const { error } = await supabaseClient
    .from('slack_webhooks')
    .upsert(payload, { onConflict: 'dsp' });
  if (error) throw error;
}

async function webhookDelete(dspKey) {
  const { error } = await supabaseClient.from('slack_webhooks').delete().eq('dsp', dspKey);
  if (error) throw error;
}

async function webhookClear() {
  const { error } = await supabaseClient.from('slack_webhooks').delete().neq('dsp', '');
  if (error) throw error;
}

/* ---------- SEND LOG ---------- */

async function logAdd(entry) {
  const payload = {
    timestamp: entry.timestamp || new Date().toISOString(),
    dsp: entry.dsp,
    webhook_type: entry.webhookType || 'incoming',
    status: entry.status,
    http_status: entry.httpStatus || null,
    error: entry.error || null,
    row_count: entry.rowCount || 0,
    format_mode: entry.formatMode || null,
    mode: entry.mode || null,
    attempts: entry.attempts || 1,
    char_count: entry.charCount || 0,
    message_preview: entry.messagePreview || ''
  };
  const { data, error } = await supabaseClient
    .from('send_log')
    .insert(payload)
    .select()
    .single();
  if (error) throw error;
  return data.id;
}

async function logGetAll() {
  const { data, error } = await supabaseClient
    .from('send_log')
    .select('*')
    .order('timestamp', { ascending: false })
    .limit(MAX_SEND_LOG);
  if (error) throw error;
  return (data || []).map(row => ({
    id: row.id,
    timestamp: row.timestamp,
    dsp: row.dsp,
    webhookType: row.webhook_type,
    status: row.status,
    httpStatus: row.http_status,
    error: row.error,
    rowCount: row.row_count,
    formatMode: row.format_mode,
    mode: row.mode,
    attempts: row.attempts,
    charCount: row.char_count,
    messagePreview: row.message_preview || ''
  }));
}

async function logDelete(id) {
  const { error } = await supabaseClient.from('send_log').delete().eq('id', id);
  if (error) throw error;
}

async function logClear() {
  const { error } = await supabaseClient.from('send_log').delete().neq('id', 0);
  if (error) throw error;
}

async function logTrim() {
  const { data, error } = await supabaseClient
    .from('send_log')
    .select('id')
    .order('timestamp', { ascending: false })
    .range(MAX_SEND_LOG, MAX_SEND_LOG + 1000);
  if (error || !data || data.length === 0) return;
  const idsToDelete = data.map(r => r.id);
  await supabaseClient.from('send_log').delete().in('id', idsToDelete);
}

async function recordSendAttempt({ dsp, webhookType, status, httpStatus, error, text, rowCount, formatMode, mode, attempts }) {
  const entry = {
    timestamp: new Date().toISOString(),
    dsp: dsp,
    webhookType: webhookType || 'incoming',
    status: status,
    httpStatus: httpStatus || null,
    error: error || null,
    rowCount: rowCount || 0,
    formatMode: formatMode || 'unknown',
    mode: mode || 'single',
    attempts: attempts || 1,
    charCount: (text || '').length,
    messagePreview: (text || '').substring(0, 500)
  };
  try {
    await logAdd(entry);
    await logTrim();
    if (document.getElementById('page-log').classList.contains('active')) {
      renderSendLog();
    }
  } catch (e) {
    console.warn('Errore salvataggio log:', e);
  }
}

/* ---------- EXCLUDED DRIVERS ---------- */

async function excludedDriverGetAll() {
  const { data, error } = await supabaseClient
    .from('excluded_drivers')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []).map(row => ({
    id: row.id,
    driverId: row.driver_id,
    reason: row.reason || '',
    createdAt: row.created_at
  }));
}

async function excludedDriverAdd(driverId, reason) {
  const payload = {
    driver_id: driverId.trim(),
    reason: reason || '',
    created_at: new Date().toISOString()
  };
  const { data, error } = await supabaseClient
    .from('excluded_drivers')
    .upsert(payload, { onConflict: 'driver_id' })
    .select()
    .single();
  if (error) throw error;
  return data.id;
}

async function excludedDriverDelete(id) {
  const { error } = await supabaseClient
    .from('excluded_drivers')
    .delete()
    .eq('id', id);
  if (error) throw error;
}

async function excludedDriverClear() {
  const { error } = await supabaseClient
    .from('excluded_drivers')
    .delete()
    .neq('id', 0);
  if (error) throw error;
}

/**
 * Carica la lista e aggiorna la cache globale
 */
async function refreshExcludedDrivers() {
  try {
    const list = await excludedDriverGetAll();
    window.excludedDriverIds = list.map(d => d.driverId.toLowerCase());
    return list;
  } catch (e) {
    console.warn('Errore caricamento driver esclusi:', e);
    window.excludedDriverIds = [];
    return [];
  }
}

/**
 * Check rapido se un driver ID è escluso (usa cache)
 */
function isDriverExcluded(driverId) {
  if (!driverId) return false;
  return window.excludedDriverIds.includes(driverId.trim().toLowerCase());
}