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
    results: entry.results || [],
    created_by: entry.createdBy || null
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
  return (data || []).map(function(row) {
    return {
      id: row.id,
      date: row.date,
      file1Name: row.file1_name,
      file2Name: row.file2_name,
      file1Count: row.file1_count,
      file2Count: row.file2_count,
      matchCount: row.match_count,
      results: row.results || [],
      createdBy: row.created_by || null
    };
  });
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
    results: data.results || [],
    createdBy: data.created_by || null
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
  (data || []).forEach(function(r) {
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
    message_preview: entry.messagePreview || '',
    created_by: entry.createdBy || null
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
  return (data || []).map(function(row) {
    return {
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
      messagePreview: row.message_preview || '',
      createdBy: row.created_by || null
    };
  });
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
  const idsToDelete = data.map(function(r) { return r.id; });
  await supabaseClient.from('send_log').delete().in('id', idsToDelete);
}

async function recordSendAttempt(params) {
  var userName = getCurrentUserName();

  var entry = {
    timestamp: new Date().toISOString(),
    dsp: params.dsp,
    webhookType: params.webhookType || 'incoming',
    status: params.status,
    httpStatus: params.httpStatus || null,
    error: params.error || null,
    rowCount: params.rowCount || 0,
    formatMode: params.formatMode || 'unknown',
    mode: params.mode || 'single',
    attempts: params.attempts || 1,
    charCount: (params.text || '').length,
    messagePreview: (params.text || '').substring(0, 500),
    createdBy: userName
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
  return (data || []).map(function(row) {
    return {
      id: row.id,
      driverId: row.driver_id,
      reason: row.reason || '',
      createdAt: row.created_at
    };
  });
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

async function refreshExcludedDrivers() {
  try {
    const list = await excludedDriverGetAll();
    window.excludedDriverIds = list.map(function(d) { return d.driverId.toLowerCase(); });
    return list;
  } catch (e) {
    console.warn('Errore caricamento driver esclusi:', e);
    window.excludedDriverIds = [];
    return [];
  }
}

function isDriverExcluded(driverId) {
  if (!driverId) return false;
  return window.excludedDriverIds.includes(driverId.trim().toLowerCase());
}