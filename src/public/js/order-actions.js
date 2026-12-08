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
  var cancelSubmit = null;
  var cancelNote = null;
  var cancelOther = null;
  var cancelNoteCounter = null;
  var errorBox = null;
  var pendingCode = '';
  var pendingRoot = null;

  var returnDialog = null;
  var returnForm = null;
  var returnReasonInput = null;
  var returnErrorBox = null;
  var pendingReturnCode = '';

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
    pendingRoot = null;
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

  function selectedCancelReason() {
    var checked = form ? form.querySelector('input[name="reasonCode"]:checked') : null;
    return checked ? checked.value : '';
  }

  function updateCancelNoteCounter() {
    if (!cancelNoteCounter || !cancelNote) return;
    cancelNoteCounter.textContent = String(cancelNote.value || '').length + '/300';
  }

  function updateCancelState() {
    var reasonCode = selectedCancelReason();
    var note = cancelNote ? String(cancelNote.value || '').trim() : '';
    if (cancelOther) cancelOther.hidden = reasonCode !== 'other';

    var valid = Boolean(reasonCode);
    if (reasonCode === 'other') {
      valid = valid && note.length >= 10 && note.length <= 300;
    }
    if (cancelSubmit) cancelSubmit.disabled = !valid;
    updateCancelNoteCounter();
  }

  function openCancelDialog(code, root) {
    if (!dialog || !code) return;
    pendingCode = code;
    pendingRoot = root || document;

    if (form) {
      Array.prototype.forEach.call(form.querySelectorAll('input[name="reasonCode"]'), function (input) {
        input.checked = false;
      });
    }
    if (cancelNote) cancelNote.value = '';
    if (cancelOther) cancelOther.hidden = true;
    if (errorBox) {
      errorBox.hidden = true;
      errorBox.textContent = '';
    }
    updateCancelState();

    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');

    var firstReason = form ? form.querySelector('input[name="reasonCode"]') : null;
    if (firstReason) firstReason.focus();
  }

  function openReturnDialog(code) {
    if (!returnDialog || !code) return;
    pendingReturnCode = code;
    if (returnReasonInput) returnReasonInput.value = '';
    if (returnErrorBox) {
      returnErrorBox.hidden = true;
      returnErrorBox.textContent = '';
    }
    if (typeof returnDialog.showModal === 'function') returnDialog.showModal();
    else returnDialog.setAttribute('open', '');
    if (returnReasonInput) returnReasonInput.focus();
  }

  function readOrderStatus(root) {
    if (!root) return '';
    var scope = root === document ? document : root;
    var badge = scope.querySelector('[data-order-badge]') || scope.querySelector('[data-order-status-label]');
    return (badge && badge.getAttribute('data-status-label')) ||
      (root.dataset && root.dataset.orderStatus) || '';
  }

  function findOrderTab(status) {
    var tabs = document.querySelectorAll('.acc-tab');
    for (var i = 0; i < tabs.length; i += 1) {
      var href = tabs[i].getAttribute('href') || '';
      var match = /[?&]status=([^&]+)/.exec(href);
      var tabStatus = match ? decodeURIComponent(match[1].replace(/\+/g, ' ')) : '';
      if (tabStatus === status || (!match && status === '')) return tabs[i];
    }
    return null;
  }

  function adjustOrderTabCount(status, delta) {
    if (!status || !delta) return;
    var tab = findOrderTab(status);
    var count = tab ? tab.querySelector('.acc-tab-count') : null;
    if (!count) return;
    var current = parseInt(count.textContent || '0', 10);
    if (!isFinite(current)) current = 0;
    count.textContent = String(Math.max(0, current + delta));
  }

  function adjustOrderTabCounts(oldStatus, newStatus) {
    if (!document.querySelector('.acc-tab') || oldStatus === newStatus) return;
    adjustOrderTabCount(oldStatus, -1);
    adjustOrderTabCount(newStatus, 1);
  }

  function updateBadge(root, status) {
    if (!root) return;
    var label = STATUS_LABELS[status] || status;
    var scope = root === document ? document : root;
    var badge = scope.querySelector('[data-order-badge]') || scope.querySelector('[data-order-status-label]');
    if (!badge) return;
    badge.textContent = label;
    var isCard = badge.hasAttribute('data-order-status-label');
    if (isCard) {
      badge.className = 'acc-badge ' + (CARD_BADGE_CLASSES[status] || 'acc-badge--completed');
    } else {
      badge.className = 'badge ' + (STATUS_BADGE_CLASSES[status] || 'badge-soft');
    }
    badge.setAttribute('data-status-label', status);
    if (root.dataset) root.dataset.orderStatus = status;
  }

  function applySuccess(root, status, completedAtLabel) {
    var oldStatus = readOrderStatus(root);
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
    var returnDays = document.querySelector('[data-return-days]');
    if (returnDays) returnDays.remove();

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

    adjustOrderTabCounts(oldStatus, status);
  }

  function handleConflict(error) {
    var message = friendlyError(error);
    if (errorBox) {
      errorBox.textContent = message;
      errorBox.hidden = false;
    }
    notify(message, 'error');
  }

  async function cancelOrder(code, reasonCode, note, root) {
    if (!api()) return;
    var payload = { reasonCode: reasonCode };
    if (note) payload.note = note;
    var response = await api().post('/api/orders/' + encodeURIComponent(code) + '/cancel', payload);
    applySuccess(root, 'cancelled');
    closeDialog();
    notify('Hủy đơn hàng thành công', 'success');
    return response;
  }

  function collectReviewItems(root) {
    var scope = root && root.querySelectorAll ? root : document;
    var nodes = scope.querySelectorAll('.acc-detail-item[data-product-id]');
    if (!nodes.length) nodes = document.querySelectorAll('.acc-detail-item[data-product-id]');
    return Array.prototype.map.call(nodes, function (node) {
      var link = node.querySelector('[data-review-link]');
      var reviewed = !!node.querySelector('[data-reviewed]');
      return {
        name: node.getAttribute('data-name') || '',
        image: node.getAttribute('data-image') || '',
        size: node.getAttribute('data-size') || '',
        color: node.getAttribute('data-color') || '',
        reviewed: reviewed,
        reviewUrl: link ? link.getAttribute('href') : ''
      };
    });
  }

  function closeReviewPrompt() {
    var dialog = document.getElementById('reviewPromptDialog');
    if (dialog && typeof dialog.close === 'function') dialog.close();
    else if (dialog) dialog.remove();
  }

  function maybeOpenReviewPrompt(root) {
    var items = collectReviewItems(root);
    if (!items.length) return;
    var hasPending = items.some(function (it) { return !it.reviewed && it.reviewUrl; });
    if (!hasPending) return;

    var existing = document.getElementById('reviewPromptDialog');
    if (existing) existing.remove();

    var dialog = document.createElement('dialog');
    dialog.id = 'reviewPromptDialog';
    dialog.className = 'acc-dialog rv-prompt-dialog';
    dialog.setAttribute('aria-labelledby', 'reviewPromptTitle');

    var wrap = document.createElement('div');
    wrap.className = 'acc-dialog-form rv-prompt';

    var title = document.createElement('h2');
    title.className = 'acc-dialog-title';
    title.id = 'reviewPromptTitle';
    title.textContent = 'B?n ?? nh?n ???c h?ng?';
    wrap.appendChild(title);

    var msg = document.createElement('p');
    msg.className = 'acc-dialog-message';
    msg.textContent = '??n h?ng ?? ho?n t?t. B?n c? mu?n ??nh gi? s?n ph?m kh?ng?';
    wrap.appendChild(msg);

    var list = document.createElement('div');
    list.className = 'rv-prompt-list';

    items.forEach(function (item) {
      var row = document.createElement('div');
      row.className = 'rv-prompt-item';

      var thumb = document.createElement('div');
      thumb.className = 'rv-prompt-thumb';
      if (item.image) {
        var img = document.createElement('img');
        img.src = item.image;
        img.alt = item.name || 'S?n ph?m';
        img.loading = 'lazy';
        img.decoding = 'async';
        thumb.appendChild(img);
      } else {
        var ph = document.createElement('div');
        ph.className = 'rv-prompt-thumb-fallback';
        ph.setAttribute('aria-hidden', 'true');
        thumb.appendChild(ph);
      }
      row.appendChild(thumb);

      var info = document.createElement('div');
      info.className = 'rv-prompt-info';
      var name = document.createElement('p');
      name.className = 'rv-prompt-name';
      name.textContent = item.name || 'S?n ph?m';
      info.appendChild(name);
      var meta = document.createElement('p');
      meta.className = 'rv-prompt-meta';
      var parts = [];
      if (item.color) parts.push('M?u: ' + item.color);
      if (item.size) parts.push('Size: ' + item.size);
      meta.textContent = parts.join(' ? ');
      info.appendChild(meta);
      row.appendChild(info);

      var action = document.createElement('div');
      action.className = 'rv-prompt-action';
      if (!item.reviewed && item.reviewUrl) {
        var a = document.createElement('a');
        a.className = 'btn btn-sm btn-primary';
        a.href = item.reviewUrl;
        a.textContent = '??nh gi?';
        action.appendChild(a);
      } else {
        var done = document.createElement('span');
        done.className = 'acc-item-reviewed';
        done.textContent = '?? ??nh gi?';
        action.appendChild(done);
      }
      row.appendChild(action);
      list.appendChild(row);
    });

    wrap.appendChild(list);

    var actions = document.createElement('div');
    actions.className = 'acc-dialog-actions';
    var later = document.createElement('button');
    later.type = 'button';
    later.className = 'btn btn-ghost';
    later.setAttribute('data-review-prompt-close', '');
    later.textContent = '?? sau';
    actions.appendChild(later);
    wrap.appendChild(actions);

    dialog.appendChild(wrap);
    document.body.appendChild(dialog);

    dialog.addEventListener('click', function (event) {
      if (event.target === dialog || (event.target && event.target.closest && event.target.closest('[data-review-prompt-close]'))) {
        closeReviewPrompt();
      }
    });

    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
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
    notify('X?c nh?n ?? nh?n h?ng th?nh c?ng', 'success');
    if (typeof maybeOpenReviewPrompt === 'function') {
      maybeOpenReviewPrompt(root);
    }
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

  async function requestReturn(code, reason, reasonCode, root) {
    if (!api()) return;
    var response = await api().post('/api/orders/' + encodeURIComponent(code) + '/return', {
      reason: reason,
      reasonCode: reasonCode || 'other',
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
      cancelSubmit = dialog.querySelector('[data-cancel-submit]') || dialog.querySelector('button[type="submit"]');
      cancelNote = dialog.querySelector('[data-cancel-note]');
      cancelOther = dialog.querySelector('[data-cancel-other]');
      cancelNoteCounter = dialog.querySelector('[data-cancel-note-counter]');
      errorBox = dialog.querySelector('[data-cancel-error]');

      var closeButton = dialog.querySelector('[data-cancel-dialog-close]');
      if (closeButton) closeButton.addEventListener('click', closeDialog);
      dialog.addEventListener('cancel', closeDialog);

      if (form) {
        form.addEventListener('change', function (event) {
          if (event.target && event.target.name === 'reasonCode') {
            if (errorBox) errorBox.hidden = true;
            updateCancelState();
          }
        });
        if (cancelNote) {
          cancelNote.addEventListener('input', function () {
            if (errorBox) errorBox.hidden = true;
            updateCancelState();
          });
        }

        form.addEventListener('submit', async function (event) {
          event.preventDefault();
          if (!pendingCode) return;

          var reasonCode = selectedCancelReason();
          var note = cancelNote ? String(cancelNote.value || '').trim() : '';

          if (!reasonCode) {
            if (errorBox) {
              errorBox.textContent = 'Vui lòng chọn lý do hủy đơn.';
              errorBox.hidden = false;
            }
            return;
          }
          if (reasonCode === 'other' && note.length < 10) {
            if (errorBox) {
              errorBox.textContent = 'Vui lòng nhập chi tiết lý do khác (tối thiểu 10 ký tự).';
              errorBox.hidden = false;
            }
            return;
          }

          if (form.dataset.submitting === '1' || cancelSubmit && cancelSubmit.loadingStatus) return;
          form.dataset.submitting = '1';

          var root = pendingRoot || document;
          try {
            var request = function () {
              return cancelOrder(pendingCode, reasonCode, note, root);
            };
            var task = window.ABMT && typeof window.ABMT.withButtonLock === 'function' && cancelSubmit
              ? window.ABMT.withButtonLock(cancelSubmit, request)
              : request();
            if (!task) return;
            await task;
            if (window.FormDraft && form) { try { window.FormDraft.clearForm(form); } catch (e) {} }
          } catch (error) {
            handleConflict(error);
            updateCancelState();
          } finally {
            form.dataset.submitting = '0';
            updateCancelState();
          }
        });
      }
    }

    returnDialog = document.getElementById('returnOrderDialog');
    if (returnDialog) {
      returnForm = document.getElementById('returnOrderForm') || returnDialog.querySelector('form');
      returnReasonInput = returnDialog.querySelector('[name="reason"]');
      returnErrorBox = returnDialog.querySelector('[data-return-error]');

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
          var reasonCodeEl = returnDialog.querySelector('[name="reasonCode"]');
          var reasonCode = reasonCodeEl ? reasonCodeEl.value : 'other';
          if (!reason) {
            if (returnErrorBox) {
              returnErrorBox.textContent = 'Vui lòng nhập lý do hoàn trả.';
              returnErrorBox.hidden = false;
            }
            return;
          }

          if (returnForm.dataset.submitting === '1') return;
          var root = document;
          var submitButton = returnForm.querySelector('button[type="submit"]');
          returnForm.dataset.submitting = '1';

          try {
            var request = function () { return requestReturn(pendingReturnCode, reason, reasonCode, root); };
            var task = window.ABMT && typeof window.ABMT.withButtonLock === 'function' && submitButton
              ? window.ABMT.withButtonLock(submitButton, request)
              : request();
            if (!task) return;
            await task;
            if (window.FormDraft) window.FormDraft.clearForm(returnForm);
          } catch (error) {
            handleConflict(error);
          } finally {
            returnForm.dataset.submitting = '0';
          }
        });
      }
    }

    var methodHost = document.querySelector('[data-return-method]');
    if (methodHost) {
      methodHost.addEventListener('change', function (event) {
        if (!event.target || event.target.name !== 'returnMethod') return;
        var pickupFields = methodHost.querySelector('[data-pickup-fields]');
        var dropoffFields = methodHost.querySelector('[data-dropoff-fields]');
        var isPickup = event.target.value === 'pickup';
        if (pickupFields) pickupFields.hidden = !isPickup;
        if (dropoffFields) dropoffFields.hidden = isPickup;
      });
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
        var cancelRoot = trigger.closest('[data-order-card]') || trigger.closest('.acc-order-card') || document;
        openCancelDialog(code, cancelRoot);
        return;
      }

      if (action === 'request-return') {
        // Trang yêu cầu hoàn trả mới yêu cầu ảnh bằng chứng: điều hướng trực tiếp.
        var target = trigger.getAttribute('href');
        if (target) {
          window.location.href = target;
          return;
        }
        event.preventDefault();
        openReturnDialog(code);
        return;
      }

      if (action === 'save-return-method') {
        event.preventDefault();
        var host = trigger.closest('[data-return-method]') || document;
        var methodEl = host.querySelector('[name="returnMethod"]:checked');
        var method = methodEl ? methodEl.value : 'pickup';
        var body = { method: method };
        var errBox = host.querySelector('[data-return-method-error]');
        if (method === 'pickup') {
          var dateEl = host.querySelector('[data-pickup-date]');
          if (!dateEl || !dateEl.value) {
            if (errBox) { errBox.textContent = 'Vui lòng chọn ngày lấy hàng.'; errBox.hidden = false; }
            return;
          }
          body.pickup = {
            date: dateEl.value,
            note: (host.querySelector('[data-pickup-note]') || {}).value || '',
          };
        } else {
          var carrier = (host.querySelector('[data-dropoff-carrier]') || {}).value || '';
          var tracking = String((host.querySelector('[data-dropoff-tracking]') || {}).value || '').trim();
          if (!tracking) {
            if (errBox) { errBox.textContent = 'Vui lòng nhập mã vận đơn.'; errBox.hidden = false; }
            return;
          }
          body.dropoff = { carrier: carrier, trackingCode: tracking };
        }
        trigger.disabled = true;
        try {
          await api().post('/api/orders/' + encodeURIComponent(code) + '/return/method', body);
          notify('Đã lưu cách gửi hàng hoàn trả', 'success');
          window.setTimeout(function () { window.location.reload(); }, 400);
        } catch (error) {
          if (errBox) { errBox.textContent = friendlyError(error); errBox.hidden = false; }
          notify(friendlyError(error), 'error');
          trigger.disabled = false;
        }
        return;
      }

      if (action === 'cancel-return') {
        event.preventDefault();
        if (!window.confirm('Bạn có chắc muốn hủy yêu cầu hoàn trả?')) return;
        trigger.disabled = true;
        try {
          await api().delete('/api/orders/' + encodeURIComponent(code) + '/return');
          notify('Đã hủy yêu cầu hoàn trả', 'success');
          window.setTimeout(function () { window.location.reload(); }, 400);
        } catch (error) {
          notify(friendlyError(error), 'error');
          trigger.disabled = false;
        }
        return;
      }

      if (trigger.hasAttribute('data-copy-tracking')) {
        var codeText = trigger.getAttribute('data-code') || '';
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(codeText).then(function () { notify('Đã sao chép mã vận đơn', 'success'); });
        }
        return;
      }

      if (action === 'buy-again') {
        event.preventDefault();
        if (!api()) return;
        if (trigger.disabled) return;

        var rows = Array.prototype.slice.call(document.querySelectorAll('.acc-detail-item[data-product-id]'));
        var added = 0;
        var failed = [];
        trigger.disabled = true;
        trigger.setAttribute('aria-busy', 'true');

        function rowName(row) {
          var nameEl = row ? row.querySelector('.acc-detail-item-name') : null;
          var name = nameEl ? String(nameEl.textContent || '').replace(/\s+/g, ' ').trim() : '';
          return name || 'Sản phẩm';
        }

        function parseMaxAddable(error, desiredQty) {
          var msg = String((error && (error.message || error.error)) || '');
          var both = msg.match(/còn\s+(\d+)[\s,]+hiện có\s+(\d+)/i);
          if (both) {
            var stock = Number(both[1]);
            var current = Number(both[2]);
            var canAdd = stock - current;
            return canAdd > 0 ? Math.min(canAdd, desiredQty - 1) : 0;
          }
          var only = msg.match(/chỉ còn\s+(\d+)/i) || msg.match(/còn\s+(\d+)/i);
          if (only) {
            var available = Number(only[1]);
            return available > 0 ? Math.min(available, desiredQty - 1) : 0;
          }
          return 0;
        }

        function failureReason(error) {
          var msg = String((error && (error.message || error.error)) || '').trim();
          if (!msg) return 'không thêm được vào giỏ';
          return msg;
        }

        async function addRow(row) {
          var productId = row.getAttribute('data-product-id');
          var size = String(row.getAttribute('data-size') || '').trim();
          var color = String(row.getAttribute('data-color') || '').trim();
          var qty = parseInt(row.getAttribute('data-qty'), 10);
          var name = rowName(row);
          if (!productId || !size || !color) {
            failed.push(name + ': thiếu thông tin sản phẩm');
            return;
          }
          if (!Number.isInteger(qty) || qty < 1) qty = 1;

          try {
            await api().post('/api/cart/items', { product: productId, size: size, color: color, qty: qty });
            added += 1;
            return;
          } catch (error) {
            var retryQty = parseMaxAddable(error, qty);
            if (retryQty > 0) {
              try {
                await api().post('/api/cart/items', { product: productId, size: size, color: color, qty: retryQty });
                added += 1;
                failed.push(name + ': chỉ thêm được ' + retryQty + '/' + qty + ' (tồn kho không đủ)');
                return;
              } catch (retryError) {
                failed.push(name + ': ' + failureReason(retryError));
                return;
              }
            }
            failed.push(name + ': ' + failureReason(error));
          }
        }

        for (var i = 0; i < rows.length; i += 1) {
          await addRow(rows[i]);
        }

        trigger.disabled = false;
        trigger.removeAttribute('aria-busy');

        if (added > 0) {
          var summary = 'Đã thêm ' + added + '/' + rows.length + ' sản phẩm vào giỏ.';
          if (failed.length) summary += ' Một số sản phẩm chưa thêm được: ' + failed.join('; ');
          notify(summary, failed.length ? 'info' : 'success');
          window.setTimeout(function () { window.location.href = '/cart'; }, 600);
        } else {
          var reason = failed.length ? failed.join('; ') : 'Không có sản phẩm hợp lệ để thêm vào giỏ.';
          notify('Không thể mua lại. ' + reason, 'error');
        }
        return;
      }

      if (action === 'confirm-received') {
        event.preventDefault();
        if (trigger.disabled || trigger.loadingStatus) return;
        var root = trigger.closest('[data-order-card]') || document;
        try {
          var request = function () { return confirmReceived(code, root); };
          var task = window.ABMT && typeof window.ABMT.withButtonLock === 'function'
            ? window.ABMT.withButtonLock(trigger, request)
            : request();
          if (!task) return;
          await task;
        } catch (error) {
          handleConflict(error);
        }
      }
    });
  });
})();
