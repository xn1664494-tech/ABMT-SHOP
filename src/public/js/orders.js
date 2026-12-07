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
    var previousStatus = row.getAttribute('data-order-status') || '';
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

    adjustFilterCounts(previousStatus, status);
  }

  function adjustFilterCounts(oldStatus, newStatus) {
    if (oldStatus === newStatus || !document.querySelector('.acc-tab')) return;
    var tabs = document.querySelectorAll('.acc-tab');
    function tabFor(status) {
      for (var i = 0; i < tabs.length; i += 1) {
        var match = /[?&]status=([^&]+)/.exec(tabs[i].getAttribute('href') || '');
        if (match && decodeURIComponent(match[1]) === status) return tabs[i];
      }
      return null;
    }
    function change(status, delta) {
      var count = tabFor(status);
      var node = count ? count.querySelector('.acc-tab-count') : null;
      if (!node) return;
      var value = parseInt(node.textContent || '0', 10) || 0;
      node.textContent = String(Math.max(0, value + delta));
    }
    change(oldStatus, -1);
    change(newStatus, 1);
  }

  function selectedReasonCode(form) {
    var checked = form ? form.querySelector('input[name="reasonCode"]:checked') : null;
    return checked ? checked.value : '';
  }

  function setCancelNoteState(form) {
    var note = form.querySelector('[data-cancel-note]');
    var other = form.querySelector('[data-cancel-other]');
    var counter = form.querySelector('[data-cancel-note-counter]');
    var submit = form.querySelector('[data-cancel-submit]');
    var reasonCode = selectedReasonCode(form);
    var noteText = note ? String(note.value || '').trim() : '';

    if (other) other.hidden = reasonCode !== 'other';
    if (counter && note) counter.textContent = String(note.value || '').length + '/300';

    var valid = Boolean(reasonCode);
    if (reasonCode === 'other') {
      valid = valid && noteText.length >= 10 && noteText.length <= 300;
    }
    if (submit) submit.disabled = !valid;
  }

  function openPendingDialog(type) {
    var dialog = document.getElementById(
      type === 'cancel' ? 'cancelOrderDialog' : 'returnOrderDialog',
    );
    var form = document.getElementById(
      type === 'cancel' ? 'cancelOrderForm' : 'returnOrderForm',
    );
    if (!dialog || !form || !pendingAction) return;

    if (type === 'cancel') {
      Array.prototype.forEach.call(form.querySelectorAll('input[name="reasonCode"]'), function (input) {
        input.checked = false;
      });
      var note = form.querySelector('[data-cancel-note]');
      if (note) note.value = '';
      setCancelNoteState(form);
    } else {
      var input = form.querySelector('[name="reason"]');
      if (input) input.value = '';
    }
    setError(form.querySelector('[data-cancel-error], [data-return-error]'), '');

    openDialog(dialog);
    var focusTarget = type === 'cancel'
      ? form.querySelector('input[name="reasonCode"]')
      : form.querySelector('[name="reason"]');
    if (focusTarget) focusTarget.focus();
  }

  document.addEventListener('click', function (event) {
    var trigger = event.target.closest('[data-action]');
    if (!trigger || trigger.disabled) return;

    var action = trigger.getAttribute('data-action');
    if (action !== 'cancel-order' && action !== 'request-return') return;

    // Trang hoàn trả mới cần ảnh bằng chứng: link điều hướng trực tiếp.
    if (action === 'request-return') return;

    var id = trigger.getAttribute('data-order-id');
    if (!id) return;

    event.preventDefault();
    pendingAction = {
      type: 'cancel',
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

    form.addEventListener('change', function (event) {
      if (pendingAction && pendingAction.type === 'cancel') {
        if (event.target && event.target.name === 'reasonCode') {
          setError(form.querySelector(errorSelector), '');
          setCancelNoteState(form);
        }
      }
    });
    var cancelNote = form.querySelector('[data-cancel-note]');
    if (cancelNote) {
      cancelNote.addEventListener('input', function () {
        if (pendingAction && pendingAction.type === 'cancel') {
          setError(form.querySelector(errorSelector), '');
          setCancelNoteState(form);
        }
      });
    }

    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      if (!pendingAction || form.dataset.submitting === '1') return;
      form.dataset.submitting = '1';

      var errorBox = form.querySelector(errorSelector);
      var current = pendingAction;
      var payload = {};

      if (current.type === 'cancel') {
        var reasonCode = selectedReasonCode(form);
        var note = String((cancelNote && cancelNote.value) || '').trim();
        if (!reasonCode) {
          setError(errorBox, 'Vui lòng chọn lý do hủy đơn.');
          return;
        }
        if (reasonCode === 'other' && note.length < 10) {
          setError(errorBox, 'Vui lòng nhập chi tiết lý do khác (tối thiểu 10 ký tự).');
          return;
        }
        payload = { reasonCode: reasonCode };
        if (note) payload.note = note;
      } else {
        var input = form.querySelector('[name="reason"]');
        var reason = String((input && input.value) || '').trim();
        if (!reason) {
          setError(errorBox, 'Vui lòng nhập lý do hoàn trả.');
          return;
        }
        payload = { reason: reason };
      }

      var submitButton = form.querySelector('button[type="submit"]');

      try {
        if (current.type === 'cancel') {
          var cancelRequest = function () {
            return window.ABMT.api.post(
              '/api/orders/' + encodeURIComponent(current.code) + '/cancel',
              payload,
            );
          };
          var cancelTask = window.ABMT.withButtonLock && submitButton
            ? window.ABMT.withButtonLock(submitButton, cancelRequest)
            : cancelRequest();
          if (!cancelTask) return;
          await cancelTask;
          updateRowStatus(rowOf(current.id), 'cancelled', null);
          notify('Hủy đơn hàng thành công', 'success');
        } else {
          var returnRequest = function () {
            return window.ABMT.api.post(
              '/api/orders/' + encodeURIComponent(current.code) + '/return',
              payload,
            );
          };
          var returnTask = window.ABMT.withButtonLock && submitButton
            ? window.ABMT.withButtonLock(submitButton, returnRequest)
            : returnRequest();
          if (!returnTask) return;
          await returnTask;
          updateRowStatus(rowOf(current.id), 'return_requested', 'pending');
          notify('Yêu cầu hoàn trả đã được gửi', 'success');
        }
        if (window.FormDraft) { try { window.FormDraft.clearForm(form); } catch (e) {} }
        pendingAction = null;
        closeDialog(dialog);
      } catch (error) {
        setError(
          errorBox,
          (error && error.message) || 'Có lỗi xảy ra, vui lòng thử lại.',
        );
        notify((error && error.message) || 'Có lỗi xảy ra, vui lòng thử lại.', 'error');
      } finally {
        form.dataset.submitting = '0';
        if (current.type === 'cancel') setCancelNoteState(form);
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
