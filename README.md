# 📦 Missing Manager v3.5.0

> Dashboard professionale per la gestione dei pacchi Missing con invio Slack automatizzato, persistenza Supabase, sync real-time, presence multi-utente, isolamento completo per Delivery Station (DS), dashboard cross-sede per supervisori e sistema di autenticazione admin con credenziali individuali.

![Version](https://img.shields.io/badge/version-3.5.0-6366f1)
![Stack](https://img.shields.io/badge/stack-Vanilla%20JS%20%2B%20Supabase-10b981)
![Deploy](https://img.shields.io/badge/deploy-Netlify-00c7b7)
![Security](https://img.shields.io/badge/security-user%2Bpassword-7c3aed)

**Sviluppato da effracas** — Internal tool for Amazon DSP missing management

---

## 🆕 Novità v3.5.0 — Sistema Autenticazione Admin

Release focalizzata su **sicurezza enterprise** e **gestione team**.

| Feature | Descrizione |
|---------|-------------|
| 🔐 **Login user+password** | Ogni admin ha credenziali personali (username + password) |
| 👑 **Super Admin** | Primo admin registrato, non revocabile, gestisce altri admin |
| 🔒 **SHA-256 + salt individuale** | Ogni password ha salt casuale univoco (no rainbow table) |
| 📝 **Tracciabilità completa** | `last_login_at` per ogni admin + `granted_by` per audit |
| 🚫 **Zero password condivise** | Onboarding/offboarding sicuro senza cambi globali |
| 🎫 **Session personali** | sessionStorage con token individuale, scadenza 1 ora |
| 🔑 **Cambio password self-service** | Ogni admin cambia la propria password |
| 🛠️ **Reset password by admin** | Super admin può resettare password di altri admin |
| 🆘 **Emergency reset** | Funzione SQL per reset completo in caso di perdita credenziali |

---

## 🏢 Feature Multi-Sede (v3.3+)

| Feature | Descrizione |
|---------|-------------|
| 🏢 Selezione sede al primo accesso | Modal bloccante con nome + Delivery Station |
| 🔒 Dati isolati per sede | Cronologia, log, webhook — tutto separato |
| 👤 Identità utente | Nome + sede persistenti, modificabili dal menu |
| 👥 Presence per sede | Vedi solo chi è online nella tua stessa DS |
| 📡 Realtime per sede | Notifiche live filtrate |
| 📤 Export con sede | Nome file include codice sede |
| 🔄 Cambio sede | Switch istantaneo con reload dati |

---

## 🌐 Cross-Site Dashboard (v3.4+)

Vista aggregata per **supervisori** e **amministratori**:
- 📊 Totali confronti, missing, invii per sede
- 🚨 Error rate colorato per soglia (🟢<5% 🟡5-10% 🔴>10%)
- 👥 Utenti attivi (7g) per ogni DS
- 🕐 Ultimo invio per sede
- 🎯 Badge sede corrente evidenziato

---

## ✨ Features Complete

| Pagina | Funzionalità |
|--------|--------------|
| 📊 **Generatore CSV** | Confronto GCRS ↔ SCC con storico persistente, ricorrenza, copy TID |
| 📤 **Invio Missing** | Template Slack ibrido (dettagliato/compatto) con retry automatico |
| 📋 **Log Invii** | Tracciamento HTTP status + chart timeline 7 giorni + realtime |
| 🔍 **Dashboard** | Monitoraggio multi-giorno, classificazione LOST, grafici avanzati |
| ⚙️ **Config** | Webhook Slack DSP + Backup/Restore + accesso Area Admin |
| 👑 **Area Admin** | Cross-Site Dashboard + Gestione Sedi + Gestione Amministratori |
| 👥 **Presence** | Utenti online real-time con avatar per sede |
| 🔴 **Realtime** | Log condiviso live tra browser via Supabase Realtime |
| 💾 **Backup** | Export/import config DSP in JSON |
| 🔁 **Auto-retry** | Exponential backoff su errori transitori (429, 5xx) |

---

## 🏗️ Stack Tecnologico

| Componente | Tecnologia |
|------------|------------|
| Frontend | Vanilla JavaScript (no framework, no build) |
| Database | Supabase (PostgreSQL) |
| Realtime | Supabase Realtime (WebSocket) |
| Presence | Supabase Presence (in-memory channel per sede) |
| Auth Admin | SHA-256 client-side + salt individuale |
| CSV parsing | PapaParse 5.4 |
| Excel export | SheetJS xlsx 0.18 |
| Chart | Canvas 2D vanilla (no librerie) |
| Hosting | Netlify / GitHub Pages / static |

---

## 🚀 Quick Start

### 1. Setup Supabase

1. Crea progetto su [supabase.com](https://supabase.com)
2. SQL Editor → incolla `data/schema.sql` → **RUN**
3. Verrà creato:
   - **7 tabelle**: comparisons, slack_webhooks, send_log, ds_users, ds_sites, app_config, app_admins
   - **5 views**: daily_send_stats_by_site, ds_site_summary, active_users_by_site, cross_site_dashboard, admins_list
   - **7 functions**: cleanup, migrate, is_admin, has_any_admin, reset_admin_password
   - Policy RLS + Realtime abilitato
4. Settings → API → copia:
   - **Project URL**
   - **anon public key**

### 2. Configura l'app

Apri `js/config.js`:

```javascript
const SUPABASE_URL = 'https://YOUR_PROJECT.supabase.co';
const SUPABASE_ANON_KEY = 'YOUR_ANON_KEY';

const DS_SITES = [
  { code: 'DER5', label: 'DER5', country: 'IT' },
  // Sedi fallback se DB vuoto
];

const DS_ALLOW_CUSTOM = false; // Solo admin possono aggiungere sedi
```

### 3. Deploy

**Netlify Drag & Drop:**
1. [app.netlify.com/drop](https://app.netlify.com/drop)
2. Trascina cartella `missing-manager/`
3. ✅ Online in 10 secondi

**Git + Netlify:**
```bash
git init
git add .
git commit -m "v3.5.0 deploy"
git push origin main
# Poi su Netlify: Import from Git
```

### 4. Primo Accesso Admin

1. Apri l'app → inserisci nome + sede
2. ⚙️ Config → clicca **"🔐 Setup Primo Amministratore"**
3. Modal: inserisci **username** (es. `mario.rossi`) + **password** (min 6 char)
4. ✅ Diventi **Super Admin** automaticamente
5. **Salva le credenziali in password manager sicuro!**

---

## 📂 Struttura Progetto

```
missing-manager/
├── index.html                    Entry point + tutti i modali
├── README.md                     Questo file
├── CHANGELOG.md                  Storia versioni
├── netlify.toml                  Config Netlify
│
├── css/
│   ├── style.css                 Entry (@import modules)
│   └── modules/
│       ├── _tokens.css           Design tokens
│       ├── _modals.css           Modali + Admin banners
│       └── ...                   (18 moduli totali)
│
├── js/
│   ├── config.js                 Costanti + credenziali
│   ├── utils.js                  Helpers
│   ├── db.js                     Supabase CRUD + sites + cross-site
│   ├── slack.js                  Template + invio retry
│   ├── ui.js                     Modali + chart + cross-site render
│   ├── history.js                Generatore CSV + cronologia
│   ├── realtime.js               Sync live per sede
│   ├── presence.js               Identity + presence per sede
│   ├── dashboard.js              Monitoraggio multi-giorno
│   ├── admin.js                  🆕 Sistema auth admin (user+password)
│   └── app.js                    Bootstrap + handlers globali
│
└── data/
    └── schema.sql                Schema PostgreSQL v3.5.0
```

---

## 🗄️ Database Schema v3.5.0

### Tabelle (7)

| Tabella | Chiave | Filtro sede | Note |
|---------|--------|:-----------:|------|
| `comparisons` | id (bigserial) | ✅ | Storico confronti GCRS↔SCC |
| `slack_webhooks` | (ds_site, dsp) | ✅ PK | Webhook Slack per DSP |
| `send_log` | id (bigserial) | ✅ | Log invii Slack |
| `ds_users` | id (UUID) | ✅ | Registro utenti |
| `ds_sites` | code (text) | — | Sedi dinamiche |
| `app_config` | key (text) | — | Config globale app |
| `app_admins` | user_id (text) | — | 🆕 Admin con user+password |

### Struttura `app_admins` (v3.5.0)

```sql
user_id        TEXT PRIMARY KEY        -- FK verso ds_users.id
user_name      TEXT NOT NULL           -- Nome completo
username       TEXT UNIQUE             -- Login username (lowercase)
password_hash  TEXT                    -- SHA-256 con salt individuale
password_salt  TEXT                    -- Salt 16 bytes hex casuale
granted_by     TEXT                    -- Chi ha creato l'admin
granted_at     TIMESTAMPTZ             -- Data creazione
last_login_at  TIMESTAMPTZ             -- Ultimo login riuscito
is_super       BOOLEAN                 -- Super admin (non revocabile)
```

### Views (5)

| View | Descrizione |
|------|-------------|
| `daily_send_stats_by_site` | Aggregato giornaliero invii |
| `ds_site_summary` | Riepilogo attività per sede |
| `active_users_by_site` | Utenti attivi ultimi 7g |
| `cross_site_dashboard` | Vista aggregata cross-sede |
| `admins_list` | Lista admin (senza password) |

### Functions

| Function | Uso |
|----------|-----|
| `is_admin(user_id)` | Verifica ruolo admin |
| `has_any_admin()` | Verifica esistenza primo admin |
| `cleanup_send_log_by_site(site, n)` | Cleanup log per sede |
| `cleanup_send_log_all(n)` | Cleanup log tutte sedi |
| `migrate_legacy_to_site(site)` | Migra dati pre-v3.3 |
| `reset_admin_password()` | 🆘 Reset completo sistema admin |

---

## 🔐 Sistema Autenticazione Admin (v3.5.0)

### Concetti

- **Super Admin**: Primo admin registrato. Non revocabile. Può gestire altri admin.
- **Admin**: Utente con privilegi elevati. Può accedere ad Area Admin ma non gestire altri admin.
- **Session**: Token in `sessionStorage`, scade in 1 ora, valido solo per tab corrente.

### Flusso Primo Setup

```
1. Utente normale registrato → Config → "🔐 Setup Primo Amministratore"
2. Modal chiede: username + password (min 6 chars)
3. Client crea account admin con user_id = identity.id corrente
4. is_super = TRUE (primo admin)
5. Session creata + Area Admin aperta
```

### Flusso Login Successivo

```
1. Admin → Config → "🔐 Area Amministratore"
2. Modal chiede username + password
3. Client cerca username in app_admins
4. Se trovato: verifica hash SHA-256(input + salt_DB)
5. Match → crea session + apri Area Admin
6. Aggiorna last_login_at
```

### Aggiungere Nuovo Admin

```
1. Super Admin → Area Admin → "👑 Gestione Amministratori"
2. Click "➕ Aggiungi Admin"
3. Modal:
   - Seleziona utente registrato
   - Assegna username (unique, min 3 chars, formato: a-z 0-9 . _ -)
   - Assegna password iniziale (min 6 chars)
4. Comunica credenziali all'utente via canale sicuro
5. Utente accede con credenziali → Area Admin visibile
```

### Password Guidelines

- **Storage**: SHA-256 con salt casuale univoco per ogni admin
- **Formato hash**: 64 caratteri hex
- **Salt**: 16 bytes generati con `crypto.getRandomValues()`
- **Min length**: 6 caratteri (validato client)
- **Cambio password**: self-service (proprio account) o by admin (altri account)

### Emergency Reset

Se perdi le credenziali del Super Admin:

```sql
-- Su Supabase SQL Editor
SELECT reset_admin_password();
```

Output: `Sistema admin resettato. Al prossimo accesso: crea nuovo Super Admin`

Poi ricarica app → primo setup → nuovo Super Admin.

---

## 🎯 Workflow Operativo

### 👤 Utenti Normali

Accesso a Config Menu con:
- 💾 Backup & Restore config DSP
- ➕ Aggiungi/modifica DSP
- 📋 Lista DSP configurati
- 🔐 Bottone Area Admin (**nascosto** se non admin)

### 👑 Amministratori

Accesso completo a **Area Admin** con:
- 🌐 **Dashboard Cross-Sede** — Panoramica tutte le DS
- 🏢 **Gestione Sedi** — CRUD Delivery Stations
- 👑 **Gestione Amministratori** — Aggiungi/revoca/reset password
- 🔑 **Cambia Password** (propria)
- 🚪 **Logout**

### Modello Permessi

| Azione | Utente | Admin | Super Admin |
|--------|:------:|:-----:|:-----------:|
| Confronto CSV | ✅ | ✅ | ✅ |
| Invio Slack | ✅ | ✅ | ✅ |
| Config webhook DSP | ✅ | ✅ | ✅ |
| Cambio sede | ✅ | ✅ | ✅ |
| Dashboard Cross-Sede | ❌ | ✅ | ✅ |
| Gestione Sedi | ❌ | ✅ | ✅ |
| Aggiungi altri admin | ❌ | ✅ | ✅ |
| Revoca admin | ❌ | ✅ (non self) | ✅ (non self) |
| Reset password altri admin | ❌ | ✅ | ✅ |
| **Non revocabile** | — | ❌ | ✅ |

---

## 📄 Formato CSV

### File GCRS (`report.csv`)

| Colonna | Obbligatoria |
|---------|:------------:|
| Query_Item | ✅ |
| Address_Line_1 | ✅ |
| City | ✅ |

### File SCC (`SearchResults.csv`)

| Colonna | Obbligatoria |
|---------|:------------:|
| Tracking ID | ✅ |
| DSP Name | ✅ |
| Last Scan By | ✅ |
| Route Code | ✅ |
| State | ✅ |
| Reason | ✅ |
| Last Updated Time | Per filtro |

### File Invio — Missing

| Colonna | Obbligatoria |
|---------|:------------:|
| DSP Name | ✅ |
| Route Code | ✅ |
| Tracking ID | ✅ |
| Address | ✅ |
| City | ✅ |

### File Invio — SearchResults

| Colonna | Obbligatoria |
|---------|:------------:|
| Tracking ID | ✅ |
| Last Updated Time | ✅ |
| State | ✅ |

---

## 🔧 Configurazione Webhook Slack

### Incoming Webhook (🔵)

**URL:** `https://hooks.slack.com/services/T.../B.../xxx`

```json
{ "text": "Messaggio formattato mrkdwn", "mrkdwn": true }
```

### Workflow Builder (🟣)

**URL:** `https://hooks.slack.com/triggers/T.../xxx`

```json
{ "messaggio": "Testo", "dsp": "Nome DSP", "numero_pacchi": 15 }
```

### Retry Policy

| Parametro | Valore |
|-----------|--------|
| Max tentativi | 3 |
| Delay base | 1000ms |
| Backoff | Esponenziale (1s → 2s → 4s) |
| Retriable | 408, 429, 500, 502, 503, 504 |

---

## 🔒 Sicurezza

| Aspetto | Implementazione |
|---------|-----------------|
| **Password admin** | SHA-256 + salt individuale (mai plaintext) |
| **Session admin** | sessionStorage, scadenza 1 ora |
| **Isolamento dati** | Filtro `ds_site` su tutte le query |
| **RLS Supabase** | Anon full access (single-tenant trusted) |
| **Sanitizzazione** | `escapeHtml()` su tutti gli output |
| **CORS** | Gestito da Supabase |
| **Webhook URL** | Mai esposto nel DOM |
| **Delete protezione** | Sede con dati non eliminabile |
| **Super admin lock** | Non revocabile a livello codice |

### Limiti Sicurezza (uso interno)

⚠️ Questa app è progettata per **uso interno team trusted**. Limiti:

1. **RLS anon** — Chi ha URL Supabase può bypassare auth via API diretta
2. **Client-side auth** — Codice JS ispezionabile
3. **No rate limiting** — Nessun blocco brute force lato client

Per **produzione multi-tenant enterprise**:
- Migra a **Supabase Auth** (email/SSO)
- RLS policy con `auth.uid()`
- Rate limiting via Edge Functions

---

## 🧪 Test Multi-Utente

### Test Utente Normale + Admin

1. Browser A (Chrome): Registra "Mario" in DER5 → normale
2. Browser B (Firefox incognito): Registra "Luigi" in DER5 → normale
3. Mario apre Config → **NON vede** bottone admin
4. Su Supabase, promuovi Mario ad admin (o usa "🔐 Setup Primo Admin")
5. Mario ricarica → **vede** bottone "🔐 Area Amministratore"
6. Mario accede → crea account admin per Luigi (username: `luigi.verdi`, pwd: `LuigiPwd123`)
7. Luigi ricarica → Config → login con `luigi.verdi` → Area Admin accessibile

### Test Isolamento Sede

1. Browser A: DER5 (con dati)
2. Browser B: DSI1 (vuota)
3. Browser A vede cronologia + log + webhook DER5
4. Browser B vede **solo** dati DSI1 (nessun leak)
5. Cross-Site Dashboard (admin) mostra entrambe

---

## ⚠️ Troubleshooting

| Problema | Soluzione |
|----------|-----------|
| Modal primo accesso non appare | Verifica ordine script: `presence.js` prima di `app.js` |
| ❌ Password admin errata | Login corretto? Se persa → `SELECT reset_admin_password();` |
| Bottone admin non visibile | Sei utente normale, non admin. Chiedi a Super Admin |
| Cross-Sede vuoto | Verifica view `cross_site_dashboard` in Supabase |
| Webhook Slack 403 | Ricrea webhook su api.slack.com |
| Realtime "Connessione..." | `ALTER PUBLICATION supabase_realtime ADD TABLE send_log;` |
| Dati non salvano | Verifica policy RLS attive |
| Errore CORS WebSocket | `SUPABASE_URL` senza trailing slash |
| Username duplicato | Ogni username è unique — scegline un altro |
| Password admin non funziona post-migrazione | Password condivise v3.4.x rimosse — usa Setup Primo Admin |

### Emergency Commands

```sql
-- Reset completo sistema admin (perdita password)
SELECT reset_admin_password();

-- Vedi lista admin
SELECT * FROM admins_list;

-- Rimuovi admin specifico
DELETE FROM app_admins WHERE username = 'nome.utente';

-- Verifica se esiste almeno un admin
SELECT has_any_admin();

-- Cross-sede dashboard
SELECT * FROM cross_site_dashboard;

-- Cleanup log vecchi
SELECT * FROM cleanup_send_log_all(500);

-- Migrazione dati legacy
SELECT * FROM migrate_legacy_to_site('DER5');
```

---

## 📊 Versioning

| Versione | Cambiamenti principali |
|----------|------------------------|
| v1.0 | Single file HTML + IndexedDB |
| v2.0 | Hybrid Slack template + retry + log + chart |
| v3.0 | Refactoring modulare + Supabase persistence |
| v3.1 | Realtime sync log invii |
| v3.2 | 👥 Presence + Netlify ready + Dashboard |
| v3.3 | 🏢 Multi-sede + CSS modulare + Identity system |
| v3.4 | 🌐 Cross-Site Dashboard + 🏢 Gestione Sedi dinamica |
| v3.4.1 | 🔐 Sistema admin base (password condivisa) |
| v3.4.2 | 🔒 Banner "Admin Only" + separazione permessi |
| **v3.5.0** | **🔐 Admin user+password individuali + Super Admin** |

---

## 🚀 Roadmap Futura

### 🔴 Priorità Alta (v3.5.x)

| Feature | Descrizione |
|---------|-------------|
| Rate limiting login | Lock account dopo 5 tentativi errati |
| Audit log admin | Tabella `admin_audit_log` con timestamp + IP + azione |
| Session refresh | Estendi session su attività + warning scadenza |
| 2FA opzionale | TOTP per Super Admin (Google Authenticator) |

### 🟠 Priorità Media (v4.0)

| Feature | Descrizione |
|---------|-------------|
| Confronto differenziale | Nuovi/risolti/persistenti vs ieri |
| Report settimanale automatico | Email digest via Edge Functions |
| Sistema alert soglie | Notifiche per DSP con >X missing |
| Dark mode | Toggle chiaro/scuro |
| PWA offline | Service Worker + cache statica |
| Filtri temporali Cross-Sede | 7g/30g/custom range |

### 🟢 Priorità Bassa (v5.0+)

| Feature | Descrizione |
|---------|-------------|
| Supabase Auth SSO | Login Amazon/Google/Microsoft |
| API Amazon diretta | Pull automatico GCRS/SCC |
| Multi-lingua | EN, DE, FR, ES |
| Mobile app native | iOS/Android via Capacitor |
| ML anomaly detection | Alert spike anomali |
| JIRA integration | Auto-ticket LOST 5+g |

---

## 💰 Costi Infrastruttura

| Servizio | Piano | Costo |
|----------|-------|-------|
| Supabase | Free Tier | $0 (500MB DB, 2GB bandwidth) |
| Netlify | Free Tier | $0 (100GB bandwidth) |
| CloudFront CDN | Public | $0 (PapaParse, SheetJS, Supabase SDK) |
| **Totale mensile** | | **$0** |

Soglie upgrade:
- Supabase Pro ($25/mese): >500MB dati o >50K req/giorno
- Netlify Pro ($19/mese): >100GB bandwidth/mese

---

## 🙏 Credits

| Libreria | Uso |
|----------|-----|
| [Supabase](https://supabase.com) | Backend infrastructure |
| [PapaParse](https://www.papaparse.com/) | CSV parsing |
| [SheetJS](https://sheetjs.com/) | Excel export |
| [Netlify](https://www.netlify.com/) | Hosting statico |
| Web Crypto API | SHA-256 password hashing (nativo browser) |

---

## 📝 License

Internal use only — © effracas — Not for redistribution.

---

## 📞 Support

- Contatta **effracas** (autore)
- Consulta [CHANGELOG.md](./CHANGELOG.md) per storia modifiche
- Verifica sezione [Troubleshooting](#-troubleshooting) per problemi comuni

---

**Made with ❤️ by effracas — Missing Manager v3.5.0**