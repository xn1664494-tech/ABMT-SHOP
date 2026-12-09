(function () {
  'use strict';
  var listEl = document.getElementById('inbox-list');
  var messagesEl = document.getElementById('inbox-messages');
  var infoEl = document.getElementById('inbox-customer-info');
  var actionsEl = document.getElementById('inbox-actions');
  var replyEl = document.getElementById('inbox-reply');
  var replyText = document.getElementById('inbox-reply-text');
  var sendBtn = document.getElementById('inbox-send');
  var titleEl = document.getElementById('inbox-chat-title');
  var subEl = document.getElementById('inbox-chat-sub');
  var hintEl = document.getElementById('inbox-reply-hint');
  var currentId = null;
  var es = null;

  function inboxDraftStorageKey(id) {
    var uid = (document.body && document.body.getAttribute('data-user-id')) || 'guest';
    return 'abmt:draft:v2:' + uid + ':admin-inbox-reply-' + String(id || '');
  }
  function saveInboxDraft(id) {
    if (!replyText || !id) return;
    try {
      var val = replyText.value || '';
      var key = inboxDraftStorageKey(id);
      if (val.trim()) localStorage.setItem(key, JSON.stringify({ version:2, savedAt:Date.now(), expiresAt:Date.now()+5*60*1000, data:{ value: val } }));
      else localStorage.removeItem(key);
    } catch (e) {}
  }
  function restoreInboxDraft(id) {
    if (!replyText) return;
    if (!id) { replyText.value = ''; return; }
    try {
      var rawKey = inboxDraftStorageKey(id);
      var raw = localStorage.getItem(rawKey);
      if (!raw) { replyText.value = ''; return; }
      var parsed = JSON.parse(raw);
      var savedAt = parsed && Number(parsed.savedAt) || 0;
      var expiresAt = parsed && Number(parsed.expiresAt) || 0;
      if (!savedAt || !expiresAt || expiresAt < Date.now() || savedAt + 5*60*1000 < Date.now()) {
        try { localStorage.removeItem(rawKey); } catch (removeError) {}
        replyText.value = '';
        return;
      }
      var val = parsed.data && parsed.data.value;
      replyText.value = typeof val === 'string' ? val : '';
    } catch (e) { replyText.value = ''; }
  }
  function clearInboxDraft(id) {
    if (!id) return;
    try { localStorage.removeItem(inboxDraftStorageKey(id)); } catch (e) {}
  }

  function api() { return window.ABMT && window.ABMT.api ? window.ABMT.api : null; }
  function esc(s) { return String(s == null ? '' : s); }
  function fmtTime(v) { if (!v) return ''; var d = new Date(v); return isNaN(d.getTime()) ? '' : d.toLocaleString('vi-VN'); }

  function renderMessages(items) {
    messagesEl.innerHTML = '';
    if (!items || !items.length) {
      var p = document.createElement('p'); p.className = 'adm-empty-item'; p.textContent = 'Chưa có tin nhắn.'; messagesEl.appendChild(p); return;
    }
    items.forEach(function (m) {
      var row = document.createElement('div');
      row.className = 'inbox-msg is-' + (m.senderType || 'system');
      var meta = document.createElement('div');
      meta.className = 'inbox-msg-meta';
      var who = m.senderType === 'customer' ? 'Khách' : (m.senderType === 'staff' ? 'Nhân viên' : (m.senderType === 'bot' ? 'Bot' : 'Hệ thống'));
      meta.textContent = who + ' · ' + fmtTime(m.createdAt);
      var bubble = document.createElement('div');
      bubble.className = 'inbox-msg-bubble';
      bubble.textContent = m.text || '';
      row.appendChild(meta);
      row.appendChild(bubble);
      messagesEl.appendChild(row);
    });
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function renderInfo(data) {
    infoEl.innerHTML = '';
    var c = data.conversation || {};
    var cust = c.customer;
    var dl = document.createElement('dl');
    dl.className = 'adm-dl';
    function addDtDd(dt, dd) {
      var d1 = document.createElement('dt'); d1.textContent = dt;
      var d2 = document.createElement('dd'); d2.textContent = dd || '—';
      dl.appendChild(d1); dl.appendChild(d2);
    }
    addDtDd('Tên', cust ? cust.name : 'Khách vãng lai');
    addDtDd('Email', cust ? cust.email : '—');
    addDtDd('Số điện thoại', cust ? cust.phone : '—');
    addDtDd('Trạng thái', c.status || '—');
    addDtDd('Mã đơn', c.orderCode || '—');
    infoEl.appendChild(dl);
    if (data.latestOrder) {
      var p = document.createElement('p');
      p.className = 'adm-hint';
      p.style.marginTop = '10px';
      var a = document.createElement('a');
      a.href = '/admin/orders/' + encodeURIComponent(data.latestOrder.code);
      a.textContent = 'Đơn gần nhất: ' + data.latestOrder.code;
      p.appendChild(a);
      infoEl.appendChild(p);
    }
  }

  function loadConversation(id) {
    var client = api(); if (!client || !id) return;
    currentId = String(id);
    Array.prototype.forEach.call(document.querySelectorAll('.inbox-item.is-selected'), function (el) { el.classList.remove('is-selected'); });
    var active = document.querySelector('.inbox-item[data-conversation-id="' + CSS.escape(currentId) + '"]');
    if (active) active.classList.add('is-selected');
    actionsEl.hidden = false;
    replyEl.hidden = false;
    titleEl.textContent = 'Hội thoại';
    subEl.textContent = 'Đang tải...';
    client.get('/api/admin/chat/conversations/' + encodeURIComponent(id)).then(function (res) {
      var data = res && res.data ? res.data : {};
      renderMessages(data.messages || []);
      renderInfo(data);
      var c = data.conversation || {};
      subEl.textContent = (c.status || '') + (c.customer && c.customer.name ? ' · ' + c.customer.name : '');
    }).catch(function (err) {
      subEl.textContent = (err && err.message) || 'Không thể tải hội thoại.';
    });
  }

  function postAction(action) {
    var client = api(); if (!client || !currentId) return;
    return client.post('/api/admin/chat/conversations/' + encodeURIComponent(currentId) + '/' + action, {}).then(function () {
      loadConversation(currentId);
    }).catch(function (err) { if (hintEl) hintEl.textContent = (err && err.message) || 'Có lỗi xảy ra.'; });
  }

  if (listEl) {
    listEl.addEventListener('click', function (e) {
      var item = e.target.closest('.inbox-item');
      if (!item) return;
      loadConversation(item.getAttribute('data-conversation-id'));
    });
  }

  Array.prototype.forEach.call(document.querySelectorAll('[data-inbox-action]'), function (btn) {
    btn.addEventListener('click', function () {
      var action = btn.getAttribute('data-inbox-action');
      if (action === 'suggest') {
        var client = api(); if (!client || !currentId) return;
        btn.disabled = true;
        client.post('/api/admin/chat/conversations/' + encodeURIComponent(currentId) + '/suggest', {}).then(function (res) {
          var text = res && res.data && res.data.suggestion ? res.data.suggestion : '';
          if (replyText) { replyText.value = text; replyText.focus(); }
        }).catch(function (err) { if (hintEl) hintEl.textContent = (err && err.message) || 'Không tạo được gợi ý.'; })
          .finally(function () { btn.disabled = false; });
        return;
      }
      if (action === 'close') {
        if (!window.confirm('Bạn có chắc muốn đóng hội thoại này? Khách sẽ không thể gửi tin nhắn mới sau khi đóng.')) return;
      }
      postAction(action);
    });
  });

  if (sendBtn) {
    sendBtn.addEventListener('click', function () {
      var client = api(); if (!client || !currentId || !replyText) return;
      var text = replyText.value.trim();
      if (!text) return;
      sendBtn.disabled = true;
      if (hintEl) hintEl.textContent = '';
      client.post('/api/admin/chat/conversations/' + encodeURIComponent(currentId) + '/reply', { text: text }).then(function () {
        replyText.value = '';
        clearInboxDraft(currentId);
        loadConversation(currentId);
      }).catch(function (err) { if (hintEl) hintEl.textContent = (err && err.message) || 'Không gửi được.'; })
        .finally(function () { sendBtn.disabled = false; });
    });
  }

  Array.prototype.forEach.call(document.querySelectorAll('[data-canned]'), function (btn) {
    btn.addEventListener('click', function () {
      if (replyText) { replyText.value = btn.getAttribute('data-canned') || ''; saveInboxDraft(currentId); replyText.focus(); }
    });
  });

  // realtime refresh
  if (window.EventSource) {
    try {
      es = new EventSource('/api/notifications/stream');
      es.addEventListener('chat_message', function (e) {
        try {
          var data = JSON.parse(e.data || '{}');
          if (data.conversationId && currentId && String(data.conversationId) === String(currentId)) loadConversation(currentId);
        } catch (err) {}
      });
      es.addEventListener('chat_status', function () {
        if (currentId) loadConversation(currentId);
      });
    } catch (e) {}
  }
})();
