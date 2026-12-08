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
    initForgotPassword();
  });

  function initForgotPassword() {
    var form = document.getElementById('forgotForm');
    if (!form) return;

    var emailInput = form.elements.email;
    var phoneInput = form.elements.phone;
    var emailError = document.getElementById('forgotEmailError');
    var phoneError = document.getElementById('forgotPhoneError');
    var formError = document.getElementById('forgotError');
    var submitBtn = form.querySelector('button[type="submit"]');

    function showFieldError(input, errorEl, message) {
      if (errorEl) {
        errorEl.textContent = message;
        errorEl.removeAttribute('hidden');
      }
      input.classList.add('is-invalid');
      input.setAttribute('aria-invalid', 'true');
    }

    function hideFieldError(input, errorEl) {
      if (errorEl) {
        errorEl.textContent = '';
        errorEl.setAttribute('hidden', '');
      }
      input.classList.remove('is-invalid');
      input.setAttribute('aria-invalid', 'false');
    }

    function showFormError(message) {
      if (formError) {
        formError.textContent = message;
        formError.removeAttribute('hidden');
      }
    }

    function hideFormError() {
      if (formError) {
        formError.textContent = '';
        formError.setAttribute('hidden', '');
      }
    }

    function isValidEmail(value) {
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 254;
    }

    function isValidPhone(value) {
      return /^(?:\+?84|0)(3|5|7|8|9)[0-9]{8}$/.test(value);
    }

    emailInput.addEventListener('input', function () {
      hideFieldError(emailInput, emailError);
    });
    phoneInput.addEventListener('input', function () {
      hideFieldError(phoneInput, phoneError);
    });

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      if (form.dataset.submitting === '1') return;

      hideFieldError(emailInput, emailError);
      hideFieldError(phoneInput, phoneError);
      hideFormError();

      var email = (emailInput.value || '').trim();
      var phone = (phoneInput.value || '').trim();
      var valid = true;

      if (!isValidEmail(email)) {
        showFieldError(emailInput, emailError, 'Email không hợp lệ');
        valid = false;
      }
      if (!isValidPhone(phone)) {
        showFieldError(phoneInput, phoneError, 'Số điện thoại không hợp lệ');
        valid = false;
      }
      if (!valid) {
        var firstInvalid = form.querySelector('.input.is-invalid');
        if (firstInvalid) firstInvalid.focus();
        return;
      }

      form.dataset.submitting = '1';
      var request = function () {
        return window.ABMT.api.post('/api/auth/forgot-password/verify', {
          email: email,
          phone: phone,
        });
      };
      var task = window.ABMT.withButtonLock
        ? window.ABMT.withButtonLock(submitBtn, request)
        : request();

      if (!task) {
        form.dataset.submitting = '0';
        return;
      }

      Promise.resolve(task)
        .then(function () {
          if (window.ABMT && window.ABMT.toast) {
            window.ABMT.toast.success('Xác minh thành công. Vui lòng đặt mật khẩu mới.');
          }
          window.location.replace('/reset-password');
        })
        .catch(function (error) {
          if (error && error.status === 429) {
            showFormError(
              error.message || 'Bạn đã xác minh sai quá nhiều lần, vui lòng thử lại sau ít phút.',
            );
          } else if (error && error.status === 400) {
            showFormError(
              error.message ||
                'Email hoặc số điện thoại không khớp với tài khoản đã xác thực.',
            );
          } else {
            window.ABMT.toast.fromError(error);
          }
        })
        .finally(function () {
          form.dataset.submitting = '0';
        });
    });
  }
})();
