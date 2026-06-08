/* ============================================================
   REALTIME - Subscription live al log invii via Supabase
============================================================ */

const RT_STATE = {
  channel: null,
  status: 'idle',
  newEntriesCount: 0,
  newEntryIds: new Set(),
  ownClientId: crypto.randomUUID(),
  toastEnabled: true
};

function startRealtimeSync() {
  if (RT_STATE.channel) return;

  updateRtIndicator('connecting', 'Connessione live...');

  RT_STATE.channel = supabaseClient
    .channel('send_log_changes')
    .on('postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'send_log' },
      handleRealtimeInsert
    )
    .on('postgres_changes',
      { event: 'DELETE', schema: 'public', table: 'send_log' },
      handleRealtimeDelete
    )
    .subscribe((status) => {
      console.log('Realtime status:', status);
      if (status === 'SUBSCRIBED') {
        updateRtIndicator('connected', 'Live attivo');
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        updateRtIndicator('disconnected', '⚠️ Disconnesso');
        setTimeout(() => {
          if (RT_STATE.status === 'disconnected') {
            stopRealtimeSync();
            startRealtimeSync();
          }
        }, 5000);
      } else if (status === 'CLOSED') {
        updateRtIndicator('disconnected', 'Connessione chiusa');
      }
    });
}

function stopRealtimeSync() {
  if (RT_STATE.channel) {
    supabaseClient.removeChannel(RT_STATE.channel);
    RT_STATE.channel = null;
    RT_STATE.status = 'idle';
  }
}

function handleRealtimeInsert(payload) {
  const row = payload.new;
  if (!row) return;

  const entry = {
    id: row.id,
    timestamp: row.timestamp,
    dsp: row.dsp,
    webhookType: row.webhook_type,
    status: row.status,
    httpStatus: row.http_status,
    error: row.error,
    rowCount: row.row_count,
    formatMode: row.format_mode,
    mode: row.mode,
    attempts: row.attempts,
    charCount: row.char_count,
    messagePreview: row.message_preview || ''
  };

  if (window.sendLogCache.some(l => l.id === entry.id)) return;

  window.sendLogCache.unshift(entry);
  if (window.sendLogCache.length > MAX_SEND_LOG) {
    window.sendLogCache = window.sendLogCache.slice(0, MAX_SEND_LOG);
  }

  RT_STATE.newEntryIds.add(entry.id);

  const isOnLogPage = document.getElementById('page-log').classList.contains('active');

  if (isOnLogPage) {
    renderSendLog();
    setTimeout(() => {
      const el = document.querySelector(`button[data-log-action="view"][data-id="${entry.id}"]`);
      if (el) {
        const item = el.closest('.history-item');
        if (item) {
          item.classList.add('rt-new');
          setTimeout(() => item.classList.remove('rt-new'), 2000);
        }
      }
    }, 100);
    drawTimelineChart();
  } else {
    RT_STATE.newEntriesCount++;
    updateRtCounter();
    if (RT_STATE.toastEnabled) {
      const icon = entry.status === 'success' ? '✅' : '❌';
      showToast(`${icon} Nuovo invio: ${entry.dsp} (live)`, 2500);
    }
  }
}

function handleRealtimeDelete(payload) {
  const oldRow = payload.old;
  if (!oldRow || !oldRow.id) return;

  const idx = window.sendLogCache.findIndex(l => l.id === oldRow.id);
  if (idx === -1) return;

  window.sendLogCache.splice(idx, 1);

  if (document.getElementById('page-log').classList.contains('active')) {
    renderSendLog();
    showToast(`🗑️ Voce eliminata (live sync)`, 2000);
  }
}

function updateRtIndicator(status, label) {
  RT_STATE.status = status;
  const dot = document.getElementById('rtDot');
  const lbl = document.getElementById('rtLabel');
  if (!dot || !lbl) return;

  dot.classList.remove('connecting', 'connected', 'disconnected');
  if (status !== 'idle') dot.classList.add(status);
  lbl.textContent = label;
}

function updateRtCounter() {
  const counter = document.getElementById('rtCounter');
  const count = document.getElementById('rtNewCount');
  if (!counter || !count) return;

  if (RT_STATE.newEntriesCount > 0) {
    counter.style.display = 'inline-flex';
    count.textContent = RT_STATE.newEntriesCount;
  } else {
    counter.style.display = 'none';
  }
}

function setupRtCounterClick() {
  const counter = document.getElementById('rtCounter');
  if (!counter) return;
  counter.addEventListener('click', function() {
    document.querySelector('.tab[data-page="page-log"]').click();
  });
}

function resetRtCounter() {
  RT_STATE.newEntriesCount = 0;
  updateRtCounter();
}

window.addEventListener('online', () => {
  console.log('🌐 Browser online — riconnessione realtime');
  if (RT_STATE.status === 'disconnected') {
    stopRealtimeSync();
    setTimeout(startRealtimeSync, 500);
  }
});

window.addEventListener('offline', () => {
  console.log('🌐 Browser offline');
  updateRtIndicator('disconnected', '🔌 Offline');
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    RT_STATE.toastEnabled = false;
  } else {
    RT_STATE.toastEnabled = true;
    if (document.getElementById('page-log').classList.contains('active')) {
      renderSendLog();
    }
  }
});

window.addEventListener('beforeunload', () => {
  stopRealtimeSync();
});