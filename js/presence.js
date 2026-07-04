/* ============================================================
   PRESENCE - Multi-Sede: Identity + Presence per DS
   v3.4 — Carica sedi da DB con fallback su config.js
============================================================ */

var PRESENCE_STATE = {
  channel: null,
  myIdentity: null,
  users: new Map(),
  status: 'idle'
};

var AVATAR_COLORS = [
  '#ef4444', '#f97316', '#f59e0b', '#eab308',
  '#84cc16', '#22c55e', '#10b981', '#14b8a6',
  '#06b6d4', '#0ea5e9', '#3b82f6', '#6366f1',
  '#8b5cf6', '#a855f7', '#d946ef', '#ec4899'
];

function colorFromName(name) {
  var hash = 0;
  for (var i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function getInitials(name) {
  var parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getStoredIdentity() {
  try {
    var stored = localStorage.getItem(DS_STORAGE_KEY);
    if (stored) {
      var parsed = JSON.parse(stored);
      if (parsed.id && parsed.name && parsed.site) return parsed;
    }
  } catch (e) {}
  return null;
}

function saveIdentity(identity) {
  localStorage.setItem(DS_STORAGE_KEY, JSON.stringify(identity));
  PRESENCE_STATE.myIdentity = identity;
}

/* ============================================================
   🆕 CARICA SEDI DA DB (fallback su DS_SITES)
============================================================ */

async function loadAvailableSites() {
  try {
    var sites = await sitesGetAll(false);
    if (sites && sites.length > 0) return sites;
  } catch (e) {
    console.warn('Fallback a DS_SITES da config.js:', e);
  }
  return DS_SITES.map(function(s, i) {
    return { code: s.code, label: s.label, country: s.country, active: true, sort_order: i };
  });
}

/* ============================================================
   INIT IDENTITY
============================================================ */

async function initIdentity() {
  var identity = getStoredIdentity();
  if (!identity) identity = await showFirstAccessModal();
  PRESENCE_STATE.myIdentity = identity;
  try { await dsUserUpsert(identity); } catch (e) { console.warn('Errore upsert utente:', e); }
  return identity;
}

/* ============================================================
   MODAL: Primo Accesso
============================================================ */

async function showFirstAccessModal() {
  var availableSites = await loadAvailableSites();

  return new Promise(function(resolve) {
    var overlay = document.getElementById('dsSetupModal');
    var form = document.getElementById('dsSetupForm');
    var nameInput = document.getElementById('dsSetupName');
    var siteSelect = document.getElementById('dsSetupSite');
    var customWrap = document.getElementById('dsSetupCustomWrap');
    var customInput = document.getElementById('dsSetupCustomSite');

    siteSelect.innerHTML = '';
    var placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = '— Seleziona la tua sede —';
    placeholder.disabled = true;
    placeholder.selected = true;
    siteSelect.appendChild(placeholder);

    availableSites.forEach(function(s) {
      var opt = document.createElement('option');
      opt.value = s.code;
      opt.textContent = s.label + (s.country ? ' (' + s.country + ')' : '');
      siteSelect.appendChild(opt);
    });

    if (DS_ALLOW_CUSTOM) {
      var opt = document.createElement('option');
      opt.value = '__custom__';
      opt.textContent = '➕ Altra sede (inserisci codice)';
      siteSelect.appendChild(opt);
    }

    function handleSiteChange() {
      customWrap.style.display = siteSelect.value === '__custom__' ? 'block' : 'none';
    }
    siteSelect.addEventListener('change', handleSiteChange);
    overlay.classList.add('show');
    setTimeout(function() { nameInput.focus(); }, 100);

    async function handleSubmit(e) {
      e.preventDefault();
      var name = nameInput.value.trim();
      var site = siteSelect.value;

      if (!name || name.length < 2) { showToast('⚠️ Nome min 2 caratteri'); nameInput.focus(); return; }
      if (!site || site === '') { showToast('⚠️ Seleziona una sede'); return; }
      if (site === '__custom__') {
        site = customInput.value.trim().toUpperCase();
        if (!site || site.length < 3) { showToast('⚠️ Codice sede min 3 caratteri'); customInput.focus(); return; }
        try { await siteAdd(site, site, 'IT'); }
        catch (err) { console.warn('Sede già esistente o errore:', err); }
      }

      var identity = {
        id: crypto.randomUUID(),
        name: name.substring(0, 30),
        site: site,
        color: colorFromName(name),
        initials: getInitials(name),
        created_at: new Date().toISOString()
      };

      saveIdentity(identity);
      overlay.classList.remove('show');
      form.removeEventListener('submit', handleSubmit);
      siteSelect.removeEventListener('change', handleSiteChange);
      resolve(identity);
    }
    form.addEventListener('submit', handleSubmit);
  });
}

/* ============================================================
   CAMBIO NOME
============================================================ */

function changeUserName() {
  var current = PRESENCE_STATE.myIdentity;
  if (!current) return;
  var newName = prompt('Modifica il tuo nome:', current.name);
  if (!newName || newName.trim().length < 2) return;

  var trimmed = newName.trim().substring(0, 30);
  var identity = {
    id: current.id, name: trimmed, site: current.site,
    color: colorFromName(trimmed), initials: getInitials(trimmed),
    created_at: current.created_at
  };
  saveIdentity(identity);
  dsUserUpsert(identity).catch(function(e) { console.warn(e); });
  stopPresence();
  setTimeout(startPresence, 300);
  updateSiteHeader();
  showToast('✅ Nome cambiato in "' + identity.name + '"');
}

/* ============================================================
   CAMBIO SEDE
============================================================ */

async function changeSite() {
  var current = PRESENCE_STATE.myIdentity;
  if (!current) return;
  var availableSites = await loadAvailableSites();

  var overlay = document.getElementById('dsChangeSiteModal');
  var siteSelect = document.getElementById('dsChangeSiteSelect');
  var customWrap = document.getElementById('dsChangeCustomWrap');
  var customInput = document.getElementById('dsChangeCustomSite');
  var confirmBtn = document.getElementById('dsChangeSiteConfirm');
  var cancelBtn = document.getElementById('dsChangeSiteCancel');

  siteSelect.innerHTML = '';
  availableSites.forEach(function(s) {
    var opt = document.createElement('option');
    opt.value = s.code;
    opt.textContent = s.label + (s.country ? ' (' + s.country + ')' : '');
    if (s.code === current.site) opt.selected = true;
    siteSelect.appendChild(opt);
  });
  var currentInList = availableSites.some(function(s) { return s.code === current.site; });
  if (!currentInList) {
    var opt = document.createElement('option');
    opt.value = current.site;
    opt.textContent = current.site + ' (corrente)';
    opt.selected = true;
    siteSelect.insertBefore(opt, siteSelect.firstChild);
  }
  if (DS_ALLOW_CUSTOM) {
    var optC = document.createElement('option');
    optC.value = '__custom__';
    optC.textContent = '➕ Altra sede...';
    siteSelect.appendChild(optC);
  }

  function handleSiteChange() { customWrap.style.display = siteSelect.value === '__custom__' ? 'block' : 'none'; }
  siteSelect.addEventListener('change', handleSiteChange);
  customWrap.style.display = 'none';
  customInput.value = '';
  overlay.classList.add('show');

  async function handleConfirm() {
    var newSite = siteSelect.value;
    if (newSite === '__custom__') {
      newSite = customInput.value.trim().toUpperCase();
      if (!newSite || newSite.length < 3) { showToast('⚠️ Codice sede non valido'); return; }
      try { await siteAdd(newSite, newSite, 'IT'); } catch (err) { console.warn(err); }
    }
    if (newSite === current.site) { overlay.classList.remove('show'); cleanup(); return; }
    if (!confirm('Confermi cambio da ' + current.site + ' a ' + newSite + '?\nLa pagina verrà ricaricata.')) return;

    var identity = { id: current.id, name: current.name, site: newSite, color: current.color, initials: current.initials, created_at: current.created_at };
    saveIdentity(identity);
    dsUserUpsert(identity).catch(function(e) { console.warn(e); });
    overlay.classList.remove('show');
    cleanup();
    showToast('🏢 Sede cambiata a ' + newSite + ' — Ricaricamento...');
    setTimeout(function() { location.reload(); }, 600);
  }

  function handleCancel() { overlay.classList.remove('show'); cleanup(); }
  function cleanup() {
    confirmBtn.removeEventListener('click', handleConfirm);
    cancelBtn.removeEventListener('click', handleCancel);
    siteSelect.removeEventListener('change', handleSiteChange);
  }
  confirmBtn.addEventListener('click', handleConfirm);
  cancelBtn.addEventListener('click', handleCancel);
}

/* ============================================================
   PRESENCE CHANNEL
============================================================ */

function startPresence() {
  if (PRESENCE_STATE.channel) return;
  if (!PRESENCE_STATE.myIdentity) return;
  var site = PRESENCE_STATE.myIdentity.site;
  PRESENCE_STATE.status = 'connecting';

  var channel = supabaseClient.channel('mm_presence_' + site.toLowerCase(), {
    config: { presence: { key: PRESENCE_STATE.myIdentity.id } }
  });

  channel
    .on('presence', { event: 'sync' }, function() { handlePresenceSync(channel.presenceState()); })
    .on('presence', { event: 'join' }, function(payload) {
      if (payload.key === PRESENCE_STATE.myIdentity.id) return;
      var user = payload.newPresences[0];
      if (user) showToast('👋 ' + user.name + ' è online', 2500);
    })
    .on('presence', { event: 'leave' }, function(payload) {
      if (payload.key === PRESENCE_STATE.myIdentity.id) return;
      var user = payload.leftPresences[0];
      if (user) showToast('👋 ' + user.name + ' è uscito', 2000);
    })
    .subscribe(async function(status) {
      if (status === 'SUBSCRIBED') {
        PRESENCE_STATE.status = 'connected';
        await channel.track({
          user_id: PRESENCE_STATE.myIdentity.id,
          name: PRESENCE_STATE.myIdentity.name,
          site: PRESENCE_STATE.myIdentity.site,
          color: PRESENCE_STATE.myIdentity.color,
          initials: PRESENCE_STATE.myIdentity.initials,
          online_at: new Date().toISOString()
        });
      }
    });
  PRESENCE_STATE.channel = channel;
}

function stopPresence() {
  if (PRESENCE_STATE.channel) {
    supabaseClient.removeChannel(PRESENCE_STATE.channel);
    PRESENCE_STATE.channel = null;
    PRESENCE_STATE.status = 'idle';
    PRESENCE_STATE.users.clear();
    renderPresenceAvatars();
  }
}

function handlePresenceSync(state) {
  PRESENCE_STATE.users.clear();
  Object.keys(state).forEach(function(key) {
    var presences = state[key];
    if (presences && presences.length > 0) {
      var user = presences[0];
      PRESENCE_STATE.users.set(key, {
        id: user.user_id, name: user.name, site: user.site,
        color: user.color, initials: user.initials,
        online_at: user.online_at,
        isMe: key === (PRESENCE_STATE.myIdentity && PRESENCE_STATE.myIdentity.id)
      });
    }
  });
  renderPresenceAvatars();
}

/* ============================================================
   RENDER PRESENCE
============================================================ */

function renderPresenceAvatars() {
  var container = document.getElementById('presenceContainer');
  if (!container) return;
  var users = Array.from(PRESENCE_STATE.users.values());
  users.sort(function(a, b) { if (a.isMe) return -1; if (b.isMe) return 1; return a.name.localeCompare(b.name); });

  var count = users.length;
  var maxVisible = 5;
  var visibleUsers = users.slice(0, maxVisible);
  var overflow = count - maxVisible;

  if (count === 0) {
    container.innerHTML = '<div class="presence-empty"><span class="presence-dot offline"></span><span>Connessione...</span></div>';
    return;
  }

  var avatarsHtml = visibleUsers.map(function(user) {
    return '<div class="presence-avatar ' + (user.isMe ? 'is-me' : '') + '" style="background:' + user.color + ';" data-tooltip="' + escapeHtml(user.name) + (user.isMe ? ' (tu)' : '') + '">' + escapeHtml(user.initials) + '<span class="presence-status-dot"></span></div>';
  }).join('');

  var overflowHtml = overflow > 0 ? '<div class="presence-avatar overflow" data-tooltip="+' + overflow + ' altri">+' + overflow + '</div>' : '';

  container.innerHTML = ''
    + '<div class="presence-list">' + avatarsHtml + overflowHtml + '</div>'
    + '<div class="presence-info">'
    +   '<span class="presence-count">' + count + ' online</span>'
    + '</div>';
}

/* ============================================================
   SITE HEADER
============================================================ */

function updateSiteHeader() {
  var identity = PRESENCE_STATE.myIdentity || getCurrentIdentity();
  if (!identity) return;

  var siteLabel = document.getElementById('currentSiteLabel');
  var userName = document.getElementById('currentUserName');
  if (siteLabel) siteLabel.textContent = identity.site;
  if (userName) userName.textContent = identity.name;

  var siteBadge = document.getElementById('currentSiteBadge');
  if (siteBadge) {
    siteBadge.style.cursor = 'pointer';
    siteBadge.title = 'Clicca per cambiare sede';
    siteBadge.onclick = changeSite;
  }

  if (userName) {
    userName.style.cursor = 'pointer';
    userName.title = 'Clicca per modificare il nome';
    userName.onclick = changeUserName;
  }

  var invLabel = document.getElementById('invSiteLabel');
  var logLabel = document.getElementById('logSiteLabel');
  if (invLabel) invLabel.textContent = identity.site;
  if (logLabel) logLabel.textContent = identity.site;
}

window.addEventListener('beforeunload', function() { stopPresence(); });