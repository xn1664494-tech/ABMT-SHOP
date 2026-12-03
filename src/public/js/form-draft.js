(function (global) {
  'use strict';

  var PREFIX = 'abmt:draft:';
  var DEFAULT_TTL_MINUTES = 120;
  var DEBOUNCE_MS = 300;

  function storage() {
    try {
      return global.sessionStorage || null;
    } catch (error) {
      return null;
    }
  }

  function scopeKey(key, userId) {
    return PREFIX + (userId || 'guest') + ':' + key;
  }

  function isUnsafe(element) {
    if (!element || !element.name) return true;
    if (element.closest && element.closest('[data-no-draft]')) return true;
    if (element.dataset && 'noDraft' in element.dataset) return true;

    // Cho phép widget chủ động opt-in các trường nhạy cảm nhưng cần khôi phục
    // (ví dụ số điện thoại đang chờ xác minh). Mặc định vẫn là không lưu.
    var allowDraft = element.getAttribute && element.getAttribute('data-draft-allow') !== null;
    if (allowDraft) return false;

    var name = String(element.name).toLowerCase();
    if (name === '_csrf' || name === 'csrf' || name.indexOf('csrf') !== -1) return true;
    var type = String(element.type || '').toLowerCase();
    // tel mặc định bị coi là nhạy cảm (OTP hay dùng type=tel); trường SĐT
    // hợp lệ phải khai báo data-draft-allow.
    if (type === 'password' || type === 'file' || type === 'tel') return true;
    if (type === 'hidden' && name === 'item') return true;
    if (element.getAttribute && element.getAttribute('autocomplete') === 'one-time-code') return true;

    // OTP/token/mã xác minh không bao giờ lưu vào sessionStorage.
    if (/(^|[-_])(otp|token|secret|password|passcode)([-_]|$)/.test(name)) return true;
    if (/^otp|otp$/.test(name)) return true;
    if (/^(code|verification_?code|reset_?code|auth_?code|confirm_?code)$/.test(name)) return true;

    return false;
  }

  function snapshot(form) {
    var data = {};
    var elements = form.elements;
    for (var i = 0; i < elements.length; i += 1) {
      var element = elements[i];
      if (isUnsafe(element)) continue;
      var name = element.name;
      var type = String(element.type || '').toLowerCase();

      if (type === 'radio') {
        if (element.checked) data[name] = { kind: 'radio', value: element.value };
        continue;
      }
      if (type === 'checkbox') {
        if (!data[name]) data[name] = { kind: 'checkbox', values: [] };
        if (element.checked) data[name].values.push(element.value);
        continue;
      }
      data[name] = { kind: 'value', value: element.value };
    }
    return data;
  }

  function fire(element, type) {
    var EventConstructor = global.Event || (global.document && global.document.defaultView && global.document.defaultView.Event);
    if (!EventConstructor) return;
    var event;
    try {
      event = new EventConstructor(type, { bubbles: true });
    } catch (error) {
      event = global.document.createEvent('Event');
      event.initEvent(type, true, true);
    }
    element.dispatchEvent(event);
  }

  function ensureVariantRows(form, data) {
    var maxIndex = -1;
    Object.keys(data).forEach(function (name) {
      var match = /^variants\[(\d+)\]\[/.exec(name);
      if (match) maxIndex = Math.max(maxIndex, Number(match[1]));
    });
    if (maxIndex < 0) return;

    var rowsEl = form.querySelector('#variant-rows');
    var tpl = global.document.getElementById('variant-row-tpl');
    if (!rowsEl || !tpl || !tpl.content) return;

    while (rowsEl.querySelectorAll('.variant-row').length <= maxIndex) {
      var node = tpl.content.firstElementChild
        ? tpl.content.firstElementChild.cloneNode(true)
        : null;
      if (!node) return;
      rowsEl.appendChild(node);
    }

    Array.prototype.forEach.call(rowsEl.querySelectorAll('.variant-row'), function (row, index) {
      Array.prototype.forEach.call(row.querySelectorAll('[data-field]'), function (input) {
        input.name = 'variants[' + index + '][' + input.dataset.field + ']';
      });
    });
  }

  function restore(form, data) {
    if (!data || typeof data !== 'object') return;
    ensureVariantRows(form, data);
    Object.keys(data).forEach(function (name) {
      var entry = data[name];
      if (!entry || typeof entry !== 'object') return;

      var field = form.elements.namedItem(name);
      if (!field) return;

      if (entry.kind === 'radio') {
        var radios = form.querySelectorAll('input[type="radio"][name="' + name + '"]');
        var target = null;
        for (var i = 0; i < radios.length; i += 1) {
          if (radios[i].value === entry.value) {
            target = radios[i];
            break;
          }
        }
        // Giá trị cũ không còn trong danh sách (vd addressId đã xóa) -> bỏ qua.
        if (!target) return;
        target.checked = true;
        fire(target, 'change');
        return;
      }

      if (entry.kind === 'checkbox') {
        var boxes = form.querySelectorAll('input[type="checkbox"][name="' + name + '"]');
        (entry.values || []).forEach(function (value) {
          for (var j = 0; j < boxes.length; j += 1) {
            if (boxes[j].value === value) boxes[j].checked = true;
          }
        });
        fire(boxes[0] || field, 'change');
        return;
      }

      field.value = entry.value;
      fire(field, 'input');
      fire(field, 'change');
    });
  }

  function resetForm(form) {
    if (!form || typeof form.reset !== 'function') return;
    form.reset();
  }

  /**
   * Hiển thị thông báo khôi phục bản nháp dùng chung cho mọi form.
   * Nút "Xóa bản nháp" gọi onClear (do attach cung cấp) rồi tự gỡ thông báo.
   */
  function showRestoredNotice(form, onClear) {
    if (!form || !global.document) return null;

    var existing = form.querySelector('[data-formdraft-notice]');
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);

    var notice = global.document.createElement('div');
    notice.className = 'form-draft-notice';
    notice.setAttribute('data-formdraft-notice', '');
    notice.setAttribute('role', 'status');

    var text = global.document.createElement('span');
    text.className = 'form-draft-notice__text';
    text.textContent = 'Đã khôi phục bản nháp';

    var button = global.document.createElement('button');
    button.type = 'button';
    button.className = 'form-draft-notice__clear';
    button.textContent = 'Xóa bản nháp';
    button.addEventListener('click', function () {
      if (typeof onClear === 'function') onClear();
      if (notice.parentNode) notice.parentNode.removeChild(notice);
    });

    notice.appendChild(text);
    notice.appendChild(button);
    form.insertBefore(notice, form.firstChild);
    return notice;
  }

  function read(store, key) {
    if (!store) return null;
    var raw = store.getItem(key);
    if (!raw) return null;
    try {
      var parsed = JSON.parse(raw);
      if (!parsed || !parsed.expiresAt || parsed.expiresAt < Date.now()) {
        store.removeItem(key);
        return null;
      }
      return parsed.data;
    } catch (error) {
      store.removeItem(key);
      return null;
    }
  }

  function attach(form, options) {
    if (!form || !global.document) return;
    var opts = options || {};
    var key = String(opts.key || form.id || 'form');
    var ttlMinutes = Number(opts.ttlMinutes) || DEFAULT_TTL_MINUTES;
    var userId = global.document.body ? global.document.body.getAttribute('data-user-id') || '' : '';
    var fullKey = scopeKey(key, userId);
    var store = storage();
    var timer = null;

    var saved = read(store, fullKey);
    if (saved) {
      restore(form, saved);
      // Thông báo cho các widget (autocomplete địa chỉ...) đồng bộ sau khôi phục.
      fire(form, 'formdraft:restored');
      showRestoredNotice(form, function () {
        if (store) store.removeItem(fullKey);
        resetForm(form);
        fire(form, 'formdraft:cleared');
      });
    }

    function persist() {
      if (!store) return;
      try {
        store.setItem(fullKey, JSON.stringify({
          expiresAt: Date.now() + ttlMinutes * 60 * 1000,
          data: snapshot(form),
        }));
      } catch (error) {
        // sessionStorage đầy/không dùng được -> bỏ qua, không ảnh hưởng form.
      }
    }

    function schedule() {
      if (timer) global.clearTimeout(timer);
      timer = global.setTimeout(persist, DEBOUNCE_MS);
    }

    form.addEventListener('input', schedule);
    form.addEventListener('change', schedule);

    form.addEventListener('submit', function () {
      persist();
    });

    form.addEventListener('formdraft:clear', function () {
      if (store) store.removeItem(fullKey);
    });

    return {
      clear: function () {
        if (store) store.removeItem(fullKey);
      },
      // Dữ liệu đã khôi phục (null nếu form trống) để widget quyết định
      // không ghi đè giá trị người dùng vừa khôi phục.
      restored: saved,
    };
  }

  function clear(key, userId) {
    var store = storage();
    if (!store) return;
    var scope = userId === undefined
      ? (global.document.body ? global.document.body.getAttribute('data-user-id') || '' : '')
      : userId;
    store.removeItem(scopeKey(String(key || ''), scope));
  }

  function clearForm(form) {
    if (!form || !global.document) return;
    // Gỡ thông báo khôi phục (nếu còn) sau khi submit/clear thành công.
    var notice = form.querySelector('[data-formdraft-notice]');
    if (notice && notice.parentNode) notice.parentNode.removeChild(notice);
    var event;
    var EventConstructor = global.Event || (global.document.defaultView && global.document.defaultView.Event);
    try {
      event = new EventConstructor('formdraft:clear', { bubbles: true });
    } catch (error) {
      event = global.document.createEvent('Event');
      event.initEvent('formdraft:clear', true, true);
    }
    form.dispatchEvent(event);
  }

  function clearAll() {
    var store = storage();
    if (!store) return;
    var toRemove = [];
    for (var i = 0; i < store.length; i += 1) {
      var key = store.key(i);
      if (key && key.indexOf(PREFIX) === 0) toRemove.push(key);
    }
    toRemove.forEach(function (key) {
      store.removeItem(key);
    });
  }

  // Đăng xuất bằng link điều hướng (footer): xóa mọi bản nháp trước khi rời trang
  // để không lưu dữ liệu của tài khoản cũ trong sessionStorage.
  if (global.document) {
    global.document.addEventListener('click', function (event) {
      var link = event.target && event.target.closest
        ? event.target.closest('a[href="/logout"]')
        : null;
      if (link) clearAll();
    });
  }

  global.FormDraft = {
    attach: attach,
    clear: clear,
    clearForm: clearForm,
    clearAll: clearAll,
    showRestoredNotice: showRestoredNotice,
  };
})(window);
