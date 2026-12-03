(function () {
  'use strict';

  var codeEl = document.querySelector('[data-return-code]');
  var code = codeEl ? String(codeEl.getAttribute('data-return-code') || '').trim() : '';
  if (!code) return;

  var dialog = document.getElementById('ret-dialog');
  var form = document.getElementById('ret-dialog-form');
  var titleEl = document.getElementById('ret-dialog-title');
  var msgEl = document.getElementById('ret-dialog-message');
  var errEl = document.querySelector('[data-ret-dialog-error]');
  var btnConfirm = document.querySelector('[data-ret-confirm]');
  var btnCancel = document.querySelector('[data-ret-cancel]');
  var pendingAction = null;

  function toast() {
    return window.ABMT && window.ABMT.toast ? window.ABMT.toast : null;
  }

  function setErr(msg) {
    if (errEl) {
      errEl.hidden = !msg;
      errEl.textContent = msg || '';
    }
  }

  function showDialog(cfg) {
    pendingAction = cfg;
    if (titleEl) titleEl.textContent = cfg.title || 'Xác nhận';
    if (msgEl) msgEl.textContent = cfg.message || '';
    setErr('');
    if (form) {
      var fields = form.querySelectorAll('[data-ret-field]');
      Array.prototype.forEach.call(fields, function (el) {
        var name = el.getAttribute('data-ret-field');
        el.hidden = !(cfg.fields || []).includes(name);
      });
      // reset inputs
      var inputs = form.querySelectorAll('input');
      Array.prototype.forEach.call(inputs, function (inp) {
        if (inp.type === 'checkbox') inp.checked = inp.name === 'restock';
        else if (inp.type === 'radio') inp.checked = inp.value === 'ok';
        else inp.value = '';
      });
    }
    if (dialog && typeof dialog.showModal === 'function') dialog.showModal();
    else if (dialog) dialog.setAttribute('open', '');
  }

  function closeDialog() {
    pendingAction = null;
    if (dialog && typeof dialog.close === 'function') dialog.close();
  }

  function collectBody() {
    if (!pendingAction) return {};
    var body = { action: pendingAction.action };
    (pendingAction.fields || []).forEach(function (name) {
      if (name === 'inspection') {
        var checked = form.querySelector('input[name="result"]:checked');
        body.result = checked ? checked.value : 'ok';
        return;
      }
      if (name === 'restock') {
        var cb = form.querySelector('input[name="restock"]');
        body.restock = cb ? cb.checked : true;
        return;
      }
      if (name === 'refundAmount') {
        var amt = form.querySelector('input[name="amount"]');
        var v = amt && amt.value ? Number(amt.value) : null;
        if (v !== null && !isNaN(v)) body.amount = v;
        return;
      }
      var input = form.querySelector('[name="' + name + '"]');
      var val = input ? String(input.value || '').trim() : '';
      if (pendingAction.required && pendingAction.required.includes(name) && !val) {
        throw new Error('Vui lòng nhập ' + (name === 'note' ? 'ghi chú/lý do' : name));
      }
      if (val) body[name] = val;
    });
    return body;
  }

  async function submit() {
    if (!pendingAction || !window.ABMT || !window.ABMT.api) return;
    var body;
    try {
      body = collectBody();
    } catch (e) {
      setErr(e.message);
      return;
    }
    if (btnConfirm) btnConfirm.disabled = true;
    setErr('');
    try {
      await window.ABMT.api.patch('/api/admin/orders/' + encodeURIComponent(code) + '/return/process', body);
      var t = toast();
      if (t) t.success(pendingAction.successMessage || 'Cập nhật thành công');
      closeDialog();
      window.location.reload();
    } catch (error) {
      var msg = error && error.message ? error.message : 'Có lỗi xảy ra';
      setErr(msg);
      if (t) t.fromError(error);
    } finally {
      if (btnConfirm) btnConfirm.disabled = false;
    }
  }

  // Attach FormDraft to dialog form
  if (form && window.FormDraft) {
    window.FormDraft.attach(form, { key: 'admin-return-detail-' + code });
  }

  // Copy tracking
  var copyBtn = document.getElementById('btn-copy-tracking');
  if (copyBtn) {
    copyBtn.addEventListener('click', function () {
      var txt = document.getElementById('ret-tracking');
      var val = txt ? txt.textContent.trim() : '';
      if (!val || val === '-') return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(val).then(function () {
          var t = toast(); if (t) t.success('Đã sao chép mã vận đơn');
        }).catch(function () {
          var t = toast(); if (t) t.error('Không sao chép được');
        });
      }
    });
  }

  // Action buttons
  document.addEventListener('click', function (event) {
    var btn = event.target.closest('[data-ret-action]');
    if (!btn) return;
    var action = btn.getAttribute('data-ret-action');
    if (action === 'approve') {
      showDialog({
        action: 'approve',
        title: 'Duyệt yêu cầu hoàn trả',
        message: 'Duyệt sẽ cho phép khách gửi hàng về. Hạn gửi 3 ngày.',
        fields: ['note'],
        required: [],
        successMessage: 'Đã duyệt yêu cầu hoàn trả',
      });
    } else if (action === 'reject') {
      showDialog({
        action: 'reject',
        title: 'Từ chối yêu cầu hoàn trả',
        message: 'Nhập lý do từ chối (bắt buộc).',
        fields: ['note'],
        required: ['note'],
        successMessage: 'Đã từ chối yêu cầu',
      });
    } else if (action === 'confirm_pickup') {
      showDialog({
        action: 'confirm_pickup',
        title: 'Xác nhận lịch lấy hàng',
        message: 'Nhập thông tin đơn vị vận chuyển, mã vận đơn, ngày lấy.',
        fields: ['carrier', 'trackingCode', 'date', 'note'],
        required: ['carrier', 'trackingCode', 'date'],
        successMessage: 'Đã xác nhận lịch lấy hàng',
      });
    } else if (action === 'mark_shipping') {
      showDialog({
        action: 'mark_shipping',
        title: 'Shipper đã lấy hàng',
        message: 'Xác nhận shipper đã lấy hàng (chuyển sang đang hoàn hàng).',
        fields: ['note'],
        required: [],
        successMessage: 'Đã cập nhật trạng thái gửi hàng',
      });
    } else if (action === 'receive') {
      showDialog({
        action: 'receive',
        title: 'Đã nhận hàng - kiểm tra',
        message: 'Chọn kết quả kiểm tra và tuỳ chọn nhập lại kho.',
        fields: ['inspection', 'restock', 'note'],
        required: [],
        successMessage: 'Đã ghi nhận nhận hàng',
      });
    } else if (action === 'refund') {
      showDialog({
        action: 'refund',
        title: 'Hoàn tiền',
        message: 'Xác nhận hoàn tiền cho đơn này (chỉ khi đã chọn nhập lại kho ở bước nhận hàng hoặc theo chính sách).',
        fields: ['refundAmount', 'note'],
        required: [],
        successMessage: 'Đã hoàn tiền',
      });
    } else if (action === 'reject_after_inspection') {
      showDialog({
        action: 'reject_after_inspection',
        title: 'Từ chối sau kiểm tra',
        message: 'Nhập lý do từ chối sau kiểm tra (bắt buộc).',
        fields: ['note'],
        required: ['note'],
        successMessage: 'Đã từ chối sau kiểm tra',
      });
    }
  });

  if (btnConfirm) btnConfirm.addEventListener('click', submit);
  if (btnCancel) btnCancel.addEventListener('click', closeDialog);
  if (dialog) dialog.addEventListener('cancel', function () { pendingAction = null; });
})();