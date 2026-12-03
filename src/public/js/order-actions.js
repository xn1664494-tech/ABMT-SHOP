(function () {
  'use strict';

  var STATUS_LABELS = {
    cancelled: 'Đã hủy',
    completed: 'Hoàn tất',
    return_requested: 'Chờ duyệt hoàn trả',
    returned: 'Đã hoàn trả',
  };

  var RETURN_STATUS_LABELS = {
    pending: 'Đang chờ duyệt',
    approved: 'Đã duyệt',
    rejected: 'Bị từ chối',
  };

  var STATUS_BADGE_CLASSES = {
    cancelled: 'badge-danger',
    completed: 'badge-soft',
    return_requested: 'badge-outline',
    returned: 'badge-soft',
  };

  var CARD_BADGE_CLASSES = {
    cancelled: 'acc-badge--cancelled',
    completed: 'acc-badge--completed',
    return_requested: 'acc-badge--return_requested',
    returned: 'acc-badge--returned',
  };

  var dialog = null;
  var form = null;
  var reasonInput = null;
  var errorBox = null;
  var pendingCode = '';

  var returnDialog = null;
  var returnForm = null;
  var returnReasonInput = null;
  var returnErrorBox = null;
  var pendingReturnCode = '';
  var cancelDraft = null;
  var returnDraft = null;

  function api() {
    return window.ABMT && window.ABMT.api ? window.ABMT.api : null;
  }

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

  function friendlyError(error) {
    if (error && error.status === 409) {
      return 'Trạng thái đơn đã thay đổi. Vui lòng tải lại trang để xem thông tin mới nhất.';
    }
    if (error && error.status === 403) {
      return 'Bạn không thể thực hiện thao tác này ở trạng thái hiện tại.';
    }
    return (error && error.message) || 'Có lỗi xảy ra, vui lòng thử lại.';
  }

  function closeDialog() {
    pendingCode = '';
    if (errorBox) {
      errorBox.hidden = true;
      errorBox.textContent = '';
    }
    if (dialog && typeof dialog.close === 'function') dialog.close();
  }

  function closeReturnDialog() {
    pendingReturnCode = '';
    if (returnErrorBox) {
      returnErrorBox.hidden = true;
      returnErrorBox.textContent = '';
    }
    if (returnDialog && typeof returnDialog.close === 'function') returnDialog.close();
  }

  function openCancelDialog(code) {
    if (!dialog || !code) return;
    pendingCode = code;
    if (reasonInput && !(cancelDraft && cancelDraft.restored)) reasonInput.value = '';
    if (errorBox) {
      errorBox.hidden = true;
      errorBox.textContent = '';
    }
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    if (reasonInput) reasonInput.focus();
  }

  function openReturnDialog(code) {
    if (!returnDialog || !code) return;
    pendingReturnCode = code;
    if (returnReasonInput && !(returnDraft && returnDraft.restored)) returnReasonInput.value = '';
    if (returnErrorBox) {
      returnErrorBox.hidden = true;
      returnErrorBox.textContent = '';
    }
    if (typeof returnDialog.showModal === 'function') returnDialog.showModal();
    else returnDialog.setAttribute('open', '');
    if (returnReasonInput) returnReasonInput.focus();
  }

  function updateBadge(root, status) {
    if (!root) return;
    var label = STATUS_LABELS[status] || status;
    var badge = root.querySelector('[data-order-badge]') || root.querySelector('[data-order-status-label]');
    if (!badge) return;
    badge.textContent = label;
    var isCard = badge.hasAttribute('data-order-status-label');
    if (isCard) {
      badge.className = 'acc-badge ' + (CARD_BADGE_CLASSES[status] || 'acc-badge--completed');
    } else {
      badge.className = 'badge ' + (STATUS_BADGE_CLASSES[status] || 'badge-soft');
    }
    badge.setAttribute('data-status-label', status);
  }

  function applySuccess(root, status, completedAtLabel) {
    updateBadge(root, status);

    var buttons = (root || document).querySelectorAll(
      '[data-action="cancel-order"], [data-action="confirm-received"], [data-action="request-return"]',
    );
    Array.prototype.forEach.call(buttons, function (button) {
      button.remove();
    });

    var expiredNote = document.querySelector('[data-return-expired-note]');
    if (expiredNote && status !== 'delivered' && status !== 'completed') {
      expiredNote.remove();
    }

    var banner = document.querySelector('[data-delivered-banner]');
    if (banner) banner.classList.add('is-hidden');

    if (status === 'completed' && completedAtLabel) {
      var head = document.querySelector('.acc-detail-head');
      if (head && !document.querySelector('[data-completed-date]')) {
        var p = document.createElement('p');
        p.className = 'acc-detail-date';
        p.setAttribute('data-completed-date', '');
        p.textContent = 'Ngày hoàn tất: ' + completedAtLabel;
        head.appendChild(p);
      }
    }
  }

  function handleConflict(error) {
    var message = friendlyError(error);
    if (errorBox) {
      errorBox.textContent = message;
      errorBox.hidden = false;
    }
    notify(message, 'error');
    if (error && error.status === 409) {
      window.setTimeout(function () { window.location.reload(); }, 1500);
    }
  }

  async function cancelOrder(code, reason, root) {
    if (!api()) return;
    var response = await api().post('/api/orders/' + encodeURIComponent(code) + '/cancel', {
      reason: reason,
    });
    applySuccess(root, 'cancelled');
    if (form && window.FormDraft) window.FormDraft.clearForm(form);
    closeDialog();
    notify('Hủy đơn hàng thành công', 'success');
    return response;
  }

  async function confirmReceived(code, root) {
    if (!api()) return;
    var response = await api().post(
      '/api/orders/' + encodeURIComponent(code) + '/confirm-received',
      {},
    );
    var completedAt = response && response.data && response.data.completedAt;
    var label = '';
    if (completedAt) {
      var date = new Date(completedAt);
      if (!isNaN(date.getTime())) {
        var pad = function (value) { return String(value).padStart(2, '0'); };
        label = pad(date.getDate()) + '/' + pad(date.getMonth() + 1) + '/' + date.getFullYear()
          + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
      }
    }
    applySuccess(root, 'completed', label);
    notify('Xác nhận đã nhận hàng thành công', 'success');
    return response;
  }

  /**
   * Vẽ khối "Yêu cầu hoàn trả" sau khi gửi yêu cầu thành công (cập nhật UI
   * ngay, không cần reload).
   */
  function renderReturnRequest(reason, requestedAt) {
    var panels = document.querySelectorAll('[data-return-info]');
    var existing = panels.length ? panels[0] : null;

    if (!existing) {
      var section = document.createElement('section');
      section.className = 'acc-panel';
      section.setAttribute('data-return-info', '');
      section.innerHTML =
        '<div class="acc-panel-head">'
        + '<h2 class="acc-panel-title">Yêu cầu hoàn trả</h2>'
        + '<span class="badge badge-outline" data-return-badge data-return-status="pending"></span>'
        + '</div>'
        + '<div class="acc-info-list">'
        + '<div class="acc-info-row"><span class="acc-info-label">Lý do</span>'
        + '<span class="acc-info-value" data-return-reason></span></div>'
        + '<div class="acc-info-row"><span class="acc-info-label">Thời gian gửi</span>'
        + '<span class="acc-info-value" data-return-requested-at></span></div>'
        + '</div>';

      var column = document.querySelector('.acc-detail-col:last-child');
      if (column) column.appendChild(section);
      else document.querySelector('.acc-detail-grid').appendChild(section);
      existing = section;
    }

    var badge = existing.querySelector('[data-return-badge]');
    if (badge) {
      badge.textContent = RETURN_STATUS_LABELS.pending;
      badge.setAttribute('data-return-status', 'pending');
    }
    var reasonNode = existing.querySelector('[data-return-reason]');
    if (reasonNode) reasonNode.textContent = reason;
    var atNode = existing.querySelector('[data-return-requested-at]');
    if (atNode) {
      var date = requestedAt ? new Date(requestedAt) : new Date();
      atNode.textContent = isNaN(date.getTime())
        ? '—'
        : date.toLocaleString('vi-VN');
    }
  }

  async function requestReturn(code, reason, root) {
    if (!api()) return;
    var response = await api().post('/api/orders/' + encodeURIComponent(code) + '/return', {
      reason: reason,
    });

    updateBadge(root, 'return_requested');

    var buttons = (root || document).querySelectorAll('[data-action="request-return"]');
    Array.prototype.forEach.call(buttons, function (button) {
      button.remove();
    });

    var expiredNote = document.querySelector('[data-return-expired-note]');
    if (expiredNote) expiredNote.remove();

    var data = (response && response.data) || {};
    renderReturnRequest(reason, (data.returnRequest && data.returnRequest.requestedAt) || null);

    if (returnForm && window.FormDraft) window.FormDraft.clearForm(returnForm);
    closeReturnDialog();
    notify('Yêu cầu hoàn trả đã được gửi', 'success');
    return response;
  }

  function ready(fn) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', fn);
    } else {
      fn();
    }
  }

  ready(function () {
    dialog = document.getElementById('cancelOrderDialog');
    if (dialog) {
      form = document.getElementById('cancelOrderForm') || dialog.querySelector('form');
      reasonInput = dialog.querySelector('[name="reason"]');
      errorBox = dialog.querySelector('[data-cancel-error]');
      if (form && window.FormDraft) {
        cancelDraft = window.FormDraft.attach(form, { key: 'order-cancel-reason' });
      }

      var closeButton = dialog.querySelector('[data-cancel-dialog-close]');
      if (closeButton) closeButton.addEventListener('click', closeDialog);
      dialog.addEventListener('cancel', closeDialog);

      if (form) {
        form.addEventListener('submit', async function (event) {
          event.preventDefault();
          if (!pendingCode || !reasonInput) return;
          var reason = String(reasonInput.value || '').trim();
          if (!reason) {
            if (errorBox) {
              errorBox.textContent = 'Vui lòng nhập lý do hủy đơn.';
              errorBox.hidden = false;
            }
            return;
          }

          var root = document;
          var submitButton = form.querySelector('button[type="submit"]');
          if (submitButton) submitButton.disabled = true;

          try {
            await cancelOrder(pendingCode, reason, root);
          } catch (error) {
            handleConflict(error);
            if (submitButton) submitButton.disabled = false;
          }
        });
      }
    }

    returnDialog = document.getElementById('returnOrderDialog');
    if (returnDialog) {
      returnForm = document.getElementById('returnOrderForm') || returnDialog.querySelector('form');
      returnReasonInput = returnDialog.querySelector('[name="reason"]');
      returnErrorBox = returnDialog.querySelector('[data-return-error]');
      if (returnForm && window.FormDraft) {
        returnDraft = window.FormDraft.attach(returnForm, { key: 'order-return-reason' });
      }

      var returnCloseButton = returnDialog.querySelector('[data-return-dialog-close]');
      if (returnCloseButton) {
        returnCloseButton.addEventListener('click', closeReturnDialog);
      }
      returnDialog.addEventListener('cancel', closeReturnDialog);

      if (returnForm) {
        returnForm.addEventListener('submit', async function (event) {
          event.preventDefault();
          if (!pendingReturnCode || !returnReasonInput) return;
          var reason = String(returnReasonInput.value || '').trim();
          if (!reason) {
            if (returnErrorBox) {
              returnErrorBox.textContent = 'Vui lòng nhập lý do hoàn trả.';
              returnErrorBox.hidden = false;
            }
            return;
          }

          var root = document;
          var submitButton = returnForm.querySelector('button[type="submit"]');
          if (submitButton) submitButton.disabled = true;

          try {
            await requestReturn(pendingReturnCode, reason, root);
          } catch (error) {
            handleConflict(error);
            if (submitButton) submitButton.disabled = false;
          }
        });
      }
    }

    document.addEventListener('click', async function (event) {
      var trigger = event.target.closest('[data-action]');
      if (!trigger) return;

      var action = trigger.getAttribute('data-action');
      var code = trigger.getAttribute('data-order-code');
      if (!code) {
        var card = trigger.closest('[data-order-code]');
        code = card ? card.getAttribute('data-order-code') : '';
      }
      if (!code) return;

      if (action === 'cancel-order') {
        event.preventDefault();
        openCancelDialog(code);
        return;
      }

      if (action === 'request-return') {
        event.preventDefault();
        openReturnDialog(code);
        return;
      }

      if (action === 'confirm-received') {
        event.preventDefault();
        if (trigger.disabled) return;
        trigger.disabled = true;
        var root = trigger.closest('[data-order-card]') || document;
        try {
          await confirmReceived(code, root);
        } catch (error) {
          handleConflict(error);
          trigger.disabled = false;
        }
      }
    });
  });
})();
