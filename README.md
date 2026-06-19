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

### 2. Configurazione credenziali

Modifica config.js con le tue credenziali Supabase:

const SUPABASE_URL = 'https://TUO-PROGETTO.supabase.co';
const SUPABASE_ANON_KEY = 'TUA-ANON-KEY';

Le trovi in: Supabase Dashboard → Settings → API
### 3. Row Level Security (opzionale)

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

### 4. Deploy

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
		


📄 Formato file CSV attesi
File GCRS (report.csv)
Colonna	Descrizione
Query_Item	Tracking ID del pacco
Address_Line_1	Indirizzo di consegna
City	Città
File SCC (SearchResults.csv)
Colonna	Descrizione
Tracking ID	ID tracciamento
DSP Name	Nome del DSP
Last Scan By	Ultimo scanner
Route Code	Codice rotta
State	Stato pacco
Reason	Motivo missing
Last Updated Time	Ultimo aggiornamento
File Invio — Missing
Colonna	Descrizione
DSP Name	Nome DSP
Driver Id	ID driver (usato solo per detection)
Route Code	Codice rotta
Tracking ID	ID tracciamento
Address	Indirizzo
City	Città
File Invio — SearchResults
Colonna	Descrizione
Tracking ID	ID tracciamento
Last Updated Time	Data ultimo aggiornamento
State	Stato corrente
🔧 Configurazione webhook Slack
Incoming Webhook (🔵)

URL formato: https://hooks.slack.com/services/T.../B.../...

Payload inviato:

{
  "text": "Messaggio formattato mrkdwn",
  "mrkdwn": true
}

Workflow Builder (🟣)

URL formato: https://hooks.slack.com/triggers/T.../...

Payload inviato:

{
  "messaggio": "Testo del messaggio",
  "dsp": "Nome DSP",
  "numero_pacchi": 15
}

Retry Policy
Parametro	Valore
Max tentativi	3
Delay base	1000ms
Backoff	Esponenziale (1s, 2s, 4s)
Status retriable	408, 429, 500, 502, 503, 504
🎨 Formato messaggi Slack
Dettagliato (≤20 pacchi)

Buongiorno, trovate di seguito i *15* pacchi usciti su strada il 18/06/2025
e non rientrati al debrief o riprocessati oggi.
Vi invitiamo a rispondere quanto prima.
─────────────────────────────────────

🚛 Route: *R001* (8 pacchi)
  • `TBA123456789` | Via Roma 1 — Milano
  • `TBA987654321` | Via Verdi 5 — Roma

🚛 Route: *R002* (7 pacchi)
  • `TBA111222333` | Corso Italia 10 — Torino

Grazie e Buon Lavoro! 🚚

Compatto (>20 pacchi)

Buongiorno, trovate di seguito i *45* pacchi usciti su strada il 18/06/2025...
─────────────────────────────────────
*Route `R001`* (12): TBA123, TBA456, TBA789... +2
*Route `R002`* (10): TBA111, TBA222, TBA333

📋 _Dettagli completi (Address, City) nel file Excel allegato._

Grazie e Buon Lavoro! 🚚

Conferma giornaliera (0 pacchi)

Buongiorno, non ci risultano pacchi Missing relativi a ieri (18/06/2025).

Grazie e Buon Lavoro! 🚚

📊 Tabelle Supabase
comparisons
Colonna	Tipo	Descrizione
id	BIGSERIAL	PK auto-increment
date	TIMESTAMPTZ	Data confronto
file1_name	TEXT	Nome file GCRS
file2_name	TEXT	Nome file SCC
file1_count	INTEGER	Righe file 1
file2_count	INTEGER	Righe file 2
match_count	INTEGER	Match trovati
results	JSONB	Array risultati
created_by	TEXT	Nome autore
slack_webhooks
Colonna	Tipo	Descrizione
dsp	TEXT	PK — chiave DSP (uppercase)
url	TEXT	URL webhook Slack
display_name	TEXT	Nome visualizzato
webhook_type	TEXT	incoming o workflow
updated_at	TIMESTAMPTZ	Ultimo aggiornamento
send_log
Colonna	Tipo	Descrizione
id	BIGSERIAL	PK auto-increment
timestamp	TIMESTAMPTZ	Data/ora invio
dsp	TEXT	DSP destinatario
webhook_type	TEXT	Tipo webhook usato
status	TEXT	success o error
http_status	INTEGER	Codice HTTP risposta
error	TEXT	Messaggio errore
row_count	INTEGER	Pacchi nel messaggio
format_mode	TEXT	detailed, compact, empty
mode	TEXT	single o bulk
attempts	INTEGER	Tentativi effettuati
char_count	INTEGER	Lunghezza messaggio
message_preview	TEXT	Primi 500 char
created_by	TEXT	Nome autore invio
excluded_drivers
Colonna	Tipo	Descrizione
id	BIGSERIAL	PK auto-increment
driver_id	TEXT	UNIQUE — ID driver
reason	TEXT	Motivo esclusione
created_at	TIMESTAMPTZ	Data aggiunta
🔄 Realtime & Presence
Realtime (Log Invii)

    Subscription su tabella send_log (INSERT + DELETE)
    Aggiornamento automatico UI quando si è sulla pagina Log
    Toast notification quando si è su altre pagine
    Riconnessione automatica su disconnessione
    Gestione online/offline del browser

Presence (Utenti Online)

    Channel mm_presence con Supabase Presence
    Identità salvata in localStorage (mm_user_identity_v1)
    Avatar con colore derivato dal nome (hash → palette 16 colori)
    Max 5 avatar visibili + overflow counter
    Notifiche join/leave

🛡️ Sicurezza
Aspetto	Implementazione
Credenziali	Anon key Supabase (client-side, protetta da RLS)
Webhook URL	Salvati su Supabase, non esposti nel frontend
Input sanitization	escapeHtml() su tutti i valori renderizzati
CORS	Gestito da Supabase (whitelist domini)
Rate limiting	Retry con backoff esponenziale

⚠️ Nota: Le credenziali Supabase nel config.js sono la anon key (pubblica). La sicurezza è garantita dalle Row Level Security policies. Per ambienti sensibili, configura RLS restrittive.
📝 Changelog
v4.0 (Corrente)

    ✅ Rimosso Driver Id dal flusso operativo (resta solo per detection file)
    ✅ Raggruppamento per Route Code
    ✅ Copy Tracking ID (singolo click + copia massiva)
    ✅ Tracciamento autore in Cronologia e Log Invii
    ✅ Formato cronologia: 📅 Data 🎯 Match 👤 Generato da: Nome
    ✅ Badge autore nel Log Invii con filtro per nome
    ✅ Toast realtime con nome autore
    ✅ Export Excel/CSV con colonna autore
    ✅ Fix: maxConsecutiveStreak — funzione ricostruita
    ✅ Fix: Template literals vuoti in status rows e badge
    ✅ Fix: buildSlackText — operatore <= troncato
    ✅ Fix: sendToSlackWithRetry — for loop ricostruito
    ✅ Fix: escapeHtml — rimosso operatore ?? (compatibilità browser)
    ✅ Fix: Rimosso codice duplicato db.js da slack.js
    ✅ Migrazione completa a concatenazione stringhe (anti-corruzione HTML)

v3.x (Precedente)

    Supabase come backend (migrazione da IndexedDB)
    Realtime sync log invii
    Presence utenti online
    Supporto Workflow Builder webhook
    Retry con backoff esponenziale
    Chart timeline ultimi 7 giorni
    Configurazione DSP con backup/restore JSON

🐛 Troubleshooting
"escapeHtml is not defined"

→ utils.js non caricato. Verifica path in index.html e che il file non contenga errori di sintassi.
Upload zone non funziona

→ Controlla Console (F12) per SyntaxError in history.js. Causa comune: operatori <= corrotti.
"Anteprima & Invia" non funziona

→ Controlla Console per errori in slack.js. Causa comune: buildSlackText non definito per syntax error.
Webhook restituisce errore

→ Verifica URL nella configurazione. Incoming: contiene /services/. Workflow: contiene /triggers/.
Realtime non si connette

→ Verifica che la tabella send_log sia aggiunta alla publication: ALTER PUBLICATION supabase_realtime ADD TABLE send_log;
Presenza non funziona

→ Il browser deve supportare crypto.randomUUID() (Chrome 92+). Verifica che non ci siano ad-blocker che bloccano WebSocket.
📄 Licenza

Uso interno — © effracas

---

Questo README copre:

| Sezione | Contenuto |
|---------|-----------|
| Overview | Descrizione app e funzionalità |
| Architettura | Diagramma file e flusso dati |
| Setup | SQL completo, configurazione, deploy |
| Formato CSV | Colonne attese per ogni tipo di file |
| Webhook | Configurazione Slack con payload |
| Database | Schema completo tutte le tabelle |
| Realtime | Come funziona la sync live |
| Changelog | Tutte le modifiche v4.0 |
| Troubleshooting | Errori comuni e soluzioni |