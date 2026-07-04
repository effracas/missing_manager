/* ============================================================
   SLACK - Template messaggi + invio via Proxy
   v3.3 — Fix HTTP undefined + robust error handling
============================================================ */

function groupByRouteSorted(rows) {
  var groups = {};
  rows.forEach(function(r) {
    var route = (r['Route Code'] || '').trim() || UNKNOWN_ROUTE_LABEL;
    if (!groups[route]) groups[route] = [];
    groups[route].push(r);
  });
  return Object.keys(groups)
    .map(function(route) { return { route: route, rows: groups[route] }; })
    .sort(function(a, b) {
      if (b.rows.length !== a.rows.length) return b.rows.length - a.rows.length;
      return a.route.localeCompare(b.route);
    });
}

function buildSlackText(dsp, rows) {
  var yesterday = getYesterdayString();
  var closing = '\n\nGrazie e Buon Lavoro! 🚚';

  if (!rows || rows.length === 0) {
    return {
      text: 'Buongiorno, non ci risultano pacchi Missing relativi a ieri (' + yesterday + ').' + closing,
      mode: 'empty'
    };
  }

  var intro = 'Buongiorno, trovate di seguito i *' + rows.length + '* pacchi usciti su strada il ' + yesterday + ' e non rientrati al debrief o riprocessati oggi.\nVi invitiamo a rispondere quanto prima.';
  var separator = '\n─────────────────────────────────────\n';
  var routeGroups = groupByRouteSorted(rows);

  if (rows.length <= HYBRID_THRESHOLD) {
    var sections = routeGroups.map(function(g) {
      var pluralLabel = g.rows.length === 1 ? 'pacco' : 'pacchi';
      var header = '🚛 Route: *' + g.route + '* (' + g.rows.length + ' ' + pluralLabel + ')';
      var lines = g.rows.map(function(r) {
        return '  • `' + r['Tracking ID'] + '` | ' + r['Address'] + ' — ' + r['City'];
      });
      return header + '\n' + lines.join('\n');
    });
    return { text: intro + separator + '\n' + sections.join('\n\n') + closing, mode: 'detailed' };
  }

  var compactLines = routeGroups.map(function(g) {
    var trackings = g.rows.map(function(r) { return r['Tracking ID']; });
    var visible = trackings.slice(0, MAX_TRACKINGS_PER_ROUTE);
    var overflow = trackings.length - visible.length;
    var idsText = visible.join(', ');
    if (overflow > 0) idsText += '... +' + overflow;
    return '*Route `' + g.route + '`* (' + g.rows.length + '): ' + idsText;
  });
  var footer = '\n\n📋 _Dettagli completi (Address, City) nel file Excel allegato._';
  return { text: intro + separator + compactLines.join('\n') + footer + closing, mode: 'compact' };
}

function buildSlackPayload(text, webhookType, dspName, rowCount) {
  if (webhookType === 'workflow') {
    return { messaggio: text, dsp: dspName || '', numero_pacchi: rowCount || 0 };
  }
  return { text: text, mrkdwn: true };
}

function isRetriableStatus(status) {
  return status && RETRY_STATUS_CODES.includes(Number(status));
}

/**
 * Invio a Slack tramite Proxy (Cloudflare Worker / Supabase / Netlify)
 * Gestisce tutti i casi edge: proxy down, Slack down, JSON invalido, timeout
 */
async function sendToSlackWithRetry(webhookUrl, webhookType, text, dspName, rowCount) {
  var payload = buildSlackPayload(text, webhookType, dspName, rowCount);
  var lastError = null;
  var lastStatus = null;
  var attempts = 0;

  // Verifica che il proxy sia configurato
  if (typeof SLACK_PROXY_URL === 'undefined' || !SLACK_PROXY_URL) {
    return {
      success: false,
      httpStatus: null,
      error: 'SLACK_PROXY_URL non configurato in config.js',
      attempts: 0
    };
  }

  for (var attempt = 1; attempt <= MAX_RETRY_ATTEMPTS; attempt++) {
    attempts = attempt;

    try {
      // ─── Headers ───
      var headers = { 'Content-Type': 'application/json' };
      if (typeof SLACK_PROXY_SECRET !== 'undefined' && SLACK_PROXY_SECRET) {
        headers['Authorization'] = 'Bearer ' + SLACK_PROXY_SECRET;
      }

      // ─── Fetch al proxy ───
      var proxyResponse = await fetch(SLACK_PROXY_URL, {
        method: 'POST',
        headers: headers,
        body: JSON.stringify({
          webhookUrl: webhookUrl,
          payload: payload
        })
      });

      // ─── Il proxy stesso ha fallito (non Slack) ───
      if (!proxyResponse.ok && proxyResponse.status >= 500) {
        lastError = 'Proxy error: HTTP ' + proxyResponse.status;
        lastStatus = proxyResponse.status;

        if (attempt < MAX_RETRY_ATTEMPTS) {
          var proxyDelay = RETRY_BASE_DELAY_MS * Math.pow(2, attempt - 1);
          console.warn('[Proxy] Error ' + proxyResponse.status + ' — retry ' + attempt + '/' + MAX_RETRY_ATTEMPTS + ' in ' + proxyDelay + 'ms');
          await sleep(proxyDelay);
          continue;
        }
        break;
      }

      // ─── Parse risposta proxy ───
      var responseText = '';
      try {
        responseText = await proxyResponse.text();
      } catch (e) {
        responseText = '';
      }

      var result = null;
      try {
        result = JSON.parse(responseText);
      } catch (e) {
        // Il proxy non ha ritornato JSON valido
        // Potrebbe essere "ok" diretto da Slack (se proxy mal configurato)
        if (responseText === 'ok' || proxyResponse.ok) {
          return {
            success: true,
            httpStatus: proxyResponse.status,
            error: null,
            attempts: attempts
          };
        }
        return {
          success: false,
          httpStatus: proxyResponse.status,
          error: 'Proxy returned non-JSON: ' + responseText.substring(0, 100),
          attempts: attempts
        };
      }

      // ─── Estrai status Slack dalla risposta proxy ───
      // Il proxy ritorna: { ok: bool, status: number, body: string }
      var slackOk = result.ok === true;
      var slackStatus = result.status || result.statusCode || proxyResponse.status;
      var slackBody = result.body || result.message || '';

      lastStatus = slackStatus;

      // ─── Successo Slack ───
      if (slackOk) {
        return {
          success: true,
          httpStatus: slackStatus,
          error: null,
          attempts: attempts
        };
      }

      // ─── Errore proxy-level (400 = bad request nostro) ───
      if (result.error && !result.status) {
        return {
          success: false,
          httpStatus: proxyResponse.status,
          error: 'Proxy: ' + result.error,
          attempts: attempts
        };
      }

      // ─── Errore Slack non retriable ───
      if (slackStatus && !isRetriableStatus(slackStatus)) {
        return {
          success: false,
          httpStatus: slackStatus,
          error: 'Slack HTTP ' + slackStatus + (slackBody ? ': ' + String(slackBody).substring(0, 200) : ''),
          attempts: attempts
        };
      }

      // ─── Errore Slack retriable ───
      lastError = 'Slack HTTP ' + (slackStatus || 'unknown');
      if (attempt < MAX_RETRY_ATTEMPTS) {
        var delay = RETRY_BASE_DELAY_MS * Math.pow(2, attempt - 1);
        console.warn('[Slack] Retriable error ' + slackStatus + ' — retry ' + attempt + '/' + MAX_RETRY_ATTEMPTS + ' in ' + delay + 'ms');
        await sleep(delay);
      }

    } catch (networkError) {
      // ─── Errore di rete (proxy non raggiungibile) ───
      lastError = 'Network: ' + (networkError.message || 'fetch failed');
      lastStatus = null;

      if (attempt < MAX_RETRY_ATTEMPTS) {
        var netDelay = RETRY_BASE_DELAY_MS * Math.pow(2, attempt - 1);
        console.warn('[Network] Error — retry ' + attempt + '/' + MAX_RETRY_ATTEMPTS + ' in ' + netDelay + 'ms');
        await sleep(netDelay);
      }
    }
  }

  return {
    success: false,
    httpStatus: lastStatus || null,
    error: lastError || 'Max retry raggiunto (' + MAX_RETRY_ATTEMPTS + ' tentativi)',
    attempts: attempts
  };
}