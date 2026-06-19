/* ============================================================
   REALTIME - Subscription live al log invii via Supabase
============================================================ */

var RT_STATE = {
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
    .subscribe(function(status) {
      console.log('Realtime status:', status);
      if (status === 'SUBSCRIBED') {
        updateRtIndicator('connected', 'Live attivo');
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        updateRtIndicator('disconnected', '⚠️ Disconnesso');
        setTimeout(function() {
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
  var row = payload.new;
  if (!row) return;

  var entry = {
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
    messagePreview: row.message_preview || '',
    createdBy: row.created_by || null
  };

  if (window.sendLogCache.some(function(l) { return l.id === entry.id; })) return;

  window.sendLogCache.unshift(entry);
  if (window.sendLogCache.length > MAX_SEND_LOG) {
    window.sendLogCache = window.sendLogCache.slice(0, MAX_SEND_LOG);
  }

  RT_STATE.newEntryIds.add(entry.id);

  var isOnLogPage = document.getElementById('page-log').classList.contains('active');

  if (isOnLogPage) {
    renderSendLog();
    drawTimelineChart();
  } else {
    RT_STATE.newEntriesCount++;
    updateRtCounter();
    if (RT_STATE.toastEnabled) {
      var icon = entry.status === 'success' ? '✅' : '❌';
      var byUser = entry.createdBy ? ' da ' + entry.createdBy : '';
      showToast(icon + ' Nuovo invio: ' + entry.dsp + byUser + ' (live)', 2500);
    }
  }
}

function handleRealtimeDelete(payload) {
  var oldRow = payload.old;
  if (!oldRow || !oldRow.id) return;

  var idx = window.sendLogCache.findIndex(function(l) { return l.id === oldRow.id; });
  if (idx === -1) return;

  window.sendLogCache.splice(idx, 1);

  if (document.getElementById('page-log').classList.contains('active')) {
    renderSendLog();
    showToast('🗑️ Voce eliminata (live sync)', 2000);
  }
}

function updateRtIndicator(status, label) {
  RT_STATE.status = status;
  var dot = document.getElementById('rtDot');
  var lbl = document.getElementById('rtLabel');
  if (!dot || !lbl) return;

  dot.classList.remove('connecting', 'connected', 'disconnected');
  if (status !== 'idle') dot.classList.add(status);
  lbl.textContent = label;
}

function updateRtCounter() {
  var counter = document.getElementById('rtCounter');
  var count = document.getElementById('rtNewCount');
  if (!counter || !count) return;

  if (RT_STATE.newEntriesCount > 0) {
    counter.style.display = 'inline-flex';
    count.textContent = RT_STATE.newEntriesCount;
  } else {
    counter.style.display = 'none';
  }
}

function setupRtCounterClick() {
  var counter = document.getElementById('rtCounter');
  if (!counter) return;
  counter.addEventListener('click', function() {
    document.querySelector('.tab[data-page="page-log"]').click();
  });
}

function resetRtCounter() {
  RT_STATE.newEntriesCount = 0;
  updateRtCounter();
}

window.addEventListener('online', function() {
  console.log('🌐 Browser online — riconnessione realtime');
  if (RT_STATE.status === 'disconnected') {
    stopRealtimeSync();
    setTimeout(startRealtimeSync, 500);
  }
});

window.addEventListener('offline', function() {
  console.log('🌐 Browser offline');
  updateRtIndicator('disconnected', '🔌 Offline');
});

document.addEventListener('visibilitychange', function() {
  if (document.hidden) {
    RT_STATE.toastEnabled = false;
  } else {
    RT_STATE.toastEnabled = true;
    if (document.getElementById('page-log').classList.contains('active')) {
      renderSendLog();
    }
  }
});

window.addEventListener('beforeunload', function() {
  stopRealtimeSync();
});