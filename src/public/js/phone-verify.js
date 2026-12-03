(function () {
  'use strict';

  var state = { step: 1, phone: '', devOtp: null, resendAt: 0 };
  var phoneDraft = null;

  function q(sel) { return document.querySelector(sel); }
  function errorNode() { return document.querySelector('[data-phone-error]'); }
  function displayNode() { return document.querySelector('[data-phone-display]'); }

  function showError(message) {
    var el = errorNode();
    if (!el) { return; }
    el.textContent = message || '';
    el.hidden = !message;
  }

  function setDisplay(phoneMasked) {
    var el = displayNode();
    if (!el) { return; }
    el.textContent = phoneMasked ? ('Số điện thoại: ' + phoneMasked) : '';
  }

  // Cập nhật badge theo trạng thái hiện tại (tìm mọi badge, không phụ thuộc trạng thái cũ).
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
      badge.textContent = verified ? 'Đã xác thực' : 'Chưa xác thực';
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
    if (s1) { s1.hidden = step !== 1; }
    if (s2) { s2.hidden = step !== 2; }
  }

  function startResendCooldown() {
    state.resendAt = Date.now() + 60000;
    var btn = document.querySelector('[data-phone-resend]');
    var hint = document.querySelector('[data-phone-countdown]');
    if (!btn || !hint) { return; }
    btn.disabled = true;
    var timer = setInterval(function () {
      var remain = Math.max(0, Math.ceil((state.resendAt - Date.now()) / 1000));
      hint.textContent = String(remain);
      if (remain <= 0) { clearInterval(timer); btn.disabled = false; }
    }, 1000);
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
        if (state.devOtp) { var codeInput = document.getElementById('phone-verify-code'); if (codeInput) { codeInput.value = state.devOtp; } }
        goStep(2);
        if (typeof onSent === 'function') { onSent(data); }
      })
      .catch(function (err) {
        showError((err && err.message) || 'Khong gui duoc ma.');
      });
  }

  function verifyCode(code) {
    window.ABMT.api.post('/api/profile/phone/verify', { code: code })
      .then(function (res) {
        var data = (res && res.data) || {};
        if (window.ABMT && window.ABMT.toast) { window.ABMT.toast.success('Xác minh thành công.'); }
        var overlay = document.getElementById('phone-verify-overlay');
        if (overlay) { overlay.hidden = true; }
        setDisplay(data.phoneMasked);
        applyPhoneState(data.phoneMasked, data.phoneVerified);
        var form = document.getElementById('phoneVerifyForm');
        if (form && window.FormDraft) window.FormDraft.clearForm(form);
        if (phoneDraft) phoneDraft.restored = null;
      })
      .catch(function (err) {
        showError((err && err.message) || 'Ma khong dung.');
      });
  }

  function bind() {
    var sendBtn = document.querySelector('[data-phone-send]');
    var verifyBtn = document.querySelector('[data-phone-verify-submit]');
    var resendBtn = document.querySelector('[data-phone-resend]');
    var closeBtn = document.querySelector('[data-phone-modal-close]');

    if (sendBtn) {
      sendBtn.addEventListener('click', function (e) {
        e.preventDefault();
        var input = document.getElementById('phone-verify-phone');
        var phone = input ? String(input.value || '').trim() : '';
        if (!phone) { showError('Vui lòng nhập số điện thoại.'); return; }
        sendCode(phone, function () { goStep(2); });
      });
    }
    if (verifyBtn) {
      verifyBtn.addEventListener('click', function (e) {
        e.preventDefault();
        var input = document.getElementById('phone-verify-code');
        var code = input ? String(input.value || '').replace(/[^0-9]/g, '') : '';
        if (code.length !== 6) { showError('Mã phải có 6 ký tự.'); return; }
        verifyCode(code);
      });
    }
    if (resendBtn) {
      resendBtn.addEventListener('click', function (e) {
        e.preventDefault();
        if (state.resendAt && Date.now() < state.resendAt) { return; }
        var input = document.getElementById('phone-verify-phone');
        var phone = input ? String(input.value || '').trim() : state.phone;
        if (!phone) { showError('Vui lòng nhập số điện thoại.'); return; }
        sendCode(phone, function () {});
      });
    }
    if (closeBtn) {
      closeBtn.addEventListener('click', function () { var o = document.getElementById('phone-verify-overlay'); if (o) { o.hidden = true; } });
    }
    var overlay = document.getElementById('phone-verify-overlay');
    if (overlay) {
      overlay.addEventListener('click', function (e) { if (e.target === overlay) { overlay.hidden = true; } });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && overlay) { overlay.hidden = true; } });
    }
  }

  function init() {
    var form = document.getElementById('phoneVerifyForm');
    if (form && window.FormDraft) {
      phoneDraft = window.FormDraft.attach(form, { key: 'phone-verify' });
    }
    if (form) {
      // Modal là <form> để FormDraft hoạt động; Enter không được reload trang.
      form.addEventListener('submit', function (e) { e.preventDefault(); });
      form.addEventListener('formdraft:cleared', function () {
        if (phoneDraft) phoneDraft.restored = null;
        state.phone = '';
      });
    }
    bind();
    var ctaButtons = document.querySelectorAll('[data-phone-cta]');
    for (var i = 0; i < ctaButtons.length; i++) {
      ctaButtons[i].addEventListener('click', function (e) {
        e.preventDefault();
        var overlay = document.getElementById('phone-verify-overlay');
        if (!overlay) { return; }
        state.step = 1;
        state.phone = '';
        state.devOtp = null;
        state.resendAt = 0;
        goStep(1);
        setDisplay(null);
        showError('');
        overlay.hidden = false;
        var input = document.getElementById('phone-verify-phone');
        // Giữ số điện thoại vừa khôi phục từ bản nháp; mã OTP luôn xóa.
        if (input && !(phoneDraft && phoneDraft.restored)) { input.value = ''; }
        var code = document.getElementById('phone-verify-code');
        if (code) { code.value = ''; }
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
