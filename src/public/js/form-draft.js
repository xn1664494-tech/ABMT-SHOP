(function (global) {
  'use strict';

  var PREFIX = 'abmt:draft:v2:';
  var LEGACY_PREFIX = 'abmt:draft:';
  var DEFAULT_TTL_MINUTES = 5;
  var MAX_TTL_MINUTES = 5;
  var DEBOUNCE_MS = 300;
  var MAX_BYTES = 50 * 1024;
  var SENSITIVE_NAME_RE = /(password|passwd|otp|token|csrf|cvv|secret|cardnumber)/i;

  function getStorage() {
    var stores = [];
    try {
      if (global.localStorage) stores.push(global.localStorage);
    } catch (error) {}
    try {
      if (global.sessionStorage) stores.push(global.sessionStorage);
    } catch (error) {}
    return stores[0] || null;
  }

  function getFallbackStorage(primary) {
    try {
      if (primary === global.localStorage && global.sessionStorage) return global.sessionStorage;
    } catch (error) {}
    try {
      if (primary !== global.localStorage && global.localStorage) return global.localStorage;
    } catch (error) {}
    return null;
  }

  function allStores() {
    var out = [];
    try { if (global.localStorage) out.push(global.localStorage); } catch (error) {}
    try { if (global.sessionStorage && out.indexOf(global.sessionStorage) === -1) out.push(global.sessionStorage); } catch (error) {}
    return out;
  }

  function now() { return Date.now(); }

  function pad2(n) { return String(n).padStart(2, '0'); }
  function formatTime(ts) {
    var d = new Date(ts);
    if (isNaN(d.getTime())) return '';
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function scopeKey(key, userId) {
    return PREFIX + (userId || 'guest') + ':' + String(key || '');
  }

  function getUserId() {
    try {
      var body = global.document && global.document.body;
      return (body && body.getAttribute('data-user-id')) || 'guest';
    } catch (e) {
      return 'guest';
    }
  }

  function isSensitiveName(name) {
    if (!name) return false;
    return SENSITIVE_NAME_RE.test(String(name));
  }

  function isSensitiveElement(el) {
    if (!el) return true;
    if (el.dataset && ('noDraft' in el.dataset)) return true;
    if (el.closest && el.closest('[data-no-draft]')) return true;
    var name = el.name || (el.getAttribute && el.getAttribute('name')) || '';
    var type = String(el.type || '').toLowerCase();
    if (type === 'password' || type === 'file') return true;
    if (el.getAttribute && el.getAttribute('autocomplete') === 'one-time-code') return true;
    if (name === '_csrf' || String(name).toLowerCase() === 'csrf') return true;
    if (isSensitiveName(name)) return true;
    return false;
  }

  function isFileElement(el) {
    return !!(el && String(el.type || '').toLowerCase() === 'file');
  }

  function hasDraftableField(form) {
    if (!form || !form.elements) return false;
    for (var i = 0; i < form.elements.length; i++) {
      var el = form.elements[i];
      if (isSensitiveElement(el)) continue;
      if (!el.name) continue;
      return true;
    }
    return false;
  }

  function snapshotForm(form) {
    var data = {};
    var elements = form.elements || [];
    for (var i = 0; i < elements.length; i += 1) {
      var element = elements[i];
      var name = element.name;
      if (!name) continue;
      if (isSensitiveElement(element)) continue;
      var type = String(element.type || '').toLowerCase();
      if (type === 'button' || type === 'submit' || type === 'reset' || type === 'file') continue;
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

  function hasFileInputs(form) {
    if (!form || !form.elements) return false;
    for (var i = 0; i < form.elements.length; i++) {
      if (isFileElement(form.elements[i])) return true;
    }
    return false;
  }

  function clampTtlMinutes(value, fallback) {
    var n = Number(value);
    var safeFallback = Number.isFinite(Number(fallback)) && Number(fallback) > 0
      ? Math.min(Number(fallback), MAX_TTL_MINUTES)
      : DEFAULT_TTL_MINUTES;
    if (!Number.isFinite(n) || n <= 0) return safeFallback;
    return Math.min(n, MAX_TTL_MINUTES);
  }

  function formDraftTtlMinutes(formOrEl) {
    if (!formOrEl || !formOrEl.getAttribute) return DEFAULT_TTL_MINUTES;
    var raw = formOrEl.getAttribute('data-draft-ttl');
    if (!raw) return DEFAULT_TTL_MINUTES;
    return clampTtlMinutes(raw, DEFAULT_TTL_MINUTES);
  }

  function escapeSelectorValue(value) {
    var str = String(value || '');
    if (global.CSS && typeof global.CSS.escape === 'function') return global.CSS.escape(str);
    return str.replace(/[^a-zA-Z0-9_\-]/g, function (ch) { return '\\' + ch; });
  }

  function removeNoticeFor(formOrEl) {
    if (!global.document || !formOrEl) return;
    var idKey = formOrEl.id || (formOrEl.getAttribute && formOrEl.getAttribute('data-draft-key')) || '';
    if (!idKey) return;
    var existing = global.document.querySelector('[data-form-draft-restored-for="' + escapeSelectorValue(idKey) + '"]');
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
  }

  function showRestoredNotice(formOrEl, message, options) {
    if (!formOrEl || !global.document || !formOrEl.parentNode) return;
    var opts = options || {};
    var idKey = formOrEl.id || (formOrEl.getAttribute && formOrEl.getAttribute('data-draft-key')) || '';
    if (idKey) {
      var existing = global.document.querySelector('[data-form-draft-restored-for="' + escapeSelectorValue(idKey) + '"]');
      if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
    }
    var notice = global.document.createElement('div');
    notice.className = 'form-draft-restored';
    notice.setAttribute('role', 'status');
    if (idKey) notice.setAttribute('data-form-draft-restored-for', idKey);

    var text = global.document.createElement('span');
    text.className = 'form-draft-restored-text';
    text.textContent = message || 'Đã khôi phục bản nháp.';
    notice.appendChild(text);

    if (opts.fileNote) {
      var note = global.document.createElement('span');
      note.className = 'form-draft-restored-note';
      note.textContent = ' Tệp đính kèm cần chọn lại.';
      notice.appendChild(note);
    }

    var btn = global.document.createElement('button');
    btn.type = 'button';
    btn.className = 'form-draft-clear-btn';
    btn.setAttribute('data-draft-clear-notice', '');
    btn.textContent = 'Xóa bản nháp';
    notice.appendChild(btn);

    formOrEl.parentNode.insertBefore(notice, formOrEl);
    btn.addEventListener('click', function () {
      if (formOrEl.tagName === 'FORM') clearForm(formOrEl);
      else clearStandalone(formOrEl);
      if (notice.parentNode) notice.parentNode.removeChild(notice);
    });
  }

  function fire(element, type) {
    if (!element || !global.document) return;
    var EventConstructor = global.Event || (global.document.defaultView && global.document.defaultView.Event);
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
    Object.keys(data || {}).forEach(function (name) {
      var match = /^variants\[(\d+)\]\[/.exec(name);
      if (match) maxIndex = Math.max(maxIndex, Number(match[1]));
    });
    if (maxIndex < 0) return;

    var rowsEl = form.querySelector('#variant-rows');
    var tpl = global.document && global.document.getElementById('variant-row-tpl');
    if (!rowsEl || !tpl || !tpl.content) return;

    while (rowsEl.querySelectorAll('.variant-row').length <= maxIndex) {
      var node = tpl.content.firstElementChild ? tpl.content.firstElementChild.cloneNode(true) : null;
      if (!node) return;
      rowsEl.appendChild(node);
    }
    Array.prototype.forEach.call(rowsEl.querySelectorAll('.variant-row'), function (row, index) {
      Array.prototype.forEach.call(row.querySelectorAll('[data-field]'), function (input) {
        input.name = 'variants[' + index + '][' + input.dataset.field + ']';
      });
    });
  }

  function restoreForm(form, data) {
    if (!data || typeof data !== 'object') return;
    ensureVariantRows(form, data);
    Object.keys(data).forEach(function (name) {
      var entry = data[name];
      if (!entry || typeof entry !== 'object') return;
      var field = form.elements && form.elements.namedItem ? form.elements.namedItem(name) : null;
      if (!field) return;

      if (entry.kind === 'radio') {
        var radios = form.querySelectorAll('input[type="radio"][name="' + escapeSelectorValue(name) + '"]');
        var target = null;
        for (var i = 0; i < radios.length; i++) {
          if (radios[i].value === entry.value) { target = radios[i]; break; }
        }
        if (!target) return;
        if (isSensitiveElement(target)) return;
        target.checked = true;
        fire(target, 'change');
        return;
      }

      if (entry.kind === 'checkbox') {
        var boxes = form.querySelectorAll('input[type="checkbox"][name="' + escapeSelectorValue(name) + '"]');
        Array.prototype.forEach.call(boxes, function (box) {
          if (!isSensitiveElement(box)) box.checked = false;
        });
        (entry.values || []).forEach(function (value) {
          for (var j = 0; j < boxes.length; j++) {
            if (boxes[j].value === value && !isSensitiveElement(boxes[j])) {
              boxes[j].checked = true;
            }
          }
        });
        if (boxes.length && !isSensitiveElement(boxes[0])) fire(boxes[0], 'change');
        return;
      }

      if (field.length && !field.tagName) {
        // RadioNodeList - skip ambiguous case
        return;
      }
      if (isSensitiveElement(field)) return;
      try { field.value = entry.value; } catch (e) {}
      fire(field, 'input');
      fire(field, 'change');
    });
  }

  function read(store, key) {
    if (!store) return null;
    var raw = null;
    try { raw = store.getItem(key); } catch (error) { return null; }
    if (!raw) return null;
    try {
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') {
        store.removeItem(key);
        return null;
      }
      if (!parsed.savedAt || !parsed.expiresAt || parsed.expiresAt < now()) {
        store.removeItem(key);
        return null;
      }
      var savedAt = Number(parsed.savedAt) || 0;
      if (!savedAt || savedAt + DEFAULT_TTL_MINUTES * 60 * 1000 < now()) {
        store.removeItem(key);
        return null;
      }
      // Tuyệt đối không khôi phục ô mật khẩu kể cả từ bản nháp cũ: loại mọi
      // khóa nhạy cảm (theo tên trường) khỏi dữ liệu đã lưu trước khi dùng.
      if (parsed.data && typeof parsed.data === 'object') {
        Object.keys(parsed.data).forEach(function (name) {
          if (isSensitiveName(name)) delete parsed.data[name];
        });
      }
      return parsed;
    } catch (error) {
      try { store.removeItem(key); } catch (e) {}
      return null;
    }
  }

  function cleanupExpired() {
    allStores().forEach(function (store) {
      var toRemove = [];
      try {
        for (var i = 0; i < store.length; i += 1) {
          var key = store.key(i);
          if (!key) continue;
          if (key.indexOf(PREFIX) !== 0) {
            // Bản nháp kiểu cũ (abmt:draft:... không có v2) không dùng nữa.
            if (key.indexOf(LEGACY_PREFIX) === 0) toRemove.push(key);
            continue;
          }
          var raw = store.getItem(key);
          if (!raw) { toRemove.push(key); continue; }
          try {
            var parsed = JSON.parse(raw);
            var savedAt = parsed && Number(parsed.savedAt) || 0;
            var expiresAt = parsed && Number(parsed.expiresAt) || 0;
            if (!savedAt || !expiresAt) toRemove.push(key);
            else if (expiresAt < now()) toRemove.push(key);
            else if (savedAt + DEFAULT_TTL_MINUTES * 60 * 1000 < now()) toRemove.push(key);
          } catch (error) {
            toRemove.push(key);
          }
        }
      } catch (error) {}
      toRemove.forEach(function (key) {
        try { store.removeItem(key); } catch (error) {}
      });
    });
  }

  function removeKeyEverywhere(key) {
    allStores().forEach(function (store) {
      try { store.removeItem(key); } catch (error) {}
    });
  }

  function write(store, key, data, ttlMinutes) {
    if (!store) return false;
    var savedAt = now();
    var safeTtlMinutes = clampTtlMinutes(ttlMinutes, DEFAULT_TTL_MINUTES);
    var payload = {
      version: 2,
      savedAt: savedAt,
      expiresAt: savedAt + safeTtlMinutes * 60 * 1000,
      data: data
    };
    var raw = '';
    try {
      raw = JSON.stringify(payload);
    } catch (error) {
      return false;
    }
    if (raw.length > MAX_BYTES) return false;
    try {
      store.setItem(key, raw);
      return true;
    } catch (error) {
      cleanupExpired();
      try {
        store.setItem(key, raw);
        return true;
      } catch (retryError) {
        var fallback = getFallbackStorage(store);
        if (fallback) {
          try { fallback.setItem(key, raw); return true; } catch (e) {}
        }
        return false;
      }
    }
  }

  var attachedForms = new WeakSet();
  var attachedEls = new WeakSet();
  var activeClears = [];

  function isRegularPostForm(form) {
    var method = String((form && (form.method || (form.getAttribute && form.getAttribute('method')))) || 'get').toLowerCase();
    if (method !== 'post') return false;
    if (form.dataset && form.dataset.api) return false;
    return true;
  }

  function attachForm(form, options) {
    if (!form || !global.document) return null;
    if (attachedForms.has(form)) return form._formDraftApi || null;
    if (form.dataset && form.dataset.draft === 'off') return null;
    if (!hasDraftableField(form) && !(form.querySelector && form.querySelector('[data-draft-key]'))) {
      // Vẫn attach nếu form có data-draft-key rõ ràng hoặc có thể có field sau này.
      if (!(form.dataset && form.dataset.draftKey)) return null;
    }

    var opts = options || {};
    var key = String(opts.key || (form.dataset && form.dataset.draftKey) || form.id || form.getAttribute('name') || (global.location ? (global.location.pathname + '::' + (form.getAttribute('action') || form.id || 'form')) : 'form'));
    var ttlMinutes = clampTtlMinutes(opts.ttlMinutes, formDraftTtlMinutes(form));
    var fullKey = scopeKey(key, getUserId());
    var store = getStorage();
    var timer = null;
    var showNotice = !(form.dataset && (form.dataset.draftSilent === '1' || form.dataset.draftSilent === 'true'));

    var saved = read(store, fullKey);
    if (!saved) {
      var fallbackStore = getFallbackStorage(store);
      if (fallbackStore) saved = read(fallbackStore, fullKey);
    }
    if (saved && saved.data && typeof saved.data === 'object') {
      restoreForm(form, saved.data);
      if (form.dataset) form.dataset.formDraftRestored = '1';
      if (showNotice) {
        var msg = 'Đã khôi phục bản nháp';
        var timeLabel = formatTime(saved.savedAt);
        if (timeLabel) msg += ' (lưu lúc ' + timeLabel + ')';
        msg += '.';
        showRestoredNotice(form, msg, { fileNote: hasFileInputs(form) });
      }
      fire(form, 'formdraft:restored');
    }

    function persist() {
      var data = snapshotForm(form);
      if (!data || !Object.keys(data).length) return;
      var activeStore = getStorage();
      write(activeStore, fullKey, data, ttlMinutes);
    }
    function schedule() {
      if (timer) global.clearTimeout(timer);
      timer = global.setTimeout(persist, DEBOUNCE_MS);
    }
    function cancelPending() {
      if (timer) global.clearTimeout(timer);
      timer = null;
    }
    function clearDraft() {
      cancelPending();
      removeKeyEverywhere(fullKey);
      removeNoticeFor(form);
    }

    form.addEventListener('input', schedule);
    form.addEventListener('change', schedule);
    form.addEventListener('submit', function (event) {
      if (isRegularPostForm(form) && !(event && event.defaultPrevented)) clearDraft();
    });
    form.addEventListener('formdraft:clear', clearDraft);

    var api = {
      clear: clearDraft,
      persist: persist,
      key: fullKey
    };
    activeClears.push(cancelPending);
    form._formDraftApi = api;
    attachedForms.add(form);
    return api;
  }

  function attachStandalone(el, options) {
    if (!el || !global.document) return null;
    if (attachedEls.has(el)) return el._formDraftApi || null;
    if (el.tagName === 'FORM') return attachForm(el, options);
    if (el.dataset && el.dataset.draft === 'off') return null;
    if (isSensitiveElement(el)) return null;
    var opts = options || {};
    var key = String(opts.key || (el.dataset && el.dataset.draftKey) || el.id || el.name || '');
    if (!key) return null;
    var ttlMinutes = clampTtlMinutes(opts.ttlMinutes, formDraftTtlMinutes(el));
    var fullKey = scopeKey(key, getUserId());
    var store = getStorage();
    var timer = null;

    var saved = read(store, fullKey);
    if (!saved) {
      var fallbackStore = getFallbackStorage(store);
      if (fallbackStore) saved = read(fallbackStore, fullKey);
    }
    if (saved && saved.data && typeof saved.data === 'object' && saved.data.value !== undefined) {
      try { el.value = saved.data.value; } catch (e) {}
      fire(el, 'input');
      fire(el, 'change');
      var showNotice = !(el.dataset && (el.dataset.draftSilent === '1' || el.dataset.draftSilent === 'true'));
      if (showNotice) {
        var msg = 'Đã khôi phục bản nháp';
        var timeLabel = formatTime(saved.savedAt);
        if (timeLabel) msg += ' (lưu lúc ' + timeLabel + ')';
        msg += '.';
        showRestoredNotice(el, msg);
      }
      fire(el, 'formdraft:restored');
    }

    function persist() {
      if (isSensitiveElement(el)) return;
      var activeStore = getStorage();
      write(activeStore, fullKey, { value: el.value }, ttlMinutes);
    }
    function schedule() {
      if (timer) global.clearTimeout(timer);
      timer = global.setTimeout(persist, DEBOUNCE_MS);
    }
    function cancelPending() {
      if (timer) global.clearTimeout(timer);
      timer = null;
    }
    function clearDraft() {
      cancelPending();
      removeKeyEverywhere(fullKey);
      removeNoticeFor(el);
    }

    el.addEventListener('input', schedule);
    el.addEventListener('change', schedule);
    el.addEventListener('formdraft:clear', clearDraft);

    var api = {
      clear: clearDraft,
      persist: persist,
      key: fullKey
    };
    activeClears.push(cancelPending);
    el._formDraftApi = api;
    attachedEls.add(el);
    return api;
  }

  function clear(key, userId) {
    var scope = userId === undefined ? getUserId() : userId;
    removeKeyEverywhere(scopeKey(String(key || ''), scope));
  }

  function clearForm(form) {
    if (!form || !global.document) return;
    if (form._formDraftApi && typeof form._formDraftApi.clear === 'function') {
      form._formDraftApi.clear();
      return;
    }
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

  function clearStandalone(el) {
    if (!el || !global.document) return;
    if (el._formDraftApi && typeof el._formDraftApi.clear === 'function') {
      el._formDraftApi.clear();
      return;
    }
    var event;
    var EventConstructor = global.Event || (global.document.defaultView && global.document.defaultView.Event);
    try {
      event = new EventConstructor('formdraft:clear', { bubbles: true });
    } catch (error) {
      event = global.document.createEvent('Event');
      event.initEvent('formdraft:clear', true, true);
    }
    el.dispatchEvent(event);
  }

  function clearAll() {
    activeClears.forEach(function (cancelPending) {
      try { cancelPending(); } catch (error) {}
    });
    allStores().forEach(function (store) {
      var toRemove = [];
      try {
        for (var i = 0; i < store.length; i += 1) {
          var key = store.key(i);
          if (key && (key.indexOf(PREFIX) === 0 || key.indexOf(LEGACY_PREFIX) === 0)) toRemove.push(key);
        }
      } catch (error) {}
      toRemove.forEach(function (k) {
        try { store.removeItem(k); } catch (error) {}
      });
    });
  }

  function attachElementByNode(el) {
    if (!el || el.nodeType !== 1) return;
    if (el.tagName === 'FORM') {
      attachForm(el);
      return;
    }
    if (el.hasAttribute && el.hasAttribute('data-draft-key')) {
      attachStandalone(el);
    }
  }

  function autoAttachAll() {
    if (!global.document) return;
    Array.prototype.forEach.call(global.document.querySelectorAll('form'), function (f) { attachForm(f); });
    Array.prototype.forEach.call(global.document.querySelectorAll('[data-draft-key]'), function (el) {
      if (el.tagName === 'FORM') attachForm(el);
      else attachStandalone(el);
    });
  }

  function observe() {
    if (!global.document || !global.MutationObserver) return;
    var mo = new MutationObserver(function (mutations) {
      mutations.forEach(function (m) {
        Array.prototype.forEach.call(m.addedNodes || [], function (node) {
          if (!node || node.nodeType !== 1) return;
          attachElementByNode(node);
          if (node.querySelectorAll) {
            Array.prototype.forEach.call(node.querySelectorAll('form[data-draft-key], form'), function (f) { attachForm(f); });
            Array.prototype.forEach.call(node.querySelectorAll('[data-draft-key]'), function (el) {
              if (el.tagName === 'FORM') attachForm(el);
              else attachStandalone(el);
            });
          }
        });
      });
    });
    mo.observe(global.document.body || global.document.documentElement, { childList: true, subtree: true });
  }

  function setupGlobalClearEvents() {
    if (!global.addEventListener) return;
    global.addEventListener('formdraft:clear-all', clearAll);
    if (global.document) {
      global.document.addEventListener('visibilitychange', function () {
        if (!global.document.hidden) cleanupExpired();
      });
    }
    global.addEventListener('pageshow', cleanupExpired);
  }

  function init() {
    cleanupExpired();
    autoAttachAll();
    observe();
    setupGlobalClearEvents();
  }

  if (global.document) {
    if (global.document.readyState === 'loading') {
      global.document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  }

  global.FormDraft = {
    showRestoredNotice: showRestoredNotice,
    attach: attachForm,
    attachForm: attachForm,
    attachStandalone: attachStandalone,
    clear: clear,
    clearForm: clearForm,
    clearStandalone: clearStandalone,
    clearAll: clearAll,
    isSensitiveElement: isSensitiveElement,
    isSensitiveName: isSensitiveName,
  };
})(window);
