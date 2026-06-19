/* ============================================================
   PRESENCE - Mostra utenti online via Supabase Presence
============================================================ */

var PRESENCE_STATE = {
  channel: null,
  myIdentity: null,
  users: new Map(),
  status: 'idle'
};

var USER_STORAGE_KEY = 'mm_user_identity_v1';
var AVATAR_COLORS = [
  '#ef4444', '#f97316', '#f59e0b', '#eab308',
  '#84cc16', '#22c55e', '#10b981', '#14b8a6',
  '#06b6d4', '#0ea5e9', '#3b82f6', '#6366f1',
  '#8b5cf6', '#a855f7', '#d946ef', '#ec4899'
];

function colorFromName(name) {
  var hash = 0;
  for (var i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function getInitials(name) {
  var parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getOrAskUserIdentity() {
  var stored = localStorage.getItem(USER_STORAGE_KEY);
  if (stored) {
    try {
      var parsed = JSON.parse(stored);
      if (parsed.id && parsed.name) return parsed;
    } catch (e) {}
  }

  var name = '';
  while (!name || name.trim().length < 2) {
    name = prompt('👋 Inserisci il tuo nome (visibile agli altri utenti online):', '');
    if (name === null) {
      name = 'Utente_' + Math.floor(Math.random() * 9999);
      break;
    }
  }
  name = name.trim().substring(0, 30);

  var identity = {
    id: crypto.randomUUID(),
    name: name,
    color: colorFromName(name),
    initials: getInitials(name),
    joined_at: new Date().toISOString()
  };

  localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(identity));
  return identity;
}

function changeUserIdentity() {
  var current = PRESENCE_STATE.myIdentity;
  var newName = prompt('Modifica il tuo nome:', current ? current.name : '');
  if (!newName || newName.trim().length < 2) return;

  var identity = {
    id: (current && current.id) || crypto.randomUUID(),
    name: newName.trim().substring(0, 30),
    color: colorFromName(newName.trim()),
    initials: getInitials(newName.trim()),
    joined_at: new Date().toISOString()
  };

  localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(identity));
  PRESENCE_STATE.myIdentity = identity;

  stopPresence();
  setTimeout(startPresence, 300);
  showToast('✏️ Nome cambiato in "' + identity.name + '"');
}

function startPresence() {
  if (PRESENCE_STATE.channel) return;

  PRESENCE_STATE.myIdentity = getOrAskUserIdentity();
  PRESENCE_STATE.status = 'connecting';

  var channel = supabaseClient.channel('mm_presence', {
    config: {
      presence: { key: PRESENCE_STATE.myIdentity.id }
    }
  });

  channel
    .on('presence', { event: 'sync' }, function() {
      var state = channel.presenceState();
      handlePresenceSync(state);
    })
    .on('presence', { event: 'join' }, function(payload) {
      if (payload.key === PRESENCE_STATE.myIdentity.id) return;
      var user = payload.newPresences[0];
      if (user) showToast('👋 ' + user.name + ' è online', 2000);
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
        id: user.user_id,
        name: user.name,
        color: user.color,
        initials: user.initials,
        online_at: user.online_at,
        isMe: key === (PRESENCE_STATE.myIdentity && PRESENCE_STATE.myIdentity.id)
      });
    }
  });
  renderPresenceAvatars();
}

function renderPresenceAvatars() {
  var container = document.getElementById('presenceContainer');
  if (!container) return;

  var users = Array.from(PRESENCE_STATE.users.values());
  users.sort(function(a, b) {
    if (a.isMe) return -1;
    if (b.isMe) return 1;
    return a.name.localeCompare(b.name);
  });

  var count = users.length;
  var maxVisible = 5;
  var visibleUsers = users.slice(0, maxVisible);
  var overflow = count - maxVisible;

  if (count === 0) {
    container.innerHTML = ''
      + '<div class="presence-empty">'
      +   '<span class="presence-dot offline"></span>'
      +   '<span>Connessione...</span>'
      + '</div>';
    return;
  }

  var avatarsHtml = visibleUsers.map(function(user) {
    return ''
      + '<div class="presence-avatar ' + (user.isMe ? 'is-me' : '') + '"'
      +   ' style="background: ' + user.color + ';"'
      +   ' data-tooltip="' + escapeHtml(user.name) + (user.isMe ? ' (tu)' : '') + '">'
      +   escapeHtml(user.initials)
      +   '<span class="presence-status-dot"></span>'
      + '</div>';
  }).join('');

  var overflowHtml = overflow > 0
    ? '<div class="presence-avatar overflow" data-tooltip="+' + overflow + ' altri online">+' + overflow + '</div>'
    : '';

  container.innerHTML = ''
    + '<div class="presence-list">'
    +   avatarsHtml
    +   overflowHtml
    + '</div>'
    + '<div class="presence-info">'
    +   '<span class="presence-count">' + count + ' online</span>'
    +   '<button class="presence-edit-btn" id="presenceEditBtn" title="Modifica il tuo nome">✏️</button>'
    + '</div>';

  var editBtn = document.getElementById('presenceEditBtn');
  if (editBtn) editBtn.addEventListener('click', changeUserIdentity);
}

window.addEventListener('beforeunload', function() {
  stopPresence();
});