/* ============================================================
   SLACK - Template messaggi + invio con retry
============================================================ */

function groupByDriverSorted(rows) {
  const groups = {};
  rows.forEach(r => {
    const driver = (r['Driver Id'] || '').trim() || UNKNOWN_DRIVER_LABEL;
    if (!groups[driver]) groups[driver] = [];
    groups[driver].push(r);
  });
  return Object.keys(groups)
    .map(driver => ({ driver, rows: groups[driver] }))
    .sort((a, b) => {
      if (b.rows.length !== a.rows.length) return b.rows.length - a.rows.length;
      return a.driver.localeCompare(b.driver);
    });
}

function buildSlackText(dsp, rows) {
  const yesterday = getYesterdayString();
  const closing = `\n\nGrazie e Buon Lavoro! 🚚`;

  if (!rows || rows.length === 0) {
    return {
      text: `Buongiorno, non ci risultano pacchi Missing relativi a ieri (${yesterday}).${closing}`,
      mode: 'empty'
    };
  }

  const intro = `Buongiorno, trovate di seguito i *${rows.length}* pacchi usciti su strada il ${yesterday} e non rientrati al debrief o riprocessati oggi.\nVi invitiamo a rispondere quanto prima.`;

  const driverGroups = groupByDriverSorted(rows);

  if (rows.length <= HYBRID_THRESHOLD) {
    const sections = driverGroups.map(g => {
      const pluralLabel = g.rows.length === 1 ? 'pacco' : 'pacchi';
      const header = `👤 Driver: \`${g.driver}\` (${g.rows.length} ${pluralLabel})`;
      const lines = g.rows.map(r => {
        return `  • \`${r['Tracking ID']}\` | Route: *${r['Route Code']}* | ${r['Address']} — ${r['City']}`;
      });
      return `${header}\n${lines.join('\n')}`;
    });
    const body = sections.join('\n\n');
    return {
      text: `${intro}\n─────────────────────────────────────\n\n${body}${closing}`,
      mode: 'detailed'
    };
  }

  const compactLines = driverGroups.map(g => {
    const trackings = g.rows.map(r => r['Tracking ID']);
    const visible = trackings.slice(0, MAX_TRACKINGS_PER_DRIVER);
    const overflow = trackings.length - visible.length;
    let idsText = visible.join(', ');
    if (overflow > 0) idsText += `... +${overflow}`;
    return `*Driver \`${g.driver}\`* (${g.rows.length}): ${idsText}`;
  });
  const compactBody = compactLines.join('\n');
  const footer = `\n\n📋 _Dettagli completi (Route, Address, City) nel file Excel allegato._`;
  return {
    text: `${intro}\n─────────────────────────────────────\n${compactBody}${footer}${closing}`,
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
        headers: { 'Content-Type': 'text/plain' },  // ⚠️ Evita preflight
        body: JSON.stringify(payload)
      });

      lastStatus = response.status;

      if (response.ok) {
        return { success: true, httpStatus: response.status, attempts: attempt, error: null };
      }

      if (isRetriableStatus(response.status) && attempt < MAX_RETRY_ATTEMPTS) {
        const retryAfter = response.headers.get('Retry-After');
        const baseDelay = RETRY_BASE_DELAY_MS * Math.pow(2, attempt - 1);
        const delay = retryAfter ? Math.min(parseInt(retryAfter) * 1000, 30000) : baseDelay;
        console.warn(`⏳ Tentativo ${attempt}/${MAX_RETRY_ATTEMPTS} fallito (${response.status}). Retry in ${delay}ms...`);
        await sleep(delay);
        continue;
      }

      let errorBody = '';
      try { errorBody = await response.text(); } catch (e) {}
      lastError = `HTTP ${response.status}: ${errorBody.substring(0, 200) || response.statusText}`;
      break;

    } catch (err) {
      lastError = `Network: ${err.message}`;
      lastStatus = null;
      if (attempt < MAX_RETRY_ATTEMPTS) {
        const delay = RETRY_BASE_DELAY_MS * Math.pow(2, attempt - 1);
        console.warn(`⏳ Errore rete tentativo ${attempt}/${MAX_RETRY_ATTEMPTS}: ${err.message}. Retry in ${delay}ms...`);
        await sleep(delay);
        continue;
      }
    }
  }

  return {
    success: false,
    httpStatus: lastStatus,
    attempts: attempts,
    error: lastError || 'Errore sconosciuto'
  };
}