/* ============================================================
   SLACK - Template messaggi + invio via Cloudflare Worker Proxy
   v4.1 — Route-based grouping, CORS fix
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

  // Formato DETTAGLIATO
  if (rows.length <= HYBRID_THRESHOLD) {
    var sections = routeGroups.map(function(g) {
      var pluralLabel = g.rows.length === 1 ? 'pacco' : 'pacchi';
      var header = '🚛 Route: *' + g.route + '* (' + g.rows.length + ' ' + pluralLabel + ')';
      var lines = g.rows.map(function(r) {
        return '  • `' + r['Tracking ID'] + '` | ' + r['Address'] + ' — ' + r['City'];
      });
      return header + '\n' + lines.join('\n');
    });
    var body = sections.join('\n\n');
    return {
      text: intro + separator + '\n' + body + closing,
      mode: 'detailed'
    };
  }

  // Formato COMPATTO
  var compactLines = routeGroups.map(function(g) {
    var trackings = g.rows.map(function(r) { return r['Tracking ID']; });
    var visible = trackings.slice(0, MAX_TRACKINGS_PER_ROUTE);
    var overflow = trackings.length - visible.length;
    var idsText = visible.join(', ');
    if (overflow > 0) idsText += '... +' + overflow;
    return '*Route `' + g.route + '`* (' + g.rows.length + '): ' + idsText;
  });
  var compactBody = compactLines.join('\n');
  var footer = '\n\n📋 _Dettagli completi (Address, City) nel file Excel allegato._';

  return {
    text: intro + separator + compactBody + footer + closing,
    mode: 'compact'
  };
}

function buildSlackPayload(text, webhookType, dspName, rowCount) {
  if (webhookType === 'workflow') {
    return {
      messaggio: text,
      dsp: dspName || '',
      numero_pacchi: rowCount || 0
    };
  }
  return { text: text, mrkdwn: true };
}

function isRetriableStatus(status) {
  return RETRY_STATUS_CODES.includes(status);
}

/* ============================================================
   INVIO VIA CLOUDFLARE WORKER PROXY
   Browser → Cloudflare Worker → Slack (no CORS)
============================================================ */

async function sendToSlackWithRetry(webhookUrl, webhookType, text, dspName, rowCount) {
  var payload = buildSlackPayload(text, webhookType, dspName, rowCount);
  var lastError = null;
  var lastStatus = null;
  var attempts = 0;

  for (var attempt = 1; attempt <= MAX_RETRY_ATTEMPTS; attempt++) {
    attempts = attempt;
    try {
      var response = await fetch(SLACK_PROXY_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          webhookUrl: webhookUrl,
          payload: payload
        })
      });

      // Proxy stesso in errore (5xx)
      if (!response.ok && response.status >= 500) {
        lastError = 'Proxy error HTTP ' + response.status;
        lastStatus = response.status;
        if (attempt < MAX_RETRY_ATTEMPTS) {
          var proxyDelay = RETRY_BASE_DELAY_MS * Math.pow(2, attempt - 1);
          console.warn('Proxy retry ' + attempt + '/' + MAX_RETRY_ATTEMPTS + ' — waiting ' + proxyDelay + 'ms');
          await sleep(proxyDelay);
          continue;
        }
        return { success: false, httpStatus: lastStatus, error: lastError, attempts: attempts };
      }

      var result;
      try {
        result = await response.json();
      } catch (parseErr) {
        return {
          success: false,
          httpStatus: response.status,
          error: 'Risposta proxy non valida',
          attempts: attempts
        };
      }

      // Errore di validazione dal proxy
      if (result.error && !result.status) {
        return {
          success: false,
          httpStatus: response.status,
          error: result.error,
          attempts: attempts
        };
      }

      lastStatus = result.status || response.status;

      // Slack OK
      if (result.ok) {
        return { success: true, httpStatus: result.status, error: null, attempts: attempts };
      }

      // Slack errore non retriable
      if (!isRetriableStatus(result.status)) {
        return {
          success: false,
          httpStatus: result.status,
          error: 'HTTP ' + result.status + (result.body ? ': ' + String(result.body).substring(0, 200) : ''),
          attempts: attempts
        };
      }

      // Retriable — aspetta e riprova
      lastError = 'HTTP ' + result.status;
      if (attempt < MAX_RETRY_ATTEMPTS) {
        var delay = RETRY_BASE_DELAY_MS * Math.pow(2, attempt - 1);
        console.warn('Slack retry ' + attempt + '/' + MAX_RETRY_ATTEMPTS + ' — waiting ' + delay + 'ms (HTTP ' + result.status + ')');
        await sleep(delay);
      }

    } catch (networkError) {
      lastError = networkError.message || 'Network error';
      lastStatus = null;
      if (attempt < MAX_RETRY_ATTEMPTS) {
        var netDelay = RETRY_BASE_DELAY_MS * Math.pow(2, attempt - 1);
        console.warn('Network retry ' + attempt + '/' + MAX_RETRY_ATTEMPTS + ' — waiting ' + netDelay + 'ms');
        await sleep(netDelay);
      }
    }
  }

  return {
    success: false,
    httpStatus: lastStatus,
    error: lastError || 'Max retry raggiunto',
    attempts: attempts
  };
}