(function () {
  'use strict';

  var POLL_MS = 30000;
  var SSE_RETRY_MS = 5000;
  var pollTimer = null;
  var sse = null;
  var lastUnread = 0;
  var refreshPromise = null;
  var baseTitle = document.title.replace(/^\(\d+\+?\)\s*/, '');

  function api() {
    if (window.ABMT && window.ABMT.api) return window.ABMT.api;
    var base = '';
    function req(method, url, body) {
      var opts = { method: method, credentials: 'same-origin', headers: { 'Accept': 'application/json' } };
      var token = (document.cookie.match(/(?:^|; )csrfToken=([^;]+)/) || [])[1];
      if (token) opts.headers['X-CSRF-Token'] = decodeURIComponent(token);
      if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
      return fetch(base + url, opts).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) {
          if (!r.ok) {
            var err = new Error((d && (d.message || d.error)) || ('HTTP ' + r.status));
            err.status = r.status;
            err.data = d;
            throw err;
          }
          return d;
        });
      });
    }
    return {
      get: function(url){ return req('GET', url); },
      post: function(url, body){ return req('POST', url, body); },
      del: function(url){ return req('DELETE', url); },
      delete: function(url){ return req('DELETE', url); }
    };
  }

  function statusOf(err) {
    if (!err) return 0;
    var status = Number(err.status || err.statusCode || err.code || (err.data && (err.data.status || err.data.statusCode)));
    return isNaN(status) ? 0 : status;
  }

  function csrfToken() {
    var match = document.cookie.match(/(?:^|; )csrfToken=([^;]+)/);
    return match ? decodeURIComponent(match[1]) : '';
  }

  function ensureCsrfToken() {
    var token = csrfToken();
    if (token) return Promise.resolve(token);
    return fetch('/api/auth/csrf', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json().catch(function () { return {}; }) : {}; })
      .then(function (data) {
        return (data && data.data && data.data.csrfToken) || csrfToken();
      })
      .catch(function () { return ''; });
  }

  function refreshSession() {
    if (refreshPromise) return refreshPromise;
    refreshPromise = ensureCsrfToken().then(function (token) {
      var headers = { Accept: 'application/json', 'Content-Type': 'application/json' };
      if (token) headers['X-CSRF-Token'] = token;
      return fetch('/api/auth/refresh', {
        method: 'POST',
        credentials: 'same-origin',
        headers: headers,
        body: '{}',
      });
    }).then(function (r) {
      if (!r.ok) {
        console.warn('[notifications] refresh failed: HTTP ' + r.status);
        return false;
      }
      return true;
    }).catch(function (err) {
      console.warn('[notifications] refresh failed:', (err && err.message) || err);
      return false;
    }).then(function (ok) {
      refreshPromise = null;
      return ok;
    });
    return refreshPromise;
  }

  function withRefreshRetry(requestFn) {
    var attempt = function () { return Promise.resolve().then(requestFn); };
    return attempt().catch(function (err) {
      if (statusOf(err) !== 401) throw err;
      console.warn('[notifications] gặp 401, thử làm mới phiên');
      return refreshSession().then(function (ok) {
        if (!ok) throw err;
        return attempt();
      });
    });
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
    document.querySelectorAll('[data-account-notif-badge]').forEach(function (el) {
      el.textContent = label;
      if (n <= 0) {
        el.hidden = true;
        el.style.display = 'none';
      } else {
        el.hidden = false;
        el.style.display = '';
      }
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

  function defaultNotifLink() {
    var bell = document.querySelector('[data-notif-bell]');
    var mode = bell ? bell.getAttribute('data-notif-mode') : '';
    return mode === 'admin' ? '/admin/notifications' : '/account?tab=notifications';
  }

  function iconFor(type) {
    var t = String(type || '');
    if (t.indexOf('order') !== -1) return '🧾';
    if (t.indexOf('return') !== -1) return '↩';
    if (t.indexOf('chat') !== -1 || t.indexOf('message') !== -1) return '💬';
    if (t.indexOf('stock') !== -1 || t.indexOf('inventory') !== -1) return '📦';
    return '🔔';
  }

  function emptyStateNode(message) {
    var wrap = document.createElement('div');
    wrap.className = 'notif-empty-state';
    var icon = document.createElement('p');
    icon.className = 'notif-empty-icon';
    icon.textContent = '🔔';
    var title = document.createElement('p');
    title.className = 'notif-empty-title';
    title.textContent = 'Chưa có thông báo';
    var text = document.createElement('p');
    text.className = 'notif-empty-text';
    text.textContent = message || 'Khi có cập nhật mới, bạn sẽ thấy tại đây.';
    wrap.appendChild(icon);
    wrap.appendChild(title);
    wrap.appendChild(text);
    return wrap;
  }

  function renderItems(container, items, emptyText) {
    container.innerHTML = '';
    if (!items || !items.length) {
      var isPageList = container.hasAttribute('data-notif-page-list');
      if (isPageList) {
        container.appendChild(emptyStateNode(emptyText || 'Khi có cập nhật mới, bạn sẽ thấy tại đây.'));
      } else {
        var p = document.createElement('p');
        p.className = 'notif-empty';
        p.textContent = emptyText || 'Chưa có thông báo.';
        container.appendChild(p);
      }
      return;
    }
    items.forEach(function (item) {
      var wrap = document.createElement('div');
      wrap.className = 'notif-item-wrap' + (item.readAt ? '' : ' is-unread');
      wrap.setAttribute('data-notif-id', item.id || '');

      var a = document.createElement('a');
      a.className = 'notif-item';
      a.href = item.link || defaultNotifLink();
      a.setAttribute('data-notif-link', '');

      var icon = document.createElement('span');
      icon.className = 'notif-item-icon';
      icon.textContent = iconFor(item.type);

      var body = document.createElement('span');
      body.className = 'notif-item-body';
      var title = document.createElement('span');
      title.className = 'notif-item-title';
      title.textContent = item.title || 'Thông báo';
      body.appendChild(title);
      if (item.body) {
        var text = document.createElement('span');
        text.className = 'notif-item-text';
        text.textContent = item.body;
        body.appendChild(text);
      }
      var time = document.createElement('span');
      time.className = 'notif-item-time';
      time.textContent = fmtTime(item.createdAt);
      body.appendChild(time);

      var dot = document.createElement('span');
      dot.className = 'notif-item-dot';
      dot.setAttribute('aria-hidden', 'true');

      a.appendChild(icon);
      a.appendChild(body);
      a.appendChild(dot);

      var del = document.createElement('button');
      del.type = 'button';
      del.className = 'notif-delete-btn';
      del.setAttribute('data-notif-delete', '');
      del.setAttribute('aria-label', 'Xóa thông báo');
      del.setAttribute('title', 'Xóa thông báo');
      del.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';

      wrap.appendChild(a);
      wrap.appendChild(del);
      container.appendChild(wrap);
    });
  }

  function markRead(id) {
    var client = api();
    if (!client || !id) return Promise.resolve();
    return withRefreshRetry(function () {
      return client.post('/api/notifications/' + encodeURIComponent(id) + '/read', {});
    }).then(function () {
      refreshUnreadCount();
    }).catch(function (err) {
      console.warn('[notifications] mark read failed:', statusOf(err), (err && err.message) || err);
    });
  }

  function markAllRead() {
    var client = api();
    if (!client) return Promise.resolve();
    return withRefreshRetry(function () {
      return client.post('/api/notifications/read-all', {});
    }).then(function () {
      refreshUnreadCount();
      document.querySelectorAll('.notif-item-wrap.is-unread').forEach(function (el) {
        el.classList.remove('is-unread');
      });
    }).catch(function (err) {
      console.warn('[notifications] mark all read failed:', statusOf(err), (err && err.message) || err);
    });
  }

  function deleteNotification(id) {
    var client = api();
    if (!client || !id) return Promise.resolve(null);
    return withRefreshRetry(function () {
      return client.del ? client.del('/api/notifications/' + encodeURIComponent(id)) : client.delete('/api/notifications/' + encodeURIComponent(id));
    }).then(function (res) {
      return (res && res.data) || { deleted: 1 };
    });
  }

  function deleteRead(scopeType) {
    var client = api();
    if (!client) return Promise.resolve(null);
    var body = {};
    if (scopeType) body.type = scopeType;
    return withRefreshRetry(function () {
      return client.post('/api/notifications/delete-read', body);
    }).then(function (res) { return (res && res.data) || { deleted: 0 }; });
  }

  function deleteAll(scopeType) {
    var client = api();
    if (!client) return Promise.resolve(null);
    var body = {};
    if (scopeType) body.type = scopeType;
    return withRefreshRetry(function () {
      return client.post('/api/notifications/delete-all', body);
    }).then(function (res) { return (res && res.data) || { deleted: 0 }; });
  }

  function confirmAction(message) {
    if (typeof window.confirm === 'function') return window.confirm(message);
    return true;
  }

  function removeNotifElement(el) {
    if (!el || !el.parentNode) return;
    el.parentNode.removeChild(el);
  }

  function showEmptyForContainer(container) {
    if (!container) return;
    var isPageList = container.hasAttribute('data-notif-page-list');
    if (isPageList) {
      container.innerHTML = '';
      container.appendChild(emptyStateNode('Khi có cập nhật mới, bạn sẽ thấy tại đây.'));
    } else {
      renderItems(container, [], 'Chưa có thông báo.');
    }
  }

  function handleDeleteClick(button) {
    var wrap = button.closest('[data-notif-id]');
    var container = button.closest('[data-notif-list], [data-notif-page-list]');
    var id = wrap ? wrap.getAttribute('data-notif-id') : '';
    if (!id || !wrap || button.disabled) return;
    button.disabled = true;
    deleteNotification(id).then(function (data) {
      removeNotifElement(wrap);
      if (container && !container.querySelector('[data-notif-id]')) {
        var pageWrap = container.closest('[data-notif-page]');
        if (pageWrap && typeof pageWrap._notifReload === 'function') {
          pageWrap._notifReload();
        } else {
          showEmptyForContainer(container);
          if (pageWrap) {
            var loadMoreBtn = pageWrap.querySelector('[data-notif-load-more]');
            if (loadMoreBtn) loadMoreBtn.hidden = true;
            pageWrap.setAttribute('data-next-cursor', '');
          }
        }
      }
      if (data && typeof data.unreadCount !== 'undefined') setBadge(data.unreadCount);
      else refreshUnreadCount();
      showToast('Đã xóa thông báo.');
    }).catch(function (err) {
      console.warn('[notifications] delete failed:', statusOf(err), (err && err.message) || err);
      button.disabled = false;
      showToast('Không thể xóa thông báo. Vui lòng thử lại.');
    });
  }

  function currentPageType(page) {
    var active = page ? page.querySelector('.notif-filter.is-active[data-notif-type]') : null;
    return active ? String(active.getAttribute('data-notif-type') || '').trim() : '';
  }

  function handleBulkDelete(scope, root) {
    var dropdown = root && root.closest ? root.closest('[data-notif-bell]') : null;
    var page = root && root.closest ? root.closest('[data-notif-page]') : null;
    var isRead = scope === 'read';
    var type = page ? currentPageType(page) : '';
    var message = isRead
      ? (type ? 'Xóa tất cả thông báo đã đọc trong bộ lọc này?' : 'Xóa tất cả thông báo đã đọc?')
      : (type ? 'Xóa tất cả thông báo trong bộ lọc này? Hành động này không thể hoàn tác.' : 'Xóa tất cả thông báo? Hành động này không thể hoàn tác.');
    if (!confirmAction(message)) return Promise.resolve();

    var action = isRead ? deleteRead(type) : deleteAll(type);
    return action.then(function (data) {
      if (page && typeof page._notifReload === 'function') {
        page._notifReload();
      } else if (page) {
        var listEl = page.querySelector('[data-notif-page-list]');
        var loadMoreBtn = page.querySelector('[data-notif-load-more]');
        page.setAttribute('data-next-cursor', '');
        if (loadMoreBtn) loadMoreBtn.hidden = true;
        if (listEl) showEmptyForContainer(listEl);
      }

      if (dropdown) {
        var ddList = dropdown.querySelector('[data-notif-list]');
        if (ddList) loadDropdown(ddList);
      } else {
        document.querySelectorAll('[data-notif-dropdown]:not([hidden]) [data-notif-list]').forEach(function (list) { loadDropdown(list); });
      }

      // Đồng bộ trang thông báo (nếu thao tác từ dropdown).
      if (!page) {
        document.querySelectorAll('[data-notif-page]').forEach(function (p) {
          if (typeof p._notifReload === 'function') p._notifReload();
        });
      }

      if (data && typeof data.unreadCount !== 'undefined') setBadge(data.unreadCount);
      else refreshUnreadCount();
      showToast(isRead ? 'Đã xóa thông báo đã đọc.' : 'Đã xóa tất cả thông báo.');
    }).catch(function (err) {
      console.warn('[notifications] bulk delete failed:', statusOf(err), (err && err.message) || err);
      showToast('Không thể xóa thông báo. Vui lòng thử lại.');
    });
  }

  function refreshUnreadCount() {
    var client = api();
    if (!client) return Promise.resolve(lastUnread);
    return withRefreshRetry(function () {
      return client.get('/api/notifications/unread-count');
    }).then(function (res) {
      var count = res && res.data ? Number(res.data.count) || 0 : 0;
      setBadge(count);
      return count;
    }).catch(function (err) {
      console.warn('[notifications] unread-count failed:', statusOf(err), (err && err.message) || err);
      showErrorInOpenLists();
      return lastUnread;
    });
  }

  function renderError(container) {
    if (!container) return;
    container.innerHTML = '';
    var p = document.createElement('p');
    p.className = 'notif-empty';
    p.appendChild(document.createTextNode('Không thể tải thông báo. '));
    var retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'notif-link-btn';
    retry.textContent = 'Thử lại';
    retry.style.marginLeft = '6px';
    retry.addEventListener('click', function () {
      loadDropdown(container);
      refreshUnreadCount();
    });
    p.appendChild(retry);
    container.appendChild(p);
  }

  function showErrorInOpenLists() {
    document.querySelectorAll('[data-notif-dropdown]:not([hidden]) [data-notif-list]').forEach(function (list) {
      if (!list.querySelector('.notif-item')) renderError(list);
    });
  }

  function loadDropdown(listEl) {
    var client = api();
    if (!client || !listEl) return;
    listEl.innerHTML = '<p class="notif-empty">Đang tải...</p>';
    return withRefreshRetry(function () {
      return client.get('/api/notifications?limit=10');
    }).then(function (res) {
      var items = res && res.data && Array.isArray(res.data.items) ? res.data.items : [];
      // listForUser doesn't accept limit via query in our API; just slice
      renderItems(listEl, items.slice(0, 10), 'Chưa có thông báo.');
    }).catch(function (err) {
      console.warn('[notifications] dropdown load failed:', statusOf(err), (err && err.message) || err);
      renderError(listEl);
    });
  }

  function initBell() {
    document.querySelectorAll('[data-notif-bell]').forEach(function (root) {
      var btn = root.querySelector('[data-notif-toggle]');
      var dd = root.querySelector('[data-notif-dropdown]');
      var list = root.querySelector('[data-notif-list]');
      var readAll = root.querySelector('[data-notif-read-all]');
      var deleteReadBtn = root.querySelector('[data-notif-delete-read]');
      var deleteAllBtn = root.querySelector('[data-notif-delete-all]');
      if (!btn || !dd) return;

      function open() {
        document.querySelectorAll('[data-notif-bell]').forEach(function (other) {
          if (other === root) return;
          var otherBtn = other.querySelector('[data-notif-toggle]');
          var otherDropdown = other.querySelector('[data-notif-dropdown]');
          if (otherDropdown) otherDropdown.hidden = true;
          if (otherBtn) otherBtn.setAttribute('aria-expanded', 'false');
        });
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
      if (deleteReadBtn) deleteReadBtn.addEventListener('click', function () { handleBulkDelete('read', deleteReadBtn); });
      if (deleteAllBtn) deleteAllBtn.addEventListener('click', function () { handleBulkDelete('all', deleteAllBtn); });

      if (list) {
        list.addEventListener('click', function (e) {
          var delBtn = e.target.closest('[data-notif-delete]');
          if (delBtn) {
            e.preventDefault();
            e.stopPropagation();
            handleDeleteClick(delBtn);
            return;
          }
          var link = e.target.closest('[data-notif-link]');
          if (!link) return;
          var wrap = link.closest('[data-notif-id]');
          var id = wrap ? wrap.getAttribute('data-notif-id') : '';
          if (!id) return;
          e.preventDefault();
          markRead(id).finally(function () { window.location.href = link.href; });
        });
      }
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
    var filters = Array.prototype.slice.call(page.querySelectorAll('[data-notif-filter]'));
    var deleteReadBtn = page.querySelector('[data-notif-delete-read]');
    var deleteAllBtn = page.querySelector('[data-notif-delete-all]');
    var cursor = page.getAttribute('data-next-cursor') || '';
    var activeFilter = 'all';
    var activeType = '';

    function syncCursor(value) {
      cursor = value || '';
      page.setAttribute('data-next-cursor', cursor);
    }

    function setActive(btn) {
      filters.forEach(function (b) { b.classList.remove('is-active'); b.setAttribute('aria-selected', 'false'); });
      btn.classList.add('is-active');
      btn.setAttribute('aria-selected', 'true');
    }

    function renderPageItems(items, reset) {
      if (reset) listEl.innerHTML = '';
      if ((!items || !items.length) && reset) {
        listEl.appendChild(emptyStateNode('Khi có cập nhật mới, bạn sẽ thấy tại đây.'));
        return;
      }
      (items || []).forEach(function (item) {
        renderItems(listEl, [item], '');
        // renderItems cleared container when called with single item; avoid that by appending manually below
      });
    }

    function appendPageItems(items) {
      (items || []).forEach(function (item) {
        // Build a single item node using the same markup as renderItems.
        var temp = document.createElement('div');
        renderItems(temp, [item], '');
        var node = temp.firstElementChild;
        if (node) listEl.appendChild(node);
      });
    }

    function loadPage(reset) {
      if (reset) { syncCursor(''); }
      var client = api();
      if (!client) return Promise.resolve();
      var url = '/api/notifications?limit=20&';
      if (activeFilter === 'unread') url += 'unread=1&';
      if (activeType) url += 'type=' + encodeURIComponent(activeType) + '&';
      if (!reset && cursor) url += 'cursor=' + encodeURIComponent(cursor) + '&';
      return withRefreshRetry(function () {
        return client.get(url);
      }).then(function (res) {
        var data = res && res.data ? res.data : {};
        var items = Array.isArray(data.items) ? data.items : [];
        if (reset) {
          listEl.innerHTML = '';
          if (!items.length) {
            listEl.appendChild(emptyStateNode('Khi có cập nhật mới, bạn sẽ thấy tại đây.'));
          } else {
            appendPageItems(items);
          }
        } else {
          appendPageItems(items);
        }
        syncCursor(data.nextCursor || '');
        if (loadMoreBtn) loadMoreBtn.hidden = !cursor;
      }).catch(function (err) {
        console.warn('[notifications] page load failed:', statusOf(err), (err && err.message) || err);
        if (reset) {
          listEl.innerHTML = '<p class="notif-empty">Không thể tải thông báo.</p>';
        }
      });
    }

    page._notifReload = function () { loadPage(true); };

    filters.forEach(function (btn) {
      btn.addEventListener('click', function () {
        activeFilter = btn.getAttribute('data-notif-filter') || 'all';
        activeType = btn.getAttribute('data-notif-type') || '';
        setActive(btn);
        loadPage(true);
      });
    });
    if (loadMoreBtn) loadMoreBtn.addEventListener('click', function () { loadPage(false); });

    if (deleteReadBtn) deleteReadBtn.addEventListener('click', function () { handleBulkDelete('read', deleteReadBtn); });
    if (deleteAllBtn) deleteAllBtn.addEventListener('click', function () { handleBulkDelete('all', deleteAllBtn); });

    if (listEl) {
      listEl.addEventListener('click', function (e) {
        var delBtn = e.target.closest('[data-notif-delete]');
        if (delBtn) {
          e.preventDefault();
          e.stopPropagation();
          handleDeleteClick(delBtn);
          return;
        }
        var link = e.target.closest('[data-notif-link]');
        if (!link) return;
        var wrap = link.closest('[data-notif-id]');
        var id = wrap ? wrap.getAttribute('data-notif-id') : '';
        if (!id) return;
        e.preventDefault();
        markRead(id).finally(function () { window.location.href = link.href; });
      });
    }

    // Load page on arrival with selected filter state (initial server-rendered items already shown)
    // but keep SSR content; only attach behavior.
  }

  function readInitialUnread() {
    var el = document.querySelector('[data-notif-badge]');
    if (!el || el.hidden) return 0;
    var text = String(el.textContent || '').trim();
    if (!text) return 0;
    if (text === '99+') return 100;
    var count = parseInt(text, 10);
    return isNaN(count) ? 0 : count;
  }

  // Init
  document.addEventListener('DOMContentLoaded', function () {
    // Trang công khai (login/register/error...) không có chuông: không gọi API
    // thông báo để tránh 401/refresh không cần thiết.
    if (!document.querySelector('[data-notif-bell]') && !document.querySelector('[data-notif-page]')) return;

    // Số ban đầu do server render trong badge; API/SSE chỉ cập nhật tiếp.
    lastUnread = readInitialUnread();
    initBell();
    initPage();
    refreshUnreadCount();
    // try SSE, fallback to polling
    connectSSE();
    // if SSE not available, polling started; also poll as backup when tab visible
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) refreshUnreadCount();
    });
    document.addEventListener('abmt:notifications-changed', function () {
      refreshUnreadCount();
    });
  });
})();
