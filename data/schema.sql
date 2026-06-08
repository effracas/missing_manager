-- =============================================================
-- MISSING MANAGER v3.2 — Supabase Schema completo
-- =============================================================
-- Esegui questo script nell'SQL Editor di Supabase
-- per creare tabelle, policy RLS e abilitare Realtime
-- =============================================================

-- =============================================================
-- 1. TABELLA: comparisons (storico Generatore CSV)
-- =============================================================
create table if not exists comparisons (
  id          bigserial primary key,
  date        timestamptz not null default now(),
  file1_name  text,
  file2_name  text,
  file1_count integer default 0,
  file2_count integer default 0,
  match_count integer default 0,
  results     jsonb not null default '[]'::jsonb,
  created_at  timestamptz default now()
);

create index if not exists idx_comparisons_date
  on comparisons(date desc);

create index if not exists idx_comparisons_match_count
  on comparisons(match_count);

comment on table comparisons is 'Storico confronti GCRS ↔ SCC con risultati JSON';
comment on column comparisons.results is 'Array di righe match in formato JSON';


-- =============================================================
-- 2. TABELLA: slack_webhooks (config DSP)
-- =============================================================
create table if not exists slack_webhooks (
  dsp           text primary key,
  display_name  text not null,
  url           text not null,
  webhook_type  text not null default 'incoming'
                check (webhook_type in ('incoming', 'workflow')),
  created_at    timestamptz default now(),
  updated_at    timestamptz default now()
);

create index if not exists idx_webhooks_type
  on slack_webhooks(webhook_type);

comment on table slack_webhooks is 'Configurazione webhook Slack per ogni DSP';
comment on column slack_webhooks.dsp is 'Chiave normalizzata UPPERCASE (es. TW)';
comment on column slack_webhooks.webhook_type is 'incoming = Slack /services/, workflow = Slack /triggers/';


-- =============================================================
-- 3. TABELLA: send_log (log invii Slack)
-- =============================================================
create table if not exists send_log (
  id              bigserial primary key,
  timestamp       timestamptz not null default now(),
  dsp             text not null,
  webhook_type    text default 'incoming',
  status          text not null check (status in ('success', 'error')),
  http_status     integer,
  error           text,
  row_count       integer default 0,
  format_mode     text,
  mode            text,
  attempts        integer default 1,
  char_count      integer default 0,
  message_preview text
);

create index if not exists idx_send_log_timestamp
  on send_log(timestamp desc);

create index if not exists idx_send_log_dsp
  on send_log(dsp);

create index if not exists idx_send_log_status
  on send_log(status);

create index if not exists idx_send_log_dsp_timestamp
  on send_log(dsp, timestamp desc);

comment on table send_log is 'Log persistente invii Slack con esito reale HTTP';
comment on column send_log.attempts is 'Numero tentativi (retry su 429/5xx)';
comment on column send_log.format_mode is 'detailed | compact | empty | unknown';
comment on column send_log.mode is 'single | bulk';


-- =============================================================
-- 4. ROW LEVEL SECURITY (RLS) - Single tenant
-- =============================================================
-- ⚠️ Per uso interno: anon key ha accesso completo.
-- Per multi-tenant: aggiungi user_id e cambia policy.
-- =============================================================

alter table comparisons    enable row level security;
alter table slack_webhooks enable row level security;
alter table send_log       enable row level security;

-- Drop policy esistenti (per re-run idempotente)
drop policy if exists "anon full access comparisons" on comparisons;
drop policy if exists "anon full access webhooks" on slack_webhooks;
drop policy if exists "anon full access send_log" on send_log;

-- COMPARISONS: accesso completo
create policy "anon full access comparisons"
  on comparisons
  for all
  to anon, authenticated
  using (true)
  with check (true);

-- SLACK WEBHOOKS: accesso completo
create policy "anon full access webhooks"
  on slack_webhooks
  for all
  to anon, authenticated
  using (true)
  with check (true);

-- SEND LOG: accesso completo
create policy "anon full access send_log"
  on send_log
  for all
  to anon, authenticated
  using (true)
  with check (true);


-- =============================================================
-- 5. REALTIME - Abilita publication per live sync
-- =============================================================
-- Necessario per WebSocket push delle modifiche al client
-- =============================================================

-- Rimuovi prima se già presenti (per re-run idempotente)
do $$
begin
  -- send_log
  if exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'send_log'
  ) then
    alter publication supabase_realtime drop table send_log;
  end if;

  -- slack_webhooks
  if exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'slack_webhooks'
  ) then
    alter publication supabase_realtime drop table slack_webhooks;
  end if;

  -- comparisons
  if exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'comparisons'
  ) then
    alter publication supabase_realtime drop table comparisons;
  end if;
end $$;

-- Aggiungi al publication realtime
alter publication supabase_realtime add table send_log;
alter publication supabase_realtime add table slack_webhooks;
alter publication supabase_realtime add table comparisons;


-- =============================================================
-- 6. PRESENCE - Nessuna tabella necessaria
-- =============================================================
-- Supabase Presence funziona via Realtime channels (in-memory).
-- Non richiede tabelle DB. Già abilitato di default sul progetto.
-- Vedere: js/presence.js per implementazione client-side.
-- =============================================================


-- =============================================================
-- 7. AUTO-UPDATE TIMESTAMP TRIGGER
-- =============================================================
-- Aggiorna automaticamente updated_at su slack_webhooks
-- =============================================================

create or replace function update_updated_at_column()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists set_updated_at on slack_webhooks;

create trigger set_updated_at
  before update on slack_webhooks
  for each row
  execute function update_updated_at_column();


-- =============================================================
-- 8. FUNZIONE UTILITY: cleanup vecchi log (opzionale)
-- =============================================================
-- Mantiene solo gli ultimi N record nel send_log
-- Esegui manualmente o via cron: select cleanup_send_log(500);
-- =============================================================

create or replace function cleanup_send_log(keep_count integer default 500)
returns integer as $$
declare
  deleted_count integer;
begin
  with to_delete as (
    select id from send_log
    order by timestamp desc
    offset keep_count
  )
  delete from send_log
  where id in (select id from to_delete);

  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$ language plpgsql;

comment on function cleanup_send_log is 'Cancella i record send_log oltre i primi N (default 500)';


-- =============================================================
-- 9. VIEW UTILITY: statistiche giornaliere
-- =============================================================
-- View per chart timeline: aggregato successi/errori per giorno
-- Query veloce: select * from daily_send_stats limit 7;
-- =============================================================

create or replace view daily_send_stats as
select
  date_trunc('day', timestamp)::date as day,
  count(*) as total,
  count(*) filter (where status = 'success') as successes,
  count(*) filter (where status = 'error') as errors,
  round(
    100.0 * count(*) filter (where status = 'error') /
    nullif(count(*), 0),
    2
  ) as error_rate_pct
from send_log
group by 1
order by 1 desc;

comment on view daily_send_stats is 'Aggregato giornaliero invii per chart timeline';


-- =============================================================
-- ✅ VERIFICA INSTALLAZIONE
-- =============================================================
-- Esegui queste query per verificare che tutto sia ok:
-- =============================================================

-- 1. Verifica tabelle create
-- select tablename from pg_tables where schemaname = 'public';
--   ✓ comparisons
--   ✓ slack_webhooks
--   ✓ send_log

-- 2. Verifica Realtime abilitato
-- select tablename from pg_publication_tables where pubname = 'supabase_realtime';
--   ✓ comparisons
--   ✓ slack_webhooks
--   ✓ send_log

-- 3. Verifica policy RLS
-- select tablename, policyname from pg_policies where schemaname = 'public';
--   ✓ comparisons    | anon full access comparisons
--   ✓ slack_webhooks | anon full access webhooks
--   ✓ send_log       | anon full access send_log

-- 4. Test view statistiche
-- select * from daily_send_stats;

-- =============================================================
-- 🎉 SETUP COMPLETATO
-- =============================================================
-- Ora copia URL e anon key da Settings → API
-- e incollali in js/config.js
-- =============================================================