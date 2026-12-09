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

  function errorStatus(err) { return err && (err.status || err.statusCode || 0); }

  function handleAuthError(err) {
    if (errorStatus(err) === 401) {
      window.location.href = '/login?next=' + encodeURIComponent('/admin/inbox');
      return true;
    }
    return false;
  }

  function hasVietnamese(text) {
    return /[àáâãèéêìíòóôõùúýăđĩũơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i.test(String(text || ''));
  }

  function humanizeError(err, fallback) {
    var raw = String((err && err.message) || '').trim();
    if (hasVietnamese(raw)) return raw;
    var lower = raw.toLowerCase();
    if (/chua dang nhap|chưa đăng nhập|unauthorized/.test(lower)) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
    if (/khong co quyen|không có quyền|forbidden/.test(lower)) return 'Bạn không có quyền thực hiện thao tác này.';
    if (/khong tim thay hoi thoai|không tìm thấy hội thoại|not found/.test(lower)) return 'Không tìm thấy hội thoại.';
    if (/khong duoc de trong|không được để trống/.test(lower)) return 'Nội dung tin nhắn không được để trống.';
    if (/qua nhanh|quá nhanh/.test(lower)) return 'Bạn gửi tin nhắn quá nhanh. Vui lòng thử lại sau.';
    if (/llm chua duoc bat|llm chưa được bật/.test(lower)) return 'Gợi ý trả lời chưa được bật.';
    if (raw) return fallback || 'Có lỗi xảy ra. Vui lòng thử lại.';
    return fallback || 'Có lỗi xảy ra. Vui lòng thử lại.';
  }

  function refreshListItem(id, preview) {
    if (!id) return;
    var item = document.querySelector('.inbox-item[data-conversation-id="' + CSS.escape(String(id)) + '"]');
    if (!item) return;
    var previewEl = item.querySelector('.inbox-item-preview');
    if (previewEl && preview) previewEl.textContent = preview;
    var unread = item.querySelector('.inbox-unread');
    if (unread) unread.remove();
    var badge = item.querySelector('.badge');
    if (badge) {
      badge.className = 'badge badge-soft';
      badge.textContent = 'Đang xử lý';
    }
  }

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
      if (handleAuthError(err)) return;
      subEl.textContent = humanizeError(err, 'Không thể tải hội thoại.');
    });
  }

  function postAction(action) {
    var client = api(); if (!client || !currentId) return;
    return client.post('/api/admin/chat/conversations/' + encodeURIComponent(currentId) + '/' + action, {}).then(function () {
      loadConversation(currentId);
    }).catch(function (err) {
      if (handleAuthError(err)) return;
      if (hintEl) hintEl.textContent = humanizeError(err, 'Có lỗi xảy ra.');
    });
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
        }).catch(function (err) {
          if (handleAuthError(err)) return;
          if (hintEl) hintEl.textContent = humanizeError(err, 'Không tạo được gợi ý.');
        })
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
      var client = api();
      if (!client || !replyText) return;
      if (!currentId) {
        if (hintEl) hintEl.textContent = 'Hãy chọn một hội thoại trước';
        return;
      }
      var text = replyText.value.trim();
      if (!text) {
        if (hintEl) hintEl.textContent = 'Vui lòng nhập nội dung trả lời.';
        return;
      }
      sendBtn.disabled = true;
      if (hintEl) hintEl.textContent = '';
      var conversationId = currentId;
      client.post('/api/admin/chat/conversations/' + encodeURIComponent(conversationId) + '/reply', { text: text }).then(function () {
        replyText.value = '';
        clearInboxDraft(conversationId);
        refreshListItem(conversationId, text.length > 120 ? text.slice(0, 117) + '...' : text);
        loadConversation(conversationId);
      }).catch(function (err) {
        if (handleAuthError(err)) return;
        if (hintEl) hintEl.textContent = humanizeError(err, 'Không gửi được.');
      })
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
  // Chọn đúng hội thoại khi mở từ thông báo (/admin/inbox?c=<conversationId>).
  function openConversationFromQuery() {
    try {
      var params = new URLSearchParams(window.location.search);
      var id = params.get('c') || params.get('conversation') || '';
      if (id) loadConversation(id);
    } catch (e) {}
  }

  openConversationFromQuery();
})();
