/* ============================================================
   PRESENCE - Mostra utenti online via Supabase Presence
============================================================ */

const PRESENCE_STATE = {
  channel: null,
  myIdentity: null,
  users: new Map(),
  status: 'idle'
};

const USER_STORAGE_KEY = 'mm_user_identity_v1';
const AVATAR_COLORS = [
  '#ef4444', '#f97316', '#f59e0b', '#eab308',
  '#84cc16', '#22c55e', '#10b981', '#14b8a6',
  '#06b6d4', '#0ea5e9', '#3b82f6', '#6366f1',
  '#8b5cf6', '#a855f7', '#d946ef', '#ec4899'
];

function colorFromName(name) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function getInitials(name) {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getOrAskUserIdentity() {
  const stored = localStorage.getItem(USER_STORAGE_KEY);
  if (stored) {
    try {
      const parsed = JSON.parse(stored);
      if (parsed.id && parsed.name) return parsed;
    } catch (e) {}
  }

  let name = '';
  while (!name || name.trim().length < 2) {
    name = prompt('👤 Inserisci il tuo nome (visibile agli altri utenti online):', '');
    if (name === null) {
      name = 'Utente_' + Math.floor(Math.random() * 9999);
      break;
    }
  }
  name = name.trim().substring(0, 30);

  const identity = {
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
  const current = PRESENCE_STATE.myIdentity;
  const newName = prompt('Modifica il tuo nome:', current ? current.name : '');
  if (!newName || newName.trim().length < 2) return;

  const identity = {
    id: current?.id || crypto.randomUUID(),
    name: newName.trim().substring(0, 30),
    color: colorFromName(newName.trim()),
    initials: getInitials(newName.trim()),
    joined_at: new Date().toISOString()
  };

  localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(identity));
  PRESENCE_STATE.myIdentity = identity;

  stopPresence();
  setTimeout(startPresence, 300);
  showToast(`✅ Nome cambiato in "${identity.name}"`);
}

function startPresence() {
  if (PRESENCE_STATE.channel) return;

  PRESENCE_STATE.myIdentity = getOrAskUserIdentity();
  PRESENCE_STATE.status = 'connecting';

  const channel = supabaseClient.channel('mm_presence', {
    config: {
      presence: { key: PRESENCE_STATE.myIdentity.id }
    }
  });

  channel
    .on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState();
      handlePresenceSync(state);
    })
    .on('presence', { event: 'join' }, ({ key, newPresences }) => {
      if (key === PRESENCE_STATE.myIdentity.id) return;
      const user = newPresences[0];
      if (user) showToast(`👋 ${user.name} è online`, 2000);
    })
    .on('presence', { event: 'leave' }, ({ key, leftPresences }) => {
      if (key === PRESENCE_STATE.myIdentity.id) return;
      const user = leftPresences[0];
      if (user) showToast(`👋 ${user.name} è uscito`, 2000);
    })
    .subscribe(async (status) => {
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
  Object.keys(state).forEach(key => {
    const presences = state[key];
    if (presences && presences.length > 0) {
      const user = presences[0];
      PRESENCE_STATE.users.set(key, {
        id: user.user_id,
        name: user.name,
        color: user.color,
        initials: user.initials,
        online_at: user.online_at,
        isMe: key === PRESENCE_STATE.myIdentity?.id
      });
    }
  });
  renderPresenceAvatars();
}

function renderPresenceAvatars() {
  const container = document.getElementById('presenceContainer');
  if (!container) return;

  const users = Array.from(PRESENCE_STATE.users.values());
  users.sort((a, b) => {
    if (a.isMe) return -1;
    if (b.isMe) return 1;
    return a.name.localeCompare(b.name);
  });

  const count = users.length;
  const maxVisible = 5;
  const visibleUsers = users.slice(0, maxVisible);
  const overflow = count - maxVisible;

  if (count === 0) {
    container.innerHTML = `
      <div class="presence-empty">
        <span class="presence-dot offline"></span>
        <span>Connessione...</span>
      </div>`;
    return;
  }

  const avatarsHtml = visibleUsers.map(user => `
    <div class="presence-avatar ${user.isMe ? 'is-me' : ''}"
         style="background: ${user.color};"
         data-tooltip="${escapeHtml(user.name)}${user.isMe ? ' (tu)' : ''}">
      ${escapeHtml(user.initials)}
      <span class="presence-status-dot"></span>
    </div>
  `).join('');

  const overflowHtml = overflow > 0
    ? `<div class="presence-avatar overflow" data-tooltip="+${overflow} altri online">+${overflow}</div>`
    : '';

  container.innerHTML = `
    <div class="presence-list">
      ${avatarsHtml}
      ${overflowHtml}
    </div>
    <div class="presence-info">
      <span class="presence-count">${count} online</span>
      <button class="presence-edit-btn" id="presenceEditBtn" title="Modifica il tuo nome">✏️</button>
    </div>
  `;

  const editBtn = document.getElementById('presenceEditBtn');
  if (editBtn) editBtn.addEventListener('click', changeUserIdentity);
}

window.addEventListener('beforeunload', () => {
  stopPresence();
});