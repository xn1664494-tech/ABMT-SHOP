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
    var emailError = document.getElementById('forgotEmailError');
    var notice = document.getElementById('forgotNotice');
    var formError = document.getElementById('forgotError');
    var submitBtn = form.querySelector('button[type="submit"]');

    function showEmailError(message) {
      if (emailError) {
        emailError.textContent = message;
        emailError.removeAttribute('hidden');
      }
      emailInput.classList.add('is-invalid');
      emailInput.setAttribute('aria-invalid', 'true');
    }

    function hideEmailError() {
      if (emailError) {
        emailError.textContent = '';
        emailError.setAttribute('hidden', '');
      }
      emailInput.classList.remove('is-invalid');
      emailInput.setAttribute('aria-invalid', 'false');
    }

    function showNotice(message) {
      if (notice) {
        notice.textContent = message;
        notice.removeAttribute('hidden');
      }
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

    emailInput.addEventListener('input', hideEmailError);

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      if (form.dataset.submitting === '1') return;

      hideEmailError();
      hideFormError();

      var email = (emailInput.value || '').trim();
      if (!isValidEmail(email)) {
        showEmailError('Email không hợp lệ');
        emailInput.focus();
        return;
      }

      form.dataset.submitting = '1';
      var request = function () {
        return window.ABMT.api.post('/api/auth/forgot-password', { email: email });
      };
      var task = window.ABMT.withButtonLock
        ? window.ABMT.withButtonLock(submitBtn, request)
        : request();

      if (!task) {
        form.dataset.submitting = '0';
        return;
      }

      Promise.resolve(task)
        .then(function (response) {
          var message =
            (response && response.message) ||
            'Nếu email tồn tại, chúng tôi đã gửi hướng dẫn đặt lại mật khẩu.';
          showNotice(message);
          if (window.ABMT && window.ABMT.toast) {
            window.ABMT.toast.success(message);
          }
        })
        .catch(function (error) {
          if (error && error.status === 400) {
            showEmailError('Email không hợp lệ');
            emailInput.focus();
          } else if (error && error.status === 429) {
            showFormError(
              error.message || 'Bạn đã yêu cầu quá nhiều lần, vui lòng thử lại sau ít phút.',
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
