(function () {
  'use strict';

  function ready(fn) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', fn);
    } else {
      fn();
    }
  }

  ready(function () {
    initLogin();
  });

  /**
   * Login page initialization
   * Exits early if no #loginForm element
   */
  var REGISTERED_EMAIL_KEY = 'abmt:registered-email';

  function initLogin() {
    const form = document.getElementById('loginForm');
    if (!form) return;

    const emailInput = form.elements.email;
    const passwordInput = form.elements.password;
    const loginError = document.getElementById('loginError');

    function getFieldError(input) {
      return input.closest('.field').querySelector('.field-error');
    }

    function showFieldError(input, message) {
      var el = getFieldError(input);
      if (el) {
        el.textContent = message;
        el.removeAttribute('hidden');
      }
      input.classList.add('is-invalid');
      input.setAttribute('aria-invalid', 'true');
    }

    function hideFieldError(input) {
      var el = getFieldError(input);
      if (el) {
        el.textContent = '';
        el.setAttribute('hidden', '');
      }
      input.classList.remove('is-invalid');
      input.setAttribute('aria-invalid', 'false');
    }

    function validateForm() {
      var valid = true;

      var emailValue = (emailInput.value || '').trim();
      var emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(emailValue)) {
        valid = false;
        showFieldError(emailInput, 'Email không hợp lệ');
      } else {
        hideFieldError(emailInput);
      }

      var passwordValue = passwordInput.value || '';
      if (!passwordValue) {
        valid = false;
        showFieldError(passwordInput, 'Vui lòng nhập mật khẩu');
      } else {
        hideFieldError(passwordInput);
      }

      if (!valid) {
        if (emailInput.classList.contains('is-invalid')) {
          emailInput.focus();
        } else {
          passwordInput.focus();
        }
      }
      return valid;
    }

    function getQueryParam(name) {
      const params = new URLSearchParams(window.location.search);
      return params.get(name) || '';
    }

    function isSafeNext(next) {
      if (typeof next !== 'string' || next === '') {
        return false;
      }
      if (!next.startsWith('/') || next.startsWith('//')) {
        return false;
      }
      if (next.includes('\\') || next.includes('://')) {
        return false;
      }
      return true;
    }

    function showError(message) {
      if (loginError) {
        loginError.textContent = message;
        loginError.removeAttribute('hidden');
      }
    }

    function hideError() {
      if (loginError) {
        loginError.textContent = '';
        loginError.setAttribute('hidden', '');
      }
    }

    var resetNotice = document.getElementById('loginReset');
    if (getQueryParam('reset') === '1' && resetNotice) {
      resetNotice.removeAttribute('hidden');
    }

    var registeredNotice = document.getElementById('loginRegistered');
    if (getQueryParam('registered') === '1') {
      if (registeredNotice) registeredNotice.removeAttribute('hidden');
      var registeredEmail = '';
      try {
        registeredEmail = window.sessionStorage.getItem(REGISTERED_EMAIL_KEY) || '';
        window.sessionStorage.removeItem(REGISTERED_EMAIL_KEY);
      } catch (storageError) {}
      if (registeredEmail) emailInput.value = registeredEmail;
    }

    // Form submit
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (form.dataset.submitting === '1') return;

      hideError();
      hideFieldError(emailInput);
      hideFieldError(passwordInput);

      if (!validateForm()) {
        showError('Vui lòng điền đầy đủ email và mật khẩu hợp lệ');
        return;
      }

      var submitBtn = form.querySelector('button[type="submit"]');
      form.dataset.submitting = '1';

      var request = function () {
        return window.ABMT.api.post('/api/auth/login', {
          email: emailInput.value.trim(),
          password: passwordInput.value,
        });
      };
      var task = (window.ABMT.withButtonLock && submitBtn)
        ? window.ABMT.withButtonLock(submitBtn, request)
        : request();

      if (!task) {
        form.dataset.submitting = '0';
        return;
      }

      Promise.resolve(task)
        .then(function (response) {
          // Đăng nhập thành công (200): không có redirectUrl từ API.
          // Lấy next từ query string, kiểm tra an toàn; hợp lệ → đến next,
          // ngược lại (khách mở /login trực tiếp) → về trang chủ.
          const nextFromUrl = getQueryParam('next');
          const redirectTarget = isSafeNext(nextFromUrl) ? nextFromUrl : '/';
          // replace để nút Back không quay lại trang login
          if (window.FormDraft) { try { window.FormDraft.clearForm(form); window.FormDraft.clear('login-form'); } catch (e) {} }
      window.location.replace(redirectTarget);
        })
        .catch(function (error) {
          if (error && (error.code === 401 || error.status === 401)) {
            showError(error.message || 'Email hoặc mật khẩu không chính xác');
          } else {
            ABMT.toast.fromError(error);
          }
        })
        .finally(function () {
          form.dataset.submitting = '0';
        });
    });
  }

})();
