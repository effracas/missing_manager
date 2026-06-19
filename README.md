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