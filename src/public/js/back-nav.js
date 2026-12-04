(function () {
  'use strict';

  var STACK_KEY = 'abmt.backStack.v1';
  var GUARD_KEY = 'abmt.backGuard.v1';
  var MAX_ENTRIES = 50;

  function currentUrl() {
    return window.location.pathname + window.location.search;
  }

  function isExcluded(url) {
    if (!url || url.charAt(0) !== '/' || url.charAt(1) === '/') return true;
    var path = url.split(/[?#]/)[0] || '/';
    if (/^\/api(?:\/|$)/.test(path)) return true;
    if (/^\/(login|register)(?:\/|$)/.test(path)) return true;
    if (/order-success|dat-hang-thanh-cong/i.test(path)) return true;
    return false;
  }

  function readJson(key, fallback) {
    try {
      var raw = window.sessionStorage.getItem(key);
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      return parsed === null ? fallback : parsed;
    } catch (error) {
      return fallback;
    }
  }

  function writeJson(key, value) {
    try {
      if (value === null) {
        window.sessionStorage.removeItem(key);
      } else {
        window.sessionStorage.setItem(key, JSON.stringify(value));
      }
    } catch (error) {
      /* sessionStorage co the bi chan (private mode) - bo qua. */
    }
  }

  function readStack() {
    var stack = readJson(STACK_KEY, []);
    if (!Array.isArray(stack)) return [];
    return stack.filter(function (item) {
      return typeof item === 'string' && item.charAt(0) === '/';
    });
  }

  function writeStack(stack) {
    writeJson(STACK_KEY, stack.slice(-MAX_ENTRIES));
  }

  function readGuard() {
    var guard = readJson(GUARD_KEY, null);
    if (!guard || typeof guard.from !== 'string' || typeof guard.to !== 'string') return null;
    return guard;
  }

  function clearGuardIfStale() {
    var guard = readGuard();
    if (guard && guard.to !== currentUrl()) {
      writeJson(GUARD_KEY, null);
    }
  }

  function pushCurrent() {
    var url = currentUrl();
    if (isExcluded(url)) return;

    var stack = readStack();
    var existing = stack.lastIndexOf(url);
    if (existing !== -1) {
      stack = stack.slice(0, existing + 1);
    } else {
      stack.push(url);
    }
    writeStack(stack);
  }

  function sameOriginUrl(url) {
    try {
      var parsed = new URL(url, window.location.href);
      if (parsed.origin !== window.location.origin) return '';
      return parsed.pathname + parsed.search;
    } catch (error) {
      return '';
    }
  }

  function normalizeInternal(url) {
    var target = sameOriginUrl(url);
    if (!target) return '';
    if (isExcluded(target)) return '';
    if (target === currentUrl()) return '';
    return target;
  }

  function referrerTarget() {
    if (!document.referrer) return '';

    var target = normalizeInternal(document.referrer);
    if (!target) return '';

    // Sau khi bam "Quay lai" B -> A, referrer cua A van la B. Bo qua
    // referrer nay de tranh vong lap A -> B -> A.
    var guard = readGuard();
    if (guard && guard.from === target && guard.to === currentUrl()) {
      return '';
    }
    return target;
  }

  function stackTarget() {
    var stack = readStack();
    var current = currentUrl();

    while (stack.length && stack[stack.length - 1] === current) {
      stack.pop();
    }
    while (stack.length) {
      var candidate = stack[stack.length - 1];
      if (candidate && !isExcluded(candidate) && candidate !== current) break;
      stack.pop();
    }

    var target = stack.length ? stack[stack.length - 1] : '';
    writeStack(stack);
    return target;
  }

  function fallbackTarget(button) {
    var raw = button ? button.getAttribute('data-back-fallback') : '';
    return normalizeInternal(raw) || (raw && raw.charAt(0) === '/' ? raw : '/');
  }

  function trimStackTo(target) {
    var stack = readStack();
    var existing = stack.lastIndexOf(target);
    if (existing !== -1) {
      writeStack(stack.slice(0, existing + 1));
    }
  }

  function go(event) {
    if (event) event.preventDefault();
    var button = event && event.currentTarget ? event.currentTarget : this;
    var fallback = fallbackTarget(button);
    var target = referrerTarget() || stackTarget() || fallback;

    if (!target || target === currentUrl()) {
      target = fallback;
    }

    trimStackTo(target);
    writeJson(GUARD_KEY, { from: currentUrl(), to: target });
    window.location.assign(target);
  }

  function init() {
    clearGuardIfStale();
    pushCurrent();

    var buttons = document.querySelectorAll('[data-back-nav]');
    Array.prototype.forEach.call(buttons, function (button) {
      button.addEventListener('click', go);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
