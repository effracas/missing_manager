# 📦 Missing Manager v4.0

**Gestione pacchi missing con invio Slack automatizzato**

Applicazione web per il tracciamento e la gestione dei pacchi missing nel network logistico Amazon DSP. Permette di confrontare report CSV, identificare pacchi non rientrati, calcolare ricorrenze e inviare notifiche automatiche via Slack ai DSP.

> Sviluppato da **effracas**

---

# 🚀 Funzionalità principali

## 📊 Generatore CSV
- Upload drag & drop con riconoscimento automatico dei file (GCRS / SCC)
- Confronto automatico tra report GCRS e SearchResults
- Calcolo ricorrenza
- Export CSV ed Excel (.xlsx)
- Cronologia su Supabase

## 📤 Invio Missing
- Caricamento da cronologia
- Upload SearchResults aggiornato
- Filtri automatici
- Raggruppamento per DSP
- Anteprima Slack
- Invio bulk con retry

## 📋 Log Invii
- Cronologia completa
- Tracciamento autore
- Timeline ultimi 7 giorni
- Realtime via Supabase

## ⚙️ Configurazione DSP
- Gestione webhook
- Backup / Restore JSON
- Import massivo

## 👥 Presenza Online
- Utenti online realtime
- Avatar colorati
- Notifiche join/leave

---

# 🏗️ Architettura

```text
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
```
# 📋 Requisiti

- Chrome 80+, Firefox 72+, Safari 13.1+, Edge 80+
- Account Supabase
- Connessione Internet

# ⚡ Setup

## 1. Database Supabase

```sql
CREATE TABLE comparisons (
  id BIGSERIAL PRIMARY KEY,
  date TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE slack_webhooks (
  dsp TEXT PRIMARY KEY,
  url TEXT NOT NULL
);

CREATE TABLE send_log (
  id BIGSERIAL PRIMARY KEY,
  timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE excluded_drivers (
  id BIGSERIAL PRIMARY KEY,
  driver_id TEXT UNIQUE NOT NULL
);

ALTER PUBLICATION supabase_realtime ADD TABLE send_log;
```

## 2. Configurazione credenziali

```javascript
const SUPABASE_URL = 'https://TUO-PROGETTO.supabase.co';
const SUPABASE_ANON_KEY = 'TUA-ANON-KEY';
```

## 3. Row Level Security

```sql
ALTER TABLE comparisons ENABLE ROW LEVEL SECURITY;
ALTER TABLE slack_webhooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE send_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE excluded_drivers ENABLE ROW LEVEL SECURITY;
```

## 4. Deploy

```text
GitHub Pages
Netlify
Vercel
Apache / Nginx / IIS
```

# 📄 Formato file CSV attesi

## File GCRS

| Colonna | Descrizione |
|----------|-------------|
| Query_Item | Tracking ID |
| Address_Line_1 | Indirizzo |
| City | Città |

## File SCC

| Colonna | Descrizione |
|----------|-------------|
| Tracking ID | ID tracciamento |
| DSP Name | Nome DSP |
| Route Code | Codice rotta |

# 🔧 Configurazione Webhook Slack

## Incoming Webhook

```json
{
  "text": "Messaggio formattato mrkdwn",
  "mrkdwn": true
}
```

## Workflow Builder

```json
{
  "messaggio": "Testo del messaggio",
  "dsp": "Nome DSP",
  "numero_pacchi": 15
}
```

# 🛡️ Sicurezza

| Aspetto | Implementazione |
|----------|----------------|
| Credenziali | Anon Key Supabase |
| Sanitizzazione | escapeHtml() |
| CORS | Gestito da Supabase |
| Retry | Backoff esponenziale |

# 📝 Changelog

## v4.0
- Fix buildSlackText
- Fix escapeHtml
- Migrazione Supabase
- Copy Tracking ID
- Badge autore

# 🐛 Troubleshooting

### escapeHtml is not defined
Verificare che `utils.js` sia caricato.

### Upload zone non funziona
Controllare eventuali SyntaxError in `history.js`.

### Realtime non si connette
Verificare:

```sql
ALTER PUBLICATION supabase_realtime ADD TABLE send_log;
```

# 📄 Licenza

Uso interno — © effracas
