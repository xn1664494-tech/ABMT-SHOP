(function () {
  'use strict';

  var state = { step: 1, phone: '', devOtp: null, resendAt: 0, redirectNext: '' };
  var timer = null;

  function q(sel) { return document.querySelector(sel); }
  function errorNode() { return document.querySelector('[data-phone-error]'); }
  function displayNode() { return document.querySelector('[data-phone-display]'); }

  function showError(message) {
    var el = errorNode();
    if (!el) return;
    el.textContent = message || '';
    el.hidden = !message;
  }

  function setDisplay(phoneMasked) {
    var el = displayNode();
    if (!el) return;
    el.textContent = phoneMasked ? ('Số điện thoại: ' + phoneMasked) : '';
  }

  // Cập nhật badge theo trạng thái hiện tại (tạm mọi badge, không phụ thuộc trang).
  function applyBadgeState(hasPhone, verified) {
    var badges = document.querySelectorAll('[data-phone-badge]');
    for (var i = 0; i < badges.length; i++) {
      var badge = badges[i];
      if (!hasPhone) {
        badge.hidden = true;
        continue;
      }
      badge.hidden = false;
      badge.setAttribute('data-phone-badge', verified ? 'verified' : 'unverified');
      badge.className = 'acc-badge ' + (verified ? 'acc-badge--verified' : 'acc-badge--unverified');
      badge.textContent = verified ? 'Đã xác minh' : 'Chưa xác minh';
    }
  }

  // Cập nhật nhãn/kiểu nút theo trạng thái: chưa có SĐT / chưa xác thực / đã xác thực.
  function applyCtaState(hasPhone, verified) {
    var buttons = document.querySelectorAll('[data-phone-cta]');
    for (var i = 0; i < buttons.length; i++) {
      var btn = buttons[i];
      btn.setAttribute('data-phone-state', verified ? 'verified' : (hasPhone ? 'unverified' : 'empty'));
      btn.classList.remove('btn-soft', 'btn-primary', 'btn-block', 'btn-dark', 'btn-ghost');
      btn.classList.add('btn-sm');
      if (verified) {
        btn.classList.add('btn-ghost');
        btn.textContent = 'Đổi số điện thoại';
      } else if (hasPhone) {
        btn.classList.add('btn-dark');
        btn.textContent = 'Xác minh số điện thoại';
      } else {
        btn.classList.add('btn-dark');
        btn.textContent = 'Cập nhật số điện thoại';
      }
    }
  }

  function applyPhoneState(phoneMasked, verified) {
    var hasPhone = !!(phoneMasked && String(phoneMasked).trim());
    var isVerified = !!verified;
    var values = document.querySelectorAll('[data-phone-value]');
    for (var i = 0; i < values.length; i++) {
      values[i].textContent = phoneMasked || '';
    }
    applyBadgeState(hasPhone, isVerified);
    applyCtaState(hasPhone, isVerified);
  }

  window.ABMTPhoneUI = { applyState: applyPhoneState };

  function goStep(step) {
    state.step = step;
    var s1 = document.querySelector('[data-phone-step="1"]');
    var s2 = document.querySelector('[data-phone-step="2"]');
    if (s1) s1.hidden = step !== 1;
    if (s2) s2.hidden = step !== 2;
  }

  function stopResendCooldown() {
    if (timer) { clearInterval(timer); timer = null; }
  }

  function startResendCooldown() {
    state.resendAt = Date.now() + 60000;
    var btn = document.querySelector('[data-phone-resend]');
    var hint = document.querySelector('[data-phone-countdown]');
    if (!btn || !hint) return;
    btn.disabled = true;
    stopResendCooldown();
    timer = setInterval(function () {
      var remain = Math.max(0, Math.ceil((state.resendAt - Date.now()) / 1000));
      hint.textContent = String(remain);
      if (remain <= 0) { stopResendCooldown(); btn.disabled = false; }
    }, 1000);
  }

  function handleUnauthorized(err) {
    if (err && (err.status === 401 || err.code === 401)) {
      var next = encodeURIComponent(window.location.pathname + window.location.search);
      window.location.replace('/login?next=' + next);
      return true;
    }
    return false;
  }

  function errorMessage(err, fallback) {
    if (!err) return fallback;
    if (err.message && /Khong tim thay|không tìm thấy/i.test(err.message)) return 'Không tìm thấy yêu cầu xác minh. Vui lòng gửi lại mã.';
    if (err.message && /het han|hết hạn/i.test(err.message)) return 'Mã xác minh đã hết hạn. Vui lòng gửi lại mã.';
    if (err.message && /Qua it gui|Quá ít gửi|Qua nhieu lan|Quá nhiều lần|so luoc|số lượt/i.test(err.message)) {
      return 'Bạn gửi mã quá nhiều lần. Vui lòng thử lại sau.';
    }
    if (err.message && /khong dung|không đúng/i.test(err.message)) return 'Mã không đúng.';
    return err.message || fallback;
  }

  function sendCode(phone, onSent) {
    state.phone = phone;
    showError('');
    window.ABMT.api.post('/api/profile/phone', { phone: phone })
      .then(function (res) {
        var data = (res && res.data) || {};
        state.devOtp = data.devOtp || null;
        state.resendAt = Date.now() + 60000;
        setDisplay(data.phoneMasked);
        startResendCooldown();
        if (state.devOtp) {
          var codeInput = document.getElementById('phone-verify-code');
          if (codeInput) codeInput.value = state.devOtp;
        }
        goStep(2);
        if (typeof onSent === 'function') onSent(data);
      })
      .catch(function (err) {
        if (handleUnauthorized(err)) return;
        showError(errorMessage(err, 'Không gửi được mã. Vui lòng thử lại.'));
      });
  }

  function dispatchVerified(phoneMasked) {
    var event;
    var detail = { phoneMasked: phoneMasked || '', phoneVerified: true };
    try {
      event = new CustomEvent('abmt:phone-verified', { bubbles: true, detail: detail });
    } catch (error) {
      event = document.createEvent('CustomEvent');
      event.initCustomEvent('abmt:phone-verified', true, true, detail);
    }
    window.dispatchEvent(event);
  }

  function verifyCode(code, trigger) {
    if (trigger && trigger.loadingStatus) return;
    var request = function () {
      return window.ABMT.api.post('/api/profile/phone/verify', { code: code });
    };
    var task = trigger && window.ABMT.withButtonLock
      ? window.ABMT.withButtonLock(trigger, request)
      : request();
    if (!task) return;

    Promise.resolve(task)
      .then(function (res) {
        var data = (res && res.data) || {};
        var overlay = document.getElementById('phone-verify-overlay');
        if (overlay) overlay.hidden = true;
        showError('');
        setDisplay(data.phoneMasked);
        applyPhoneState(data.phoneMasked, true);
        if (document.body) document.body.setAttribute('data-phone-verified', 'true');
        var phoneVerifyBanner = document.getElementById('phoneVerifyBanner');
        if (phoneVerifyBanner) phoneVerifyBanner.hidden = true;
        var onCheckout = document.body && document.body.getAttribute('data-phone-verify-host') === 'checkout';
        if (!onCheckout && window.ABMT && window.ABMT.toast) window.ABMT.toast.success('Xác minh thành công.');
        var phoneInput = document.getElementById('phone-verify-phone');
        if (phoneInput && window.FormDraft && typeof window.FormDraft.clearStandalone === 'function') {
          try { window.FormDraft.clearStandalone(phoneInput); } catch (draftError) {}
        }
        dispatchVerified(data.phoneMasked);
      })
      .catch(function (err) {
        if (handleUnauthorized(err)) return;
        showError(errorMessage(err, 'Mã không đúng.'));
      });
  }

  function openModal(options) {
    var opts = options || {};
    var overlay = document.getElementById('phone-verify-overlay');
    if (!overlay) return;
    state.redirectNext = opts.next || '';
    state.step = 1;
    state.phone = '';
    state.devOtp = null;
    state.resendAt = 0;
    stopResendCooldown();
    goStep(1);
    setDisplay(null);
    showError('');
    var phoneInput = document.getElementById('phone-verify-phone');
    if (phoneInput) phoneInput.value = opts.phone || '';
    var codeInput = document.getElementById('phone-verify-code');
    if (codeInput) codeInput.value = '';
    var resendBtn = document.querySelector('[data-phone-resend]');
    if (resendBtn) resendBtn.disabled = true;
    var countdown = document.querySelector('[data-phone-countdown]');
    if (countdown) countdown.textContent = '60';
    overlay.hidden = false;
  }

  window.ABMTPhoneVerify = { open: openModal };

  function bind() {
    var sendBtn = document.querySelector('[data-phone-send]');
    var verifyBtn = document.querySelector('[data-phone-verify-submit]');
    var resendBtn = document.querySelector('[data-phone-resend]');
    var closeBtn = document.querySelector('[data-phone-modal-close]');
    var changeBtn = document.querySelector('[data-phone-change]');

    if (sendBtn) {
      sendBtn.addEventListener('click', function (e) {
        e.preventDefault();
        var input = document.getElementById('phone-verify-phone');
        var phone = input ? String(input.value || '').trim() : '';
        if (!phone) { showError('Vui lòng nhập số điện thoại.'); return; }
        sendCode(phone);
      });
    }
    if (verifyBtn) {
      verifyBtn.addEventListener('click', function (e) {
        e.preventDefault();
        var input = document.getElementById('phone-verify-code');
        var code = input ? String(input.value || '').replace(/[^0-9]/g, '') : '';
        if (code.length !== 6) { showError('Mã phải có 6 ký tự.'); return; }
        verifyCode(code, verifyBtn);
      });
    }
    if (resendBtn) {
      resendBtn.addEventListener('click', function (e) {
        e.preventDefault();
        if (state.resendAt && Date.now() < state.resendAt) return;
        var input = document.getElementById('phone-verify-phone');
        var phone = input ? String(input.value || '').trim() : state.phone;
        if (!phone) { showError('Vui lòng nhập số điện thoại.'); return; }
        sendCode(phone);
      });
    }
    if (changeBtn) {
      changeBtn.addEventListener('click', function (e) {
        e.preventDefault();
        goStep(1);
        showError('');
        var input = document.getElementById('phone-verify-phone');
        if (input) { input.value = state.phone; input.focus(); }
      });
    }
    if (closeBtn) {
      closeBtn.addEventListener('click', function () {
        var o = document.getElementById('phone-verify-overlay');
        if (o) o.hidden = true;
      });
    }
    var overlay = document.getElementById('phone-verify-overlay');
    if (overlay) {
      overlay.addEventListener('click', function (e) { if (e.target === overlay) overlay.hidden = true; });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
          var o = document.getElementById('phone-verify-overlay');
          if (o) o.hidden = true;
        }
      });
    }
  }

  function initFromData() {
    var modal = document.getElementById('phone-verify-overlay');
    if (!modal) return;
    var host = modal.getAttribute('data-verify-host') ? document.querySelector(modal.getAttribute('data-verify-host')) : null;
    var source = host || document.body;
    var autoOpen = source && source.getAttribute('data-phone-verify-open') === '1';
    var next = source ? source.getAttribute('data-phone-verify-next') || '' : '';
    var prefill = source ? source.getAttribute('data-phone-prefill') || '' : '';
    // Chỉ dùng next khi đã được server validate bằng isSafeNext (view render attribute).
    if (autoOpen) openModal({ phone: prefill, next: next });
  }

  function init() {
    bind();
    var ctaButtons = document.querySelectorAll('[data-phone-cta]');
    for (var i = 0; i < ctaButtons.length; i++) {
      ctaButtons[i].addEventListener('click', function (e) {
        e.preventDefault();
        openModal({});
      });
    }
    initFromData();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
