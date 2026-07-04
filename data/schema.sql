-- =============================================================
-- MISSING MANAGER v3.5.0 — Schema Completo
-- Multi-Sede + Cross-Site Dashboard + Admin User+Password
-- =============================================================
-- Esegui nell'SQL Editor di Supabase
-- Idempotente: puoi rieseguirlo senza rischi
-- =============================================================


-- =============================================================
-- 1. TABELLA: comparisons (storico Generatore CSV)
-- =============================================================
CREATE TABLE IF NOT EXISTS comparisons (
  id          BIGSERIAL PRIMARY KEY,
  ds_site     TEXT NOT NULL DEFAULT 'DEFAULT',
  date        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  file1_name  TEXT,
  file2_name  TEXT,
  file1_count INTEGER DEFAULT 0,
  file2_count INTEGER DEFAULT 0,
  match_count INTEGER DEFAULT 0,
  results     JSONB NOT NULL DEFAULT '[]'::JSONB,
  created_by  TEXT,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comparisons_ds_site ON comparisons(ds_site);
CREATE INDEX IF NOT EXISTS idx_comparisons_ds_site_date ON comparisons(ds_site, date DESC);
CREATE INDEX IF NOT EXISTS idx_comparisons_match_count ON comparisons(match_count);

COMMENT ON TABLE comparisons IS 'Storico confronti GCRS ↔ SCC, partizionato per sede';


-- =============================================================
-- 2. TABELLA: slack_webhooks (config DSP per sede)
-- =============================================================
CREATE TABLE IF NOT EXISTS slack_webhooks (
  ds_site       TEXT NOT NULL DEFAULT 'DEFAULT',
  dsp           TEXT NOT NULL,
  display_name  TEXT NOT NULL,
  url           TEXT NOT NULL,
  webhook_type  TEXT NOT NULL DEFAULT 'incoming'
                CHECK (webhook_type IN ('incoming', 'workflow')),
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  updated_at    TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (ds_site, dsp)
);

CREATE INDEX IF NOT EXISTS idx_webhooks_ds_site ON slack_webhooks(ds_site);
CREATE INDEX IF NOT EXISTS idx_webhooks_type ON slack_webhooks(webhook_type);

COMMENT ON TABLE slack_webhooks IS 'Configurazione webhook Slack per DSP, separata per sede';


-- =============================================================
-- 3. TABELLA: send_log (log invii Slack per sede)
-- =============================================================
CREATE TABLE IF NOT EXISTS send_log (
  id              BIGSERIAL PRIMARY KEY,
  ds_site         TEXT NOT NULL DEFAULT 'DEFAULT',
  timestamp       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  dsp             TEXT NOT NULL,
  webhook_type    TEXT DEFAULT 'incoming',
  status          TEXT NOT NULL CHECK (status IN ('success', 'error')),
  http_status     INTEGER,
  error           TEXT,
  row_count       INTEGER DEFAULT 0,
  format_mode     TEXT,
  mode            TEXT,
  attempts        INTEGER DEFAULT 1,
  char_count      INTEGER DEFAULT 0,
  message_preview TEXT,
  created_by      TEXT
);

CREATE INDEX IF NOT EXISTS idx_send_log_ds_site ON send_log(ds_site);
CREATE INDEX IF NOT EXISTS idx_send_log_ds_site_timestamp ON send_log(ds_site, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_send_log_dsp ON send_log(dsp);
CREATE INDEX IF NOT EXISTS idx_send_log_status ON send_log(status);

COMMENT ON TABLE send_log IS 'Log persistente invii Slack con esito HTTP';


-- =============================================================
-- 4. TABELLA: ds_users (registro utenti per sede)
-- =============================================================
CREATE TABLE IF NOT EXISTS ds_users (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  ds_site       TEXT NOT NULL,
  color         TEXT,
  initials      TEXT,
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  last_seen_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ds_users_site ON ds_users(ds_site);
CREATE INDEX IF NOT EXISTS idx_ds_users_name ON ds_users(name);
CREATE INDEX IF NOT EXISTS idx_ds_users_last_seen ON ds_users(last_seen_at DESC);

COMMENT ON TABLE ds_users IS 'Registro utenti con associazione sede DS';


-- =============================================================
-- 5. TABELLA: ds_sites (gestione dinamica sedi) - v3.4
-- =============================================================
CREATE TABLE IF NOT EXISTS ds_sites (
  code        TEXT PRIMARY KEY,
  label       TEXT NOT NULL,
  country     TEXT DEFAULT 'IT',
  active      BOOLEAN DEFAULT TRUE,
  sort_order  INTEGER DEFAULT 0,
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  created_by  TEXT
);

CREATE INDEX IF NOT EXISTS idx_ds_sites_active ON ds_sites(active, sort_order);

COMMENT ON TABLE ds_sites IS 'Registro dinamico Delivery Stations (gestibile da UI)';


-- =============================================================
-- 6. TABELLA: app_config (config globale app)
-- =============================================================
CREATE TABLE IF NOT EXISTS app_config (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL,
  updated_at  TIMESTAMPTZ DEFAULT NOW(),
  updated_by  TEXT
);

COMMENT ON TABLE app_config IS 'Configurazione globale app (settings, feature flags, etc.)';


-- =============================================================
-- 7. TABELLA: app_admins (v3.5.0: user+password individuali)
-- =============================================================
CREATE TABLE IF NOT EXISTS app_admins (
  user_id        TEXT PRIMARY KEY,
  user_name      TEXT NOT NULL,
  username       TEXT,
  password_hash  TEXT,
  password_salt  TEXT,
  granted_by     TEXT,
  granted_at     TIMESTAMPTZ DEFAULT NOW(),
  last_login_at  TIMESTAMPTZ,
  is_super       BOOLEAN DEFAULT FALSE
);

-- Migrazione: aggiungi colonne se non esistono (per upgrade da v3.4.x)
ALTER TABLE app_admins
  ADD COLUMN IF NOT EXISTS username TEXT,
  ADD COLUMN IF NOT EXISTS password_hash TEXT,
  ADD COLUMN IF NOT EXISTS password_salt TEXT,
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;

-- Unique index su username (solo se non NULL)
CREATE UNIQUE INDEX IF NOT EXISTS idx_app_admins_username
  ON app_admins(username) WHERE username IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_app_admins_name ON app_admins(user_name);
CREATE INDEX IF NOT EXISTS idx_app_admins_super ON app_admins(is_super) WHERE is_super = TRUE;

COMMENT ON TABLE app_admins IS 'Utenti amministratori con credenziali individuali (username+password)';
COMMENT ON COLUMN app_admins.username IS 'Username univoco per login (case-insensitive, sanitized)';
COMMENT ON COLUMN app_admins.password_hash IS 'SHA-256 hash della password con salt individuale';
COMMENT ON COLUMN app_admins.password_salt IS 'Salt casuale 16 bytes (hex) per hash';
COMMENT ON COLUMN app_admins.last_login_at IS 'Timestamp ultimo login riuscito';
COMMENT ON COLUMN app_admins.is_super IS 'Super-admin: non revocabile';


-- =============================================================
-- 8. ROW LEVEL SECURITY (RLS)
-- =============================================================

ALTER TABLE comparisons    ENABLE ROW LEVEL SECURITY;
ALTER TABLE slack_webhooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE send_log       ENABLE ROW LEVEL SECURITY;
ALTER TABLE ds_users       ENABLE ROW LEVEL SECURITY;
ALTER TABLE ds_sites       ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_config     ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_admins     ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon full access comparisons" ON comparisons;
DROP POLICY IF EXISTS "anon full access webhooks" ON slack_webhooks;
DROP POLICY IF EXISTS "anon full access send_log" ON send_log;
DROP POLICY IF EXISTS "anon full access ds_users" ON ds_users;
DROP POLICY IF EXISTS "anon full access ds_sites" ON ds_sites;
DROP POLICY IF EXISTS "anon full access app_config" ON app_config;
DROP POLICY IF EXISTS "anon full access app_admins" ON app_admins;

CREATE POLICY "anon full access comparisons"
  ON comparisons FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "anon full access webhooks"
  ON slack_webhooks FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "anon full access send_log"
  ON send_log FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "anon full access ds_users"
  ON ds_users FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "anon full access ds_sites"
  ON ds_sites FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "anon full access app_config"
  ON app_config FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "anon full access app_admins"
  ON app_admins FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);


-- =============================================================
-- 9. REALTIME
-- =============================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'send_log')
    THEN ALTER PUBLICATION supabase_realtime DROP TABLE send_log; END IF;
  IF EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'slack_webhooks')
    THEN ALTER PUBLICATION supabase_realtime DROP TABLE slack_webhooks; END IF;
  IF EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'comparisons')
    THEN ALTER PUBLICATION supabase_realtime DROP TABLE comparisons; END IF;
  IF EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'ds_users')
    THEN ALTER PUBLICATION supabase_realtime DROP TABLE ds_users; END IF;
  IF EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'ds_sites')
    THEN ALTER PUBLICATION supabase_realtime DROP TABLE ds_sites; END IF;
  IF EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'app_admins')
    THEN ALTER PUBLICATION supabase_realtime DROP TABLE app_admins; END IF;
END $$;

ALTER PUBLICATION supabase_realtime ADD TABLE send_log;
ALTER PUBLICATION supabase_realtime ADD TABLE slack_webhooks;
ALTER PUBLICATION supabase_realtime ADD TABLE comparisons;
ALTER PUBLICATION supabase_realtime ADD TABLE ds_users;
ALTER PUBLICATION supabase_realtime ADD TABLE ds_sites;
ALTER PUBLICATION supabase_realtime ADD TABLE app_admins;


-- =============================================================
-- 10. AUTO-UPDATE TIMESTAMP TRIGGERS
-- =============================================================

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS set_updated_at ON slack_webhooks;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON slack_webhooks
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS set_updated_at_config ON app_config;
CREATE TRIGGER set_updated_at_config
  BEFORE UPDATE ON app_config
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();


-- =============================================================
-- 11. FUNZIONI UTILITY
-- =============================================================

-- Cleanup log per sede
CREATE OR REPLACE FUNCTION cleanup_send_log_by_site(site_code TEXT, keep_count INTEGER DEFAULT 500)
RETURNS INTEGER AS $$
DECLARE deleted_count INTEGER;
BEGIN
  WITH to_delete AS (
    SELECT id FROM send_log WHERE ds_site = site_code
    ORDER BY timestamp DESC OFFSET keep_count
  )
  DELETE FROM send_log WHERE id IN (SELECT id FROM to_delete);
  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$ LANGUAGE plpgsql;

-- Cleanup log globale
CREATE OR REPLACE FUNCTION cleanup_send_log_all(keep_per_site INTEGER DEFAULT 500)
RETURNS TABLE(site TEXT, deleted INTEGER) AS $$
BEGIN
  RETURN QUERY
  WITH sites AS (SELECT DISTINCT ds_site FROM send_log)
  SELECT s.ds_site::TEXT, cleanup_send_log_by_site(s.ds_site, keep_per_site)
  FROM sites s;
END;
$$ LANGUAGE plpgsql;

-- Verifica se utente è admin
CREATE OR REPLACE FUNCTION is_admin(check_user_id TEXT)
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (SELECT 1 FROM app_admins WHERE user_id = check_user_id);
END;
$$ LANGUAGE plpgsql;

-- Verifica se esiste almeno un admin (per primo setup)
CREATE OR REPLACE FUNCTION has_any_admin()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (SELECT 1 FROM app_admins WHERE username IS NOT NULL);
END;
$$ LANGUAGE plpgsql;

-- Migrazione dati legacy
CREATE OR REPLACE FUNCTION migrate_legacy_to_site(target_site TEXT)
RETURNS TABLE(table_name TEXT, rows_updated BIGINT) AS $$
DECLARE
  comp_count BIGINT; log_count BIGINT; wh_count BIGINT;
BEGIN
  UPDATE comparisons SET ds_site = target_site WHERE ds_site = 'DEFAULT';
  GET DIAGNOSTICS comp_count = ROW_COUNT;
  UPDATE send_log SET ds_site = target_site WHERE ds_site = 'DEFAULT';
  GET DIAGNOSTICS log_count = ROW_COUNT;
  UPDATE slack_webhooks SET ds_site = target_site WHERE ds_site = 'DEFAULT';
  GET DIAGNOSTICS wh_count = ROW_COUNT;
  RETURN QUERY
  SELECT 'comparisons'::TEXT, comp_count UNION ALL
  SELECT 'send_log'::TEXT, log_count UNION ALL
  SELECT 'slack_webhooks'::TEXT, wh_count;
END;
$$ LANGUAGE plpgsql;

-- 🆘 EMERGENCY: Reset completo sistema admin
CREATE OR REPLACE FUNCTION reset_admin_password()
RETURNS TEXT AS $$
BEGIN
  DELETE FROM app_admins;
  DELETE FROM app_config WHERE key LIKE 'admin_password_%';
  RETURN 'Sistema admin resettato. Al prossimo accesso: crea nuovo Super Admin con username+password.';
END;
$$ LANGUAGE plpgsql;

COMMENT ON FUNCTION reset_admin_password IS 'EMERGENZA: cancella TUTTI gli admin. Al prossimo login primo utente diventa Super Admin.';


-- =============================================================
-- 12. VIEWS
-- =============================================================

-- Statistiche giornaliere per sede
CREATE OR REPLACE VIEW daily_send_stats_by_site AS
SELECT
  ds_site,
  date_trunc('day', timestamp)::DATE AS day,
  COUNT(*) AS total,
  COUNT(*) FILTER (WHERE status = 'success') AS successes,
  COUNT(*) FILTER (WHERE status = 'error') AS errors,
  ROUND(100.0 * COUNT(*) FILTER (WHERE status = 'error') / NULLIF(COUNT(*), 0), 2) AS error_rate_pct
FROM send_log
GROUP BY 1, 2
ORDER BY 1, 2 DESC;

-- Riepilogo sedi
CREATE OR REPLACE VIEW ds_site_summary AS
SELECT
  ds_site,
  COUNT(DISTINCT id) FILTER (WHERE TRUE) AS total_comparisons,
  MAX(date) AS last_comparison,
  (SELECT COUNT(*) FROM send_log sl WHERE sl.ds_site = c.ds_site) AS total_sends,
  (SELECT COUNT(*) FROM slack_webhooks sw WHERE sw.ds_site = c.ds_site) AS total_webhooks,
  (SELECT COUNT(*) FROM ds_users du WHERE du.ds_site = c.ds_site) AS total_users
FROM comparisons c
GROUP BY ds_site
ORDER BY last_comparison DESC;

-- Utenti attivi per sede
CREATE OR REPLACE VIEW active_users_by_site AS
SELECT
  ds_site, id, name, color, initials, last_seen_at,
  CASE
    WHEN last_seen_at > NOW() - INTERVAL '1 hour' THEN 'online'
    WHEN last_seen_at > NOW() - INTERVAL '1 day' THEN 'today'
    WHEN last_seen_at > NOW() - INTERVAL '7 days' THEN 'this_week'
    ELSE 'inactive'
  END AS activity_status
FROM ds_users
WHERE last_seen_at > NOW() - INTERVAL '7 days'
ORDER BY ds_site, last_seen_at DESC;

-- Dashboard cross-sede (aggregato supervisori)
CREATE OR REPLACE VIEW cross_site_dashboard AS
SELECT
  s.code AS ds_site, s.label, s.country, s.active,
  COALESCE(c.total_comparisons, 0) AS total_comparisons,
  COALESCE(c.last_comparison, NULL) AS last_comparison,
  COALESCE(c.total_missing, 0) AS total_missing,
  COALESCE(l.total_sends, 0) AS total_sends,
  COALESCE(l.total_success, 0) AS total_success,
  COALESCE(l.total_errors, 0) AS total_errors,
  COALESCE(l.last_send, NULL) AS last_send,
  COALESCE(w.total_webhooks, 0) AS total_webhooks,
  COALESCE(u.total_users, 0) AS total_users,
  COALESCE(u.active_users_7d, 0) AS active_users_7d
FROM ds_sites s
LEFT JOIN (
  SELECT ds_site, COUNT(*) AS total_comparisons, MAX(date) AS last_comparison, SUM(match_count) AS total_missing
  FROM comparisons GROUP BY ds_site
) c ON c.ds_site = s.code
LEFT JOIN (
  SELECT ds_site, COUNT(*) AS total_sends,
    COUNT(*) FILTER (WHERE status = 'success') AS total_success,
    COUNT(*) FILTER (WHERE status = 'error') AS total_errors,
    MAX(timestamp) AS last_send
  FROM send_log GROUP BY ds_site
) l ON l.ds_site = s.code
LEFT JOIN (
  SELECT ds_site, COUNT(*) AS total_webhooks FROM slack_webhooks GROUP BY ds_site
) w ON w.ds_site = s.code
LEFT JOIN (
  SELECT ds_site, COUNT(*) AS total_users,
    COUNT(*) FILTER (WHERE last_seen_at > NOW() - INTERVAL '7 days') AS active_users_7d
  FROM ds_users GROUP BY ds_site
) u ON u.ds_site = s.code
ORDER BY s.sort_order, s.code;

-- Lista admin per gestione (view sanitizzata senza password)
CREATE OR REPLACE VIEW admins_list AS
SELECT
  user_id, user_name, username, granted_by, granted_at, last_login_at, is_super,
  CASE WHEN last_login_at IS NULL THEN 'never'
       WHEN last_login_at > NOW() - INTERVAL '1 hour' THEN 'now'
       WHEN last_login_at > NOW() - INTERVAL '1 day' THEN 'today'
       WHEN last_login_at > NOW() - INTERVAL '7 days' THEN 'this_week'
       ELSE 'inactive' END AS login_status
FROM app_admins
WHERE username IS NOT NULL
ORDER BY granted_at ASC;

COMMENT ON VIEW admins_list IS 'Lista admin con status login (senza dati sensibili password)';


-- =============================================================
-- 13. SEED iniziale ds_sites (idempotente)
-- =============================================================

INSERT INTO ds_sites (code, label, country, sort_order, created_by) VALUES
  ('TEST', 'TEST', 'IT', 0, 'system'),
  ('DER1', 'DER1', 'IT', 1, 'system'),
  ('DER5', 'DER5', 'IT', 2, 'system'),
  ('DSI1', 'DSI1', 'IT', 3, 'system')
ON CONFLICT (code) DO NOTHING;


-- =============================================================
-- 14. MIGRAZIONE v3.4.x → v3.5.0
-- Se hai admin legacy (con password condivisa), vengono rimossi
-- =============================================================

-- Rimuovi admin legacy senza username (v3.4.x)
DELETE FROM app_admins WHERE username IS NULL;

-- Rimuovi vecchie config password condivise (v3.4.x)
DELETE FROM app_config WHERE key IN (
  'admin_password_hash',
  'admin_password_salt',
  'admin_password_changed'
);


-- =============================================================
-- ✅ VERIFICA INSTALLAZIONE
-- =============================================================

-- 1. Tabelle (7)
-- SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;

-- 2. Struttura app_admins (v3.5.0)
-- SELECT column_name, data_type FROM information_schema.columns
-- WHERE table_name = 'app_admins' ORDER BY ordinal_position;
-- Colonne attese: user_id, user_name, username, password_hash, password_salt,
--                 granted_by, granted_at, last_login_at, is_super

-- 3. Realtime (6 tabelle)
-- SELECT tablename FROM pg_publication_tables WHERE pubname = 'supabase_realtime';

-- 4. Views (5)
-- SELECT viewname FROM pg_views WHERE schemaname = 'public';
-- Attese: active_users_by_site, admins_list, cross_site_dashboard,
--         daily_send_stats_by_site, ds_site_summary

-- 5. Verifica has_any_admin (dopo installazione = false)
-- SELECT has_any_admin();  -- deve ritornare false al primo deploy

-- 6. Test cross-site dashboard
-- SELECT * FROM cross_site_dashboard;

-- 7. Test lista admin
-- SELECT * FROM admins_list;


-- =============================================================
-- 🎉 SETUP v3.5.0 COMPLETATO
-- =============================================================
--
-- COSA FARE ORA:
-- 1. Verifica installazione con le query sopra
-- 2. Configura js/config.js con URL + anon key
-- 3. Deploy l'app
-- 4. Al primo accesso → Config → "🔐 Setup Primo Amministratore"
-- 5. Crea Super Admin con username+password personali
-- 6. Salva le credenziali in password manager sicuro!
--
-- =============================================================
-- 🆘 COMANDI EMERGENZA
-- =============================================================
--
-- Reset completo admin (perso accesso):
--   SELECT reset_admin_password();
--   → Al prossimo accesso crea nuovo Super Admin
--
-- Vedi lista admin:
--   SELECT * FROM admins_list;
--
-- Rimuovi admin specifico:
--   DELETE FROM app_admins WHERE username = 'nome.utente';
--
-- Reset password singolo admin (via console browser):
--   1. Apri Console (F12) sull'app
--   2. Esegui: hashPassword('NuovaPassword', 'saltEsistente')
--   3. UPDATE app_admins SET password_hash = 'nuovoHash' WHERE username = '...';
--
-- Verifica se esistono admin:
--   SELECT has_any_admin();
--
-- =============================================================