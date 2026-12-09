(function () {
  'use strict';

  var POLL_MS = 30000;
  var SSE_RETRY_MS = 5000;
  var pollTimer = null;
  var sse = null;
  var lastUnread = 0;
  var lastCounts = { orders: 0, messages: 0, total: 0 };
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

  function normalizeGroup(value) {
    return value === 'messages' ? 'messages' : (value === 'orders' ? 'orders' : '');
  }

  function groupForType(type) {
    var t = String(type || '').toLowerCase();
    return t.indexOf('chat') === 0 ? 'messages' : 'orders';
  }

  function labelForGroup(group) {
    return group === 'messages' ? 'Tin nhắn' : 'Đơn hàng';
  }

  function iconFor(type) {
    var t = String(type || '');
    if (t.indexOf('order') !== -1) return '🧾';
    if (t.indexOf('return') !== -1) return '↩';
    if (t.indexOf('chat') !== -1 || t.indexOf('message') !== -1) return '💬';
    if (t.indexOf('stock') !== -1 || t.indexOf('inventory') !== -1) return '📦';
    return '🔔';
  }

  function badgeText(n) {
    return n > 99 ? '99+' : String(n);
  }

  function setCounts(counts) {
    var input = counts || {};
    var orders = parseInt(input.orders, 10);
    var messages = parseInt(input.messages, 10);
    if (isNaN(orders)) orders = lastCounts.orders;
    if (isNaN(messages)) messages = lastCounts.messages;
    orders = Math.max(0, orders);
    messages = Math.max(0, messages);
    var total = parseInt(input.total, 10);
    if (isNaN(total)) total = orders + messages;
    total = Math.max(0, total);

    lastCounts = { orders: orders, messages: messages, total: total };
    lastUnread = total;

    document.querySelectorAll('[data-notif-badge]').forEach(function (el) {
      el.textContent = badgeText(total);
      el.hidden = total <= 0;
    });
    document.querySelectorAll('[data-account-notif-badge]').forEach(function (el) {
      el.textContent = badgeText(total);
      if (total <= 0) {
        el.hidden = true;
        el.style.display = 'none';
      } else {
        el.hidden = false;
        el.style.display = '';
      }
    });
    document.querySelectorAll('[data-notif-group-badge]').forEach(function (el) {
      var group = el.getAttribute('data-notif-group-badge') === 'messages' ? 'messages' : 'orders';
      var n = lastCounts[group];
      el.textContent = badgeText(n);
      el.hidden = n <= 0;
    });
    document.title = (total > 0 ? '(' + badgeText(total) + ') ' : '') + baseTitle;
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

  function emptyStateNode(title, message, icon) {
    var wrap = document.createElement('div');
    wrap.className = 'notif-empty-state';
    var iconEl = document.createElement('p');
    iconEl.className = 'notif-empty-icon';
    iconEl.textContent = icon || '🔔';
    var titleEl = document.createElement('p');
    titleEl.className = 'notif-empty-title';
    titleEl.textContent = title;
    var text = document.createElement('p');
    text.className = 'notif-empty-text';
    text.textContent = message || '';
    wrap.appendChild(iconEl);
    wrap.appendChild(titleEl);
    wrap.appendChild(text);
    return wrap;
  }

  function emptyMetaForGroup(group, filter) {
    if (filter === 'unread') {
      return {
        title: 'Không có thông báo chưa đọc',
        text: group === 'messages' ? 'Bạn đã đọc hết tin nhắn.' : 'Bạn đã đọc hết thông báo đơn hàng.',
        icon: group === 'messages' ? '💬' : '🔔'
      };
    }
    if (group === 'messages') {
      return { title: 'Chưa có tin nhắn', text: 'Tin nhắn từ nhân viên hỗ trợ sẽ xuất hiện tại đây.', icon: '💬' };
    }
    return {
      title: 'Chưa có thông báo đơn hàng',
      text: 'Cập nhật về đơn hàng, hoàn trả và tồn kho sẽ xuất hiện tại đây.',
      icon: '🔔'
    };
  }

  function buildItemNode(item) {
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
    return wrap;
  }

  function renderItems(container, items, empty) {
    container.innerHTML = '';
    if (!items || !items.length) {
      if (container.hasAttribute('data-notif-page-list')) {
        var meta = empty || { title: 'Chưa có thông báo', text: 'Khi có cập nhật mới, bạn sẽ thấy tại đây.', icon: '🔔' };
        container.appendChild(emptyStateNode(meta.title, meta.text, meta.icon));
      } else {
        var p = document.createElement('p');
        p.className = 'notif-empty';
        p.textContent = (empty && empty.text) || 'Chưa có thông báo.';
        container.appendChild(p);
      }
      return;
    }
    items.forEach(function (item) {
      container.appendChild(buildItemNode(item));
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

  function markAllRead(group) {
    var client = api();
    if (!client) return Promise.resolve();
    var body = {};
    if (group) body.group = group;
    return withRefreshRetry(function () {
      return client.post('/api/notifications/read-all', body);
    }).then(function (res) {
      var data = (res && res.data) || {};
      if (typeof data.total !== 'undefined') setCounts(data);
      else refreshUnreadCount();
      var root = document.querySelector('[data-notif-bell]');
      if (root) {
        var list = root.querySelector('[data-notif-list]');
        if (list) {
          list.querySelectorAll('.notif-item-wrap.is-unread').forEach(function (el) {
            el.classList.remove('is-unread');
          });
        }
      }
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

  function deleteRead(group) {
    var client = api();
    if (!client) return Promise.resolve(null);
    var body = {};
    if (group) body.group = group;
    return withRefreshRetry(function () {
      return client.post('/api/notifications/delete-read', body);
    }).then(function (res) { return (res && res.data) || { deleted: 0 }; });
  }

  function deleteAll(group) {
    var client = api();
    if (!client) return Promise.resolve(null);
    var body = {};
    if (group) body.group = group;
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

  function showEmptyForContainer(container, group, filter) {
    if (!container) return;
    var meta = emptyMetaForGroup(group || 'orders', filter || 'all');
    if (container.hasAttribute('data-notif-page-list')) {
      container.innerHTML = '';
      container.appendChild(emptyStateNode(meta.title, meta.text, meta.icon));
    } else {
      renderItems(container, [], meta);
    }
  }

  function activeGroupOfBell(root) {
    if (!root) return '';
    var tab = root.querySelector('[data-notif-tab].is-active');
    return tab ? normalizeGroup(tab.getAttribute('data-notif-tab')) : '';
  }

  function groupOfContainer(container) {
    var bell = container && container.closest ? container.closest('[data-notif-bell]') : null;
    if (bell) return activeGroupOfBell(bell) || 'orders';
    var page = container && container.closest ? container.closest('[data-notif-page]') : null;
    if (page) return page._notifActiveGroup || normalizeGroup(page.getAttribute('data-notif-group')) || 'orders';
    var bellAny = document.querySelector('[data-notif-bell]');
    return activeGroupOfBell(bellAny) || 'orders';
  }

  function handleDeleteClick(button) {
    var wrap = button.closest('[data-notif-id]');
    var container = button.closest('[data-notif-list], [data-notif-page-list]');
    var id = wrap ? wrap.getAttribute('data-notif-id') : '';
    if (!id || !wrap || button.disabled) return;
    var group = groupOfContainer(container);
    button.disabled = true;
    deleteNotification(id).then(function () {
      removeNotifElement(wrap);
      if (container && !container.querySelector('[data-notif-id]')) {
        var pageWrap = container.closest('[data-notif-page]');
        if (pageWrap && typeof pageWrap._notifReload === 'function') {
          pageWrap._notifReload();
        } else {
          showEmptyForContainer(container, group, 'all');
          if (pageWrap) {
            var loadMoreBtn = pageWrap.querySelector('[data-notif-load-more]');
            if (loadMoreBtn) loadMoreBtn.hidden = true;
            pageWrap.setAttribute('data-next-cursor', '');
          }
        }
      }
      refreshUnreadCount();
      showToast('Đã xóa thông báo.');
    }).catch(function (err) {
      console.warn('[notifications] delete failed:', statusOf(err), (err && err.message) || err);
      button.disabled = false;
      showToast('Không thể xóa thông báo. Vui lòng thử lại.');
    });
  }

  function handleBulkDelete(scope, root) {
    var dropdown = root && root.closest ? root.closest('[data-notif-bell]') : null;
    var page = root && root.closest ? root.closest('[data-notif-page]') : null;
    var isRead = scope === 'read';
    var group = page
      ? (page._notifActiveGroup || 'orders')
      : (dropdown ? (activeGroupOfBell(dropdown) || 'orders') : 'orders');
    var tabLabel = labelForGroup(group);
    var message = isRead
      ? 'Xóa tất cả thông báo đã đọc trong tab "' + tabLabel + '"?'
      : 'Xóa tất cả thông báo trong tab "' + tabLabel + '"? Hành động này không thể hoàn tác.';
    if (!confirmAction(message)) return Promise.resolve();

    var action = isRead ? deleteRead(group) : deleteAll(group);
    return action.then(function () {
      if (page && typeof page._notifReload === 'function') {
        page._notifReload();
      } else if (page) {
        showEmptyForContainer(page.querySelector('[data-notif-page-list]'), group, page._notifFilter || 'all');
        var loadMoreBtn = page.querySelector('[data-notif-load-more]');
        page.setAttribute('data-next-cursor', '');
        if (loadMoreBtn) loadMoreBtn.hidden = true;
      }

      if (dropdown) {
        var ddList = dropdown.querySelector('[data-notif-list]');
        if (ddList) loadDropdown(ddList, group);
      }
      document.querySelectorAll('[data-notif-dropdown]:not([hidden]) [data-notif-list]').forEach(function (list) {
        var bell = list.closest('[data-notif-bell]');
        loadDropdown(list, activeGroupOfBell(bell) || group);
      });

      // Đồng bộ trang thông báo nếu thao tác từ dropdown.
      if (!page) {
        document.querySelectorAll('[data-notif-page]').forEach(function (p) {
          if (typeof p._notifReload === 'function') p._notifReload();
        });
      }

      refreshUnreadCount();
      showToast(isRead ? 'Đã xóa thông báo đã đọc.' : 'Đã xóa tất cả thông báo.');
    }).catch(function (err) {
      console.warn('[notifications] bulk delete failed:', statusOf(err), (err && err.message) || err);
      showToast('Không thể xóa thông báo. Vui lòng thử lại.');
    });
  }

  function refreshUnreadCount() {
    var client = api();
    if (!client) return Promise.resolve(lastCounts);
    return withRefreshRetry(function () {
      return client.get('/api/notifications/unread-count');
    }).then(function (res) {
      var data = res && res.data ? res.data : {};
      var total = Number(data.total);
      if (!isFinite(total)) total = Number(data.count) || 0;
      var messages = Number(data.messages);
      var orders = Number(data.orders);
      if (!isFinite(messages)) messages = 0;
      if (!isFinite(orders)) orders = Math.max(0, total - messages);
      setCounts({ orders: orders, messages: messages, total: total });
      return lastCounts;
    }).catch(function (err) {
      console.warn('[notifications] unread-count failed:', statusOf(err), (err && err.message) || err);
      showErrorInOpenLists();
      return lastCounts;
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
      var bell = container.closest('[data-notif-bell]');
      loadDropdown(container, activeGroupOfBell(bell) || 'orders');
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

  function loadDropdown(listEl, group) {
    var client = api();
    if (!client || !listEl) return;
    var activeGroup = normalizeGroup(group) || 'orders';
    listEl.innerHTML = '<p class="notif-empty">Đang tải...</p>';
    return withRefreshRetry(function () {
      return client.get('/api/notifications?limit=10&group=' + encodeURIComponent(activeGroup));
    }).then(function (res) {
      var items = res && res.data && Array.isArray(res.data.items) ? res.data.items : [];
      renderItems(listEl, items.slice(0, 10), emptyMetaForGroup(activeGroup, 'all'));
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
      var tabs = Array.prototype.slice.call(root.querySelectorAll('[data-notif-tab]'));
      var readAll = root.querySelector('[data-notif-read-all]');
      var deleteReadBtn = root.querySelector('[data-notif-delete-read]');
      var deleteAllBtn = root.querySelector('[data-notif-delete-all]');
      if (!btn || !dd) return;

      var activeGroup = '';

      function setActiveTab(group, load) {
        activeGroup = normalizeGroup(group) || 'orders';
        tabs.forEach(function (tab) {
          var isActive = tab.getAttribute('data-notif-tab') === activeGroup;
          tab.classList.toggle('is-active', isActive);
          tab.setAttribute('aria-selected', isActive ? 'true' : 'false');
        });
        if (load && list) loadDropdown(list, activeGroup);
      }

      function pickDefaultTab() {
        if (activeGroup) return activeGroup;
        var group = lastCounts.messages > 0 ? 'messages' : 'orders';
        setActiveTab(group, false);
        return group;
      }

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
        if (!activeGroup) {
          // Chọn tab mặc định theo số chưa đọc: ưu tiên Tin nhắn khi cả hai đều có.
          refreshUnreadCount().then(function () {
            var group = pickDefaultTab();
            loadDropdown(list, group);
          });
        } else {
          loadDropdown(list, activeGroup);
        }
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

      tabs.forEach(function (tab) {
        tab.addEventListener('click', function () {
          setActiveTab(tab.getAttribute('data-notif-tab'), true);
        });
      });

      if (readAll) {
        readAll.addEventListener('click', function () {
          var group = activeGroup || pickDefaultTab();
          markAllRead(group).then(function () { loadDropdown(list, group); });
        });
      }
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

    var group = groupForType(item.type);
    lastCounts = {
      orders: lastCounts.orders + (group === 'orders' ? 1 : 0),
      messages: lastCounts.messages + (group === 'messages' ? 1 : 0),
      total: lastCounts.total + 1
    };
    setCounts(lastCounts);
    showToast((item.title || 'Thông báo mới') + (item.body ? ': ' + item.body : ''));

    // Dropdown đang mở đúng tab thì nạp lại danh sách ngắn (không reload trang).
    document.querySelectorAll('[data-notif-dropdown]:not([hidden]) [data-notif-list]').forEach(function (list) {
      var bell = list.closest('[data-notif-bell]');
      var current = activeGroupOfBell(bell) || 'orders';
      if (current === group) loadDropdown(list, current);
    });

    // Trang thông báo đang mở đúng tab thì chèn ngay lên đầu danh sách.
    document.querySelectorAll('[data-notif-page]').forEach(function (page) {
      if (page._notifActiveGroup === group && typeof page._notifPrepend === 'function') {
        page._notifPrepend(item);
      }
    });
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
    var groupTabs = Array.prototype.slice.call(page.querySelectorAll('[data-notif-group-tab]'));
    var filters = Array.prototype.slice.call(page.querySelectorAll('[data-notif-filter]'));
    var deleteReadBtn = page.querySelector('[data-notif-delete-read]');
    var deleteAllBtn = page.querySelector('[data-notif-delete-all]');
    var cursor = page.getAttribute('data-next-cursor') || '';
    var activeGroup = normalizeGroup(page.getAttribute('data-notif-group')) || 'orders';
    var activeFilter = 'all';

    page._notifActiveGroup = activeGroup;
    page._notifFilter = activeFilter;

    function syncCursor(value) {
      cursor = value || '';
      page.setAttribute('data-next-cursor', cursor);
    }

    function updateGroupTabs() {
      groupTabs.forEach(function (tab) {
        var isActive = tab.getAttribute('data-notif-group-tab') === activeGroup;
        tab.classList.toggle('is-active', isActive);
        tab.setAttribute('aria-selected', isActive ? 'true' : 'false');
      });
    }

    function updateFilters() {
      filters.forEach(function (btn) {
        var isActive = btn.getAttribute('data-notif-filter') === activeFilter;
        btn.classList.toggle('is-active', isActive);
        btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
      });
    }

    function setUrlGroup() {
      try {
        var url = new URL(window.location.href);
        url.searchParams.set('group', activeGroup);
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      } catch (e) { /* URL API không khả dụng: bỏ qua */ }
    }

    function appendPageItems(items) {
      (items || []).forEach(function (item) {
        if (listEl) listEl.appendChild(buildItemNode(item));
      });
    }

    function loadPage(reset) {
      if (reset) syncCursor('');
      var client = api();
      if (!client || !listEl) return Promise.resolve();
      var url = '/api/notifications?limit=20&group=' + encodeURIComponent(activeGroup);
      if (activeFilter === 'unread') url += '&unread=1';
      if (!reset && cursor) url += '&cursor=' + encodeURIComponent(cursor);
      return withRefreshRetry(function () {
        return client.get(url);
      }).then(function (res) {
        var data = res && res.data ? res.data : {};
        var items = Array.isArray(data.items) ? data.items : [];
        if (reset) {
          renderItems(listEl, items, emptyMetaForGroup(activeGroup, activeFilter));
        } else {
          appendPageItems(items);
        }
        syncCursor(data.nextCursor || '');
        if (loadMoreBtn) loadMoreBtn.hidden = !cursor;
      }).catch(function (err) {
        console.warn('[notifications] page load failed:', statusOf(err), (err && err.message) || err);
        if (reset) {
          renderItems(listEl, [], emptyMetaForGroup(activeGroup, activeFilter));
        }
      });
    }

    page._notifReload = function () { return loadPage(true); };
    page._notifPrepend = function (item) {
      if (!item || !listEl) return;
      if (item.id && listEl.querySelector('[data-notif-id="' + String(item.id).replace(/"/g, '\\"') + '"]')) return;
      var empty = listEl.querySelector('.notif-empty-state');
      if (empty) listEl.innerHTML = '';
      listEl.insertBefore(buildItemNode(item), listEl.firstChild);
    };

    groupTabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        activeGroup = normalizeGroup(tab.getAttribute('data-notif-group-tab')) || 'orders';
        page._notifActiveGroup = activeGroup;
        updateGroupTabs();
        setUrlGroup();
        loadPage(true);
      });
    });

    filters.forEach(function (btn) {
      btn.addEventListener('click', function () {
        activeFilter = btn.getAttribute('data-notif-filter') === 'unread' ? 'unread' : 'all';
        page._notifFilter = activeFilter;
        updateFilters();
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

  function readInitialGroupCounts() {
    var counts = { orders: 0, messages: 0 };
    document.querySelectorAll('[data-notif-group-badge]').forEach(function (el) {
      var group = el.getAttribute('data-notif-group-badge') === 'messages' ? 'messages' : 'orders';
      if (el.hidden) return;
      var text = String(el.textContent || '').trim();
      var n = text === '99+' ? 99 : parseInt(text, 10);
      if (!isNaN(n) && n > counts[group]) counts[group] = n;
    });
    return counts;
  }

  // Init
  document.addEventListener('DOMContentLoaded', function () {
    // Trang công khai (login/register/error...) không có chuông: không gọi API
    // thông báo để tránh 401/refresh không cần thiết.
    if (!document.querySelector('[data-notif-bell]') && !document.querySelector('[data-notif-page]')) return;

    // Số ban đầu do server render; API/SSE chỉ cập nhật tiếp.
    var initialTotal = readInitialUnread();
    var initialGroups = readInitialGroupCounts();
    setCounts({
      orders: initialGroups.orders,
      messages: initialGroups.messages,
      total: Math.max(initialTotal, initialGroups.orders + initialGroups.messages)
    });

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
