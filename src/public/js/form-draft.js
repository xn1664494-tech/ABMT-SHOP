(function (global) {
  'use strict';

  var PREFIX = 'abmt:draft:';
  var DEFAULT_TTL_MINUTES = 120;
  var DEBOUNCE_MS = 300;
  var SENSITIVE_NAME_RE = /(password|pass|otp|code|token|csrf|card|cvv|secret)/i;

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

  function getUserId() {
    try {
      var body = global.document && global.document.body;
      return (body && body.getAttribute('data-user-id')) || '';
    } catch (e) {
      return '';
    }
  }

  function isSensitiveName(name) {
    if (!name) return false;
    return SENSITIVE_NAME_RE.test(String(name));
  }

  function isSensitiveElement(el) {
    if (!el) return true;
    var name = el.name || el.getAttribute && el.getAttribute('name') || '';
    if (isSensitiveName(name)) return true;
    if (name === '_csrf' || String(name).toLowerCase() === 'csrf') return true;
    if (el.dataset && ('noDraft' in el.dataset)) return true;
    var type = String(el.type || '').toLowerCase();
    if (type === 'password' || type === 'file') return true;
    if (type === 'hidden' && String(name).toLowerCase() === 'item') return true;
    if (el.getAttribute && el.getAttribute('autocomplete') === 'one-time-code') return true;
    if (el.closest && el.closest('[data-no-draft]')) return true;
    return false;
  }

  function formHasSensitiveFields(form) {
    if (!form || !form.elements) return false;
    for (var i = 0; i < form.elements.length; i++) {
      var el = form.elements[i];
      var name = el.name || el.getAttribute && el.getAttribute('name') || '';
      var type = String(el.type || '').toLowerCase();
      if (type === 'password' || type === 'file') return true;
      if (isSensitiveName(name)) return true;
      if (name === '_csrf' || String(name).toLowerCase() === 'csrf') return true;
      if (el.getAttribute && el.getAttribute('autocomplete') === 'one-time-code') return true;
    }
    return false;
  }

  function snapshotForm(form) {
    var data = {};
    var elements = form.elements;
    for (var i = 0; i < elements.length; i += 1) {
      var element = elements[i];
      if (isSensitiveElement(element)) continue;
      var name = element.name;
      if (!name) continue;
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
      if (type === 'file') continue;
      data[name] = { kind: 'value', value: element.value };
    }
    return data;
  }

  function showRestoredNotice(formOrEl, message) {
    if (!formOrEl || !global.document || !formOrEl.parentNode) return;
    var idKey = formOrEl.id || formOrEl.getAttribute && formOrEl.getAttribute('data-draft-key') || '';
    var existing = global.document.querySelector('[data-form-draft-restored-for="' + CSS.escape ? CSS.escape(idKey) : idKey + '"]');
    if (existing) existing.remove();
    var notice = global.document.createElement('div');
    notice.className = 'form-draft-restored';
    notice.setAttribute('role', 'status');
    notice.setAttribute('data-form-draft-restored-for', idKey);
    notice.innerHTML = (message || 'Đã khôi phục bản nháp.') + ' <button type="button" class="form-draft-clear-btn" data-draft-clear-notice>Xóa bản nháp</button>';
    formOrEl.parentNode.insertBefore(notice, formOrEl);
    var btn = notice.querySelector('[data-draft-clear-notice]');
    if (btn) {
      btn.addEventListener('click', function () {
        if (formOrEl.tagName === 'FORM') clearForm(formOrEl);
        else clearStandalone(formOrEl);
        notice.remove();
      });
    }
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
        var radios = form.querySelectorAll('input[type="radio"][name="' + CSS.escape(name) + '"]');
        var target = null;
        for (var i = 0; i < radios.length; i++) {
          if (radios[i].value === entry.value) { target = radios[i]; break; }
        }
        if (!target) return;
        target.checked = true;
        fire(target, 'change');
        return;
      }
      if (entry.kind === 'checkbox') {
        var boxes = form.querySelectorAll('input[type="checkbox"][name="' + CSS.escape(name) + '"]');
        (entry.values || []).forEach(function (value) {
          for (var j = 0; j < boxes.length; j++) {
            if (boxes[j].value === value) boxes[j].checked = true;
          }
        });
        fire(boxes[0] || field, 'change');
        return;
      }
      try { field.value = entry.value; } catch(e) {}
      fire(field, 'input');
      fire(field, 'change');
    });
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

  function write(store, key, data, ttlMinutes) {
    if (!store) return;
    try {
      store.setItem(key, JSON.stringify({ expiresAt: Date.now() + (ttlMinutes || DEFAULT_TTL_MINUTES) * 60 * 1000, data: data }));
    } catch (error) {}
  }

  var attachedForms = new WeakSet();
  var attachedEls = new WeakSet();

  function attachForm(form, options) {
    if (!form || !global.document) return null;
    if (attachedForms.has(form)) return form._formDraftApi || null;
    if (form.dataset && form.dataset.draft === 'off') return null;
    if (formHasSensitiveFields(form)) return null;

    var opts = options || {};
    var key = String(opts.key || form.dataset.draftKey || form.id || form.name || (global.location ? (global.location.pathname + (form.getAttribute('action') || '')) : 'form'));
    var ttlMinutes = Number(opts.ttlMinutes) || DEFAULT_TTL_MINUTES;
    var fullKey = scopeKey(key, getUserId());
    var store = storage();
    var timer = null;

    var saved = read(store, fullKey);
    if (saved) {
      restoreForm(form, saved);
      showRestoredNotice(form, 'Đã khôi phục bản nháp.');
      fire(form, 'formdraft:restored');
    }

    function persist() {
      write(store, fullKey, snapshotForm(form), ttlMinutes);
    }
    function schedule() {
      if (timer) global.clearTimeout(timer);
      timer = global.setTimeout(persist, DEBOUNCE_MS);
    }

    form.addEventListener('input', schedule);
    form.addEventListener('change', schedule);
    form.addEventListener('submit', function () { persist(); });
    form.addEventListener('formdraft:clear', function () { if (store) store.removeItem(fullKey); });

    var api = { clear: function () { if (store) store.removeItem(fullKey); }, key: fullKey };
    form._formDraftApi = api;
    attachedForms.add(form);
    return api;
  }

  function attachStandalone(el, options) {
    if (!el || !global.document) return null;
    if (attachedEls.has(el)) return el._formDraftApi || null;
    if (isSensitiveElement(el)) return null;
    var opts = options || {};
    var key = String(opts.key || el.dataset.draftKey || el.id || el.name || 'draft-el');
    if (!key) return null;
    var ttlMinutes = Number(opts.ttlMinutes) || DEFAULT_TTL_MINUTES;
    var fullKey = scopeKey(key, getUserId());
    var store = storage();
    var timer = null;

    var saved = read(store, fullKey);
    if (saved && typeof saved === 'object' && saved.value !== undefined) {
      try { el.value = saved.value; } catch(e) {}
      fire(el, 'input');
      showRestoredNotice(el, 'Đã khôi phục bản nháp.');
    } else if (saved && typeof saved === 'string') {
      try { el.value = saved; } catch(e) {}
    }

    function persist() {
      write(store, fullKey, { value: el.value }, ttlMinutes);
    }
    function schedule() {
      if (timer) global.clearTimeout(timer);
      timer = global.setTimeout(persist, DEBOUNCE_MS);
    }
    el.addEventListener('input', schedule);
    el.addEventListener('change', schedule);
    el.addEventListener('formdraft:clear', function () { if (store) store.removeItem(fullKey); });

    var api = { clear: function () { if (store) store.removeItem(fullKey); }, key: fullKey };
    el._formDraftApi = api;
    attachedEls.add(el);
    return api;
  }

  function clear(key, userId) {
    var store = storage();
    if (!store) return;
    var scope = userId === undefined ? getUserId() : userId;
    store.removeItem(scopeKey(String(key || ''), scope));
  }

  function clearForm(form) {
    if (!form || !global.document) return;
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
    var store = storage();
    if (!store) return;
    var toRemove = [];
    for (var i = 0; i < store.length; i += 1) {
      var key = store.key(i);
      if (key && key.indexOf(PREFIX) === 0) toRemove.push(key);
    }
    toRemove.forEach(function (k) { store.removeItem(k); });
  }

  // Auto attach
  function autoAttachAll() {
    if (!global.document) return;
    var forms = global.document.querySelectorAll('form');
    forms.forEach(function (f) { attachForm(f); });
    var els = global.document.querySelectorAll('[data-draft-key]');
    els.forEach(function (el) {
      if (el.tagName === 'FORM') attachForm(el);
      else attachStandalone(el);
    });
  }

  // MutationObserver
  function observe() {
    if (!global.document || !global.MutationObserver) return;
    var mo = new MutationObserver(function (mutations) {
      mutations.forEach(function (m) {
        m.addedNodes.forEach(function (node) {
          if (node.nodeType !== 1) return;
          if (node.tagName === 'FORM') attachForm(node);
          if (node.querySelectorAll) {
            node.querySelectorAll('form').forEach(function (f) { attachForm(f); });
            node.querySelectorAll('[data-draft-key]').forEach(function (el) {
              if (el.tagName === 'FORM') attachForm(el);
              else attachStandalone(el);
            });
          }
          if (node.hasAttribute && node.hasAttribute('data-draft-key')) {
            if (node.tagName === 'FORM') attachForm(node);
            else attachStandalone(node);
          }
        });
      });
    });
    mo.observe(global.document.body || global.document.documentElement, { childList: true, subtree: true });
  }

  // Clear on logout/account switch hooks (listen for custom events)
  function setupGlobalClearEvents() {
    if (!global.document) return;
    global.addEventListener && global.addEventListener('formdraft:clear-all', clearAll);
    // Also clear when user changes? We scope by userId; on login as different user, old scoped drafts remain but key differs. That's fine.
  }

  function init() {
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
