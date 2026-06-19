# 📦 Missing Manager v4.0

**Gestione pacchi missing con invio Slack automatizzato**

Applicazione web per il tracciamento e la gestione dei pacchi missing nel network logistico Amazon DSP. Permette di confrontare report CSV, identificare pacchi non rientrati, calcolare ricorrenze e inviare notifiche automatiche via Slack ai DSP.

> Sviluppato da **effracas**

---

## 🚀 Funzionalità principali

### 📊 Generatore CSV
- **Upload drag & drop** con riconoscimento automatico dei file (GCRS / SCC)
- **Confronto automatico** tra report GCRS e SearchResults
- **Calcolo ricorrenza** — identifica pacchi missing ripetuti su più giorni
- **Badge ricorrenza** con livelli: 🟢 Nuovo, 🟡 2×, 🟠 3+×, 🔴 Critico (consecutivi)
- **Copy Tracking ID** — click singolo o copia massiva
- **Export** in CSV e Excel (.xlsx)
- **Cronologia** salvata su Supabase con nome autore

### 📤 Invio Missing
- **Caricamento da cronologia** — usa l'ultimo confronto generato
- **Upload SearchResults aggiornato** per filtrare pacchi già consegnati/aggiornati oggi
- **Filtri automatici:**
  - Escludi pacchi aggiornati oggi
  - Escludi stati `Delivered` / `Received`
- **Raggruppamento per DSP** con tabelle dettagliate
- **Formato messaggio adattivo:**
  - ≤20 pacchi → Dettagliato (con indirizzo e città)
  - >20 pacchi → Compatto (solo Tracking ID raggruppati per Route)
  - 0 pacchi → Conferma giornaliera ("nessun missing")
- **Anteprima Slack** con editor integrato
- **Invio bulk** a tutti i DSP configurati con delay e retry
- **Supporto webhook:** Incoming Webhook (🔵) e Workflow Builder (🟣)

### 📋 Log Invii
- **Cronologia completa** di tutti gli invii con esito, HTTP status, tentativi
- **Tracciamento autore** — chi ha effettuato l'invio
- **Grafico timeline** ultimi 7 giorni (successi, errori, tasso errore)
- **Sincronizzazione realtime** via Supabase Realtime
- **Filtri** per DSP, esito, autore, data
- **Export** in Excel e CSV

### ⚙️ Configurazione DSP
- **Gestione webhook** per ogni DSP (aggiungi, modifica, elimina)
- **Auto-detect tipo webhook** (Incoming vs Workflow) dall'URL
- **Backup/Restore** configurazione in JSON
- **Import massivo** da file JSON

### 👥 Presenza Online
- **Utenti online** visibili in tempo reale
- **Avatar colorati** con iniziali
- **Notifiche** join/leave
- **Modifica nome** in qualsiasi momento

---

## 🏗️ Architettura

┌─────────────────────────────────────────────────────────┐ │ BROWSER │ ├─────────────────────────────────────────────────────────┤ │ index.html │ │ ├── config.js → Costanti, credenziali │ │ ├── utils.js → Helpers, escapeHtml, export │ │ ├── db.js → CRUD Supabase (tutte le tabelle) │ │ ├── slack.js → Template messaggi + invio retry │ │ ├── ui.js → Modali, chart, config list │ │ ├── history.js → Generatore CSV, drop zone │ │ ├── realtime.js → Subscription live log invii │ │ ├── presence.js → Utenti online (Supabase Presence) │ │ └── app.js → Bootstrap, Invio Missing, Log │ ├─────────────────────────────────────────────────────────┤ │ SUPABASE │ ├─────────────────────────────────────────────────────────┤ │ comparisons → Cronologia confronti CSV │ │ slack_webhooks → Configurazione DSP/webhook │ │ send_log → Log invii Slack │ │ excluded_drivers → Driver ID esclusi │ └─────────────────────────────────────────────────────────┘

---

## 📋 Requisiti

- Browser moderno (Chrome 80+, Firefox 72+, Safari 13.1+, Edge 80+)
- Account [Supabase](https://supabase.com) (piano gratuito sufficiente)
- Connessione internet (per Supabase e invio Slack)

### Librerie esterne (CDN)
| Libreria | Versione | Uso |
|----------|----------|-----|
| PapaParse | 5.4.1 | Parsing CSV |
| SheetJS (xlsx) | 0.18.5 | Export Excel |
| Supabase JS | 2.x | Database + Realtime + Presence |

---

## ⚡ Setup

### 1. Database Supabase

Crea un nuovo progetto su [Supabase](https://supabase.com) ed esegui questo SQL:

```sql
-- Tabella confronti CSV
CREATE TABLE comparisons (
  id BIGSERIAL PRIMARY KEY,
  date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  file1_name TEXT,
  file2_name TEXT,
  file1_count INTEGER DEFAULT 0,
  file2_count INTEGER DEFAULT 0,
  match_count INTEGER DEFAULT 0,
  results JSONB DEFAULT '[]'::jsonb,
  created_by TEXT DEFAULT NULL
);

-- Tabella webhook DSP
CREATE TABLE slack_webhooks (
  dsp TEXT PRIMARY KEY,
  url TEXT NOT NULL,
  display_name TEXT,
  webhook_type TEXT DEFAULT 'incoming',
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Tabella log invii
CREATE TABLE send_log (
  id BIGSERIAL PRIMARY KEY,
  timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  dsp TEXT,
  webhook_type TEXT DEFAULT 'incoming',
  status TEXT,
  http_status INTEGER,
  error TEXT,
  row_count INTEGER DEFAULT 0,
  format_mode TEXT,
  mode TEXT,
  attempts INTEGER DEFAULT 1,
  char_count INTEGER DEFAULT 0,
  message_preview TEXT DEFAULT '',
  created_by TEXT DEFAULT NULL
);

-- Tabella driver esclusi
CREATE TABLE excluded_drivers (
  id BIGSERIAL PRIMARY KEY,
  driver_id TEXT UNIQUE NOT NULL,
  reason TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indici per performance
CREATE INDEX idx_comparisons_date ON comparisons(date DESC);
CREATE INDEX idx_send_log_timestamp ON send_log(timestamp DESC);
CREATE INDEX idx_send_log_dsp ON send_log(dsp);

-- Abilita Realtime sulla tabella send_log
ALTER PUBLICATION supabase_realtime ADD TABLE send_log;

2. Configurazione credenziali

Modifica config.js con le tue credenziali Supabase:

const SUPABASE_URL = 'https://TUO-PROGETTO.supabase.co';
const SUPABASE_ANON_KEY = 'TUA-ANON-KEY';

Le trovi in: Supabase Dashboard → Settings → API
3. Row Level Security (opzionale)

Per ambienti di produzione, abilita RLS:

-- Abilita RLS
ALTER TABLE comparisons ENABLE ROW LEVEL SECURITY;
ALTER TABLE slack_webhooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE send_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE excluded_drivers ENABLE ROW LEVEL SECURITY;

-- Policy: accesso completo con anon key (per uso interno)
CREATE POLICY "Allow all" ON comparisons FOR ALL USING (true);
CREATE POLICY "Allow all" ON slack_webhooks FOR ALL USING (true);
CREATE POLICY "Allow all" ON send_log FOR ALL USING (true);
CREATE POLICY "Allow all" ON excluded_drivers FOR ALL USING (true);

4. Deploy

L'app è completamente statica. Puoi deployarla su:

    GitHub Pages
    Netlify
    Vercel
    Qualsiasi web server (Apache, Nginx, IIS)

Struttura file:

/
├── index.html
├── css/
│   └── style.css
├── js/
│   ├── config.js
│   ├── utils.js
│   ├── db.js
│   ├── slack.js
│   ├── ui.js
│   ├── history.js
│   ├── realtime.js
│   ├── presence.js
│   └── app.js
└── assets/
    └── icons/
        └── favicon.svg