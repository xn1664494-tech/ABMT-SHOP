(function () {
  'use strict';

  function ready(fn) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', fn);
    } else {
      fn();
    }
  }

  function api() {
    return window.ABMT && window.ABMT.api ? window.ABMT.api : null;
  }

  function toast(message, type) {
    if (window.ABMT && window.ABMT.toast && window.ABMT.toast.show) {
      window.ABMT.toast.show(message, { type: type || 'info' });
    }
  }

  function safeNext(value) {
    if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return false;
    return !value.includes('\\') && !value.includes('://');
  }

  function currentPath() {
    return window.location.pathname + window.location.search;
  }

  function roleFallback(role) {
    if (role === 'customer') return '/';
    return '/admin';
  }

  /** Chuyển tài khoản; trả về promise đã xử lý redirect. */
  function switchTo(userId, context) {
    const client = api();
    if (!client) return Promise.resolve(false);

    return client
      .post('/api/auth/switch', { userId: userId })
      .then(function (response) {
        const user = (response && response.data && response.data.user) || {};
        const role = user.role || '';
        const allowed = context && Array.isArray(context.allowed) ? context.allowed : null;
        const next = context && context.next ? context.next : currentPath();

        let target;
        if (allowed && allowed.indexOf(role) === -1) {
          target = roleFallback(role);
        } else if (context && context.loginPage) {
          target = safeNext(next) ? next : '/account';
        } else {
          target = safeNext(next) ? next : '/admin';
        }
        window.location.replace(target);
        return true;
      })
      .catch(function (error) {
        if (error && error.code === 'ACCOUNT_SESSION_EXPIRED') {
          const account = (context.accounts || []).find(function (item) {
            return item.id === userId;
          }) || {};
          toast('Phiên của tài khoản này đã hết hạn', 'error');
          const params = new URLSearchParams();
          if (account.email) params.set('email', account.email);
          params.set('next', safeNext(context.next) ? context.next : '/login');
          window.location.replace('/login?' + params.toString());
          return true;
        }
        toast((error && error.message) || 'Không thể chuyển tài khoản.', 'error');
        return false;
      });
  }

  /** Dropdown trên khung admin. */
  function initAdminDropdown(root) {
    const trigger = root.querySelector('[data-asw-trigger]') || document.getElementById('asw-trigger');
    const menu = root.querySelector('[data-asw-menu]') || document.getElementById('asw-menu');
    const list = root.querySelector('[data-asw-list]');
    if (!trigger || !menu || !list) return;

    let current = {};
    let allowed = [];
    try {
      current = JSON.parse(root.getAttribute('data-asw-current') || '{}');
    } catch (error) {
      current = {};
    }
    try {
      allowed = JSON.parse(root.getAttribute('data-asw-allowed') || '[]');
    } catch (error) {
      allowed = [];
    }
    const next = root.getAttribute('data-asw-next') || currentPath();
    let accounts = [];
    let loaded = false;

    function open() {
      menu.hidden = false;
      trigger.setAttribute('aria-expanded', 'true');
      if (!loaded) load();
      const firstFocusable = menu.querySelector('button, a');
      if (firstFocusable) firstFocusable.focus();
    }

    function close(restoreFocus) {
      if (menu.hidden) return;
      menu.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
      if (restoreFocus) trigger.focus();
    }

    function render() {
      list.textContent = '';
      const others = accounts.filter(function (item) {
        return !item.isActive && item.id !== current.id;
      });
      if (others.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'asw-empty';
        empty.textContent = 'Chưa có tài khoản khác.';
        list.appendChild(empty);
        return;
      }

      others.forEach(function (item) {
        const row = document.createElement('div');
        row.className = 'asw-row';

        const switchButton = document.createElement('button');
        switchButton.type = 'button';
        switchButton.className = 'asw-row-main';
        switchButton.setAttribute('role', 'menuitem');
        switchButton.setAttribute('data-user-id', item.id);

        const name = document.createElement('b');
        name.textContent = item.name || item.email;
        const email = document.createElement('span');
        email.className = 'asw-email';
        email.textContent = item.email || '';
        const role = document.createElement('span');
        role.className = 'asw-role';
        role.textContent = item.roleLabel || item.role || '';
        switchButton.appendChild(name);
        switchButton.appendChild(email);
        switchButton.appendChild(role);

        switchButton.addEventListener('click', function () {
          close(false);
          switchTo(item.id, { allowed: allowed, next: next, accounts: accounts });
        });

        const removeButton = document.createElement('button');
        removeButton.type = 'button';
        removeButton.className = 'asw-remove';
        removeButton.setAttribute('aria-label', 'Xóa ' + (item.email || item.name) + ' khỏi danh sách');
        removeButton.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6l12 12"/><path d="M18 6L6 18"/></svg>';
        removeButton.addEventListener('click', function () {
          const client = api();
          if (!client) return;
          client
            .post('/api/auth/accounts/remove', { userId: item.id })
            .then(function () {
              accounts = accounts.filter(function (account) {
                return account.id !== item.id;
              });
              render();
            })
            .catch(function (error) {
              toast((error && error.message) || 'Không thể xóa tài khoản.', 'error');
            });
        });

        row.appendChild(switchButton);
        row.appendChild(removeButton);
        list.appendChild(row);
      });
    }

    function load() {
      loaded = true;
      const client = api();
      if (!client) {
        render();
        return;
      }
      client
        .get('/api/auth/accounts')
        .then(function (response) {
          accounts = (response && response.data && response.data.accounts) || [];
          render();
        })
        .catch(function () {
          accounts = [];
          render();
        });
    }

    trigger.addEventListener('click', function () {
      if (menu.hidden) open();
      else close(false);
    });

    document.addEventListener('click', function (event) {
      if (!root.contains(event.target)) close(false);
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' || event.key === 'Esc') {
        if (!menu.hidden) close(true);
      }
    });

    menu.addEventListener('keydown', function (event) {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      const items = Array.prototype.slice.call(menu.querySelectorAll('button, a'));
      if (!items.length) return;
      const index = items.indexOf(document.activeElement);
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      const nextIndex = (index + delta + items.length) % items.length;
      items[nextIndex].focus();
      event.preventDefault();
    });

    const logoutButton = menu.querySelector('[data-asw-logout]');
    if (logoutButton) {
      logoutButton.addEventListener('click', function () {
        const client = api();
        if (!client) return;
        client.post('/api/auth/logout').then(function () {
          if (window.FormDraft) window.FormDraft.clearAll();
          window.location.replace('/login');
        }).catch(function () {
          if (window.FormDraft) window.FormDraft.clearAll();
          window.location.replace('/login');
        });
      });
    }

    const logoutAllButton = menu.querySelector('[data-asw-logout-all]');
    if (logoutAllButton) {
      logoutAllButton.addEventListener('click', function () {
        const client = api();
        if (!client) return;
        client.post('/api/auth/logout-all').then(function () {
          if (window.FormDraft) window.FormDraft.clearAll();
          window.location.replace('/login');
        }).catch(function () {
          if (window.FormDraft) window.FormDraft.clearAll();
          window.location.replace('/login');
        });
      });
    }
  }

  /** Trang login: thẻ "Tiếp tục với ..." */
  function initLoginCards(root) {
    const client = api();
    if (!client) return;
    const next = safeNext(root.getAttribute('data-asw-next')) ? root.getAttribute('data-asw-next') : '/account';

    client
      .get('/api/auth/accounts')
      .then(function (response) {
        const accounts = (response && response.data && response.data.accounts) || [];
        if (accounts.length === 0) return;
        let added = false;
        accounts.forEach(function (item) {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'asw-card';
          const label = document.createElement('b');
          label.textContent = 'Tiếp tục với ' + (item.name || item.email);
          const email = document.createElement('span');
          email.textContent = item.email || '';
          button.appendChild(label);
          button.appendChild(email);
          button.addEventListener('click', function () {
            switchTo(item.id, { loginPage: true, next: next, accounts: accounts });
          });
          root.appendChild(button);
          added = true;
        });
        if (added) root.removeAttribute('hidden');
      })
      .catch(function () {
        // Không có vault hoặc lỗi: ẩn danh sách, để form đăng nhập bình thường.
      });
  }

  ready(function () {
    const adminRoot = document.querySelector('[data-asw]');
    if (adminRoot) initAdminDropdown(adminRoot);

    const loginRoot = document.querySelector('[data-asw-login]');
    if (loginRoot) initLoginCards(loginRoot);
  });
})();
