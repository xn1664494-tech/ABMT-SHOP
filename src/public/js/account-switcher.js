(function () {
  'use strict';

  function ready(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
    else fn();
  }

  function api() { return window.ABMT && window.ABMT.api ? window.ABMT.api : null; }
  function toast(message, type) {
    if (window.ABMT && window.ABMT.toast && window.ABMT.toast.show) {
      window.ABMT.toast.show(message, { type: type || 'info' });
    }
  }

  function safeNext(value) {
    if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return false;
    return !value.includes('\\') && !value.includes('://');
  }

  function currentPath() { return window.location.pathname + window.location.search; }
  function roleFallback(role) { return role === 'customer' ? '/' : '/admin'; }

  function redirectAfterAuth(user, context) {
    const role = (user && user.role) || '';
    const allowed = context && Array.isArray(context.allowed) ? context.allowed : null;
    const next = context && context.next ? context.next : currentPath();
    let target;
    if (allowed && allowed.indexOf(role) === -1) target = roleFallback(role);
    else if (context && context.loginPage) target = safeNext(next) ? next : '/account';
    else target = safeNext(next) ? next : (role === 'customer' ? '/' : '/admin');
    window.location.replace(target);
  }

  function switchTo(userId, context) {
    const client = api();
    if (!client) return Promise.resolve(false);
    return client.post('/api/auth/switch', { userId: userId })
      .then(function (response) {
        const user = (response && response.data && response.data.user) || {};
        redirectAfterAuth(user, context);
        return true;
      })
      .catch(function (error) {
        if (error && (error.code === 'ACCOUNT_SESSION_EXPIRED' || error.status === 401)) {
          const account = ((context && context.accounts) || []).find(function (item) { return item.id === userId; }) || {};
          openAddDialog({ email: account.email || '', relogin: true, message: 'Phiên của tài khoản này đã hết hạn. Vui lòng nhập lại mật khẩu.' });
          return true;
        }
        toast((error && error.message) || 'Không thể chuyển tài khoản.', 'error');
        return false;
      });
  }

  function getAddDialog() { return document.getElementById('asw-add-dialog'); }

  function openAddDialog(opts) {
    opts = opts || {};
    const dialog = getAddDialog();
    if (!dialog) {
      // fallback: go to login add
      const params = new URLSearchParams();
      if (opts.email) params.set('email', opts.email);
      params.set('next', safeNext(opts.next) ? opts.next : currentPath());
      window.location.href = '/login?' + params.toString();
      return;
    }
    const form = document.getElementById('asw-add-form');
    const err = dialog.querySelector('[data-asw-add-error]');
    const title = document.getElementById('asw-add-title');
    if (title) title.textContent = opts.relogin ? 'Đăng nhập lại tài khoản' : 'Thêm tài khoản';
    if (err) { err.hidden = true; err.textContent = ''; }
    if (form) {
      form.reset();
      const emailInput = form.querySelector('[name="email"]');
      const passInput = form.querySelector('[name="password"]');
      if (emailInput) {
        emailInput.value = opts.email || '';
        emailInput.readOnly = Boolean(opts.email);
      }
      if (passInput) passInput.value = '';
      if (opts.message && err) { err.hidden = false; err.textContent = opts.message; err.style.color = ''; }
    }
    dialog.dataset.next = safeNext(opts.next) ? opts.next : currentPath();
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    const focusTarget = dialog.querySelector(opts.email ? '[name="password"]' : '[name="email"]');
    if (focusTarget) focusTarget.focus();
  }

  function closeAddDialog() {
    const dialog = getAddDialog();
    if (!dialog) return;
    if (typeof dialog.close === 'function') dialog.close();
    else dialog.removeAttribute('open');
  }

  
  function aswFmtDate(v){ if(!v) return '?'; var d=new Date(v); return isNaN(d.getTime())?'?':d.toLocaleString('vi-VN'); }
  function closeAswBlockedModal(){ var d=document.getElementById('asw-blocked-dialog'); if(d && d.open) d.close(); }
  function openAswBlockedModal(info){
    var d=document.getElementById('asw-blocked-dialog'); if(!d){ toast((info&&info.reasonText)||'T?i kho?n ?? b? kh?a.','error'); return; }
    d.dataset.email=info.email||''; d.dataset.password=info.password||''; d.dataset.hasPhone=info.hasPhone?'1':'0';
    var r=d.querySelector('[data-asw-blocked-reason]'); if(r) r.textContent=info.reasonText||'T?i kho?n c?a b?n ?? b? kh?a.';
    var at=d.querySelector('[data-asw-blocked-at]'); if(at) at.textContent=info.blockedAt?('Th?i gian kh?a: '+aswFmtDate(info.blockedAt)) : '';
    var em=d.querySelector('[data-asw-unlock-email]'); if(em) em.value=info.email||'';
    var pw=d.querySelector('[data-asw-unlock-phone-wrap]'); if(pw) pw.hidden=!info.hasPhone;
    var ph=d.querySelector('[data-asw-unlock-phone]'); if(ph){ ph.value=''; ph.required=!!info.hasPhone; }
    var msg=d.querySelector('[data-asw-unlock-message]'); if(msg) msg.value='';
    var sb=d.querySelector('[data-asw-unlock-status]'); if(sb){ sb.hidden=!info.unlockRequest; if(info.unlockRequest){ var st=info.unlockRequest.status; sb.textContent = st==='pending' ? 'Y?u c?u m? kh?a c?a b?n ?ang ch? qu?n tr? vi?n x?t duy?t.' : (st==='rejected' ? ('Y?u c?u m? kh?a tr??c ?? ?? b? t? ch?i.' + (info.unlockRequest.adminNote ? (' L? do: '+info.unlockRequest.adminNote):'')) : (st==='approved' ? 'Y?u c?u m? kh?a ?? ???c duy?t. Vui l?ng th? ??ng nh?p l?i.' : '')); sb.style.display='block'; sb.style.background = st==='pending' ? '#fff8e6' : (st==='rejected' ? '#fff1f1' : '#f0fbf3'); }}
    var ge=d.querySelector('[data-asw-unlock-error]'); if(ge){ ge.hidden=true; ge.textContent=''; ge.style.display='none'; }
    d.querySelectorAll('[data-asw-unlock-err]').forEach(function(el){ el.hidden=true; el.textContent=''; });
    if(typeof d.showModal==='function') d.showModal(); else d.setAttribute('open','');
  }
  function initAswBlockedModal(){
    var d=document.getElementById('asw-blocked-dialog'); if(!d) return;
    var closeBtn=d.querySelector('[data-asw-blocked-close]'); if(closeBtn) closeBtn.addEventListener('click', closeAswBlockedModal);
    d.addEventListener('click', function(e){ if(e.target===d) closeAswBlockedModal(); });
    var chatBtn=d.querySelector('[data-asw-blocked-chat]');
    if(chatBtn) chatBtn.addEventListener('click', function(){
      closeAswBlockedModal();
      try { if(window.ABMTChat && typeof window.ABMTChat.open==='function'){ window.ABMTChat.open({mode:'unlock', email:d.dataset.email||''}); } else { var t=document.querySelector('[data-chat-toggle],#chatWidgetToggle,.chat-widget-toggle'); if(t) t.click(); sessionStorage.setItem('abmt_chat_mode','unlock'); sessionStorage.setItem('abmt_chat_email', d.dataset.email||''); } } catch(_) {}
    });
    var form=d.querySelector('[data-asw-unlock-form]'); if(!form) return;
    form.addEventListener('submit', function(e){
      e.preventDefault();
      var client=api(); if(!client) return;
      var email=d.dataset.email||''; var password=d.dataset.password||'';
      var phone=((d.querySelector('[data-asw-unlock-phone]')||{}).value||'').trim();
      var message=((d.querySelector('[data-asw-unlock-message]')||{}).value||'').trim();
      var hasPhone=d.dataset.hasPhone==='1';
      var ge=d.querySelector('[data-asw-unlock-error]'); if(ge){ ge.hidden=true; ge.textContent=''; ge.style.display='none'; }
      d.querySelectorAll('[data-asw-unlock-err]').forEach(function(el){ el.hidden=true; el.textContent=''; });
      var hasErr=false;
      if(hasPhone && !phone){ var pe=d.querySelector('[data-asw-unlock-err="phone"]'); if(pe){pe.textContent='Vui l?ng nh?p s? ?i?n tho?i ?? ??ng k?.'; pe.hidden=false;} hasErr=true; }
      if(message.length < 20){ var me=d.querySelector('[data-asw-unlock-err="message"]'); if(me){me.textContent='Vui l?ng nh?p gi?i tr?nh ?t nh?t 20 k? t?.'; me.hidden=false;} hasErr=true; }
      if(hasErr) return;
      var btn=form.querySelector('[type="submit"]'); if(btn) btn.disabled=true;
      client.post('/api/auth/unlock-requests', { email:email, password:password, phone:phone, message:message })
        .then(function(res){ var sb=d.querySelector('[data-asw-unlock-status]'); if(sb){ sb.hidden=false; sb.style.display='block'; sb.style.background='#f0fbf3'; sb.textContent=(res&&res.message)||'?? g?i y?u c?u m? kh?a. Vui l?ng ch? qu?n tr? vi?n x?t duy?t.'; } if(btn) btn.disabled=false; })
        .catch(function(err){ var msg=(err&&err.message)||'Kh?ng th? g?i y?u c?u m? kh?a.'; var errs=err&&(err.errors||err.details||[]); if(Array.isArray(errs)&&errs.length){ errs.forEach(function(it){ var el=d.querySelector('[data-asw-unlock-err="'+(it.field||'')+'"]'); if(el){ el.textContent=it.message||msg; el.hidden=false; } else if(ge){ ge.hidden=false; ge.style.display='block'; ge.textContent=it.message||msg; } }); } else if(ge){ ge.hidden=false; ge.style.display='block'; ge.textContent=msg; } if(btn) btn.disabled=false; });
    });
  }

  function initAddDialog(context) {
    const dialog = getAddDialog();
    const form = document.getElementById('asw-add-form');
    if (!dialog || !form) return;
    const err = dialog.querySelector('[data-asw-add-error]');
    const cancel = dialog.querySelector('[data-asw-add-cancel]');
    const submit = dialog.querySelector('[data-asw-add-submit]');

    function setErr(msg) {
      if (!err) return;
      err.hidden = !msg;
      err.textContent = msg || '';
      err.style.color = '';
    }

    // Hiển thị lỗi 400 của validator theo từng trường (email/mật khẩu) thay vì thông báo chung.
    function formatFieldErrors(error) {
      const details = (error && Array.isArray(error.errors) && error.errors)
        || (error && error.data && Array.isArray(error.data.details) && error.data.details)
        || (error && error.data && Array.isArray(error.data.errors) && error.data.errors)
        || null;
      if (!details || !details.length) return '';
      const labels = { email: 'Email', password: 'Mật khẩu' };
      const parts = [];
      details.forEach(function (item) {
        if (!item || !item.message) return;
        const field = String(item.field || '').split('.')[0];
        const label = labels[field] || field;
        parts.push(label ? label + ': ' + item.message : item.message);
      });
      return parts.length ? parts.join(' ') : '';
    }

    if (cancel) cancel.addEventListener('click', closeAddDialog);
    dialog.addEventListener('cancel', function () { setErr(''); });

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      setErr('');
      const client = api();
      if (!client) return;
      const email = String((form.querySelector('[name="email"]') || {}).value || '').trim();
      const password = String((form.querySelector('[name="password"]') || {}).value || '');
      if (!email || !password) { setErr('Vui lòng nhập email và mật khẩu.'); return; }
      if (submit) submit.disabled = true;
      client.post('/api/auth/accounts/add', { email: email, password: password })
        .then(function (response) {
          const user = (response && response.data && response.data.user) || {};
          const next = dialog.dataset.next || (context && context.next) || currentPath();
          redirectAfterAuth(user, { allowed: context && context.allowed, next: next });
        })
        .catch(function (error) {
          setErr(formatFieldErrors(error) || (error && error.message) || 'Không thể thêm tài khoản.');
          if (error && (error.code === 'ACCOUNT_VAULT_FULL' || error.status === 409)) {
            // keep clear message
          }
        })
        .finally(function () { if (submit) submit.disabled = false; });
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
    try { current = JSON.parse(root.getAttribute('data-asw-current') || '{}'); } catch (e) { current = {}; }
    try { allowed = JSON.parse(root.getAttribute('data-asw-allowed') || '[]'); } catch (e) { allowed = []; }
    const next = root.getAttribute('data-asw-next') || currentPath();
    let accounts = [];
    let loaded = false;
    const context = { allowed: allowed, next: next, get accounts() { return accounts; } };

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
      if (!accounts.length) {
        const empty = document.createElement('p');
        empty.className = 'asw-empty';
        empty.textContent = 'Chưa có tài khoản khác.';
        list.appendChild(empty);
        return;
      }

      accounts.forEach(function (item) {
        const row = document.createElement('div');
        row.className = 'asw-row' + (item.isActive ? ' is-active' : '');

        const main = document.createElement('button');
        main.type = 'button';
        main.className = 'asw-row-main';
        main.setAttribute('role', 'menuitem');
        main.setAttribute('data-user-id', item.id);
        if (item.isActive) {
          main.disabled = true;
          main.setAttribute('aria-current', 'true');
        }

        const top = document.createElement('span');
        top.className = 'asw-row-top';
        if (item.isActive) {
          const check = document.createElement('span');
          check.className = 'asw-check-inline';
          check.setAttribute('aria-hidden', 'true');
          check.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>';
          top.appendChild(check);
        }
        const name = document.createElement('b');
        name.textContent = item.name || item.email || 'Tài khoản';
        top.appendChild(name);

        const email = document.createElement('span');
        email.className = 'asw-email';
        email.textContent = item.email || '';
        const role = document.createElement('span');
        role.className = 'asw-role';
        role.textContent = item.roleLabel || item.role || '';

        main.appendChild(top);
        main.appendChild(email);
        main.appendChild(role);

        if (!item.isActive) {
          main.addEventListener('click', function () {
            close(false);
            switchTo(item.id, { allowed: allowed, next: next, accounts: accounts });
          });
        }

        const removeButton = document.createElement('button');
        removeButton.type = 'button';
        removeButton.className = 'asw-remove';
        removeButton.setAttribute('aria-label', 'Gỡ ' + (item.email || item.name || 'tài khoản') + ' khỏi danh sách');
        removeButton.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6l12 12"/><path d="M18 6L6 18"/></svg>';
        removeButton.addEventListener('click', function () {
          const client = api();
          if (!client) return;
          client.post('/api/auth/accounts/remove', { userId: item.id })
            .then(function () {
              accounts = accounts.filter(function (account) { return account.id !== item.id; });
              render();
            })
            .catch(function (error) { toast((error && error.message) || 'Không thể gỡ tài khoản.', 'error'); });
        });

        row.appendChild(main);
        row.appendChild(removeButton);
        list.appendChild(row);
      });
    }

    function load() {
      loaded = true;
      const client = api();
      if (!client) { render(); return; }
      client.get('/api/auth/accounts')
        .then(function (response) {
          accounts = (response && response.data && response.data.accounts) || [];
          render();
        })
        .catch(function () { accounts = []; render(); });
    }

    trigger.addEventListener('click', function () {
      if (menu.hidden) open(); else close(false);
    });
    document.addEventListener('click', function (event) { if (!root.contains(event.target)) close(false); });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' || event.key === 'Esc') { if (!menu.hidden) close(true); }
    });
    menu.addEventListener('keydown', function (event) {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      const items = Array.prototype.slice.call(menu.querySelectorAll('button:not([disabled]), a'));
      if (!items.length) return;
      const index = items.indexOf(document.activeElement);
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      const nextIndex = (index + delta + items.length) % items.length;
      items[nextIndex].focus();
      event.preventDefault();
    });

    const addButton = menu.querySelector('[data-asw-add]');
    if (addButton) addButton.addEventListener('click', function () { close(false); openAddDialog({ next: next }); });

    const logoutButton = menu.querySelector('[data-asw-logout]');
    if (logoutButton) logoutButton.addEventListener('click', function () {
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

    const logoutAllButton = menu.querySelector('[data-asw-logout-all]');
    if (logoutAllButton) logoutAllButton.addEventListener('click', function () {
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

    initAddDialog(context);
  }

  /** Trang login: thẻ "Tiếp tục với ..." */
  function initLoginCards(root) {
    const client = api();
    if (!client) return;
    const next = safeNext(root.getAttribute('data-asw-next')) ? root.getAttribute('data-asw-next') : '/account';
    client.get('/api/auth/accounts').then(function (response) {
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
    }).catch(function () {});
  }

  window.ABMTAccountSwitcher = {
    openAddDialog: openAddDialog,
    switchTo: switchTo,
  };

  ready(function () {
    const adminRoot = document.querySelector('[data-asw]');
    if (adminRoot) initAdminDropdown(adminRoot);
    else initAddDialog({ next: currentPath() });

    const loginRoot = document.querySelector('[data-asw-login]');
    if (loginRoot) initLoginCards(loginRoot);
  });
})();
