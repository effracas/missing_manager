# 📋 Changelog — Missing Manager

Tutte le modifiche significative a questo progetto sono documentate in questo file.

Il formato segue [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) e questo progetto aderisce al [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [3.5.0] — 2026-06-30

### 🔐 Sistema Autenticazione Admin con user+password individuali

Release major focalizzata su **sicurezza enterprise** e **gestione team**.

### ✨ Added

- **🔐 Sistema login admin con username + password personali**
  - Ogni admin ha credenziali individuali (no più password condivisa)
  - Username unique (case-insensitive, min 3 chars, formato `a-z 0-9 . _ -`)
  - Password min 6 caratteri
  - Login modal con doppio campo (username + password)
- **👑 Ruolo Super Admin**
  - Primo admin registrato diventa automaticamente Super Admin
  - Non revocabile (blocco a livello codice)
  - Può gestire altri admin (aggiungere/revocare/reset password)
  - Badge visivo "👑 Super Admin" distintivo
- **🔒 Hashing password enterprise-grade**
  - SHA-256 nativo browser (`crypto.subtle.digest`)
  - Salt individuale casuale 16 bytes per ogni admin (hex encoded)
  - Salt generato con `crypto.getRandomValues()` (CSPRNG)
  - Impedisce rainbow table attacks
- **📝 Tracciabilità admin**
  - Colonna `last_login_at` (timestamp ultimo login riuscito)
  - Colonna `granted_by` (chi ha creato l'admin)
  - View `admins_list` con status login (now/today/this_week/inactive)
- **🎫 Session management personalizzato**
  - Token in `sessionStorage` (scade chiusura tab)
  - Scadenza automatica: 1 ora
  - Token contiene: user_id, username, isSuper, timestamps
  - Verifica ad ogni apertura contro DB
- **🔑 Cambio password self-service**
  - Ogni admin cambia la propria password da Area Admin
  - Modal dedicato "🔑 Cambia la Tua Password"
  - Genera nuovo salt casuale ad ogni cambio
- **🛠️ Reset password by admin**
  - Super admin può resettare password di altri admin
  - Bottone "🔑 Reset Pwd" su ogni riga admin
  - Prompt semplice per nuova password (comunicata via canale sicuro)
- **🆘 Emergency reset**
  - Funzione SQL `reset_admin_password()` per reset completo
  - Al prossimo accesso: nuovo Super Admin da configurare
  - Uso: perdita credenziali, riorganizzazione team
- **➕ Grant Admin Modal ridisegnato**
  - Seleziona utente registrato
  - Assegna username custom
  - Imposta password iniziale + conferma
  - Validazione inline formato username
  - Warning "comunica credenziali via canale privato"
- **📊 View `admins_list`**
  - Lista admin sanitizzata (senza dati password)
  - Include `login_status` calcolato
  - Ordinato per data creazione

### 🔄 Changed

- **Tabella `app_admins`** — Ristrutturata con nuove colonne:
  - `username TEXT UNIQUE` (nullable per compatibilità legacy)
  - `password_hash TEXT` (SHA-256 hex)
  - `password_salt TEXT` (16 bytes hex)
  - `last_login_at TIMESTAMPTZ`
- **Modal Login Admin** — Aggiunto campo username, hint dinamico per primo setup vs login
- **Modal Grant Admin** — Da select utente semplice a form completo (user + username + password)
- **Modal Change Password** — Titolo "Cambia la Tua Password" (personale, non globale)
- **Area Admin header** — Mostra `Nome (username)` + badge Super se applicabile
- **Version tag** — `v3.4.2` → `v3.5.0`

### 🗑️ Removed

- **Password condivisa `admin123`** — Sistema legacy rimosso
- **Config `admin_password_hash/salt/changed`** — Sostituiti da credenziali individuali
- Costanti `DEFAULT_PASSWORD` e `DEFAULT_SALT` — Non più utilizzate
- Funzione `verifyAdminPassword` — Sostituita da `loginAdmin(username, password)`

### 🐛 Fixed

- Fix errore "Password errata" al primo accesso (hash placeholder nel schema.sql v3.4.2)
- Fix session non invalidata su cambio user_id
- Fix `has_any_admin()` non riconosce admin legacy senza username

### 🔒 Security

- **Nessuna password in plaintext** — Solo hash con salt su DB
- **Salt individuale** — Impedisce cross-account rainbow tables
- **Session personale** — Ogni admin ha token separato
- **Username unique** — Constraint DB previene duplicati
- **Super admin lock** — Delete/revoke bloccato a livello applicativo
- **Sanitizzazione username** — Regex `/^[a-z0-9._-]+$/` previene injection
- **Password min length** — 6 caratteri validati client + backend

### 📚 Documentation

- **README.md** aggiornato con sezione Sistema Autenticazione
- **CHANGELOG.md** (questo file) aggiornato con v3.5.0
- Modello permessi documentato (Utente/Admin/Super Admin)

### 🗄️ Database Migrations

```sql
-- Aggiungi nuove colonne (idempotente)
ALTER TABLE app_admins
  ADD COLUMN IF NOT EXISTS username TEXT,
  ADD COLUMN IF NOT EXISTS password_hash TEXT,
  ADD COLUMN IF NOT EXISTS password_salt TEXT,
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;

-- Unique index su username
CREATE UNIQUE INDEX IF NOT EXISTS idx_app_admins_username
  ON app_admins(username) WHERE username IS NOT NULL;

-- Rimuovi admin legacy senza username
DELETE FROM app_admins WHERE username IS NULL;

-- Rimuovi config password condivise legacy
DELETE FROM app_config WHERE key LIKE 'admin_password_%';

-- Nuova funzione emergency
CREATE OR REPLACE FUNCTION reset_admin_password() ...
```

### ⚠️ Breaking Changes

- **Password condivisa non funziona più** — Tutti gli admin devono essere ricreati
- **Al primo deploy post-migration**: nessun admin esiste → primo utente diventa Super Admin
- **`ADMIN_SESSION_KEY`** cambiato da `mm_admin_session_v1` a `mm_admin_session_v2`

### 📦 Files Modified

| File | Modifica |
|------|----------|
| `data/schema.sql` | +30 righe (colonne, index, functions, view) |
| `js/admin.js` | Riscritto (+200 righe login, grant, reset, change) |
| `js/app.js` | +40 righe (handler grant + change password) |
| `index.html` | Modificati 3 modali (login, grant, change) |
| `css/modules/_modals.css` | +15 righe (username display, header info) |
| `README.md` | Sezione Auth aggiunta |
| `CHANGELOG.md` | Voce v3.5.0 |

### 🎯 Migration Path da v3.4.x

1. Backup DB Supabase (Settings → Database → Backups)
2. Esegui `schema.sql` completo (idempotente, include migration)
3. Deploy nuovi file JS (`admin.js`, `app.js`) + `index.html`
4. Verifica CSS `_modals.css` aggiornato
5. Ricarica app → clicca "🔐 Setup Primo Amministratore"
6. Crea Super Admin con username + password sicura
7. **SALVA CREDENZIALI IN PASSWORD MANAGER**
8. Se necessario, ricrea altri admin dal menu Gestione Amministratori

---

## [3.4.2] — 2026-06-29

### 🔒 Filtro Visivo "Admin Only" + Riorganizzazione Menu

### ✨ Added

- **🔒 Banner globale "Admin Only"** in cima all'Area Admin
  - Effetto shine animato
  - Icona lucchetto pulsante
  - Badge "ADMIN ONLY" con background viola scuro
- **🏷️ Badge sezioni admin** "🔒 Admin Only"
  - Posizionato in angolo top-left di ogni card riservata
  - Animazione fade discreta
  - Applicabile a qualsiasi sezione tramite class `.admin-section`
- **Sfondo distintivo** per card admin (gradient viola tenue → bianco)
- **Bordo viola** su hover card admin
- **Dark mode ready** — Media query `prefers-color-scheme` inclusa
- **Accessibility** — Rispetta `prefers-reduced-motion`

### 🔄 Changed

- **Gestione Sedi spostata** da Config Menu ad Area Amministratore
- **Config Menu semplificato** — Solo DSP + Backup per utenti normali
- **Rimossi banner info ridondanti** — Sostituiti da banner globale unico
- **Version tag** — `v3.4.1` → `v3.4.2`

### 🎨 UI Improvements

- Chiara separazione visiva tra sezioni user e admin
- Meno cognitive load per l'utente (riconoscimento istantaneo area admin)
- Coerenza palette viola in tutto il sistema admin

### 📦 Files Modified

| File | Modifica |
|------|----------|
| `index.html` | Riorganizzazione modali |
| `css/modules/_modals.css` | +130 righe (banner + badge + animazioni) |
| `js/admin.js` | `openAdminArea()` chiama `renderSitesList()` |
| `js/app.js` | Rimosso `renderSitesList()` da config listener |

---

## [3.4.1] — 2026-06-28

### 🔐 Sistema Admin Base + Dashboard Cross-Sede Protetta

Prima implementazione autenticazione admin (password condivisa).

### ✨ Added

- **🔐 Sistema autenticazione admin**
  - Password condivisa hash SHA-256
  - Session token in sessionStorage
  - Modal login con password
- **🎫 Session admin**
  - Chiave `mm_admin_session_v1`
  - Scadenza 1 ora
- **📋 Tabelle `app_config` + `app_admins`**
  - `app_config`: storage generico key-value
  - `app_admins`: registro utenti admin (user_id, granted_by, is_super)
- **🌐 Area Admin protetta** — Dashboard Cross-Sede accessibile solo con password
- **➕ Grant Admin modal** — Promuovi utenti a admin
- **🔑 Cambio password globale** — Tutti gli admin usano stessa password
- **🆘 Emergency reset** — `reset_admin_password()` function

### ⚠️ Note

Questa versione utilizzava **password condivisa** per tutti gli admin. Sostituita in v3.5.0 con credenziali individuali per motivi di sicurezza.

---

## [3.4.0] — 2026-06-28

### 🌐 Cross-Site Dashboard + Gestione Sedi Dinamica

### ✨ Added

- **🌐 Dashboard Cross-Sede** — Vista aggregata di tutte le DS
  - Card totali: sedi, confronti, missing, invii, errori, utenti
  - Tabella dettagliata con metriche per sede
  - Error rate colorato (🟢<5% 🟡5-10% 🔴>10%)
  - Badge sede corrente evidenziato
- **🏢 Gestione Sedi da UI** — CRUD Delivery Stations
  - Aggiungi/modifica/disattiva/elimina sedi
  - Soft-delete via toggle "Attiva"
  - Delete bloccato se sede contiene dati
  - Supporto multi-country (IT, DE, FR, ES, UK)
- **Tabella `ds_sites`** — Registro dinamico sedi
- **View `cross_site_dashboard`** — Aggregato JOIN su 4 tabelle
- **Fallback intelligente** — Se DB vuoto, usa `DS_SITES` da `config.js`
- **CRUD sedi in `db.js`** — `sitesGetAll`, `siteAdd`, `siteUpdate`, `siteDelete`, `crossSiteDashboard`

### 🔄 Changed

- **`config.js`** — `DS_SITES` diventa solo fallback (DB è source of truth)
- **`presence.js`** — `showFirstAccessModal()` e `changeSite()` async con fetch DB
- **Config modal** — Aggiunta sezione Gestione Sedi (rimossa in v3.4.2)

### 🗄️ Database Migrations

```sql
CREATE TABLE ds_sites (...);
CREATE VIEW cross_site_dashboard AS ...;
INSERT INTO ds_sites (code, label, country, sort_order) VALUES
  ('TEST', 'TEST', 'IT', 0), ('DER1', 'DER1', 'IT', 1), ...;
```

---

## [3.3.0] — 2026-05-15

### 🏢 Multi-Sede + CSS Modulare + Identity System

Release major con **isolamento completo per Delivery Station**.

### ✨ Added

- **🏢 Sistema Multi-Sede (DS)**
  - Selezione sede al primo accesso via modal bloccante
  - Isolamento dati per sede su tutte le tabelle
  - Filtro `ds_site` automatico su tutte le query
  - Cambio sede da header con reload dati
- **👤 Identity System**
  - Nome utente + sede persistenti in `localStorage`
  - Chiave storage `mm_user_identity_v2`
  - Modifica nome inline dall'header
  - Tracking autore su invii e confronti
- **👥 Presence per sede** — Canale Supabase separato per DS
- **📡 Realtime per sede** — Filtro `ds_site=eq.{site}`
- **📤 Export con sede** — Nome file include codice sede
- **Tabella `ds_users`** — Registro utenti con sede
- **Views admin** — `daily_send_stats_by_site`, `ds_site_summary`, `active_users_by_site`

### 🔄 Changed

- **CSS refactoring** — Da monolitico a modulare (18 moduli)
- **Chiave PK `slack_webhooks`** — Composita `(ds_site, dsp)`
- **Tutte le tabelle** — Colonna `ds_site TEXT NOT NULL`

### 🗑️ Deprecated

- `localStorage key mm_user_identity_v1` → sostituita da `_v2`

### ⚠️ Breaking Changes

- Utenti devono re-inserire nome + selezionare sede al primo accesso
- Config webhook DSP separata per sede (ogni DS ha suoi webhook)

---

## [3.2.0] — 2026-04-10

### 👥 Presence + Netlify Ready + Dashboard Monitoring

### ✨ Added

- **👥 Supabase Presence** — Avatar utenti online nell'header
- **🔍 Pagina Dashboard** — Analisi multi-giorno TID con classificazione LOST
- **🚀 Netlify deployment** — Config `netlify.toml` + CI/CD Git

### 🔄 Changed

- Header UI ridisegnato
- Chart timeline ottimizzato

---

## [3.1.0] — 2026-03-05

### 📡 Realtime Sync Log Invii

### ✨ Added

- **📡 Supabase Realtime** — Log invii sincronizzato live
- **Chart timeline 7 giorni** — Canvas 2D bar + line chart
- **Log persistente** in tabella `send_log` (max 500 per sede)

### 🔄 Changed

- Da IndexedDB a Supabase per log invii

---

## [3.0.0] — 2026-02-01

### 🏗️ Refactoring Modulare + Supabase Persistence

Release major con architettura completamente riprogettata.

### ✨ Added

- **Refactoring modulare JS** — Da 1 file a 9 moduli
- **Supabase come backend** — Migrazione da IndexedDB
- **Config JSON export/import** — Backup webhook DSP

### ⚠️ Breaking Changes

- **Dati IndexedDB persi** — Nessuna migrazione automatica

---

## [2.0.0] — 2025-12-15

### 🎨 Hybrid Slack Template + Retry + Log + Chart

### ✨ Added

- **Template Slack ibrido** (dettagliato ≤20 / compatto >20)
- **Retry automatico** con exponential backoff
- **Log invii con HTTP status**
- **Chart timeline** basic
- **Supporto Workflow Builder** con auto-detect

---

## [1.0.0] — 2025-10-20

### 🚀 Initial Release

MVP per operatori Amazon DSP.

### ✨ Added

- Single file HTML con tutto inline
- Confronto CSV GCRS ↔ SCC
- Storico locale in IndexedDB
- Export Excel/CSV
- Config webhook DSP in localStorage
- Invio Slack manuale
- Filtro esclusioni (today, Delivered, Received)
- Ricorrenza pacchi

---

## 🗓️ Roadmap Futura

### 🔴 In sviluppo (v3.5.x)

- [ ] Rate limiting login (lock dopo 5 tentativi errati)
- [ ] Audit log admin (nuova tabella `admin_audit_log`)
- [ ] Session refresh con warning scadenza
- [ ] 2FA opzionale per Super Admin (TOTP)

### 🟠 Pianificato (v4.0)

- [ ] Confronto differenziale (nuovi/risolti/persistenti vs ieri)
- [ ] Report settimanale automatico (Edge Functions + email)
- [ ] Sistema alert soglie per DSP
- [ ] Dark mode con toggle
- [ ] PWA offline mode
- [ ] Filtri temporali Cross-Sede (7g/30g/custom)
- [ ] Notifiche push browser
- [ ] Auto-save draft messaggi Slack

### 🟡 Long-term (v5.0+)

- [ ] Supabase Auth SSO (Amazon/Google/Microsoft)
- [ ] Integrazione API Amazon diretta
- [ ] Multi-lingua (EN, DE, FR, ES)
- [ ] Mobile app native (iOS/Android via Capacitor)
- [ ] Machine Learning anomaly detection
- [ ] Integrazione JIRA (auto-ticket LOST 5+g)
- [ ] Report PDF automatici
- [ ] Mappa geolocalizzazione missing

---

## 📝 Convenzioni Versioning

Questo progetto segue [Semantic Versioning](https://semver.org/):

- **MAJOR** (X.0.0) — Breaking changes, refactoring architetturale, migrazione DB non retrocompatibile
- **MINOR** (0.X.0) — Nuove feature, retrocompatibile
- **PATCH** (0.0.X) — Bug fix, miglioramenti minori, hotfix

### Tipi di modifica

| Emoji | Tipo | Descrizione |
|-------|------|-------------|
| ✨ | **Added** | Nuove funzionalità |
| 🔄 | **Changed** | Modifiche a funzionalità esistenti |
| 🗑️ | **Deprecated** | Feature in dismissione |
| ❌ | **Removed** | Feature rimosse |
| 🐛 | **Fixed** | Bug fix |
| 🔒 | **Security** | Fix vulnerabilità o miglioramenti sicurezza |
| 📚 | **Documentation** | Modifiche documentazione |
| 🗄️ | **Database Migrations** | Script SQL per aggiornare schema |
| ⚠️ | **Breaking Changes** | Modifiche non retrocompatibili |
| 📦 | **Files Modified** | Elenco file toccati |
| 🎯 | **Migration Path** | Guida upgrade da versione precedente |

---

## 📊 Statistiche

| Metrica | Valore |
|---------|--------|
| **Versioni rilasciate** | 10 (v1.0 → v3.5.0) |
| **Major releases** | 3 (v1, v2, v3) |
| **Minor releases** | 6 (v3.1-3.5) |
| **Patch releases** | 2 (v3.4.1, v3.4.2) |
| **Breaking changes** | 3 (v3.0 storage, v3.3 PK webhook, v3.5.0 admin) |
| **Tempo dal MVP** | ~8 mesi (ott 2025 → giu 2026) |
| **Feature aggiunte** | 60+ |

---

## 🔗 Link Utili

- [README.md](./README.md) — Documentazione completa
- [Schema SQL](./data/schema.sql) — Schema database v3.5.0
- [Config](./js/config.js) — Costanti applicazione
- [Admin System](./js/admin.js) — Sistema autenticazione

---

## 🛡️ Support & Emergenze

### Emergency Commands v3.5.0

```sql
-- 🆘 Reset completo admin (perdita credenziali)
SELECT reset_admin_password();

-- 🔍 Vedi lista admin senza password
SELECT * FROM admins_list;

-- 🗑️ Rimuovi admin specifico
DELETE FROM app_admins WHERE username = 'nome.utente';

-- 📊 Test cross-site dashboard
SELECT * FROM cross_site_dashboard;

-- 🧹 Cleanup log vecchi
SELECT * FROM cleanup_send_log_all(500);

-- ✅ Verifica primo setup necessario
SELECT has_any_admin();
```

### Contact

- **Autore:** effracas
- **Repository:** Internal (Amazon DSP tool)
- **Issue tracker:** Internal ticketing system

---

**Maintained by effracas — Missing Manager for Amazon DSP operations**

**Latest version: v3.5.0** ([Download SQL](./data/schema.sql))