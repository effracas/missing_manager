/* ============================================================
   CONFIG - Costanti globali e credenziali Supabase
   v3.3 — Multi-Sede (DS)
============================================================ */

// 🔑 Credenziali Supabase
const SUPABASE_URL = 'https://xcrizxjhpkmiyfnfzejs.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inhjcml6eGpocGttaXlmbmZ6ZWpzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk0ODAyMDksImV4cCI6MjA5NTA1NjIwOX0.rxGqEgIRHQ7VfyKhTexn2Yy9BaenVB0NUDvDUIO2tNs';

// Proxy Cloudflare Worker per invio Slack (evita CORS)
const SLACK_PROXY_URL = 'https://slack-proxy.effracas.workers.dev';

// Limiti app
const MAX_HISTORY = 100;
const MAX_SEND_LOG = 500;
const SLACK_CHAR_LIMIT = 40000;
const WORKFLOW_VAR_LIMIT = 4000;
const BULK_DELAY_MS = 1200;
const CONFIG_EXPORT_VERSION = 3;

// Retry policy
const MAX_RETRY_ATTEMPTS = 3;
const RETRY_BASE_DELAY_MS = 1000;
const RETRY_STATUS_CODES = [408, 429, 500, 502, 503, 504];

// Slack template
const HYBRID_THRESHOLD = 20;
const MAX_TRACKINGS_PER_ROUTE = 10;
const UNKNOWN_ROUTE_LABEL = 'Senza Rotte';

// CSV validation
const REQUIRED_FILE1 = ['Query_Item', 'Address_Line_1', 'City'];
const REQUIRED_FILE2 = ['Tracking ID', 'DSP Name', 'Last Scan By', 'Route Code', 'State', 'Reason'];
const REQUIRED_INV_MISSING = ['DSP Name', 'Route Code', 'Tracking ID', 'Address', 'City']; // 🆕 Rimosso Driver Id
const REQUIRED_INV_SEARCH  = ['Tracking ID', 'Last Updated Time', 'State'];

// Stati pacco da escludere dal report missing (case-insensitive)
const EXCLUDED_STATES = ['received', 'delivered'];

/* ═══════════════════════════════════════════════════════════
   🆕 MULTI-SEDE (DS) CONFIG
═══════════════════════════════════════════════════════════ */

const DS_STORAGE_KEY = 'mm_user_identity_v2';

const DS_SITES = [
  { code: 'TEST', label: 'TEST', country: 'IT' },
  { code: 'DER5', label: 'DER5', country: 'IT' },
  { code: 'DSI1', label: 'DSI1', country: 'IT' },
];

const DS_ALLOW_CUSTOM = false;