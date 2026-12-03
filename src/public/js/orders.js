(function () {
  'use strict';

  var STATUS_LABELS = {
    cancelled: 'Đã hủy',
    return_requested: 'Chờ duyệt hoàn trả',
    returned: 'Đã hoàn trả',
    completed: 'Hoàn tất',
    delivered: 'Đã giao - chờ bạn xác nhận',
  };

  var STATUS_CLASSES = {
    cancelled: 'badge-danger',
    return_requested: 'badge-outline',
    returned: 'badge-soft',
    completed: 'badge-soft',
    delivered: 'badge-soft',
  };

  var RETURN_REQUEST_LABELS = {
    pending: 'Đang chờ duyệt',
    approved: 'Đã duyệt',
    rejected: 'Bị từ chối',
  };

  var pendingAction = null; // { type: 'cancel'|'return', id, code, trigger }
  var drafts = Object.create(null);

  function toast() {
    return window.ABMT && window.ABMT.toast ? window.ABMT.toast : null;
  }

  function notify(message, type) {
    var t = toast();
    if (!t) return;
    if (type === 'error' && typeof t.error === 'function') t.error(message);
    else if (type === 'success' && typeof t.success === 'function') t.success(message);
    else if (typeof t.info === 'function') t.info(message);
  }

  function openDialog(dialog) {
    if (!dialog) return;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }

  function closeDialog(dialog) {
    if (!dialog) return;
    if (typeof dialog.close === 'function') dialog.close();
    else dialog.removeAttribute('open');
  }

  function setError(box, message) {
    if (!box) return;
    box.textContent = message || '';
    box.hidden = !message;
  }

  function rowOf(id) {
    return document.querySelector('tr[data-order-id="' + CSS.escape(id) + '"]');
  }

  function updateRowStatus(row, status, returnStatus) {
    if (!row) return;
    row.setAttribute('data-order-status', status);

    var badge = row.querySelector('[data-status-label]');
    if (badge) {
      badge.textContent = STATUS_LABELS[status] || status;
      badge.className = 'badge ' + (STATUS_CLASSES[status] || 'badge-soft');
      badge.setAttribute('data-status-label', status);
    }

    // Gỡ các nút thao tác không còn hợp lệ sau khi đổi trạng thái.
    var cancelButton = row.querySelector('[data-action="cancel-order"]');
    if (cancelButton) cancelButton.remove();
    var returnButton = row.querySelector('[data-action="request-return"]');
    if (returnButton) returnButton.remove();

    var statusCell = badge ? badge.parentElement : null;
    if (!statusCell) return;

    var expiredNote = statusCell.querySelector('[data-return-expired]');
    if (expiredNote) expiredNote.remove();
    var returnNote = statusCell.querySelector('[data-return-status]');
    if (returnNote) returnNote.remove();

    if (returnStatus) {
      var note = document.createElement('span');
      note.className = 'orders-return-note' + (returnStatus === 'pending' ? ' is-pending' : '');
      note.setAttribute('data-return-status', returnStatus);
      note.textContent = RETURN_REQUEST_LABELS[returnStatus] || returnStatus;
      statusCell.appendChild(note);
    }
  }

  function openPendingDialog(type) {
    var dialog = document.getElementById(
      type === 'cancel' ? 'cancelOrderDialog' : 'returnOrderDialog',
    );
    var form = document.getElementById(
      type === 'cancel' ? 'cancelOrderForm' : 'returnOrderForm',
    );
    if (!dialog || !form || !pendingAction) return;

    var input = form.querySelector('[name="reason"]');
    var draft = drafts[type === 'cancel' ? 'cancelOrderForm' : 'returnOrderForm'];
    if (input && !(draft && draft.restored)) input.value = '';
    setError(form.querySelector('[data-cancel-error], [data-return-error]'), '');

    openDialog(dialog);
    if (input) input.focus();
  }

  document.addEventListener('click', function (event) {
    var trigger = event.target.closest('[data-action]');
    if (!trigger || trigger.disabled) return;

    var action = trigger.getAttribute('data-action');
    if (action !== 'cancel-order' && action !== 'request-return') return;

    var id = trigger.getAttribute('data-order-id');
    if (!id) return;

    event.preventDefault();
    pendingAction = {
      type: action === 'cancel-order' ? 'cancel' : 'return',
      id: id,
      code: trigger.getAttribute('data-order-code') || id,
      trigger: trigger,
    };
    openPendingDialog(pendingAction.type);
  });

  function bindDialog(formId, dialogId, closeSelector, errorSelector, submit) {
    var form = document.getElementById(formId);
    var dialog = document.getElementById(dialogId);
    if (!form || !dialog) return;

    if (window.FormDraft) {
      drafts[formId] = window.FormDraft.attach(form, { key: formId });
    }

    var closeButton = dialog.querySelector(closeSelector);
    if (closeButton) {
      closeButton.addEventListener('click', function () {
        pendingAction = null;
        closeDialog(dialog);
      });
    }

    dialog.addEventListener('cancel', function () {
      pendingAction = null;
    });

    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      if (!pendingAction) return;

      var input = form.querySelector('[name="reason"]');
      var errorBox = form.querySelector(errorSelector);
      var reason = String((input && input.value) || '').trim();

      if (!reason) {
        setError(
          errorBox,
          pendingAction.type === 'cancel'
            ? 'Vui lòng nhập lý do hủy đơn.'
            : 'Vui lòng nhập lý do hoàn trả.',
        );
        return;
      }

      var submitButton = form.querySelector('button[type="submit"]');
      if (submitButton) submitButton.disabled = true;

      var current = pendingAction;
      try {
        if (current.type === 'cancel') {
          await window.ABMT.api.post(
            '/api/orders/' + encodeURIComponent(current.code) + '/cancel',
            { reason: reason },
          );
          updateRowStatus(rowOf(current.id), 'cancelled', null);
          notify('Hủy đơn hàng thành công', 'success');
        } else {
          await window.ABMT.api.post(
            '/api/orders/' + encodeURIComponent(current.code) + '/return',
            { reason: reason },
          );
          updateRowStatus(rowOf(current.id), 'return_requested', 'pending');
          notify('Yêu cầu hoàn trả đã được gửi', 'success');
        }
        if (window.FormDraft) window.FormDraft.clearForm(form);
        pendingAction = null;
        closeDialog(dialog);
      } catch (error) {
        setError(
          errorBox,
          (error && error.message) || 'Có lỗi xảy ra, vui lòng thử lại.',
        );
        notify((error && error.message) || 'Có lỗi xảy ra, vui lòng thử lại.', 'error');
      } finally {
        if (submitButton) submitButton.disabled = false;
      }
    });
  }

  bindDialog(
    'cancelOrderForm',
    'cancelOrderDialog',
    '[data-cancel-dialog-close]',
    '[data-cancel-error]',
  );
  bindDialog(
    'returnOrderForm',
    'returnOrderDialog',
    '[data-return-dialog-close]',
    '[data-return-error]',
  );
})();
