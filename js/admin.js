/* ============================================================
   ADMIN - Sistema autenticazione con username + password
   v3.5.1 — Auto-link user_id + debug logging + auto-refresh UI
============================================================ */

var ADMIN_STATE = {
  isAdmin: false,
  sessionToken: null,
  currentAdmin: null
};

var ADMIN_SESSION_KEY = 'mm_admin_session_v2';

/* ============================================================
   HASH PASSWORD (SHA-256 con salt)
============================================================ */

async function hashPassword(password, salt) {
  var text = password + salt;
  var buffer = new TextEncoder().encode(text);
  var hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  var hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(function(b) { return b.toString(16).padStart(2, '0'); }).join('');
}

function generateSalt() {
  var array = new Uint8Array(16);
  crypto.getRandomValues(array);
  return Array.from(array).map(function(b) { return b.toString(16).padStart(2, '0'); }).join('');
}

function sanitizeUsername(username) {
  return String(username || '').trim().toLowerCase();
}

/* ============================================================
   🆕 v3.5.1: AUTO-LINK USER_ID
   Se l'utente corrente ha un nome che matcha un admin nel DB,
   ma con user_id diverso (es. dopo pulizia localStorage),
   aggiorna automaticamente il record admin col nuovo user_id.
============================================================ */

async function autoLinkAdminByName() {
  try {
    var identity = getCurrentIdentity();
    if (!identity || !identity.name || !identity.id) {
      console.log('[autoLinkAdmin] Skip: identity mancante');
      return { linked: false, reason: 'no_identity' };
    }

    // 1. Verifica se già linkato correttamente
    var currentCheck = await supabaseClient
      .from('app_admins').select('*').eq('user_id', identity.id).maybeSingle();

    if (currentCheck.data) {
      console.log('[autoLinkAdmin] ✅ Già linkato:', currentCheck.data.username);
      return { linked: true, reason: 'already_linked', admin: currentCheck.data };
    }

    // 2. Cerca admin con stesso nome ma user_id diverso
    var nameMatch = await supabaseClient
      .from('app_admins').select('*').eq('user_name', identity.name);

    if (nameMatch.error || !nameMatch.data || nameMatch.data.length === 0) {
      console.log('[autoLinkAdmin] Nessun admin con nome:', identity.name);
      return { linked: false, reason: 'no_match' };
    }

    // 3. Trovato match per nome — verifica non sia lo stesso user_id
    var candidate = nameMatch.data[0];
    if (candidate.user_id === identity.id) {
      console.log('[autoLinkAdmin] Match ma user_id identico, skip');
      return { linked: true, reason: 'already_linked', admin: candidate };
    }

    // 4. Aggiorna user_id (relink)
    console.log('[autoLinkAdmin] 🔗 Relinking admin:');
    console.log('   Nome:', identity.name);
    console.log('   Vecchio user_id:', candidate.user_id);
    console.log('   Nuovo user_id:', identity.id);

    // Prima elimina il vecchio record, poi crea nuovo (per rispettare UNIQUE su username)
    var deleteRes = await supabaseClient
      .from('app_admins').delete().eq('user_id', candidate.user_id);
    if (deleteRes.error) throw deleteRes.error;

    var insertRes = await supabaseClient.from('app_admins').insert({
      user_id: identity.id,
      user_name: identity.name,
      username: candidate.username,
      password_hash: candidate.password_hash,
      password_salt: candidate.password_salt,
      granted_by: candidate.granted_by,
      granted_at: candidate.granted_at,
      last_login_at: candidate.last_login_at,
      is_super: candidate.is_super
    }).select().single();

    if (insertRes.error) throw insertRes.error;

    console.log('[autoLinkAdmin] ✅ Relinked con successo:', insertRes.data.username);
    if (typeof showToast === 'function') {
      showToast('🔗 Admin ricollegato: ' + insertRes.data.username, 3000);
    }
    return { linked: true, reason: 'relinked', admin: insertRes.data };
  } catch (e) {
    console.error('[autoLinkAdmin] Errore:', e);
    return { linked: false, reason: 'error', error: e.message };
  }
}

/* ============================================================
   CONFIG ACCESS
============================================================ */

async function getAppConfig(key) {
  var resp = await supabaseClient
    .from('app_config').select('value').eq('key', key).maybeSingle();
  if (resp.error) return null;
  return resp.data ? resp.data.value : null;
}

async function setAppConfig(key, value) {
  var identity = getCurrentIdentity();
  var resp = await supabaseClient.from('app_config').upsert({
    key: key, value: value,
    updated_by: identity ? identity.name : 'unknown',
    updated_at: new Date().toISOString()
  }, { onConflict: 'key' });
  if (resp.error) throw resp.error;
}

/* ============================================================
   CHECK PRIMO SETUP
============================================================ */

async function hasAnyAdmin() {
  try {
    var resp = await supabaseClient
      .from('app_admins').select('user_id', { count: 'exact', head: true })
      .not('username', 'is', null);
    return (resp.count || 0) > 0;
  } catch (e) {
    console.error('[hasAnyAdmin] Errore:', e);
    return false;
  }
}

/* ============================================================
   LOGIN — Verifica username + password
============================================================ */

async function loginAdmin(username, password) {
  var uname = sanitizeUsername(username);
  if (!uname) return { ok: false, error: 'Username richiesto' };
  if (!password) return { ok: false, error: 'Password richiesta' };

  try {
    var resp = await supabaseClient
      .from('app_admins').select('*').eq('username', uname).maybeSingle();

    if (resp.error) return { ok: false, error: 'Errore database: ' + resp.error.message };
    if (!resp.data) return { ok: false, error: 'Username o password errati' };

    var admin = resp.data;
    var inputHash = await hashPassword(password, admin.password_salt);

    if (inputHash !== admin.password_hash) {
      return { ok: false, error: 'Username o password errati' };
    }

    // Aggiorna last_login_at
    await supabaseClient.from('app_admins')
      .update({ last_login_at: new Date().toISOString() })
      .eq('user_id', admin.user_id);

    console.log('[loginAdmin] ✅ Login OK:', uname);
    return { ok: true, admin: admin };
  } catch (e) {
    console.error('[loginAdmin] Errore:', e);
    return { ok: false, error: 'Errore: ' + e.message };
  }
}

/* ============================================================
   ADMIN CRUD
============================================================ */

async function adminsGetAll() {
  var resp = await supabaseClient
    .from('app_admins').select('*').order('granted_at', { ascending: true });
  if (resp.error) throw resp.error;
  return resp.data || [];
}

async function createAdmin(userId, userName, username, password, isSuper) {
  var uname = sanitizeUsername(username);
  if (!uname || uname.length < 3) throw new Error('Username min 3 caratteri');
  if (!/^[a-z0-9._-]+$/.test(uname)) throw new Error('Username: solo a-z, 0-9, punto, underscore, trattino');
  if (!password || password.length < 6) throw new Error('Password min 6 caratteri');

  var check = await supabaseClient
    .from('app_admins').select('user_id').eq('username', uname).maybeSingle();
  if (check.data) throw new Error('Username "' + uname + '" già in uso');

  var salt = generateSalt();
  var hash = await hashPassword(password, salt);
  var currentIdentity = getCurrentIdentity();

  var payload = {
    user_id: userId,
    user_name: userName,
    username: uname,
    password_hash: hash,
    password_salt: salt,
    granted_by: currentIdentity ? currentIdentity.name : 'system',
    granted_at: new Date().toISOString(),
    is_super: !!isSuper
  };

  var resp = await supabaseClient
    .from('app_admins').upsert(payload, { onConflict: 'user_id' });
  if (resp.error) throw resp.error;

  console.log('[createAdmin] ✅ Creato:', uname, 'super:', !!isSuper);
  return payload;
}

async function changeMyPassword(oldPassword, newPassword) {
  if (!ADMIN_STATE.currentAdmin) throw new Error('Non sei loggato come admin');
  if (!newPassword || newPassword.length < 6) throw new Error('Nuova password min 6 caratteri');

  var admin = ADMIN_STATE.currentAdmin;
  var oldHash = await hashPassword(oldPassword, admin.password_salt);
  if (oldHash !== admin.password_hash) throw new Error('Password corrente errata');

  var newSalt = generateSalt();
  var newHash = await hashPassword(newPassword, newSalt);

  var resp = await supabaseClient.from('app_admins')
    .update({ password_hash: newHash, password_salt: newSalt })
    .eq('user_id', admin.user_id);
  if (resp.error) throw resp.error;

  ADMIN_STATE.currentAdmin.password_hash = newHash;
  ADMIN_STATE.currentAdmin.password_salt = newSalt;
}

async function resetAdminPasswordByAdmin(targetUserId, newPassword) {
  if (!newPassword || newPassword.length < 6) throw new Error('Password min 6 caratteri');

  var newSalt = generateSalt();
  var newHash = await hashPassword(newPassword, newSalt);

  var resp = await supabaseClient.from('app_admins')
    .update({ password_hash: newHash, password_salt: newSalt })
    .eq('user_id', targetUserId);
  if (resp.error) throw resp.error;
}

async function revokeAdmin(userId) {
  var check = await supabaseClient
    .from('app_admins').select('is_super').eq('user_id', userId).single();
  if (check.data && check.data.is_super) {
    throw new Error('Impossibile revocare un super-admin');
  }
  var resp = await supabaseClient.from('app_admins').delete().eq('user_id', userId);
  if (resp.error) throw resp.error;
}

async function isCurrentUserAdmin() {
  try {
    var identity = getCurrentIdentity();
    if (!identity) return false;
    var resp = await supabaseClient
      .from('app_admins').select('user_id').eq('user_id', identity.id).maybeSingle();
    return !!(resp.data);
  } catch (e) {
    console.error('[isCurrentUserAdmin] Errore:', e);
    return false;
  }
}

/* ============================================================
   SESSION MANAGEMENT
============================================================ */

function createAdminSession(admin) {
  var token = {
    userId: admin.user_id,
    userName: admin.user_name,
    username: admin.username,
    isSuper: admin.is_super,
    grantedAt: Date.now(),
    expiresAt: Date.now() + (60 * 60 * 1000)
  };
  sessionStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(token));
  ADMIN_STATE.isAdmin = true;
  ADMIN_STATE.sessionToken = token;
  ADMIN_STATE.currentAdmin = admin;
  return token;
}

function getAdminSession() {
  try {
    var stored = sessionStorage.getItem(ADMIN_SESSION_KEY);
    if (!stored) return null;
    var token = JSON.parse(stored);
    if (token.expiresAt < Date.now()) {
      sessionStorage.removeItem(ADMIN_SESSION_KEY);
      return null;
    }
    return token;
  } catch (e) { return null; }
}

function destroyAdminSession() {
  sessionStorage.removeItem(ADMIN_SESSION_KEY);
  ADMIN_STATE.isAdmin = false;
  ADMIN_STATE.sessionToken = null;
  ADMIN_STATE.currentAdmin = null;
}

async function checkAdminAccess() {
  var session = getAdminSession();
  if (!session) return false;

  var resp = await supabaseClient
    .from('app_admins').select('*').eq('user_id', session.userId).maybeSingle();
  if (resp.error || !resp.data) {
    destroyAdminSession();
    return false;
  }

  ADMIN_STATE.currentAdmin = resp.data;
  ADMIN_STATE.isAdmin = true;
  ADMIN_STATE.sessionToken = session;
  return true;
}

/* ============================================================
   UI: LOGIN MODAL
============================================================ */

async function showAdminLoginModal() {
  var hasAdmin = await hasAnyAdmin();

  return new Promise(function(resolve) {
    var overlay = document.getElementById('adminLoginModal');
    var titleEl = overlay.querySelector('.modal-header h2');
    var usernameInput = document.getElementById('adminUsernameInput');
    var passwordInput = document.getElementById('adminPasswordInput');
    var submitBtn = document.getElementById('adminLoginSubmit');
    var cancelBtn = document.getElementById('adminLoginCancel');
    var cancelBtnBottom = document.getElementById('adminLoginCancelBtn');
    var errorEl = document.getElementById('adminLoginError');
    var hintEl = document.getElementById('adminLoginHint');

    if (!hasAdmin) {
      titleEl.textContent = '🔐 Setup Primo Amministratore';
      submitBtn.textContent = '✅ Crea Super Admin';
      hintEl.innerHTML = '💡 <strong>Primo accesso:</strong> stai creando il primo <strong>Super Amministratore</strong>. Scegli username e password sicuri.';
    } else {
      titleEl.textContent = '🔐 Accesso Amministratore';
      submitBtn.textContent = '🔓 Accedi';
      hintEl.innerHTML = '💡 Usa le credenziali che ti sono state fornite dal tuo amministratore.';
    }

    usernameInput.value = '';
    passwordInput.value = '';
    errorEl.style.display = 'none';
    overlay.classList.add('show');
    setTimeout(function() { usernameInput.focus(); }, 100);

    async function handleSubmit(e) {
      if (e) e.preventDefault();
      var username = usernameInput.value;
      var password = passwordInput.value;

      if (!username || !password) {
        errorEl.textContent = '⚠️ Inserisci username e password';
        errorEl.style.display = 'block';
        return;
      }

      submitBtn.disabled = true;
      submitBtn.textContent = '⏳ Verifica...';
      errorEl.style.display = 'none';

      try {
        if (!hasAdmin) {
          if (username.length < 3) throw new Error('Username min 3 caratteri');
          if (password.length < 6) throw new Error('Password min 6 caratteri');

          var identity = getCurrentIdentity();
          if (!identity) throw new Error('Identity utente non trovata');

          var newAdmin = await createAdmin(
            identity.id, identity.name, username, password, true
          );

          createAdminSession(newAdmin);
          overlay.classList.remove('show');
          cleanup();

          // 🆕 v3.5.1: Aggiorna UI dopo setup
          if (typeof initAdminUI === 'function') await initAdminUI();

          showToast('✅ Super Admin creato: ' + username, 4000);
          resolve(true);
        } else {
          var result = await loginAdmin(username, password);
          if (result.ok) {
            createAdminSession(result.admin);
            overlay.classList.remove('show');
            cleanup();

            // 🆕 v3.5.1: Aggiorna UI dopo login
            if (typeof initAdminUI === 'function') await initAdminUI();

            showToast('👑 Benvenuto, ' + result.admin.username);
            resolve(true);
          } else {
            errorEl.textContent = '❌ ' + result.error;
            errorEl.style.display = 'block';
            passwordInput.value = '';
            passwordInput.focus();
            submitBtn.disabled = false;
            submitBtn.textContent = hasAdmin ? '🔓 Accedi' : '✅ Crea Super Admin';
          }
        }
      } catch (err) {
        errorEl.textContent = '❌ ' + err.message;
        errorEl.style.display = 'block';
        submitBtn.disabled = false;
        submitBtn.textContent = hasAdmin ? '🔓 Accedi' : '✅ Crea Super Admin';
      }
    }

    function handleCancel() {
      overlay.classList.remove('show');
      cleanup();
      resolve(false);
    }

    function handleKeydown(e) { if (e.key === 'Enter') handleSubmit(); }

    function cleanup() {
      submitBtn.removeEventListener('click', handleSubmit);
      cancelBtn.removeEventListener('click', handleCancel);
      if (cancelBtnBottom) cancelBtnBottom.removeEventListener('click', handleCancel);
      usernameInput.removeEventListener('keydown', handleKeydown);
      passwordInput.removeEventListener('keydown', handleKeydown);
    }

    submitBtn.addEventListener('click', handleSubmit);
    cancelBtn.addEventListener('click', handleCancel);
    if (cancelBtnBottom) cancelBtnBottom.addEventListener('click', handleCancel);
    usernameInput.addEventListener('keydown', handleKeydown);
    passwordInput.addEventListener('keydown', handleKeydown);
  });
}

/* ============================================================
   UI: AREA ADMIN
============================================================ */

async function openAdminArea() {
  var hasAccess = await checkAdminAccess();
  if (!hasAccess) {
    var loginOk = await showAdminLoginModal();
    if (!loginOk) return;
  }

  var overlay = document.getElementById('adminAreaModal');
  overlay.classList.add('show');

  var labelEl = document.getElementById('adminCurrentUser');
  var current = ADMIN_STATE.currentAdmin;
  if (labelEl && current) {
    labelEl.innerHTML = '<strong>' + escapeHtml(current.user_name) + '</strong> <em>(' + escapeHtml(current.username) + ')</em>' +
      (current.is_super ? ' <span class="admin-badge-super">👑 Super</span>' : '');
  }

  if (typeof renderCrossSiteDashboard === 'function') await renderCrossSiteDashboard();
  if (typeof renderSitesList === 'function') await renderSitesList();
  await renderAdminsList();
}

function closeAdminArea() {
  document.getElementById('adminAreaModal').classList.remove('show');
}

async function handleAdminLogout() {
  if (!confirm('Uscire dall\'area amministratore?')) return;
  destroyAdminSession();
  closeAdminArea();
  // 🆕 v3.5.1: Refresh UI dopo logout
  if (typeof initAdminUI === 'function') await initAdminUI();
  showToast('🚪 Logout admin effettuato');
}

/* ============================================================
   UI: LISTA ADMIN
============================================================ */

async function renderAdminsList() {
  var container = document.getElementById('adminsList');
  if (!container) return;
  container.innerHTML = '<div class="cross-site-loading">⏳ Caricamento...</div>';

  try {
    var admins = await adminsGetAll();
    var current = ADMIN_STATE.currentAdmin;

    if (admins.length === 0) {
      container.innerHTML = '<div class="config-empty">Nessun admin registrato.</div>';
      return;
    }

    container.innerHTML = admins.map(function(a) {
      var isSelf = current && a.user_id === current.user_id;
      var dateStr = new Date(a.granted_at).toLocaleDateString('it-IT');
      var lastLoginStr = a.last_login_at ? new Date(a.last_login_at).toLocaleString('it-IT', { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' }) : '—';

      return ''
        + '<div class="admin-row ' + (a.is_super ? 'admin-super' : '') + '">'
        +   '<div class="admin-info">'
        +     '<span class="admin-name">👤 ' + escapeHtml(a.user_name) + (isSelf ? ' <em>(tu)</em>' : '') + '</span>'
        +     '<span class="admin-username">🆔 <code>' + escapeHtml(a.username || '—') + '</code></span>'
        +     (a.is_super ? '<span class="admin-badge-super">👑 Super Admin</span>' : '<span class="admin-badge">🔐 Admin</span>')
        +   '</div>'
        +   '<div class="admin-meta">'
        +     '<span>Ultimo login: <strong>' + lastLoginStr + '</strong></span>'
        +     '<span>Creato: ' + dateStr + ' da <strong>' + escapeHtml(a.granted_by || '—') + '</strong></span>'
        +   '</div>'
        +   '<div class="admin-actions">'
        +     '<button class="btn btn-secondary btn-sm" data-admin-action="reset-pwd" data-user-id="' + escapeHtml(a.user_id) + '" data-user-name="' + escapeHtml(a.user_name) + '" data-username="' + escapeHtml(a.username || '') + '">🔑 Reset Pwd</button>'
        +     (!a.is_super && !isSelf ? '<button class="btn btn-danger btn-sm" data-admin-action="revoke" data-user-id="' + escapeHtml(a.user_id) + '" data-user-name="' + escapeHtml(a.user_name) + '">🗑️ Revoca</button>' : '')
        +   '</div>'
        + '</div>';
    }).join('');

    container.querySelectorAll('button[data-admin-action]').forEach(function(btn) {
      btn.addEventListener('click', handleAdminRowAction);
    });
  } catch (e) {
    container.innerHTML = '<div class="config-empty" style="color:#dc2626;">⚠️ ' + escapeHtml(e.message) + '</div>';
  }
}

async function handleAdminRowAction(e) {
  var action = e.target.dataset.adminAction;
  var userId = e.target.dataset.userId;
  var userName = e.target.dataset.userName;
  var username = e.target.dataset.username;

  if (action === 'revoke') {
    if (!confirm('Revocare privilegi admin a "' + userName + '"?')) return;
    try {
      await revokeAdmin(userId);
      await renderAdminsList();
      showToast('🗑️ Admin revocato: ' + userName);
    } catch (err) { showToast('❌ ' + err.message); }
  }
  else if (action === 'reset-pwd') {
    var newPwd = prompt('Reset password per "' + username + '"\n\nNuova password (min 6 caratteri):');
    if (!newPwd) return;
    if (newPwd.length < 6) { showToast('⚠️ Password min 6 caratteri'); return; }
    try {
      await resetAdminPasswordByAdmin(userId, newPwd);
      showToast('✅ Password resettata per ' + username);
    } catch (err) { showToast('❌ ' + err.message); }
  }
}

/* ============================================================
   UI: GRANT ADMIN (crea nuovo admin con user+password)
============================================================ */

async function showGrantAdminModal() {
  try {
    var resp = await supabaseClient
      .from('ds_users').select('id, name, ds_site, last_seen_at')
      .order('last_seen_at', { ascending: false });
    if (resp.error) throw resp.error;

    var admins = await adminsGetAll();
    var adminUserIds = new Set(admins.map(function(a) { return a.user_id; }));
    var availableUsers = (resp.data || []).filter(function(u) { return !adminUserIds.has(u.id); });

    var select = document.getElementById('grantAdminUserSelect');
    select.innerHTML = '<option value="">— Seleziona utente —</option>';

    if (availableUsers.length === 0) {
      select.innerHTML = '<option value="">Nessun utente disponibile</option>';
    } else {
      availableUsers.forEach(function(u) {
        var opt = document.createElement('option');
        opt.value = JSON.stringify({ id: u.id, name: u.name });
        opt.textContent = u.name + ' (' + u.ds_site + ')';
        select.appendChild(opt);
      });
    }

    document.getElementById('grantAdminUsername').value = '';
    document.getElementById('grantAdminPassword').value = '';
    document.getElementById('grantAdminPasswordConfirm').value = '';
    document.getElementById('grantAdminError').style.display = 'none';
    document.getElementById('grantAdminModal').classList.add('show');
  } catch (e) { showToast('❌ ' + e.message); }
}

async function handleGrantAdminConfirm() {
  var select = document.getElementById('grantAdminUserSelect');
  var usernameInput = document.getElementById('grantAdminUsername');
  var passwordInput = document.getElementById('grantAdminPassword');
  var passwordConfirmInput = document.getElementById('grantAdminPasswordConfirm');
  var errorEl = document.getElementById('grantAdminError');

  errorEl.style.display = 'none';

  var val = select.value;
  var username = usernameInput.value.trim();
  var password = passwordInput.value;
  var passwordConfirm = passwordConfirmInput.value;

  if (!val) { errorEl.textContent = '⚠️ Seleziona un utente'; errorEl.style.display = 'block'; return; }
  if (!username || username.length < 3) { errorEl.textContent = '⚠️ Username min 3 caratteri'; errorEl.style.display = 'block'; return; }
  if (!password || password.length < 6) { errorEl.textContent = '⚠️ Password min 6 caratteri'; errorEl.style.display = 'block'; return; }
  if (password !== passwordConfirm) { errorEl.textContent = '⚠️ Le password non coincidono'; errorEl.style.display = 'block'; return; }

  try {
    var user = JSON.parse(val);
    await createAdmin(user.id, user.name, username, password, false);
    document.getElementById('grantAdminModal').classList.remove('show');
    await renderAdminsList();
    showToast('✅ Admin creato: ' + username + ' (' + user.name + ')');
  } catch (e) {
    errorEl.textContent = '❌ ' + e.message;
    errorEl.style.display = 'block';
  }
}

/* ============================================================
   UI: CAMBIO PASSWORD (per admin loggato)
============================================================ */

function showChangePasswordModal() {
  document.getElementById('changePwdOld').value = '';
  document.getElementById('changePwdNew').value = '';
  document.getElementById('changePwdConfirm').value = '';
  document.getElementById('changePwdError').style.display = 'none';
  document.getElementById('changePasswordModal').classList.add('show');
}

async function handleChangePasswordSubmit() {
  var oldPwd = document.getElementById('changePwdOld').value;
  var newPwd = document.getElementById('changePwdNew').value;
  var confirmPwd = document.getElementById('changePwdConfirm').value;
  var errorEl = document.getElementById('changePwdError');

  errorEl.style.display = 'none';

  if (!oldPwd || !newPwd) { errorEl.textContent = '⚠️ Compila tutti i campi'; errorEl.style.display = 'block'; return; }
  if (newPwd.length < 6) { errorEl.textContent = '⚠️ Nuova password min 6 caratteri'; errorEl.style.display = 'block'; return; }
  if (newPwd !== confirmPwd) { errorEl.textContent = '⚠️ Le password non coincidono'; errorEl.style.display = 'block'; return; }

  try {
    await changeMyPassword(oldPwd, newPwd);
    document.getElementById('changePasswordModal').classList.remove('show');
    showToast('✅ Password aggiornata con successo');
  } catch (e) {
    errorEl.textContent = '❌ ' + e.message;
    errorEl.style.display = 'block';
  }
}

/* ============================================================
   🆕 v3.5.1: BOOTSTRAP + AUTO-LINK + INIT UI
============================================================ */

async function initAdminUI() {
  var identity = getCurrentIdentity();
  console.log('[initAdminUI] Check per user_id:', identity ? identity.id : 'N/A');

  var isAdmin = false;
  var hasAdmin = false;

  try {
    isAdmin = await isCurrentUserAdmin();
    hasAdmin = await hasAnyAdmin();
    console.log('[initAdminUI] isAdmin:', isAdmin, '| hasAnyAdmin:', hasAdmin);
  } catch (e) {
    console.error('[initAdminUI] Errore verifica:', e);
  }

  ADMIN_STATE.isAdmin = isAdmin;

  var adminBtn = document.getElementById('openAdminAreaBtn');
  if (!adminBtn) {
    console.warn('[initAdminUI] Bottone #openAdminAreaBtn non trovato nel DOM');
    return;
  }

  if (isAdmin || !hasAdmin) {
    adminBtn.style.display = 'inline-flex';
    if (!hasAdmin) {
      adminBtn.innerHTML = '<span>🔐</span> Setup Primo Amministratore';
      adminBtn.title = 'Nessun admin configurato — crea il primo Super Admin';
      console.log('[initAdminUI] ✅ Mostra bottone SETUP');
    } else {
      adminBtn.innerHTML = '<span>🔐</span> Area Amministratore';
      adminBtn.title = 'Accedi all\'area riservata amministratori';
      console.log('[initAdminUI] ✅ Mostra bottone AREA ADMIN');
    }
  } else {
    adminBtn.style.display = 'none';
    console.log('[initAdminUI] ❌ Bottone nascosto (utente non admin)');
  }
}

/**
 * 🆕 v3.5.1: Bootstrap admin al load app
 * - Auto-link user_id se necessario
 * - Init UI bottone admin
 */
async function bootstrapAdmin() {
  console.log('[bootstrapAdmin] Avvio...');

  // 1. Auto-link admin per nome (se user_id è cambiato)
  var linkResult = await autoLinkAdminByName();
  console.log('[bootstrapAdmin] Auto-link result:', linkResult.reason);

  // 2. Init UI bottone admin
  await initAdminUI();

  console.log('[bootstrapAdmin] Completato');
}