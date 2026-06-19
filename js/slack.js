/* ============================================================
   SLACK - Template messaggi + invio con retry
   v4.0 — Route-based grouping (no Driver Id)
============================================================ */

function groupByRouteSorted(rows) {
  const groups = {};
  rows.forEach(r => {
    const route = (r['Route Code'] || '').trim() || UNKNOWN_ROUTE_LABEL;
    if (!groups[route]) groups[route] = [];
    groups[route].push(r);
  });
  return Object.keys(groups)
    .map(route => ({ route, rows: groups[route] }))
    .sort((a, b) => {
      if (b.rows.length !== a.rows.length) return b.rows.length - a.rows.length;
      return a.route.localeCompare(b.route);
    });
}

function buildSlackText(dsp, rows) {
  const yesterday = getYesterdayString();
  const closing = '\n\nGrazie e Buon Lavoro! 🚚';

  // Caso: nessun pacco missing
  if (!rows || rows.length === 0) {
    return {
      text: 'Buongiorno, non ci risultano pacchi Missing relativi a ieri (' + yesterday + ').' + closing,
      mode: 'empty'
    };
  }

  const intro = 'Buongiorno, trovate di seguito i *' + rows.length + '* pacchi usciti su strada il ' + yesterday + ' e non rientrati al debrief o riprocessati oggi.\nVi invitiamo a rispondere quanto prima.';
  const separator = '\n─────────────────────────────────────\n';

  const routeGroups = groupByRouteSorted(rows);

  // Caso: formato DETTAGLIATO (pochi pacchi)
  if (rows.length <= HYBRID_THRESHOLD) {
    const sections = routeGroups.map(g => {
      const pluralLabel = g.rows.length === 1 ? 'pacco' : 'pacchi';
      const header = '🚛 Route: *' + g.route + '* (' + g.rows.length + ' ' + pluralLabel + ')';
      const lines = g.rows.map(r => {
        return '  • `' + r['Tracking ID'] + '` | ' + r['Address'] + ' — ' + r['City'];
      });
      return header + '\n' + lines.join('\n');
    });
    const body = sections.join('\n\n');
    return {
      text: intro + separator + '\n' + body + closing,
      mode: 'detailed'
    };
  }

  // Caso: formato COMPATTO (molti pacchi)
  const compactLines = routeGroups.map(g => {
    const trackings = g.rows.map(r => r['Tracking ID']);
    const visible = trackings.slice(0, MAX_TRACKINGS_PER_ROUTE);
    const overflow = trackings.length - visible.length;
    let idsText = visible.join(', ');
    if (overflow > 0) idsText += '... +' + overflow;
    return '*Route `' + g.route + '`* (' + g.rows.length + '): ' + idsText;
  });
  const compactBody = compactLines.join('\n');
  const footer = '\n\n📋 _Dettagli completi (Address, City) nel file Excel allegato._';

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

async function sendToSlackWithRetry(webhookUrl, webhookType, text, dspName, rowCount) {
  const payload = buildSlackPayload(text, webhookType, dspName, rowCount);
  let lastError = null;
  let lastStatus = null;
  let attempts = 0;

  for (let attempt = 1; attempt <= MAX_RETRY_ATTEMPTS; attempt++) {
    attempts = attempt;
    try {
      const response = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      lastStatus = response.status;

      if (response.ok) {
        return {
          success: true,
          httpStatus: response.status,
          error: null,
          attempts: attempts
        };
      }

      // Non-retriable error
      if (!isRetriableStatus(response.status)) {
        let errorText = '';
        try { errorText = await response.text(); } catch (e) {}
        return {
          success: false,
          httpStatus: response.status,
          error: 'HTTP ' + response.status + (errorText ? ': ' + errorText.substring(0, 200) : ''),
          attempts: attempts
        };
      }

      // Retriable error — wait before next attempt
      lastError = 'HTTP ' + response.status;
      if (attempt < MAX_RETRY_ATTEMPTS) {
        const delay = RETRY_BASE_DELAY_MS * Math.pow(2, attempt - 1);
        console.warn('Slack retry ' + attempt + '/' + MAX_RETRY_ATTEMPTS + ' — waiting ' + delay + 'ms (HTTP ' + response.status + ')');
        await sleep(delay);
      }

    } catch (networkError) {
      lastError = networkError.message || 'Network error';
      lastStatus = null;

      if (attempt < MAX_RETRY_ATTEMPTS) {
        const delay = RETRY_BASE_DELAY_MS * Math.pow(2, attempt - 1);
        console.warn('Slack retry ' + attempt + '/' + MAX_RETRY_ATTEMPTS + ' — network error, waiting ' + delay + 'ms');
        await sleep(delay);
      }
    }
  }

  // All attempts failed
  return {
    success: false,
    httpStatus: lastStatus,
    error: lastError || 'Max retry raggiunto',
    attempts: attempts
  };
}