/* ============================================================
   DB - Supabase client + CRUD Multi-Sede
   v3.4 — Tutte le query filtrate per ds_site + gestione sedi
============================================================ */

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

function getCurrentSite() {
  try {
    var stored = localStorage.getItem(DS_STORAGE_KEY);
    if (stored) {
      var parsed = JSON.parse(stored);
      if (parsed && parsed.site) return parsed.site;
    }
  } catch (e) {}
  return 'DEFAULT';
}

function getCurrentIdentity() {
  try {
    var stored = localStorage.getItem(DS_STORAGE_KEY);
    if (stored) return JSON.parse(stored);
  } catch (e) {}
  return null;
}

/* ═══════════════════════════════════════════════════════════
   COMPARISONS
═══════════════════════════════════════════════════════════ */

async function dbAdd(entry) {
  var site = getCurrentSite();
  var userName = getCurrentUserName();
  var payload = {
    ds_site: site,
    date: entry.date || new Date().toISOString(),
    file1_name: entry.file1Name,
    file2_name: entry.file2Name,
    file1_count: entry.file1Count || 0,
    file2_count: entry.file2Count || 0,
    match_count: entry.matchCount || 0,
    results: entry.results || [],
    created_by: userName
  };
  var resp = await supabaseClient.from('comparisons').insert(payload).select().single();
  if (resp.error) throw resp.error;
  return resp.data.id;
}

async function dbGetAll() {
  var site = getCurrentSite();
  var resp = await supabaseClient
    .from('comparisons').select('*').eq('ds_site', site)
    .order('date', { ascending: false }).limit(MAX_HISTORY);
  if (resp.error) throw resp.error;
  return (resp.data || []).map(function(row) {
    return {
      id: row.id, date: row.date,
      file1Name: row.file1_name, file2Name: row.file2_name,
      file1Count: row.file1_count, file2Count: row.file2_count,
      matchCount: row.match_count, results: row.results || [],
      createdBy: row.created_by || null
    };
  });
}

async function dbGet(id) {
  var site = getCurrentSite();
  var resp = await supabaseClient
    .from('comparisons').select('*').eq('id', id).eq('ds_site', site).single();
  if (resp.error) throw resp.error;
  return {
    id: resp.data.id, date: resp.data.date,
    file1Name: resp.data.file1_name, file2Name: resp.data.file2_name,
    file1Count: resp.data.file1_count, file2Count: resp.data.file2_count,
    matchCount: resp.data.match_count, results: resp.data.results || [],
    createdBy: resp.data.created_by || null
  };
}

async function dbDelete(id) {
  var site = getCurrentSite();
  var resp = await supabaseClient.from('comparisons').delete().eq('id', id).eq('ds_site', site);
  if (resp.error) throw resp.error;
}

async function dbClear() {
  var site = getCurrentSite();
  var resp = await supabaseClient.from('comparisons').delete().eq('ds_site', site);
  if (resp.error) throw resp.error;
}

/* ═══════════════════════════════════════════════════════════
   WEBHOOKS
═══════════════════════════════════════════════════════════ */

async function webhookGetAll() {
  var site = getCurrentSite();
  var resp = await supabaseClient.from('slack_webhooks').select('*').eq('ds_site', site);
  if (resp.error) throw resp.error;
  var map = {};
  (resp.data || []).forEach(function(r) {
    map[r.dsp] = {
      url: r.url,
      displayName: r.display_name || r.dsp,
      webhookType: r.webhook_type || 'incoming'
    };
  });
  return map;
}

async function webhookSet(dspKey, url, displayName, webhookType) {
  var site = getCurrentSite();
  var payload = {
    ds_site: site, dsp: dspKey, url: url,
    display_name: displayName || dspKey,
    webhook_type: webhookType || detectWebhookType(url) || 'incoming',
    updated_at: new Date().toISOString()
  };
  var resp = await supabaseClient.from('slack_webhooks').upsert(payload, { onConflict: 'ds_site,dsp' });
  if (resp.error) throw resp.error;
}

async function webhookDelete(dspKey) {
  var site = getCurrentSite();
  var resp = await supabaseClient.from('slack_webhooks').delete().eq('ds_site', site).eq('dsp', dspKey);
  if (resp.error) throw resp.error;
}

async function webhookClear() {
  var site = getCurrentSite();
  var resp = await supabaseClient.from('slack_webhooks').delete().eq('ds_site', site);
  if (resp.error) throw resp.error;
}

/* ═══════════════════════════════════════════════════════════
   SEND LOG
═══════════════════════════════════════════════════════════ */

async function logAdd(entry) {
  var site = getCurrentSite();
  var payload = {
    ds_site: site,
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
  var resp = await supabaseClient.from('send_log').insert(payload).select().single();
  if (resp.error) throw resp.error;
  return resp.data.id;
}

async function logGetAll() {
  var site = getCurrentSite();
  var resp = await supabaseClient
    .from('send_log').select('*').eq('ds_site', site)
    .order('timestamp', { ascending: false }).limit(MAX_SEND_LOG);
  if (resp.error) throw resp.error;
  return (resp.data || []).map(function(row) {
    return {
      id: row.id, timestamp: row.timestamp, dsp: row.dsp,
      webhookType: row.webhook_type, status: row.status,
      httpStatus: row.http_status, error: row.error,
      rowCount: row.row_count, formatMode: row.format_mode,
      mode: row.mode, attempts: row.attempts,
      charCount: row.char_count, messagePreview: row.message_preview || '',
      createdBy: row.created_by || null
    };
  });
}

async function logDelete(id) {
  var site = getCurrentSite();
  var resp = await supabaseClient.from('send_log').delete().eq('id', id).eq('ds_site', site);
  if (resp.error) throw resp.error;
}

async function logClear() {
  var site = getCurrentSite();
  var resp = await supabaseClient.from('send_log').delete().eq('ds_site', site);
  if (resp.error) throw resp.error;
}

async function logTrim() {
  var site = getCurrentSite();
  var resp = await supabaseClient
    .from('send_log').select('id').eq('ds_site', site)
    .order('timestamp', { ascending: false })
    .range(MAX_SEND_LOG, MAX_SEND_LOG + 1000);
  if (resp.error || !resp.data || resp.data.length === 0) return;
  var idsToDelete = resp.data.map(function(r) { return r.id; });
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

/* ═══════════════════════════════════════════════════════════
   DS_USERS
═══════════════════════════════════════════════════════════ */

async function dsUserUpsert(identity) {
  var payload = {
    id: identity.id,
    name: identity.name,
    ds_site: identity.site,
    color: identity.color,
    initials: identity.initials,
    last_seen_at: new Date().toISOString()
  };
  var resp = await supabaseClient.from('ds_users').upsert(payload, { onConflict: 'id' });
  if (resp.error) console.warn('Errore upsert utente:', resp.error);
}

async function dsUserGetBySite(site) {
  var resp = await supabaseClient
    .from('ds_users').select('*').eq('ds_site', site)
    .order('last_seen_at', { ascending: false });
  if (resp.error) return [];
  return resp.data || [];
}

/* ═══════════════════════════════════════════════════════════
   🆕 DS_SITES — Gestione dinamica sedi
═══════════════════════════════════════════════════════════ */

async function sitesGetAll(includeInactive) {
  var query = supabaseClient
    .from('ds_sites').select('*')
    .order('sort_order', { ascending: true });
  if (!includeInactive) query = query.eq('active', true);
  var resp = await query;
  if (resp.error) throw resp.error;
  return resp.data || [];
}

async function siteAdd(code, label, country) {
  var userName = getCurrentUserName();
  var payload = {
    code: String(code).trim().toUpperCase(),
    label: (label || code).trim(),
    country: (country || 'IT').trim().toUpperCase(),
    active: true,
    sort_order: 999,
    created_by: userName
  };
  var resp = await supabaseClient.from('ds_sites').insert(payload).select().single();
  if (resp.error) throw resp.error;
  return resp.data;
}

async function siteUpdate(code, updates) {
  var resp = await supabaseClient
    .from('ds_sites').update(updates).eq('code', code).select().single();
  if (resp.error) throw resp.error;
  return resp.data;
}

async function siteDelete(code) {
  var checks = await Promise.all([
    supabaseClient.from('comparisons').select('id', { count: 'exact', head: true }).eq('ds_site', code),
    supabaseClient.from('send_log').select('id', { count: 'exact', head: true }).eq('ds_site', code),
    supabaseClient.from('slack_webhooks').select('dsp', { count: 'exact', head: true }).eq('ds_site', code)
  ]);
  var hasData = checks.some(function(r) { return (r.count || 0) > 0; });
  if (hasData) {
    var counts = {
      comparisons: checks[0].count || 0,
      logs: checks[1].count || 0,
      webhooks: checks[2].count || 0
    };
    throw new Error('Sede "' + code + '" contiene dati: ' +
      counts.comparisons + ' confronti, ' +
      counts.logs + ' log, ' +
      counts.webhooks + ' webhook. Disattivala invece di eliminarla.');
  }
  var resp = await supabaseClient.from('ds_sites').delete().eq('code', code);
  if (resp.error) throw resp.error;
}

/* ═══════════════════════════════════════════════════════════
   CROSS-SITE DASHBOARD
═══════════════════════════════════════════════════════════ */

async function crossSiteDashboard() {
  var resp = await supabaseClient.from('cross_site_dashboard').select('*');
  if (resp.error) throw resp.error;
  return resp.data || [];
}