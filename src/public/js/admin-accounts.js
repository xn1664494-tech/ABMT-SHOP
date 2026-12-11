(function () {
  'use strict';

  var PAGE = window.__ACC_PAGE__ || {};
  var listEl = document.getElementById('acc-list');
  var detailBody = document.getElementById('acc-detail-body');
  var detailTitle = document.getElementById('acc-detail-title');
  var detailHint = document.getElementById('acc-detail-hint');
  var currentDetail = null; // { id, revealed, user }
  var selectedId = null;
  var passwordTargetId = '';
  var passwordResultTimer = null;
  var secretValue = '';
  var secretTimer = null;
  var confirmResolver = null;

  function api() { return window.ABMT && window.ABMT.api ? window.ABMT.api : null; }
  function toast(msg, type) { if (window.ABMT && window.ABMT.toast) window.ABMT.toast.show(msg, { type: type || 'info' }); }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
  function fmtDate(v) { if (!v) return '—'; var d = new Date(v); return isNaN(d.getTime()) ? '—' : d.toLocaleDateString('vi-VN'); }
  function fmtDateTime(v) { if (!v) return '—'; var d = new Date(v); return isNaN(d.getTime()) ? '—' : d.toLocaleString('vi-VN'); }
  function fmtMoney(v) { return Number(v || 0).toLocaleString('vi-VN') + ' ₫'; }
  var ROLE_LABELS = { admin: 'Quản trị viên', hr: 'Nhân sự', pr: 'Truyền thông', customer: 'Khách hàng' };

  function openDialog(id) {
    var d = document.getElementById(id);
    if (!d) return;
    if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
  }
  function closeDialog(id) {
    var d = document.getElementById(id);
    if (!d) return;
    if (typeof d.close === 'function') d.close(); else d.removeAttribute('open');
  }
  function setDialogError(dialogId, msg) {
    var d = document.getElementById(dialogId);
    var el = d ? d.querySelector('.adm-dialog-error') : null;
    if (!el) return;
    el.hidden = !msg;
    el.textContent = msg || '';
  }

  function showSecret(title, value, ttlSeconds) {
    clearSecret();
    secretValue = String(value || '');
    var t = document.getElementById('acc-secret-title');
    var v = document.getElementById('acc-secret-value');
    var countdown = document.getElementById('acc-secret-countdown');
    var note = document.getElementById('acc-secret-copy-note');
    if (t) t.textContent = title || 'Mật khẩu tạm thời';
    if (v) v.textContent = secretValue;
    if (note) { note.hidden = true; note.textContent = ''; }
    var remaining = Math.max(1, Number(ttlSeconds) || 60);
    var renderCountdown = function () {
      if (countdown) countdown.textContent = String(remaining);
    };
    renderCountdown();
    secretTimer = setInterval(function () {
      remaining -= 1;
      if (remaining <= 0) {
        clearSecret();
        closeDialog('acc-secret-dialog');
        return;
      }
      renderCountdown();
    }, 1000);
    openDialog('acc-secret-dialog');
  }

  function clearSecret() {
    if (secretTimer) { clearInterval(secretTimer); secretTimer = null; }
    secretValue = '';
    var v = document.getElementById('acc-secret-value');
    if (v) v.textContent = '';
  }

  function confirmDialog(message, options) {
    var opts = options || {};
    var dialog = document.getElementById('acc-confirm-dialog');
    if (!dialog) return Promise.resolve(window.confirm(message));
    var title = document.getElementById('acc-confirm-title');
    var msg = document.getElementById('acc-confirm-message');
    var ok = dialog.querySelector('[data-acc-confirm-ok]');
    if (title) title.textContent = opts.title || 'Xác nhận';
    if (msg) msg.textContent = message;
    if (ok) {
      ok.textContent = opts.confirmLabel || 'Đồng ý';
      ok.className = 'adm-btn' + (opts.danger ? ' adm-btn--danger' : '');
    }
    return new Promise(function (resolve) {
      confirmResolver = resolve;
      openDialog('acc-confirm-dialog');
    });
  }

  function resolveConfirm(value) {
    var resolver = confirmResolver;
    confirmResolver = null;
    closeDialog('acc-confirm-dialog');
    if (resolver) resolver(Boolean(value));
  }

  function renderDetailLoading() {
    if (detailBody) detailBody.innerHTML = '<p class="adm-empty-item">Đang tải...</p>';
  }

  function renderDetail(user, revealed, summary) {
    if (!user) { if (detailBody) detailBody.innerHTML = '<p class="adm-empty-item">Không tìm thấy tài khoản.</p>'; return; }
    var isSelf = String(user.id) === String(PAGE.currentUserId);
    var isDeleted = Boolean(user.isDeleted);
    var statusLabel = isDeleted ? 'Đã xóa' : (user.status === 'active' ? 'Hoạt động' : 'Bị khóa');
    var statusClass = isDeleted || user.status !== 'active' ? 'badge-danger' : 'badge-soft';
    var phone = user.phone || '—';
    var phoneVerified = user.phoneVerified ? 'Đã xác minh' : 'Chưa xác minh';
    var addresses = Array.isArray(user.addresses) ? user.addresses : [];

    var html = '';
    html += '<div class="acc-detail-top">';
    html += '  <div class="acc-detail-toggle">';
    if (PAGE.currentUserRole === 'admin') {
      html += '    <label class="acc-toggle"><input type="radio" name="acc-reveal" value="0"' + (!revealed ? ' checked' : '') + '> <span>Ẩn bớt</span></label>';
      html += '    <label class="acc-toggle"><input type="radio" name="acc-reveal" value="1"' + (revealed ? ' checked' : '') + '> <span>Xem đầy đủ thông tin</span></label>';
    } else {
      html += '    <span class="adm-hint">Thông tin nhạy cảm đang được ẩn bớt.</span>';
    }
    html += '  </div>';
    html += '  <div style="display:flex;gap:8px;align-items:center;">';
    html += '    <span class="badge ' + statusClass + '">' + esc(statusLabel) + '</span>';
    html += '    <button type="button" class="adm-btn adm-btn--ghost adm-btn--sm acc-detail-close" data-acc-close>Đóng</button>';
    html += '  </div>';
    html += '</div>';

    html += '<section class="acc-detail-section"><h4>Thông tin đăng ký</h4><dl class="adm-dl">';
    html += '<dt>Họ tên</dt><dd>' + esc(user.name || '—') + '</dd>';
    html += '<dt>Email</dt><dd>' + esc(user.email || '—') + '</dd>';
    html += '<dt>Số điện thoại</dt><dd>' + esc(phone) + (user.phone ? ' <span class="adm-s2">(' + phoneVerified + ')</span>' : '') + '</dd>';
    html += '<dt>Vai trò</dt><dd>' + esc(ROLE_LABELS[user.role] || user.role || '—') + '</dd>';
    html += '<dt>Trạng thái</dt><dd>' + esc(statusLabel) + '</dd>';
    html += '<dt>Ngày đăng ký</dt><dd>' + esc(fmtDateTime(user.createdAt)) + '</dd>';
    html += '<dt>Lần đăng nhập gần nhất</dt><dd>' + esc(fmtDateTime(user.lastLoginAt)) + '</dd>';
    html += '</dl></section>';

    html += '<section class="acc-detail-section"><h4>Sổ địa chỉ</h4>';
    if (addresses.length) {
      html += '<ul class="acc-addr-list">';
      addresses.forEach(function (a) {
        var line = revealed
          ? [a.recipient, a.phone, a.street || a.detail, a.ward, a.city, a.provinceCode].filter(Boolean).join(', ')
          : [a.label || 'Địa chỉ', a.city || a.ward || ''].filter(Boolean).join(' - ');
        html += '<li>' + esc(line || 'Địa chỉ') + (a.isDefault ? ' <span class="adm-s2">(Mặc định)</span>' : '') + '</li>';
      });
      html += '</ul>';
    } else {
      html += '<p class="adm-hint">Chưa có địa chỉ.</p>';
    }
    html += '</section>';

    html += '<section class="acc-detail-section"><h4>Thống kê đơn hàng</h4>';
    if (summary) {
      html += '<dl class="adm-dl">';
      html += '<dt>Số đơn (delivered/completed)</dt><dd>' + esc(String(summary.orderCount || 0)) + '</dd>';
      html += '<dt>Tổng chi tiêu</dt><dd>' + esc(fmtMoney(summary.totalSpent || 0)) + '</dd>';
      html += '<dt>Đơn gần nhất</dt><dd>' + esc(fmtDateTime(summary.lastOrderAt)) + '</dd>';
      html += '</dl>';
    } else {
      html += '<p class="adm-hint">Đang tải thống kê...</p>';
    }
    html += '</section>';

    html += '<section class="acc-detail-section"><h4>Thao tác</h4><div class="adm-row-actions" style="flex-wrap:wrap;gap:8px;">';
    if (PAGE.canManage && !isDeleted) {
      html += '<button type="button" class="adm-btn adm-btn--sm" data-acc-action="edit">Sửa</button>';
      if (!isSelf && user.role !== 'admin') {
        html += '<button type="button" class="adm-btn adm-btn--sm adm-btn--outline" data-acc-action="password">Mật khẩu</button>';
      }
      if (!isSelf) {
        html += '<button type="button" class="adm-btn adm-btn--sm ' + (user.status === 'active' ? 'adm-btn--danger' : 'adm-btn--outline') + '" data-acc-action="toggle-status">' + (user.status === 'active' ? 'Khóa tài khoản' : 'Mở khóa') + '</button>';
        if (user.role !== 'admin' && user.status === 'active') {
          html += '<button type="button" class="adm-btn adm-btn--sm adm-btn--outline" data-acc-action="promote">Cấp quyền admin</button>';
        }
        html += '<button type="button" class="adm-btn adm-btn--sm adm-btn--danger" data-acc-action="delete">Xóa mềm</button>';
      }
    }
    if (PAGE.canManage && isDeleted) {
      html += '<button type="button" class="adm-btn adm-btn--sm" data-acc-action="restore">Khôi phục</button>';
      if (!isSelf && PAGE.tab === 'deleted') {
        html += '<button type="button" class="adm-btn adm-btn--sm adm-btn--danger" data-acc-action="purge">Xóa vĩnh viễn</button>';
      }
    }
    if (!isDeleted && !isSelf && ['admin','hr','pr'].indexOf(user.role) !== -1 && window.ABMTAccountSwitcher) {
      var loginEmail = revealed ? (user.email || '') : '';
      html += '<button type="button" class="adm-btn adm-btn--sm adm-btn--outline" data-acc-action="login-as" data-acc-login-email="' + esc(loginEmail) + '">Đăng nhập tài khoản này</button>';
    }
    if (PAGE.currentUserRole === 'admin' && user.role === 'admin' && !isSelf && !isDeleted) {
      html += '<button type="button" class="adm-btn adm-btn--sm adm-btn--danger" data-acc-action="revoke">Thu hồi quyền admin</button>';
    }
    if (isSelf) html += '<span class="adm-hint">Đây là tài khoản đang đăng nhập.</span>';
    html += '</div></section>';

    if (detailTitle) detailTitle.textContent = user.name || 'Chi tiết tài khoản';
    if (detailHint) detailHint.textContent = (ROLE_LABELS[user.role] || user.role) + ' · ' + (user.email || '');
    if (detailBody) detailBody.innerHTML = html;
  }

  function openDetailDrawer() {
    var pane = document.getElementById('acc-detail-pane');
    if (pane) pane.classList.add('is-open');
  }
  function closeDetailDrawer() {
    var pane = document.getElementById('acc-detail-pane');
    if (pane) pane.classList.remove('is-open');
  }

  function loadDetail(userId, reveal) {
    var client = api();
    if (!client || !userId) return;
    selectedId = String(userId);
    Array.prototype.forEach.call(document.querySelectorAll('.acc-item.is-selected'), function (el) { el.classList.remove('is-selected'); });
    var active = document.querySelector('.acc-item[data-user-id="' + CSS.escape(selectedId) + '"]');
    if (active) active.classList.add('is-selected');
    openDetailDrawer();

    renderDetailLoading();
    var detailUrl = '/api/admin/users/' + encodeURIComponent(userId) + (reveal ? '?reveal=1' : '');
    Promise.all([
      client.get(detailUrl),
      client.get('/api/admin/users/' + encodeURIComponent(userId) + '/summary').catch(function () { return { data: null }; }),
    ]).then(function (results) {
      var detailRes = results[0];
      var summaryRes = results[1];
      var data = detailRes && detailRes.data ? detailRes.data : {};
      var user = data.user || null;
      var revealed = Boolean(data.revealed);
      var summary = summaryRes && summaryRes.data ? summaryRes.data : null;
      currentDetail = { id: userId, revealed: revealed, user: user, summary: summary };
      renderDetail(user, revealed, summary);
      bindDetailEvents();
    }).catch(function (err) {
      if (detailBody) detailBody.innerHTML = '<p class="adm-empty-item">' + esc((err && err.message) || 'Không thể tải chi tiết.') + '</p>';
    });
  }

  function bindDetailEvents() {
    if (!detailBody) return;
    Array.prototype.forEach.call(detailBody.querySelectorAll('input[name="acc-reveal"]'), function (radio) {
      radio.addEventListener('change', function () {
        if (!currentDetail) return;
        var wantReveal = radio.value === '1';
        if (wantReveal && !currentDetail.revealed) {
          loadDetail(currentDetail.id, true);
        } else if (!wantReveal && currentDetail.revealed) {
          loadDetail(currentDetail.id, false);
        }
      });
    });

    Array.prototype.forEach.call(detailBody.querySelectorAll('[data-acc-action]'), function (btn) {
      btn.addEventListener('click', function () { handleDetailAction(btn.getAttribute('data-acc-action'), btn); });
    });
    Array.prototype.forEach.call(detailBody.querySelectorAll('[data-acc-close]'), function (btn) {
      btn.addEventListener('click', function () {
        var pane = document.getElementById('acc-detail-pane');
        if (pane) pane.classList.remove('is-open');
      });
    });
  }

  async function handleDetailAction(action, btn) {
    if (!currentDetail || !currentDetail.user) return;
    var user = currentDetail.user;
    var client = api();
    if (!client) return;

    if (action === 'edit') {
      if (!currentDetail.revealed) {
        // fetch revealed for edit
        client.get('/api/admin/users/' + encodeURIComponent(user.id) + '?reveal=1').then(function (res) {
          var u = res && res.data && res.data.user ? res.data.user : user;
          currentDetail.revealed = true; currentDetail.user = u;
          renderDetail(u, true, currentDetail.summary);
          bindDetailEvents();
          openEdit(u);
        }).catch(function (e) { toast((e && e.message) || 'Không thể tải dữ liệu sửa.', 'error'); });
      } else {
        openEdit(user);
      }
      return;
    }

    if (action === 'password') {
      openPasswordDialog(user);
      return;
    }

    if (action === 'toggle-status') {
      var nextStatus = user.status === 'active' ? 'blocked' : 'active';
      if (!(await confirmDialog((nextStatus === 'blocked' ? 'Khóa' : 'Mở khóa') + ' tài khoản ' + (user.name || '') + '?', { title: nextStatus === 'blocked' ? 'Khóa tài khoản' : 'Mở khóa tài khoản', confirmLabel: nextStatus === 'blocked' ? 'Khóa' : 'Mở khóa', danger: nextStatus === 'blocked' }))) return;
      btnDisable(action, true);
      client.patch('/api/admin/users/' + encodeURIComponent(user.id) + '/status', { status: nextStatus }).then(function () {
        toast(nextStatus === 'blocked' ? 'Đã khóa tài khoản.' : 'Đã mở khóa tài khoản.', 'success');
        loadDetail(user.id, currentDetail.revealed);
        refreshListSilently();
      }).catch(function (e) { toast((e && e.message) || 'Không thể cập nhật trạng thái.', 'error'); })
        .finally(function () { btnDisable(action, false); });
      return;
    }

    if (action === 'promote') {
      if (!(await confirmDialog('Cấp quyền quản trị viên cho ' + (user.name || 'tài khoản này') + '? Người này sẽ truy cập được toàn bộ trang quản trị.', { title: 'Cấp quyền admin', confirmLabel: 'Cấp quyền' }))) return;
      btnDisable(action, true);
      client.patch('/api/admin/users/' + encodeURIComponent(user.id) + '/role', { role: 'admin' }).then(function () {
        toast('Đã cấp quyền quản trị viên.', 'success');
        loadDetail(user.id, currentDetail.revealed);
        refreshListSilently();
      }).catch(function (e) { toast((e && e.message) || 'Không thể cấp quyền.', 'error'); })
        .finally(function () { btnDisable(action, false); });
      return;
    }

    if (action === 'delete') {
      if (!(await confirmDialog('Xóa mềm tài khoản ' + (user.name || '') + '? Tài khoản sẽ chuyển sang tab Đã xóa.', { title: 'Xóa mềm tài khoản', confirmLabel: 'Xóa', danger: true }))) return;
      btnDisable(action, true);
      client.del('/api/admin/users/' + encodeURIComponent(user.id)).then(function () {
        toast('Đã xóa tài khoản.', 'success');
        refreshListSilently();
        loadDetail(user.id, false);
      }).catch(function (e) { toast((e && e.message) || 'Không thể xóa tài khoản.', 'error'); })
        .finally(function () { btnDisable(action, false); });
      return;
    }

    if (action === 'restore') {
      if (!(await confirmDialog('Khôi phục tài khoản ' + (user.name || '') + '?', { title: 'Khôi phục tài khoản', confirmLabel: 'Khôi phục' }))) return;
      btnDisable(action, true);
      client.patch('/api/admin/users/' + encodeURIComponent(user.id) + '/restore', {}).then(function () {
        toast('Đã khôi phục tài khoản.', 'success');
        refreshListSilently();
        loadDetail(user.id, false);
      }).catch(function (e) { toast((e && e.message) || 'Không thể khôi phục.', 'error'); })
        .finally(function () { btnDisable(action, false); });
      return;
    }

    if (action === 'purge') {
      if (!(await confirmDialog('Xóa vĩnh viễn tài khoản ' + (user.name || '') + '? Hành động này KHÔNG THỂ khôi phục.', { title: 'Xóa vĩnh viễn', confirmLabel: 'Xóa vĩnh viễn', danger: true }))) return;
      btnDisable(action, true);
      client.del('/api/admin/users/' + encodeURIComponent(user.id) + '/permanent').then(function () {
        toast('Đã xóa vĩnh viễn tài khoản.', 'success');
        if (detailBody) detailBody.innerHTML = '<p class="adm-empty-item">Tài khoản đã bị xóa vĩnh viễn.</p>';
        if (detailTitle) detailTitle.textContent = 'Chi tiết tài khoản';
        if (detailHint) detailHint.textContent = 'Chọn một tài khoản từ danh sách';
        currentDetail = null;
        refreshListSilently();
      }).catch(function (e) { toast((e && e.message) || 'Không thể xóa vĩnh viễn tài khoản.', 'error'); })
        .finally(function () { btnDisable(action, false); });
      return;
    }

    if (action === 'login-as') {
      if (!window.ABMTAccountSwitcher || !window.ABMTAccountSwitcher.openAddDialog) return;
      var loginEmail = (btn && btn.getAttribute('data-acc-login-email')) || (currentDetail.revealed ? (user.email || '') : '');
      if (!loginEmail || loginEmail.indexOf('*') !== -1) {
        // Email trong chi tiết đang bị che: lấy email thật qua chế độ xem đầy đủ rồi mới mở hộp thoại.
        btnDisable(action, true);
        client.get('/api/admin/users/' + encodeURIComponent(user.id) + '?reveal=1').then(function (res) {
          var realUser = res && res.data && res.data.user ? res.data.user : null;
          var realEmail = realUser ? (realUser.email || '') : '';
          if (!realEmail || realEmail.indexOf('*') !== -1) {
            toast('Không lấy được email thật của tài khoản này.', 'error');
            return;
          }
          window.ABMTAccountSwitcher.openAddDialog({ email: realEmail });
        }).catch(function (e) {
          toast((e && e.message) || 'Không thể mở hộp thoại đăng nhập.', 'error');
        }).finally(function () { btnDisable(action, false); });
        return;
      }
      window.ABMTAccountSwitcher.openAddDialog({ email: loginEmail });
      return;
    }

    if (action === 'revoke') {
      openRevokeDialog(user);
      return;
    }
  }

  function openRevokeDialog(user) {
    var dialog = document.getElementById('acc-revoke-dialog');
    if (!dialog || !user) return;
    var nameEl = dialog.querySelector('[data-acc-revoke-name]');
    if (nameEl) nameEl.textContent = user.name || user.email || 'tài khoản này';
    var roleSelect = dialog.querySelector('[data-acc-revoke-role]');
    if (roleSelect) roleSelect.value = 'customer';
    setDialogError('acc-revoke-dialog', '');
    revokeTargetId = String(user.id);
    openDialog('acc-revoke-dialog');
  }

  var revokeTargetId = '';

  function submitRevoke() {
    var client = api();
    var dialog = document.getElementById('acc-revoke-dialog');
    if (!client || !dialog || !revokeTargetId) return;
    var roleSelect = dialog.querySelector('[data-acc-revoke-role]');
    var confirmBtn = dialog.querySelector('[data-acc-revoke-confirm]');
    var newRole = roleSelect ? roleSelect.value : 'customer';
    setDialogError('acc-revoke-dialog', '');
    if (confirmBtn) confirmBtn.disabled = true;
    client.patch('/api/admin/users/' + encodeURIComponent(revokeTargetId) + '/role', { role: newRole }).then(function (res) {
      var data = (res && res.data) || {};
      var updatedUser = data.user || null;
      closeDialog('acc-revoke-dialog');
      toast('Đã thu hồi quyền admin. Tài khoản sẽ phải đăng nhập lại.', 'success');
      if (currentDetail && String(currentDetail.id) === revokeTargetId) {
        if (updatedUser) {
          currentDetail.user = Object.assign({}, currentDetail.user, updatedUser);
        } else if (currentDetail.user) {
          currentDetail.user.role = newRole;
        }
        renderDetail(currentDetail.user, currentDetail.revealed, currentDetail.summary);
        bindDetailEvents();
      }
      // Cập nhật nhãn vai trò trên dòng danh sách mà không tải lại trang.
      var item = document.querySelector('.acc-item[data-user-id="' + CSS.escape(revokeTargetId) + '"]');
      if (item) {
        item.setAttribute('data-user-role', newRole);
        var meta = item.querySelector('.adm-s2');
        if (meta) meta.textContent = ROLE_LABELS[newRole] || newRole;
      }
      revokeTargetId = '';
    }).catch(function (e) {
      setDialogError('acc-revoke-dialog', (e && e.message) || 'Không thể thu hồi quyền admin.');
    }).finally(function () { if (confirmBtn) confirmBtn.disabled = false; });
  }

  function btnDisable(action, disabled) {
    if (!detailBody) return;
    var b = detailBody.querySelector('[data-acc-action="' + action + '"]');
    if (b) b.disabled = disabled;
  }

  function refreshListSilently() {
    // simple reload to keep counts/tabs consistent
    setTimeout(function () { window.location.reload(); }, 350);
  }

  function openEdit(user) {
    var form = document.getElementById('acc-edit-form');
    if (!form) return;
    form.userId.value = user.id || '';
    form.name.value = user.name || '';
    form.email.value = user.email || '';
    form.phone.value = user.phone || '';
    form.status.value = user.status || 'active';
    setDialogError('acc-edit-dialog', '');
    openDialog('acc-edit-dialog');
  }

  function initEditDialog() {
    var form = document.getElementById('acc-edit-form');
    var cancel = document.querySelector('[data-acc-edit-cancel]');
    if (!form) return;
    if (cancel) cancel.addEventListener('click', function () { closeDialog('acc-edit-dialog'); });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      setDialogError('acc-edit-dialog', '');
      var client = api(); if (!client) return;
      var userId = form.userId.value;
      var payload = {
        name: form.name.value.trim(),
        email: form.email.value.trim(),
        phone: form.phone.value.trim(),
        status: form.status.value,
      };
      var submit = form.querySelector('button[type="submit"]');
      if (submit) submit.disabled = true;
      client.put('/api/admin/users/' + encodeURIComponent(userId), payload).then(function () {
        if (window.FormDraft && form) { try { window.FormDraft.clearForm(form); } catch (e) {} }
        closeDialog('acc-edit-dialog');
        toast('Đã cập nhật tài khoản.', 'success');
        loadDetail(userId, true);
        refreshListSilently();
      }).catch(function (err) {
        setDialogError('acc-edit-dialog', (err && err.message) || 'Không thể cập nhật.');
      }).finally(function () { if (submit) submit.disabled = false; });
    });
  }

  function initCreateDialog() {
    var openBtn = document.getElementById('btn-open-create-user');
    var form = document.getElementById('acc-create-form');
    var cancel = document.querySelector('[data-acc-create-cancel]');
    if (openBtn && form) {
      openBtn.addEventListener('click', function () {
        form.reset();
        setDialogError('acc-create-dialog', '');
        openDialog('acc-create-dialog');
      });
    }
    if (cancel) cancel.addEventListener('click', function () { closeDialog('acc-create-dialog'); });
    if (!form) return;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      setDialogError('acc-create-dialog', '');
      var client = api(); if (!client) return;
      var payload = {
        name: form.name.value.trim(),
        email: form.email.value.trim(),
        phone: form.phone.value.trim(),
        role: form.role.value,
        password: form.password.value,
      };
      if (!payload.password) delete payload.password;
      if (!payload.phone) delete payload.phone;
      var submit = form.querySelector('button[type="submit"]');
      if (submit) submit.disabled = true;
      client.post('/api/admin/users', payload).then(function (res) {
        var data = res && res.data ? res.data : {};
        if (window.FormDraft && form) { try { window.FormDraft.clearForm(form); } catch (e) {} }
        closeDialog('acc-create-dialog');
        toast('Đã tạo tài khoản.', 'success');
        if (data.tempPassword) showSecret('Mật khẩu ban đầu (chỉ hiển thị một lần)', data.tempPassword);
        refreshListSilently();
      }).catch(function (err) {
        setDialogError('acc-create-dialog', (err && err.message) || 'Không thể tạo tài khoản.');
      }).finally(function () { if (submit) submit.disabled = false; });
    });
  }

  function openPasswordDialog(user) {
    var dialog = document.getElementById('acc-password-dialog');
    var form = document.getElementById('acc-password-form');
    if (!dialog || !form || !user) return;
    passwordTargetId = String(user.id);
    var nameEl = dialog.querySelector('[data-acc-pw-name]');
    if (nameEl) nameEl.textContent = user.name || user.email || 'tài khoản này';
    form.reset();
    clearPasswordResult();
    setDialogError('acc-password-dialog', '');
    setPasswordFieldError('adminPassword', '');
    setPasswordFieldError('newPassword', '');
    setPasswordStep(1);
    openDialog('acc-password-dialog');
  }

  function setPasswordStep(step) {
    var dialog = document.getElementById('acc-password-dialog');
    if (!dialog) return;
    var steps = dialog.querySelectorAll('[data-acc-pw-step]');
    for (var i = 0; i < steps.length; i += 1) {
      steps[i].hidden = Number(steps[i].getAttribute('data-acc-pw-step')) !== step;
    }
    var input = dialog.querySelector('input[name="adminPassword"]');
    var submit = dialog.querySelector('[data-acc-pw-submit]');
    var cancel = dialog.querySelector('[data-acc-pw-cancel]');
    if (input) input.disabled = step !== 1;
    if (submit) submit.hidden = step !== 1;
    if (cancel) cancel.textContent = step === 3 ? 'Đóng' : 'Hủy';
  }

  function setPasswordFieldError(field, msg) {
    var dialog = document.getElementById('acc-password-dialog');
    var el = dialog ? dialog.querySelector('[data-acc-pw-field-error="' + field + '"]') : null;
    if (!el) return;
    el.hidden = !msg;
    el.textContent = msg || '';
  }

  // Số ngẫu nhiên an toàn cho mật khẩu gợi ý (fallback cho trình duyệt quá cũ).
  function randomInt(max) {
    if (window.crypto && window.crypto.getRandomValues) {
      var buf = new Uint32Array(1);
      window.crypto.getRandomValues(buf);
      return buf[0] % max;
    }
    return Math.floor(Math.random() * max);
  }

  function generatePassword(length) {
    var upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    var lower = 'abcdefghijkmnopqrstuvwxyz';
    var digits = '23456789';
    var symbols = '!@#$%+-_';
    var all = upper + lower + digits + symbols;
    var pick = function (chars) { return chars.charAt(randomInt(chars.length)); };
    var chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
    while (chars.length < (length || 12)) chars.push(pick(all));
    for (var i = chars.length - 1; i > 0; i -= 1) {
      var j = randomInt(i + 1);
      var tmp = chars[i]; chars[i] = chars[j]; chars[j] = tmp;
    }
    return chars.join('');
  }

  function clearPasswordResult() {
    if (passwordResultTimer) { clearInterval(passwordResultTimer); passwordResultTimer = null; }
    var result = document.getElementById('acc-pw-result');
    if (result) result.value = '';
    var countdown = document.getElementById('acc-pw-countdown');
    if (countdown) countdown.textContent = '';
  }

  function showPasswordResult(targetId, plainPassword) {
    var result = document.getElementById('acc-pw-result');
    var countdown = document.getElementById('acc-pw-countdown');
    setPasswordStep(3);
    if (result) { result.value = plainPassword; result.focus(); result.select(); }
    var remaining = 60;
    if (countdown) countdown.textContent = 'Mật khẩu tự ẩn sau ' + remaining + ' giây.';
    if (passwordResultTimer) clearInterval(passwordResultTimer);
    passwordResultTimer = setInterval(function () {
      remaining -= 1;
      if (remaining <= 0) {
        clearPasswordResult();
        closeDialog('acc-password-dialog');
        return;
      }
      if (countdown) countdown.textContent = 'Mật khẩu tự ẩn sau ' + remaining + ' giây.';
    }, 1000);
    loadDetail(targetId, false);
  }

  function initPasswordDialog() {
    var dialog = document.getElementById('acc-password-dialog');
    var form = document.getElementById('acc-password-form');
    var cancel = document.querySelector('[data-acc-pw-cancel]');
    var generateBtn = dialog ? dialog.querySelector('[data-acc-pw-generate]') : null;
    var saveBtn = dialog ? dialog.querySelector('[data-acc-pw-save]') : null;
    var copyBtn = dialog ? dialog.querySelector('[data-acc-pw-copy]') : null;
    if (!dialog || !form) return;

    if (cancel) cancel.addEventListener('click', function () { closeDialog('acc-password-dialog'); });
    dialog.addEventListener('close', function () {
      passwordTargetId = '';
      form.reset();
      clearPasswordResult();
      setPasswordStep(1);
      setDialogError('acc-password-dialog', '');
      setPasswordFieldError('adminPassword', '');
      setPasswordFieldError('newPassword', '');
    });

    var toggles = dialog.querySelectorAll('[data-acc-pw-toggle]');
    for (var t = 0; t < toggles.length; t += 1) {
      toggles[t].addEventListener('click', function () {
        var name = this.getAttribute('data-acc-pw-toggle');
        var input = form.querySelector('input[name="' + name + '"]');
        if (!input) return;
        var show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        this.textContent = show ? 'Ẩn' : 'Hiện';
      });
    }

    // Bước 1: xác thực lại mật khẩu của admin đang đăng nhập.
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var client = api(); if (!client || !passwordTargetId) return;
      var input = form.querySelector('input[name="adminPassword"]');
      var password = input ? input.value : '';
      setPasswordFieldError('adminPassword', '');
      if (!password) {
        setPasswordFieldError('adminPassword', 'Vui lòng nhập mật khẩu quản trị của bạn.');
        return;
      }
      var submit = form.querySelector('[data-acc-pw-submit]');
      if (submit) submit.disabled = true;
      setDialogError('acc-password-dialog', '');
      client.post('/api/admin/accounts/verify-admin-password', {
        password: password,
        targetUserId: passwordTargetId,
      }).then(function () {
        setPasswordStep(2);
        var newInput = form.querySelector('input[name="newPassword"]');
        if (newInput) newInput.focus();
      }).catch(function (err) {
        setDialogError('acc-password-dialog', (err && err.message) || 'Không xác thực được mật khẩu quản trị.');
      }).finally(function () { if (submit) submit.disabled = false; });
    });

    // Bước 2: tạo hoặc lưu mật khẩu mới.
    if (generateBtn) {
      generateBtn.addEventListener('click', function () {
        var input = form.querySelector('input[name="newPassword"]');
        if (!input) return;
        input.value = generatePassword(12);
        input.focus();
        setPasswordFieldError('newPassword', '');
      });
    }

    if (saveBtn) {
      saveBtn.addEventListener('click', function () {
        var client = api(); if (!client || !passwordTargetId) return;
        var input = form.querySelector('input[name="newPassword"]');
        var value = input ? input.value : '';
        setPasswordFieldError('newPassword', '');
        if (value.length < 8 || value.length > 72) {
          setPasswordFieldError('newPassword', 'Mật khẩu phải có từ 8 đến 72 ký tự.');
          return;
        }
        if (!/[A-Za-z]/.test(value) || !/[0-9]/.test(value) || !/[^A-Za-z0-9]/.test(value)) {
          setPasswordFieldError('newPassword', 'Mật khẩu phải có chữ cái, chữ số và ký hiệu.');
          return;
        }
        var targetId = passwordTargetId;
        saveBtn.disabled = true;
        setDialogError('acc-password-dialog', '');
        client.post('/api/admin/accounts/' + encodeURIComponent(targetId) + '/set-password', {
          newPassword: value,
        }).then(function () {
          showPasswordResult(targetId, value);
          toast('Đã đặt mật khẩu mới.', 'success');
        }).catch(function (err) {
          if (err && err.status === 403) setPasswordStep(1);
          setDialogError('acc-password-dialog', (err && err.message) || 'Không thể đặt mật khẩu mới.');
        }).finally(function () { saveBtn.disabled = false; });
      });
    }

    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        var result = document.getElementById('acc-pw-result');
        if (!result || !result.value) return;
        result.select();
        var done = function () { toast('Đã sao chép mật khẩu.', 'success'); };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(result.value).then(done).catch(function () {
            try { document.execCommand('copy'); done(); } catch (e) {}
          });
        } else {
          try { document.execCommand('copy'); done(); } catch (e) {}
        }
      });
    }
  }

  function initConfirmDialog() {
    var dialog = document.getElementById('acc-confirm-dialog');
    if (!dialog) return;
    var ok = dialog.querySelector('[data-acc-confirm-ok]');
    var cancel = dialog.querySelector('[data-acc-confirm-cancel]');
    if (ok) ok.addEventListener('click', function () { resolveConfirm(true); });
    if (cancel) cancel.addEventListener('click', function () { resolveConfirm(false); });
    dialog.addEventListener('close', function () {
      if (confirmResolver) { var r = confirmResolver; confirmResolver = null; r(false); }
    });
  }

  function initRevokeDialog() {
    var cancel = document.querySelector('[data-acc-revoke-cancel]');
    var confirmBtn = document.querySelector('[data-acc-revoke-confirm]');
    if (cancel) cancel.addEventListener('click', function () { closeDialog('acc-revoke-dialog'); revokeTargetId = ''; });
    if (confirmBtn) confirmBtn.addEventListener('click', submitRevoke);
  }

  function initSecretDialog() {
    var dialog = document.getElementById('acc-secret-dialog');
    var closeBtn = document.getElementById('acc-secret-close');
    var copyBtn = document.getElementById('acc-secret-copy');
    if (closeBtn) closeBtn.addEventListener('click', function () { closeDialog('acc-secret-dialog'); });
    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        var note = document.getElementById('acc-secret-copy-note');
        if (!secretValue) return;
        var done = function () {
          if (note) { note.hidden = false; note.textContent = 'Đã sao chép mật khẩu.'; }
        };
        var failed = function () {
          if (note) { note.hidden = false; note.textContent = 'Không sao chép được, hãy chọn và sao chép thủ công.'; }
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(secretValue).then(done).catch(failed);
        } else {
          failed();
        }
      });
    }
    if (dialog) dialog.addEventListener('close', clearSecret);
  }

  function initList() {
    if (!listEl) return;
    listEl.addEventListener('click', function (e) {
      var item = e.target.closest('.acc-item');
      if (!item) return;
      var userId = item.getAttribute('data-user-id');
      if (userId) loadDetail(userId, false);
    });
  }

  function initRolesMatrix() {
    var table = document.getElementById('perm-matrix');
    var saveBtn = document.getElementById('btn-save-permissions');
    var errEl = document.getElementById('perm-error');
    if (!table || !saveBtn) return;

    saveBtn.addEventListener('click', function () {
      if (errEl) { errEl.hidden = true; errEl.textContent = ''; }
      var client = api(); if (!client) return;
      var matrix = {};
      Array.prototype.forEach.call(table.querySelectorAll('.perm-caps'), function (cell) {
        var role = cell.getAttribute('data-role');
        var section = cell.getAttribute('data-section');
        if (!role || !section) return;
        matrix[role] = matrix[role] || {};
        var caps = [];
        Array.prototype.forEach.call(cell.querySelectorAll('input[type="checkbox"]'), function (cb) {
          if (cb.checked) caps.push(cb.value);
        });
        matrix[role][section] = caps.length === 5 ? '*' : caps;
      });
      saveBtn.disabled = true;
      client.put('/api/admin/permissions/matrix', { matrix: matrix }).then(function () {
        toast('Đã lưu ma trận phân quyền.', 'success');
      }).catch(function (e) {
        if (errEl) { errEl.hidden = false; errEl.textContent = (e && e.message) || 'Không thể lưu phân quyền.'; }
      }).finally(function () { saveBtn.disabled = false; });
    });
  }

  initList();
  initCreateDialog();
  initEditDialog();
  initSecretDialog();
  initPasswordDialog();
  initConfirmDialog();
  initRevokeDialog();
  initRolesMatrix();
})();
