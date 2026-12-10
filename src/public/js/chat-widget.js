(function () {
  'use strict';
  var es = null;
  var loaded = false;
  var unread = 0;
  var lastTs = null;
  var oldestTs = null;
  var historyDone = true;
  var historyLoading = false;
  var HISTORY_LIMIT = 50;
  var lastQuickReplies = [];

  var fab = document.getElementById('chat-fab');
  var fabMenu = document.getElementById('chat-fab-menu');
  var openBtn = document.getElementById('chat-open-btn');
  var panel = document.getElementById('chat-panel');
  var closeBtn = document.getElementById('chat-panel-close');
  var messagesEl = document.getElementById('chat-messages');
  var form = document.getElementById('chat-form');
  var input = document.getElementById('chat-input');
  var sendBtn = document.getElementById('chat-send');
  var chatError = document.getElementById('chat-input-error');
  var typingEl = document.getElementById('chat-typing');
  var quickWrap = document.getElementById('chat-quick-replies');
  var badge = document.getElementById('chat-fab-badge');
  var titleEl = document.getElementById('chat-panel-title');
  var subEl = document.getElementById('chat-panel-sub');
  if (!fab || !panel) return;
  if (quickWrap) {
    var quickBtns = quickWrap.querySelectorAll('.chat-chip');
    lastQuickReplies = Array.prototype.map.call(quickBtns, function (b) { return { label: b.textContent, text: b.getAttribute('data-chat-quick') || b.textContent }; });
  }

  function api() { return window.ABMT && window.ABMT.api ? window.ABMT.api : null; }
  function csrf() { var m = document.cookie.match(/(?:^|; )csrfToken=([^;]+)/); return m ? decodeURIComponent(m[1]) : ''; }
  async function req(method, url, body) {
    var client = api();
    if (client && method === 'GET') return client.get(url);
    if (client && method === 'POST') return client.post(url, body || {});
    var opts = { method: method, credentials: 'same-origin', headers: { 'Accept': 'application/json', 'X-CSRF-Token': csrf() } };
    if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    var r = await fetch(url, opts);
    var d = await r.json().catch(function () { return {}; });
    if (!r.ok) throw d;
    return d;
  }

  function setBadge(n) {
    unread = Math.max(0, n || 0);
    if (!badge) return;
    badge.textContent = unread > 99 ? '99+' : String(unread);
    badge.hidden = unread <= 0;
  }

  function scrollBottom() { messagesEl.scrollTop = messagesEl.scrollHeight; }

  function setChatError(message) {
    if (chatError) {
      chatError.textContent = message || '';
      chatError.hidden = !message;
    }
    if (input) {
      input.classList.toggle('is-invalid', !!message);
      if (message) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
    }
  }

  function isProfanityError(error) {
    return Boolean(error && (error.code === 'PROFANITY' || (error.data && error.data.code === 'PROFANITY')));
  }

  function fmtTime(v) { if (!v) return ''; var d = new Date(v); if (isNaN(d.getTime())) return ''; return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }); }

  function appendTextWithLinks(container, text) {
    var s = String(text || '');
    var re = /(https?:\/\/[^\s]+|\/[a-zA-Z0-9][a-zA-Z0-9\-\/_?=&#%]*)/g;
    var allowedPrefixes = ['/products/', '/catalog', '/cart', '/account/orders/', '/account', '/notifications', '/orders'];
    var last = 0;
    var m;
    while ((m = re.exec(s))) {
      var val = m[0];
      var start = m.index;
      var before = start > 0 ? s.charAt(start - 1) : '';
      var boundaryOk = start === 0 || /\s|\(/.test(before);

      // Cắt dấu câu cuối link (.,;:!?) để không dính vào href/text.
      var trailing = '';
      while (val.length > 1 && /[.,;:!?)]+$/.test(val)) {
        trailing = val.slice(-1) + trailing;
        val = val.slice(0, -1);
      }

      if (start > last) container.appendChild(document.createTextNode(s.slice(last, start)));

      var isInternal = val.charAt(0) === '/';
      var isAllowedInternal = isInternal && !val.startsWith('//') && boundaryOk && allowedPrefixes.some(function (prefix) {
        return val === prefix || val.indexOf(prefix) === 0;
      });

      if (isAllowedInternal) {
        var a = document.createElement('a');
        a.href = val;
        a.textContent = val;
        a.className = 'chat-link';
        container.appendChild(a);
      } else {
        container.appendChild(document.createTextNode(val));
      }

      if (trailing) container.appendChild(document.createTextNode(trailing));
      last = start + m[0].length;
    }
    if (last < s.length) container.appendChild(document.createTextNode(s.slice(last)));
  }

  function renderProducts(container, products) {
    if (!Array.isArray(products) || !products.length) return;
    var wrap = document.createElement('div');
    wrap.className = 'chat-products';
    products.forEach(function (p) {
      var a = document.createElement('a');
      a.className = 'chat-product-card';
      a.href = p.link || '/catalog';
      var name = document.createElement('div'); name.className = 'chat-product-name'; name.textContent = p.name || 'Sản phẩm';
      var price = document.createElement('div'); price.className = 'chat-product-price'; price.textContent = (Number(p.price) || 0).toLocaleString('vi-VN') + 'đ';
      var stock = document.createElement('div'); stock.className = 'chat-product-stock'; stock.textContent = p.inStock ? 'Còn hàng' : 'Hết hàng';
      a.appendChild(name); a.appendChild(price); a.appendChild(stock);
      wrap.appendChild(a);
    });
    container.appendChild(wrap);
  }

  function renderMessage(msg) {
    var row = document.createElement('div');
    row.className = 'chat-msg is-' + (msg.senderType || 'system');
    var bubble = document.createElement('div');
    bubble.className = 'chat-bubble';
    appendTextWithLinks(bubble, msg.text || '');
    renderProducts(bubble, msg.meta && msg.meta.products);
    row.appendChild(bubble);
    var time = document.createElement('div');
    time.className = 'chat-msg-time';
    time.textContent = fmtTime(msg.createdAt);
    row.appendChild(time);
    messagesEl.appendChild(row);
    if (msg.meta && Array.isArray(msg.meta.quickReplies) && msg.meta.quickReplies.length) {
      renderQuickReplies(msg.meta.quickReplies);
    }
    return row;
  }

  function renderQuickReplies(items) {
    if (!quickWrap) return;
    lastQuickReplies = Array.isArray(items) ? items : [];
    quickWrap.innerHTML = '';
    (items || []).forEach(function (item) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chat-chip';
      btn.setAttribute('data-chat-quick', item.text || item.label || '');
      btn.textContent = item.label || item.text || '';
      quickWrap.appendChild(btn);
    });
  }

  function setStatus(status) {
    if (!titleEl || !subEl) return;
    if (status === 'waiting_admin') { titleEl.textContent = 'Đang chờ nhân viên'; subEl.textContent = 'Nhân viên sẽ phản hồi sớm nhất có thể.'; }
    else if (status === 'admin_active') { titleEl.textContent = 'Nhân viên đang hỗ trợ'; subEl.textContent = 'Bạn đang trò chuyện với nhân viên.'; }
    else if (status === 'closed') { titleEl.textContent = 'Hội thoại đã kết thúc'; subEl.textContent = 'Cảm ơn bạn đã trò chuyện. Bạn có thể mở lại khung chat nếu cần hỗ trợ.'; }
    else { titleEl.textContent = 'Chatbot đang hỗ trợ'; subEl.textContent = 'Trợ lý ABMT đang hỗ trợ.'; }
    if (quickWrap) {
      if (status === 'bot') renderQuickReplies(lastQuickReplies);
      else quickWrap.innerHTML = '';
    }
  }

  function messageTs(m) { return m && m.createdAt ? new Date(m.createdAt).getTime() : 0; }

  async function loadConversation(opts) {
    opts = opts || {};
    var incremental = !!opts.since;
    var older = !!opts.before;
    var url = '/api/chat/conversation';
    if (opts.since) url += (url.indexOf('?') >= 0 ? '&' : '?') + 'since=' + encodeURIComponent(opts.since);
    if (opts.before) url += (url.indexOf('?') >= 0 ? '&' : '?') + 'before=' + encodeURIComponent(opts.before);
    try {
      var res = await req('GET', url);
      var data = res && res.data ? res.data : {};
      var msgs = Array.isArray(data.messages) ? data.messages : [];
      if (older) {
        msgs.forEach(renderMessage);
        if (msgs.length) {
          oldestTs = msgs[0].createdAt;
          historyDone = msgs.length < HISTORY_LIMIT;
          var loadOlderBtn = document.getElementById('chat-load-older');
          if (loadOlderBtn) loadOlderBtn.hidden = historyDone;
        }
      } else if (incremental) {
        msgs.forEach(renderMessage);
        if (msgs.length) {
          lastTs = msgs[msgs.length - 1].createdAt;
          setBadge(0);
        }
      } else {
        messagesEl.innerHTML = '';
        lastTs = null;
        oldestTs = null;
        historyDone = true;
        if (!msgs.length) {
          var welcome = { senderType: 'bot', text: 'Xin chào bạn! Mình là trợ lý ABMT SHOP. Mình có thể giúp bạn tra cứu đơn hàng, tìm sản phẩm, hoặc tư vấn phí vận chuyển/đổi trả.', meta: { quickReplies: [{ label: 'Tra cứu đơn hàng', text: 'Tra cứu đơn hàng' }, { label: 'Phí vận chuyển', text: 'Phí vận chuyển' }, { label: 'Đổi trả', text: 'Chính sách đổi trả' }, { label: 'Gặp nhân viên', text: 'Gặp nhân viên' }] }, createdAt: new Date().toISOString() };
          renderMessage(welcome);
        } else {
          msgs.forEach(renderMessage);
        }
        if (msgs.length) {
          lastTs = msgs[msgs.length - 1].createdAt;
          oldestTs = msgs[0].createdAt;
          historyDone = msgs.length < HISTORY_LIMIT;
          var firstLoadOlderBtn = document.getElementById('chat-load-older');
          if (firstLoadOlderBtn) firstLoadOlderBtn.hidden = historyDone;
        }
      }
      if (data.conversation) setStatus(data.conversation.status);
      scrollBottom();
      loaded = true;
      setBadge(0);
    } catch (e) {
      messagesEl.innerHTML = '';
      var err = document.createElement('div'); err.className = 'chat-empty'; err.textContent = 'Không thể tải hội thoại. Vui lòng thử lại.'; messagesEl.appendChild(err);
    }
  }

  async function sendMessage(text) {
    var clean = String(text || '').trim();
    if (!clean) return;
    var originalValue = input.value || String(text || '');
    setChatError('');
    scrollBottom();
    typingEl.hidden = false;
    sendBtn.disabled = true;
    try {
      var res = await req('POST', '/api/chat/messages', { text: clean });
      var data = res && res.data ? res.data : {};
      var msgs = Array.isArray(data.messages) ? data.messages : [];
      input.value = '';
      renderMessage({ senderType: 'customer', text: clean, createdAt: new Date().toISOString() });
      // Phần trả lời khác; không render trùng customer message.
      msgs.forEach(function (m) { if (m.senderType !== 'customer') renderMessage(m); });
      if (msgs.length) { lastTs = msgs[msgs.length - 1].createdAt; }
      if (data.conversation) setStatus(data.conversation.status);
      clearDraft();
      scrollBottom();
    } catch (e) {
      input.value = originalValue || clean;
      saveDraft();
      if (isProfanityError(e)) {
        setChatError('Tin nhắn chứa từ ngữ không phù hợp. Vui lòng nhập lại.');
      } else {
        renderMessage({ senderType: 'system', text: (e && (e.message || e.error)) || 'Không gửi được tin nhắn. Vui lòng thử lại.', createdAt: new Date().toISOString() });
      }
    } finally {
      typingEl.hidden = true;
      sendBtn.disabled = false;
      input.focus();
    }
  }

  var CHAT_DRAFT_KEY = 'abmt-chat-draft';
  var CHAT_DRAFT_TTL_MS = 5 * 60 * 1000;
  function clearDraft() { try { localStorage.removeItem(CHAT_DRAFT_KEY); } catch (e) {} }
  function saveDraft() {
    try {
      var value = input.value || '';
      if (!value.trim()) { clearDraft(); return; }
      localStorage.setItem(CHAT_DRAFT_KEY, JSON.stringify({ value: value, savedAt: Date.now() }));
    } catch (e) {}
  }
  function loadDraft() {
    try {
      var raw = localStorage.getItem(CHAT_DRAFT_KEY);
      if (!raw || !input || input.value) return;
      var parsed = JSON.parse(raw);
      var savedAt = parsed && Number(parsed.savedAt) || 0;
      var value = parsed && typeof parsed.value === 'string' ? parsed.value : '';
      if (!savedAt || !value || savedAt + CHAT_DRAFT_TTL_MS < Date.now()) { clearDraft(); return; }
      input.value = value;
    } catch (e) { clearDraft(); }
  }

  function markChatRead() {
    setBadge(0);
    req('POST', '/api/chat/read', {}).then(function () {
      document.dispatchEvent(new Event('abmt:notifications-changed'));
    }).catch(function () {});
  }

    function applyUnlockMode() {
    var mode = '';
    var email = '';
    try {
      mode = sessionStorage.getItem('abmt_chat_mode') || '';
      email = sessionStorage.getItem('abmt_chat_email') || '';
    } catch (_) {}
    if (mode === 'unlock') {
      if (titleEl) titleEl.textContent = 'Y?u c?u m? kh?a t?i kho?n';
      if (subEl) subEl.textContent = 'H?y g?i email t?i kho?n b? kh?a v? n?i dung b?n c?n h? tr?.';
      if (input) input.placeholder = 'Nh?p email b? kh?a v? n?i dung c?n h? tr?...';
    }
    return { mode: mode, email: email };
  }

  window.ABMTChat = window.ABMTChat || {};
  window.ABMTChat.open = function(opts){
    opts = opts || {};
    try {
      if (opts.mode === 'unlock') {
        sessionStorage.setItem('abmt_chat_mode','unlock');
        sessionStorage.setItem('abmt_chat_email', opts.email || '');
      }
    } catch(_){}
    openPanel();
  };

  function openPanel() {
    panel.hidden = false;
    fabMenu.hidden = true;
    fab.setAttribute('aria-expanded', 'true');
    applyUnlockMode();
    if (!loaded) loadConversation();
    markChatRead();
    loadDraft();
    setTimeout(function () { if (input) input.focus(); }, 50);
  }
function closePanel() {
    panel.hidden = true;
    fab.setAttribute('aria-expanded', 'false');
  }

  fab.addEventListener('click', function () {
    if (!panel.hidden) { closePanel(); return; }
    if (fabMenu.hidden) { fabMenu.hidden = false; fab.setAttribute('aria-expanded', 'true'); }
    else { fabMenu.hidden = true; fab.setAttribute('aria-expanded', 'false'); }
  });
  if (openBtn) openBtn.addEventListener('click', function () { openPanel(); });
  if (closeBtn) closeBtn.addEventListener('click', closePanel);
  document.addEventListener('click', function (e) {
    var wrap = document.getElementById('chat-fab-wrap');
    if (wrap && !wrap.contains(e.target) && panel.hidden) { fabMenu.hidden = true; fab.setAttribute('aria-expanded', 'false'); }
  });
  document.addEventListener('keydown', function (e) {
    if ((e.key === 'Escape' || e.key === 'Esc') && !panel.hidden) { closePanel(); fab.focus(); }
  });

  form.addEventListener('submit', function (e) { e.preventDefault(); sendMessage(input.value); });
  input.addEventListener('input', function () { saveDraft(); setChatError(''); });
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(input.value); }
  });

  document.addEventListener('click', function (e) {
    var chip = e.target.closest('[data-chat-quick]');
    if (chip) {
      var text = chip.getAttribute('data-chat-quick') || chip.textContent;
      if (panel.hidden) openPanel();
      sendMessage(text);
      return;
    }
    var loadOlderBtn = document.getElementById('chat-load-older');
    if (loadOlderBtn && loadOlderBtn.contains(e.target)) {
      e.preventDefault();
      if (historyLoading || historyDone || !oldestTs) return;
      historyLoading = true;
      loadOlderBtn.hidden = true;
      loadConversation({ before: oldestTs }).then(function () { historyLoading = false; });
    }
  });

  // realtime
  function connect() {
    if (!window.EventSource) return;
    try {
      es = new EventSource('/api/chat/stream');
      es.addEventListener('chat_message', function (e) {
        try {
          var data = JSON.parse(e.data || '{}');
          var msg = data.message;
          if (!msg) return;
          if (msg.senderType === 'customer') return; // already rendered
          if (panel.hidden) { setBadge(unread + 1); loaded = false; return; }
          renderMessage(msg);
          scrollBottom();
          markChatRead();
        } catch (err) {}
      });
      es.addEventListener('chat_status', function (e) {
        try { var d = JSON.parse(e.data || '{}'); if (d.status) setStatus(d.status); } catch (err) {}
      });
    } catch (e) {}
  }

  // Tự mở khung chat khi được điều hướng từ thông báo tin nhắn (/?chat=open).
  function openFromQuery() {
    try {
      var url = new URL(window.location.href);
      if (url.searchParams.get('chat') !== 'open') return;
      url.searchParams.delete('chat');
      window.history.replaceState({}, '', url.pathname + (url.search || '') + (url.hash || ''));
      openPanel();
    } catch (e) {}
  }

  connect();
  openFromQuery();
})();
