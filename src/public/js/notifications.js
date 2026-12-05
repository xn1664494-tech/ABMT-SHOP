(function () {
  'use strict';

  var POLL_MS = 30000;
  var SSE_RETRY_MS = 5000;
  var pollTimer = null;
  var sse = null;
  var lastUnread = 0;
  var baseTitle = document.title.replace(/^\(\d+\+?\)\s*/, '');

  function api() {
    if (window.ABMT && window.ABMT.api) return window.ABMT.api;
    var base = '';
    function req(method, url, body) {
      var opts = { method: method, credentials: 'same-origin', headers: { 'Accept': 'application/json' } };
      var token = (document.cookie.match(/(?:^|; )csrfToken=([^;]+)/) || [])[1];
      if (token) opts.headers['X-CSRF-Token'] = decodeURIComponent(token);
      if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
      return fetch(base + url, opts).then(function (r) { return r.json().catch(function(){ return {}; }).then(function(d){ if(!r.ok) throw d; return d; }); });
    }
    return { get: function(url){ return req('GET', url); }, post: function(url, body){ return req('POST', url, body); } };
  }
  function esc(s) { return String(s == null ? '' : s); }
  function fmtTime(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var diff = Math.floor((Date.now() - d.getTime()) / 1000);
    if (diff < 60) return 'Vừa xong';
    if (diff < 3600) return Math.floor(diff / 60) + ' phút trước';
    if (diff < 86400) return Math.floor(diff / 3600) + ' giờ trước';
    if (diff < 604800) return Math.floor(diff / 86400) + ' ngày trước';
    return d.toLocaleDateString('vi-VN');
  }

  function setBadge(count) {
    var n = Number(count) || 0;
    lastUnread = n;
    var label = n > 99 ? '99+' : String(n);
    document.querySelectorAll('[data-notif-badge]').forEach(function (el) {
      el.textContent = label;
      el.hidden = n <= 0;
    });
    document.title = (n > 0 ? '(' + label + ') ' : '') + baseTitle;
  }

  function showToast(text) {
    var root = document.querySelector('.notif-toast-root');
    if (!root) {
      root = document.createElement('div');
      root.className = 'notif-toast-root';
      document.body.appendChild(root);
    }
    var el = document.createElement('div');
    el.className = 'notif-toast';
    el.textContent = text;
    root.appendChild(el);
    setTimeout(function () { el.classList.add('is-hide'); }, 3200);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 3600);
  }

  function iconFor(type) {
    var t = String(type || '');
    if (t.indexOf('order') !== -1) return '🧾';
    if (t.indexOf('return') !== -1) return '↩';
    if (t.indexOf('chat') !== -1 || t.indexOf('message') !== -1) return '💬';
    if (t.indexOf('stock') !== -1 || t.indexOf('inventory') !== -1) return '📦';
    return '🔔';
  }

  function renderItems(container, items, emptyText) {
    container.innerHTML = '';
    if (!items || !items.length) {
      var p = document.createElement('p');
      p.className = 'notif-empty';
      p.textContent = emptyText || 'Chưa có thông báo.';
      container.appendChild(p);
      return;
    }
    items.forEach(function (item) {
      var a = document.createElement('a');
      a.className = 'notif-item' + (item.readAt ? '' : ' is-unread');
      a.href = item.link || (document.querySelector('[data-notif-bell]') && document.querySelector('[data-notif-bell]').getAttribute('data-notif-mode') === 'admin' ? '/admin/notifications' : '/notifications');
      a.setAttribute('data-notif-id', item.id);

      var icon = document.createElement('span');
      icon.className = 'notif-item-icon';
      icon.textContent = iconFor(item.type);

      var body = document.createElement('span');
      body.className = 'notif-item-body';
      var title = document.createElement('span');
      title.className = 'notif-item-title';
      title.textContent = item.title || 'Thông báo';
      var text = document.createElement('span');
      text.className = 'notif-item-text';
      text.textContent = item.body || '';
      var time = document.createElement('span');
      time.className = 'notif-item-time';
      time.textContent = fmtTime(item.createdAt);

      body.appendChild(title);
      if (item.body) body.appendChild(text);
      body.appendChild(time);

      var dot = document.createElement('span');
      dot.className = 'notif-item-dot';
      if (item.readAt) dot.style.visibility = 'hidden';

      a.appendChild(icon);
      a.appendChild(body);
      a.appendChild(dot);

      a.addEventListener('click', function (e) {
        if (!item.id) return;
        e.preventDefault();
        markRead(item.id).finally(function () { window.location.href = a.href; });
      });
      container.appendChild(a);
    });
  }

  function markRead(id) {
    var client = api();
    if (!client || !id) return Promise.resolve();
    return client.post('/api/notifications/' + encodeURIComponent(id) + '/read', {}).then(function () {
      refreshUnreadCount();
    }).catch(function () {});
  }

  function markAllRead() {
    var client = api();
    if (!client) return Promise.resolve();
    return client.post('/api/notifications/read-all', {}).then(function () {
      refreshUnreadCount();
      document.querySelectorAll('.notif-item.is-unread').forEach(function (el) { el.classList.remove('is-unread'); var dot = el.querySelector('.notif-item-dot'); if (dot) dot.style.visibility = 'hidden'; });
      var pageList = document.querySelector('[data-notif-page-list]');
      if (pageList) pageList.querySelectorAll('.notif-item.is-unread').forEach(function (el) { el.classList.remove('is-unread'); });
    }).catch(function () {});
  }

  function refreshUnreadCount() {
    var client = api();
    if (!client) return Promise.resolve();
    return client.get('/api/notifications/unread-count').then(function (res) {
      var count = res && res.data ? Number(res.data.count) || 0 : 0;
      setBadge(count);
      return count;
    }).catch(function () { return lastUnread; });
  }

  function loadDropdown(listEl) {
    var client = api();
    if (!client || !listEl) return;
    listEl.innerHTML = '<p class="notif-empty">Đang tải...</p>';
    client.get('/api/notifications?limit=10').then(function (res) {
      var items = res && res.data && Array.isArray(res.data.items) ? res.data.items : [];
      // listForUser doesn't accept limit via query in our API; just slice
      renderItems(listEl, items.slice(0, 10), 'Chưa có thông báo.');
    }).catch(function () {
      listEl.innerHTML = '<p class="notif-empty">Không thể tải thông báo.</p>';
    });
  }

  function initBell() {
    document.querySelectorAll('[data-notif-bell]').forEach(function (root) {
      var btn = root.querySelector('[data-notif-toggle]');
      var dd = root.querySelector('[data-notif-dropdown]');
      var list = root.querySelector('[data-notif-list]');
      var readAll = root.querySelector('[data-notif-read-all]');
      if (!btn || !dd) return;

      function open() {
        dd.hidden = false;
        btn.setAttribute('aria-expanded', 'true');
        loadDropdown(list);
      }
      function close() {
        dd.hidden = true;
        btn.setAttribute('aria-expanded', 'false');
      }

      btn.addEventListener('click', function (e) {
        e.preventDefault();
        if (dd.hidden) open(); else close();
      });
      document.addEventListener('click', function (e) {
        if (!root.contains(e.target)) close();
      });
      document.addEventListener('keydown', function (e) {
        if ((e.key === 'Escape' || e.key === 'Esc') && !dd.hidden) { close(); btn.focus(); }
      });
      if (readAll) readAll.addEventListener('click', function () { markAllRead().then(function () { loadDropdown(list); }); });
    });
  }

  function handleIncoming(event) {
    var item = null;
    try { item = JSON.parse(event.data); } catch (e) { return; }
    if (!item) return;
    setBadge(lastUnread + 1);
    showToast((item.title || 'Thông báo mới') + (item.body ? ': ' + item.body : ''));
    // refresh open dropdown
    document.querySelectorAll('[data-notif-dropdown]:not([hidden]) [data-notif-list]').forEach(function (list) { loadDropdown(list); });
    // prepend on page list
    var pageList = document.querySelector('[data-notif-page-list]');
    if (pageList) {
      renderItems(pageList, [item].concat(collectPageItems(pageList)), 'Chưa có thông báo.');
    }
  }

  function collectPageItems(container) {
    // not easy to reconstruct; just leave and let reload happen
    return [];
  }

  function connectSSE() {
    if (!window.EventSource) { startPolling(); return; }
    try {
      sse = new EventSource('/api/notifications/stream');
      sse.addEventListener('notification', handleIncoming);
      sse.addEventListener('ready', function () { refreshUnreadCount(); });
      sse.onerror = function () {
        if (sse) { sse.close(); sse = null; }
        startPolling();
        setTimeout(function () { stopPolling(); connectSSE(); }, SSE_RETRY_MS);
      };
    } catch (e) {
      startPolling();
    }
  }

  function startPolling() {
    if (pollTimer) return;
    pollTimer = setInterval(refreshUnreadCount, POLL_MS);
  }
  function stopPolling() { if (pollTimer) { clearInterval(pollTimer); pollTimer = null; } }

  function initPage() {
    var page = document.querySelector('[data-notif-page]');
    if (!page) return;
    var listEl = page.querySelector('[data-notif-page-list]');
    var loadMoreBtn = page.querySelector('[data-notif-load-more]');
    var tabs = page.querySelectorAll('[data-notif-filter]');
    var cursor = page.getAttribute('data-next-cursor') || '';
    var filter = 'all';
    var typeFilter = '';

    function fetchPage(reset) {
      var client = api(); if (!client) return;
      var url = '/api/notifications?';
      if (filter === 'unread') url += 'unread=1&';
      if (typeFilter) url += 'type=' + encodeURIComponent(typeFilter) + '&';
      if (!reset && cursor) url += 'cursor=' + encodeURIComponent(cursor) + '&';
      return client.get(url).then(function (res) {
        var data = res && res.data ? res.data : {};
        var items = Array.isArray(data.items) ? data.items : [];
        if (reset) renderItems(listEl, items, 'Không có thông báo phù hợp.');
        else appendItems(listEl, items);
        cursor = data.nextCursor || '';
        if (loadMoreBtn) loadMoreBtn.hidden = !cursor;
        // update cursor attr
        page.setAttribute('data-next-cursor', cursor || '');
      }).catch(function () {
        if (reset) listEl.innerHTML = '<p class="notif-empty">Không thể tải thông báo.</p>';
      });
    }

    function appendItems(container, items) {
      var empty = container.querySelector('.notif-empty');
      if (empty) empty.remove();
      (items || []).forEach(function (item) {
        renderItems(container, (collectAllRendered(container)).concat([item]));
      });
      // simpler: re-render by loading all? No. We'll just append properly.
    }

    // Better append: build nodes
    function appendItemsSafe(container, items) {
      var empty = container.querySelector('.notif-empty');
      if (empty) empty.remove();
      (items || []).forEach(function (item) {
        renderItems(document.createElement('div'), [item]);
      });
    }

    // Simpler page logic: just re-fetch on filter and use load more by cursor.
    function renderPageItems(items, reset) {
      if (reset) { renderItems(listEl, items, 'Không có thông báo phù hợp.'); return; }
      var empty = listEl.querySelector('.notif-empty');
      if (empty) empty.remove();
      (items || []).forEach(function (item) {
        // create single node using renderItems into temp
        var temp = document.createElement('div');
        renderItems(temp, [item]);
        var node = temp.firstChild;
        if (node && node.classList && node.classList.contains('notif-item')) listEl.appendChild(node);
      });
    }

    function fetchPage2(reset) {
      var client = api(); if (!client) return;
      var url = '/api/notifications?';
      if (filter === 'unread') url += 'unread=1&';
      if (typeFilter) url += 'type=' + encodeURIComponent(typeFilter) + '&';
      if (!reset && cursor) url += 'cursor=' + encodeURIComponent(cursor) + '&';
      return client.get(url).then(function (res) {
        var data = res && res.data ? res.data : {};
        var items = Array.isArray(data.items) ? data.items : [];
        renderPageItems(items, reset);
        cursor = data.nextCursor || '';
        if (loadMoreBtn) loadMoreBtn.hidden = !cursor;
      }).catch(function () {
        if (reset) listEl.innerHTML = '<p class="notif-empty">Không thể tải thông báo.</p>';
      });
    }

    Array.prototype.forEach.call(tabs, function (tab) {
      tab.addEventListener('click', function () {
        Array.prototype.forEach.call(tabs, function (t) { t.classList.remove('is-active'); t.setAttribute('aria-selected', 'false'); });
        tab.classList.add('is-active');
        tab.setAttribute('aria-selected', 'true');
        filter = tab.getAttribute('data-notif-filter') || 'all';
        typeFilter = tab.getAttribute('data-notif-type') || '';
        cursor = '';
        fetchPage2(true);
      });
    });

    if (loadMoreBtn) loadMoreBtn.addEventListener('click', function () { fetchPage2(false); });

    // IntersectionObserver for auto load more
    if ('IntersectionObserver' in window && loadMoreBtn) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) { if (entry.isIntersecting && !loadMoreBtn.hidden) fetchPage2(false); });
      }, { rootMargin: '200px' });
      io.observe(loadMoreBtn);
    }
  }

  function collectAllRendered() { return []; }

  // Init
  document.addEventListener('DOMContentLoaded', function () {
    initBell();
    initPage();
    refreshUnreadCount();
    // try SSE, fallback to polling
    connectSSE();
    // if SSE not available, polling started; also poll as backup when tab visible
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) refreshUnreadCount();
    });
  });
})();
