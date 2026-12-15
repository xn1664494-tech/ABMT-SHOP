(function () {
  'use strict';

  var ACTIONS = {
    'confirm-order': {
      endpoint: function (code) { return '/api/admin/orders/' + encodeURIComponent(code) + '/confirm'; },
      title: 'Xác nhận đơn hàng',
      message: 'Bạn có chắc muốn xác nhận đơn này không?',
      successMessage: 'Đã xác nhận đơn hàng. Vui lòng bàn giao vận chuyển.',
      fields: [],
    },
    'ship-order': {
      endpoint: function (code) { return '/api/admin/orders/' + encodeURIComponent(code) + '/ship'; },
      title: 'Bàn giao vận chuyển',
      message: 'Chọn đơn vị vận chuyển và kiểm tra mã vận đơn trước khi bàn giao.',
      successMessage: 'Đã bàn giao đơn hàng cho đơn vị vận chuyển.',
      fields: ['carrier', 'trackingCode'],
      required: ['carrier', 'trackingCode'],
    },
    'cancel-order': {
      endpoint: function (code) { return '/api/admin/orders/' + encodeURIComponent(code) + '/cancel'; },
      title: 'Hủy đơn hàng',
      message: 'Hành động này sẽ hoàn kho sản phẩm. Vui lòng chọn lý do hủy đơn.',
      successMessage: 'Đã hủy đơn hàng.',
      fields: ['reasonCode', 'cancelNote'],
    },
    'mark-paid': {
      endpoint: function (code) { return '/api/admin/orders/' + encodeURIComponent(code) + '/mark-paid'; },
      title: 'Xác nhận đã nhận tiền',
      message: 'Xác nhận đã nhận tiền chuyển khoản cho đơn này?',
      successMessage: 'Đã xác nhận thanh toán.',
      fields: [],
    },
    'simulate-delivery': {
      endpoint: function (code) { return '/api/admin/orders/' + encodeURIComponent(code) + '/simulate-delivery'; },
      title: 'Xác nhận đã giao',
      message: 'Xác nhận đơn vị vận chuyển đã giao hàng thành công cho khách?',
      successMessage: 'Đã cập nhật trạng thái giao hàng.',
      fields: [],
    },
    'return-approve': {
      endpoint: function (code) { return '/api/admin/orders/' + encodeURIComponent(code) + '/return/process'; },
      method: 'PATCH',
      title: 'Duyệt yêu cầu hoàn trả',
      message: 'Duyệt yêu cầu hoàn trả này?',
      successMessage: 'Đã duyệt yêu cầu hoàn trả.',
      fields: [],
      extraBody: { action: 'approve' },
    },
    'return-reject': {
      endpoint: function (code) { return '/api/admin/orders/' + encodeURIComponent(code) + '/return/process'; },
      method: 'PATCH',
      title: 'Từ chối hoàn trả',
      message: 'Nhập lý do từ chối (bắt buộc).',
      successMessage: 'Đã từ chối yêu cầu hoàn trả.',
      fields: ['note'],
      required: ['note'],
      extraBody: { action: 'reject' },
    },
    'return-confirm-pickup': {
      endpoint: function (code) { return '/api/admin/orders/' + encodeURIComponent(code) + '/return/process'; },
      method: 'PATCH',
      title: 'Xác nhận lịch lấy hàng',
      message: 'Chọn đơn vị vận chuyển, mã vận đơn và ngày lấy hàng.',
      successMessage: 'Đã xác nhận lịch lấy hàng.',
      fields: ['carrier', 'trackingCode', 'date', 'note'],
      required: ['carrier', 'trackingCode', 'date'],
      extraBody: { action: 'confirm_pickup' },
    },
    'return-mark-shipping': {
      endpoint: function (code) { return '/api/admin/orders/' + encodeURIComponent(code) + '/return/process'; },
      method: 'PATCH',
      title: 'Shipper đã lấy hàng',
      message: 'Xác nhận đơn vị vận chuyển và mã vận đơn khi shipper đã lấy hàng.',
      successMessage: 'Đã cập nhật trạng thái hoàn hàng.',
      fields: ['carrier', 'trackingCode', 'note'],
      required: ['carrier', 'trackingCode'],
      extraBody: { action: 'mark_shipping' },
    },
    'return-receive': {
      endpoint: function (code) { return '/api/admin/orders/' + encodeURIComponent(code) + '/return/process'; },
      method: 'PATCH',
      title: 'Đã nhận hàng hoàn',
      message: 'Xác nhận đã nhận được hàng hoàn về kho.',
      successMessage: 'Đã xác nhận nhận hàng hoàn.',
      fields: ['inspection', 'restock'],
      extraBody: { action: 'receive' },
    },
    'return-refund': {
      endpoint: function (code) { return '/api/admin/orders/' + encodeURIComponent(code) + '/return/process'; },
      method: 'PATCH',
      title: 'Hoàn tiền',
      message: 'Xác nhận đã hoàn tiền cho khách.',
      successMessage: 'Đã hoàn tiền cho khách.',
      fields: ['refundAmount', 'note'],
      extraBody: { action: 'refund' },
    },
    'return-reject-inspection': {
      endpoint: function (code) { return '/api/admin/orders/' + encodeURIComponent(code) + '/return/process'; },
      method: 'PATCH',
      title: 'Từ chối sau kiểm tra',
      message: 'Từ chối hoàn trả sau kiểm tra (bắt buộc nhập lý do).',
      successMessage: 'Đã từ chối hoàn trả sau kiểm tra.',
      fields: ['note', 'restock'],
      required: ['note'],
      extraBody: { action: 'reject_after_inspection' },
    },
  };

  var dialog = null;
  var dialogForm = null;
  var dialogTitle = null;
  var dialogMessage = null;
  var dialogError = null;
  var confirmButton = null;
  var cancelButton = null;
  var pending = null;
  var trackingManual = false;

  function toast() {
    return window.ABMT && window.ABMT.toast ? window.ABMT.toast : null;
  }

  function showError(message) {
    if (dialogError) {
      dialogError.textContent = message;
      dialogError.hidden = false;
    }
  }

  function closeDialog() {
    pending = null;
    trackingManual = false;
    if (dialog && typeof dialog.close === 'function') dialog.close();
  }

  function carrierField() {
    return dialogForm ? dialogForm.querySelector('[name="carrier"]') : null;
  }
  function trackingField() {
    return dialogForm ? dialogForm.querySelector('[name="trackingCode"]') : null;
  }
  async function generateTracking(force) {
    var carrier = carrierField();
    var tracking = trackingField();
    if (!carrier || !tracking) return;
    if (!force && trackingManual && String(tracking.value || '').trim()) return;
    var code = String(carrier.value || '').trim();
    if (!code) {
      tracking.value = '';
      return;
    }
    try {
      var res = await window.ABMT.api.get('/api/admin/shipping/generate-tracking?carrier=' + encodeURIComponent(code));
      var data = res && (res.data || res);
      if (data && data.trackingCode) {
        tracking.value = data.trackingCode;
        if (force) trackingManual = false;
      }
    } catch (err) {
      // fallback local generation to keep flow usable
      var prefix = String(code).toLowerCase().slice(0, 3) || 'exp';
      var digits = '';
      for (var i = 0; i < 14; i += 1) digits += String(Math.floor(Math.random() * 10));
      tracking.value = prefix + digits;
      if (force) trackingManual = false;
    }
  }

  function openDialog(action, code) {
    var config = ACTIONS[action];
    if (!config || !code || !dialog) return;

    pending = { action: action, code: code, config: config };
    dialogTitle.textContent = config.title;
    dialogMessage.textContent = config.message;
    dialogError.hidden = true;
    dialogError.textContent = '';
    trackingManual = false;

    Array.prototype.forEach.call(dialogForm.querySelectorAll('[data-dialog-field]'), function (field) {
      var name = field.getAttribute('data-dialog-field');
      field.hidden = config.fields.indexOf(name) === -1;
    });
    Array.prototype.forEach.call(dialogForm.querySelectorAll('input, select, textarea'), function (inp) {
      if (inp.type === 'checkbox') inp.checked = inp.name === 'restock';
      else if (inp.type === 'radio') inp.checked = inp.value === 'ok';
      else if (inp.tagName === 'SELECT') inp.value = '';
      else inp.value = '';
    });

    var required = config.required || [];
    var noteLabel = dialogForm.querySelector('[data-note-label]');
    if (noteLabel) {
      var base = (action === 'return-reject' || action === 'return-reject-inspection') ? 'Ghi chú / Lý do' : 'Ghi chú';
      noteLabel.textContent = base;
      // remove old star
      var oldStar = noteLabel.querySelector('.adm-req');
      if (oldStar) oldStar.remove();
      if (required.indexOf('note') !== -1) {
        var star = document.createElement('span');
        star.className = 'adm-req';
        star.setAttribute('aria-hidden', 'true');
        star.textContent = ' *';
        noteLabel.appendChild(star);
      }
    }
    var noteInput = dialogForm.querySelector('[name="note"]');
    if (noteInput) noteInput.placeholder = (action === 'return-reject' || action === 'return-reject-inspection') ? 'Nhập lý do (bắt buộc)' : 'Nhập ghi chú (nếu có)';

    toggleCancelNote();

    // Luôn bật lại nút xác nhận khi mở dialog (tránh bị kẹt disabled từ lần lỗi trước).
    if (confirmButton) {
      confirmButton.disabled = false;
      confirmButton.removeAttribute('aria-busy');
    }

    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');

    // Với hành động cần vận chuyển (bàn giao / hoàn hàng): tự sinh mã vận đơn gợi ý
    // để admin chỉ cần bấm Xác nhận. Trước đây các action hoàn hàng thiếu bước này
    // nên dialog không có ô nhập đơn vị vận chuyển/mã vận đơn.
    var needsShipping = (config.fields || []).indexOf('carrier') !== -1
      && (config.fields || []).indexOf('trackingCode') !== -1;
    if (action === 'ship-order' || needsShipping) {
      ensureTrackingForShip();
    }
  }

  async function ensureTrackingForShip() {
    var carrier = carrierField();
    var tracking = trackingField();
    if (!carrier || !tracking) return;
    // Mặc định chọn hãng đầu tiên nếu chưa chọn (tránh nút bị hiểu nhầm là không bấm được).
    if (!String(carrier.value || '').trim() && carrier.options && carrier.options.length > 1) {
      carrier.value = carrier.options[1].value;
    }
    if (!String(tracking.value || '').trim()) {
      try { await generateTracking(true); } catch (e) { /* admin có thể nhập tay */ }
    }
  }

  function toggleCancelNote() {
    var field = dialogForm.querySelector('[data-dialog-field="cancelNote"]');
    var select = dialogForm.querySelector('[name="reasonCode"]');
    var counter = dialogForm.querySelector('[data-cancel-note-counter]');
    var note = dialogForm.querySelector('[name="cancelNote"]');
    if (!field) return;
    var isCancel = pending && pending.action === 'cancel-order';
    field.hidden = !isCancel || !select || select.value !== 'other';
    if (counter && note) counter.textContent = String(note.value || '').length + '/300';
  }

  function readCancelBody() {
    var select = dialogForm.querySelector('[name="reasonCode"]');
    var reasonCode = select ? String(select.value || '').trim() : '';
    if (!reasonCode) {
      throw new Error('Vui lòng chọn lý do hủy đơn');
    }
    var body = { reasonCode: reasonCode };
    if (reasonCode === 'other') {
      var note = dialogForm.querySelector('[name="cancelNote"]');
      var value = note ? String(note.value || '').trim() : '';
      if (value.length < 10) {
        throw new Error('Vui lòng nhập chi tiết lý do khác (tối thiểu 10 ký tự)');
      }
      if (value.length > 300) {
        throw new Error('Chi tiết lý do khác tối đa 300 ký tự');
      }
      body.note = value;
    }
    return body;
  }

  function readBody() {
    var body = {};
    var required = pending.config.required || pending.config.fields || [];
    pending.config.fields.forEach(function (name) {
      if (name === 'inspection') {
        var checked = dialogForm.querySelector('input[name="result"]:checked');
        body.result = checked ? checked.value : 'ok';
        return;
      }
      if (name === 'restock') {
        var cb = dialogForm.querySelector('input[name="restock"]');
        body.restock = cb ? cb.checked : true;
        return;
      }
      if (name === 'refundAmount') {
        var amt = dialogForm.querySelector('input[name="amount"]');
        var v = amt && amt.value ? Number(amt.value) : null;
        if (v !== null && !isNaN(v)) body.amount = v;
        return;
      }
      var input = dialogForm.querySelector('[name="' + name + '"]');
      var value = input ? String(input.value || '').trim() : '';
      if (!value && required.indexOf(name) !== -1) {
        var label = dialogForm.querySelector('[data-dialog-field="' + name + '"] .adm-label');
        var labelText = label ? label.textContent.replace(/\*/g, '').trim() : name;
        throw new Error('Vui lòng nhập ' + labelText);
      }
      if (value) body[name] = value;
    });
    return body;
  }

  async function refreshOrdersTable() {
    var res = await fetch(window.location.href, { headers: { 'Accept': 'text/html' }, credentials: 'same-origin' });
    var html = await res.text();
    var doc = new DOMParser().parseFromString(html, 'text/html');

    var newList = doc.querySelector('[data-orders-list]');
    var curList = document.querySelector('[data-orders-list]');
    if (newList && curList) curList.outerHTML = newList.outerHTML;

    var newPag = doc.querySelector('.adm-pagination');
    var curPag = document.querySelector('.adm-pagination');
    if (newPag && curPag) curPag.outerHTML = newPag.outerHTML;
    else if (newPag && !curPag && curList) {
      var inserted = document.querySelector('[data-orders-list]');
      if (inserted) inserted.insertAdjacentElement('afterend', newPag);
    } else if (!newPag && curPag) curPag.remove();

    Array.prototype.forEach.call(doc.querySelectorAll('[data-tab-count]'), function (el) {
      var key = el.getAttribute('data-tab-count');
      var cur = document.querySelector('[data-tab-count="' + key + '"]');
      if (cur) cur.textContent = el.textContent;
    });
    Array.prototype.forEach.call(doc.querySelectorAll('[data-return-tab-count]'), function (el) {
      var key = el.getAttribute('data-return-tab-count');
      var cur = document.querySelector('[data-return-tab-count="' + key + '"]');
      if (cur) cur.textContent = el.textContent;
    });
  }

  async function refreshOrderDetail() {
    var res = await fetch(window.location.href, { headers: { 'Accept': 'text/html' }, credentials: 'same-origin' });
    var html = await res.text();
    var doc = new DOMParser().parseFromString(html, 'text/html');
    var fresh = doc.querySelector('[data-order-detail]');
    var current = document.querySelector('[data-order-detail]');
    if (fresh && current) current.outerHTML = fresh.outerHTML;
  }

  async function refreshCurrentView() {
    try {
      if (document.querySelector('[data-orders-list]')) await refreshOrdersTable();
      else if (document.querySelector('[data-order-detail]')) await refreshOrderDetail();
    } catch (e) {
      // keep UI stable; user can refresh manually
    }
  }

  async function submitAction() {
    if (!pending || !window.ABMT || !window.ABMT.api) return;
    var config = pending.config;
    var code = pending.code;
    var action = pending.action;
    var body;

    try {
      body = action === 'cancel-order' ? readCancelBody() : readBody();
    } catch (error) {
      showError(error && error.message ? error.message : 'Dữ liệu không hợp lệ. Vui lòng kiểm tra lại.');
      return;
    }

    body = Object.assign({}, config.extraBody || {}, body);

    if (confirmButton.disabled) return;
    confirmButton.disabled = true;
    confirmButton.setAttribute('aria-busy', 'true');

    try {
      var method = config.method || 'POST';
      if (method === 'PATCH') {
        await window.ABMT.api.patch(config.endpoint(code), body);
      } else {
        await window.ABMT.api.post(config.endpoint(code), body);
      }
      var t = toast();
      if (t) t.success(config.successMessage || 'Cập nhật đơn hàng thành công.');
      if (window.FormDraft && dialogForm) { try { window.FormDraft.clearForm(dialogForm); } catch (e) {} }
      closeDialog();
      await refreshCurrentView();
      // Sau khi xác nhận đơn pending thành công -> mở hộp thoại bàn giao ngay.
      // Nếu người dùng hủy/đóng hoặc bàn giao lỗi, đơn vẫn ở trạng thái "Đã xác nhận"
      // và hàng đó sẽ hiển thị nút "Bàn giao" sau khi làm mới danh sách.
      if (action === 'confirm-order') {
        openDialog('ship-order', code);
      }
    } catch (error) {
      var msg = error && error.message ? error.message : 'Có lỗi xảy ra, vui lòng thử lại.';
      showError(msg);
      var t2 = toast();
      if (t2) t2.fromError(error);
      // Đồng bộ lại dữ liệu khi trạng thái đã thay đổi (409) hoặc sau lỗi bất kỳ.
      if (error && error.status === 409) {
        dialogMessage.textContent = 'Trạng thái đơn đã thay đổi. Dữ liệu đã được làm mới.';
      }
      await refreshCurrentView();
    } finally {
      // Luôn bật lại nút để không bị kẹt disabled (kể cả khi đóng/mở dialog bất thường).
      if (confirmButton) {
        confirmButton.disabled = false;
        confirmButton.removeAttribute('aria-busy');
      }
    }
  }

  function copyText(text) {
    var value = String(text || '').trim();
    if (!value) return Promise.reject(new Error('empty'));
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(value);
    return new Promise(function (resolve, reject) {
      var area = document.createElement('textarea');
      area.value = value;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand('copy') ? resolve() : reject(new Error('copy failed'));
      } catch (e) {
        reject(e);
      } finally {
        document.body.removeChild(area);
      }
    });
  }

  function ready(fn) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', fn);
    } else {
      fn();
    }
  }

  ready(function () {
    dialog = document.getElementById('order-dialog');
    if (!dialog) return;

    dialogForm = document.getElementById('order-dialog-form') || dialog.querySelector('form');
    dialogTitle = document.getElementById('order-dialog-title');
    dialogMessage = document.getElementById('order-dialog-message');
    dialogError = dialog.querySelector('[data-dialog-error]');
    confirmButton = dialog.querySelector('[data-dialog-confirm]');
    cancelButton = dialog.querySelector('[data-dialog-cancel]');

    function closeMoreMenus(except) {
      Array.prototype.forEach.call(document.querySelectorAll('[data-more-menu]'), function (menu) {
        if (except && menu === except) return;
        menu.hidden = true;
        menu.style.position = '';
        menu.style.top = '';
        menu.style.left = '';
        var t = menu.parentNode ? menu.parentNode.querySelector('[data-more-toggle]') : null;
        if (t) t.setAttribute('aria-expanded', 'false');
      });
    }

    function positionMenu(toggle, menu) {
      var rect = toggle.getBoundingClientRect();
      var width = Math.max(menu.offsetWidth || 180, 180);
      var left = Math.min(rect.right - width, window.innerWidth - width - 8);
      menu.style.position = 'fixed';
      menu.style.top = (rect.bottom + 4) + 'px';
      menu.style.left = Math.max(8, left) + 'px';
      menu.style.right = 'auto';
    }

    document.addEventListener('click', function (event) {
      var toggle = event.target.closest('[data-more-toggle]');
      if (toggle) {
        event.preventDefault();
        var wrap = toggle.closest('[data-more]');
        var menu = wrap ? wrap.querySelector('[data-more-menu]') : null;
        if (!menu) return;
        var willOpen = menu.hidden;
        closeMoreMenus(menu);
        menu.hidden = !willOpen;
        toggle.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
        if (willOpen) positionMenu(toggle, menu);
        return;
      }

      if (!event.target.closest('[data-more]')) closeMoreMenus();

      var copyBtn = event.target.closest('[data-copy-tracking]');
      if (copyBtn) {
        event.preventDefault();
        var tracking = copyBtn.getAttribute('data-copy-tracking');
        copyText(tracking).then(function () {
          var t = toast();
          if (t) t.success('Đã sao chép mã vận đơn');
        }).catch(function () {
          var t = toast();
          if (t) t.error('Không sao chép được mã vận đơn');
        });
        return;
      }

      var trigger = event.target.closest('[data-action]');
      if (!trigger) return;

      var action = trigger.getAttribute('data-action');
      if (!ACTIONS[action]) return;

      var code = trigger.getAttribute('data-order-code');
      if (!code) {
        var row = trigger.closest('[data-order-code]');
        code = row ? row.getAttribute('data-order-code') : '';
      }
      if (!code) return;

      event.preventDefault();
      closeMoreMenus();
      openDialog(action, code);
    });

    window.addEventListener('scroll', function () { closeMoreMenus(); }, true);
    window.addEventListener('resize', function () { closeMoreMenus(); });

    if (confirmButton) confirmButton.addEventListener('click', submitAction);
    if (cancelButton) cancelButton.addEventListener('click', closeDialog);
    dialog.addEventListener('cancel', function () {
      pending = null;
      trackingManual = false;
    });

    dialogForm.addEventListener('change', function (event) {
      if (event.target && event.target.name === 'reasonCode') toggleCancelNote();
      if (event.target && event.target.name === 'carrier' && pending && pending.config && pending.config.fields.indexOf('trackingCode') !== -1) {
        if (!event.target.value) {
          trackingManual = false;
          var tracking = trackingField();
          if (tracking) tracking.value = '';
        } else {
          generateTracking(true);
        }
      }
    });
    dialogForm.addEventListener('input', function (event) {
      if (event.target && event.target.name === 'cancelNote') toggleCancelNote();
      if (event.target && event.target.name === 'trackingCode') trackingManual = true;
    });
    dialogForm.addEventListener('click', function (event) {
      var gen = event.target.closest('[data-generate-tracking]');
      if (!gen) return;
      event.preventDefault();
      var carrier = carrierField();
      if (!carrier || !carrier.value) {
        showError('Vui lòng chọn đơn vị vận chuyển trước khi sinh mã');
        return;
      }
      trackingManual = false;
      generateTracking(true);
    });
  });
})();
