# 📦 Missing Manager v3.2

> Dashboard professionale per la gestione dei pacchi Missing con invio Slack automatizzato, persistenza Supabase, sync real-time e presence multi-utente.

![Version](https://img.shields.io/badge/version-3.2-blue)
![Stack](https://img.shields.io/badge/stack-Vanilla%20JS%20%2B%20Supabase-green)
![Deploy](https://img.shields.io/badge/deploy-Netlify-00C7B7)

---

## ✨ Features

- 📊 **Generatore CSV** — confronto GCRS ↔ SCC con storico persistente
- 📤 **Invio Missing** — template Slack ibrido (dettagliato/compatto) con retry automatico
- 📋 **Log invii** — tracciamento HTTP status + chart timeline 7 giorni
- ⚙️ **Config DSP** — webhook Slack (Incoming + Workflow Builder) con auto-detect
- 🔴 **Realtime sync** — log condiviso live tra browser via Supabase Realtime
- 👥 **Presence** — vedi chi sta usando l'app in tempo reale con avatar
- 💾 **Backup/Restore** — export/import config DSP in JSON
- 🔁 **Auto-retry** — exponential backoff su errori transitori (429, 5xx)
- 🌐 **Multi-tenant ready** — preparato per Supabase Auth

---

## 🏗️ Stack Tecnologico

| Componente | Tecnologia |
|---|---|
| Frontend | Vanilla JavaScript (no framework) |
| Database | Supabase (PostgreSQL) |
| Realtime | Supabase Realtime (WebSocket) |
| Presence | Supabase Presence (in-memory channel) |
| CSV parsing | [PapaParse](https://www.papaparse.com/) |
| Excel export | [SheetJS xlsx](https://sheetjs.com/) |
| Chart | Canvas 2D vanilla |
| Hosting | Netlify (static) |

---

## 🚀 Quick Start

### 1. Setup Supabase

1. Crea un progetto gratuito su [supabase.com](https://supabase.com)
2. Vai su **SQL Editor** e incolla il contenuto di `data/schema.sql`
3. Esegui lo script — verranno create 3 tabelle + policy RLS + Realtime
4. Vai su **Settings → API** e copia:
   - `Project URL` → es. `https://abcdef.supabase.co`
   - `anon public key` → es. `eyJhbGciOi...`

### 2. Configura l'app

Apri `js/config.js` e sostituisci:

```javascript
const SUPABASE_URL = 'https://YOUR_PROJECT.supabase.co';
const SUPABASE_ANON_KEY = 'YOUR_ANON_KEY';
```

### 3. Sviluppo locale

```bash
# Python
python3 -m http.server 8000

# Node
npx serve .

# VS Code: estensione "Live Server"
```

Apri **http://localhost:8000**

### 4. Deploy su Netlify

#### **Metodo Drag & Drop (più veloce)**
1. Vai su [app.netlify.com/drop](https://app.netlify.com/drop)
2. Trascina la cartella `missing-manager/`
3. ✅ Online in 10 secondi

#### **Metodo Git (consigliato per CI/CD)**
```bash
git init
git add .
git commit -m "Initial commit"
git branch -M main
git remote add origin https://github.com/USER/missing-manager.git
git push -u origin main
```

Poi su Netlify: **Add new site → Import from Git** → seleziona il repo → Deploy.

---

## 📂 Struttura del Progetto

```
missing-manager/
│
├── index.html              Entry point HTML
├── netlify.toml            Config Netlify (cache, headers, redirects)
├── README.md               Questo file
├── .gitignore              File da escludere da Git
│
├── css/
│   └── style.css           Tutti gli stili (~1200 righe)
│
├── js/
│   ├── config.js           Costanti + credenziali Supabase
│   ├── utils.js            Helpers (escape, toast, date, slack mrkdwn)
│   ├── db.js               Client Supabase + CRUD (3 tabelle)
│   ├── slack.js            Template messaggi + invio retry
│   ├── ui.js               Modali + chart canvas
│   ├── history.js          Pagina Generatore CSV + cronologia
│   ├── realtime.js         Sync live log via Supabase Realtime
│   ├── presence.js         Utenti online via Supabase Presence
│   └── app.js              Bootstrap + pagine Invio/Log
│
├── assets/
│   ├── icons/
│   │   └── favicon.svg     Favicon SVG
│   ├── images/             (vuoto - per futuri asset)
│   └── fonts/              (vuoto - per font custom)
│
└── data/
    └── schema.sql          Schema PostgreSQL Supabase
```

---

## 🗄️ Database Schema

### Tabelle create da `schema.sql`:

| Tabella | Scopo | Righe |
|---|---|---|
| `comparisons` | Storico confronti GCRS↔SCC | max 100 |
| `slack_webhooks` | Config webhook DSP | illimitato |
| `send_log` | Log invii Slack con esiti | max 500 |

### Realtime abilitato per:
- ✅ `send_log` (sync log invii)
- ✅ `slack_webhooks` (sync config DSP)
- ✅ `comparisons` (sync cronologia)

---

## 🎯 Workflow Operativo

### Pagina 1 — 📊 Generatore CSV
1. Carica file **GCRS** (`Query_Item`, `Address_Line_1`, `City`)
2. Carica file **SCC** (`Tracking ID`, `DSP Name`, `Last Scan By`, ...)
3. Confronto automatico → tabella risultati
4. Export Excel/CSV
5. Salvataggio automatico in cronologia Supabase

### Pagina 2 — 📤 Invio Missing
1. Carica **Missing.csv** + **SearchResults.csv**
2. Esclusione automatica record con `Last Updated = oggi`
3. Raggruppamento per DSP
4. Anteprima Slack per ogni DSP (formato dettagliato/compatto)
5. Invio singolo o **bulk** con retry automatico

### Pagina 3 — 📋 Log
1. Cronologia invii con esito reale (HTTP status)
2. Chart timeline ultimi 7 giorni
3. Filtri per status, DSP, data
4. Export Excel/CSV
5. **Sync live** tra browser

---

## 🔐 Security & RLS

### Policy attuali (`anon full access`):
Adatte per uso **interno team** single-tenant. L'anon key è pubblica per design, ma le policy RLS limitano cosa può fare.

### Per produzione multi-utente:
1. Abilita **Supabase Auth** (email/password)
2. Aggiungi colonna `user_id uuid references auth.users` alle tabelle
3. Sostituisci policy con:
```sql
create policy "users see own data"
  on send_log for select
  using (auth.uid() = user_id);
```

---

## 🔁 Retry Policy

| Status | Comportamento |
|---|---|
| **HTTP 2xx** | ✅ Successo, log entry creato |
| **HTTP 408, 429, 5xx** | 🔁 Retry con exponential backoff (1s → 2s → 4s) |
| **HTTP 4xx (non 408/429)** | ❌ Fail immediato, no retry |
| **Network error** | 🔁 Retry come 5xx |

Max tentativi: **3**. Onora header `Retry-After` se presente.

---

## 🧪 Test Multi-Browser

1. Apri l'app in **2 browser** diversi (Chrome + Firefox)
2. Inserisci nomi diversi (es. "Mario" e "Luigi")
3. Verifica:
   - ✅ Avatar entrambi visibili in topbar
   - ✅ Pallino verde "Live attivo" in pagina Log
   - ✅ Invio in Browser A → appare in Browser B con highlight
   - ✅ Toast `👋 Luigi è online`

---

## ⚠️ Troubleshooting

| Problema | Soluzione |
|---|---|
| Pallino arancione "Connessione..." | Verifica `ALTER PUBLICATION supabase_realtime ADD TABLE send_log` |
| Errore CORS WebSocket | Controlla `SUPABASE_URL` (no trailing slash) |
| Webhook Slack 403 | Webhook revocato → ricrealo su [api.slack.com](https://api.slack.com/apps) |
| Avatar non appare | Apri DevTools → controlla console per errori channel |
| Dati non salvano | Verifica policy RLS attive in Supabase Dashboard |

---

## 📊 Versioning

| Versione | Cambiamenti |
|---|---|
| v1.0 | Single file HTML + IndexedDB |
| v2.0 | Hybrid Slack template + retry + log + chart |
| v3.0 | Refactoring modulare + Supabase persistence |
| v3.1 | Realtime sync log invii |
| **v3.2** | 👥 Presence + Netlify ready (current) |

---

## 👤 Author

**effracas** — Internal tool for Amazon DSP missing management

---

## 📝 License

Internal use only — Not for redistribution.

---

## 🙏 Credits

- [Supabase](https://supabase.com) — Backend infrastructure
- [PapaParse](https://www.papaparse.com/) — CSV parsing
- [SheetJS](https://sheetjs.com/) — Excel export
- [Netlify](https://netlify.com) — Hosting