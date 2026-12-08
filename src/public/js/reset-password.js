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
    initResetPassword();
  });

  function initResetPassword() {
    var form = document.getElementById('resetForm');
    if (!form) return;

    var tokenInput = document.getElementById('resetToken');
    var hasGrant = form.getAttribute('data-has-grant') === '1';
    var passwordInput = form.elements.newPassword;
    var confirmInput = form.elements.confirmPassword;
    var formError = document.getElementById('resetError');
    var submitBtn = form.querySelector('button[type="submit"]');

    function fieldErrorEl(input) {
      return input.closest('.field').querySelector('.field-error');
    }

    function showFieldError(input, message) {
      var el = fieldErrorEl(input);
      if (el) {
        el.textContent = message;
        el.removeAttribute('hidden');
      }
      input.classList.add('is-invalid');
      input.setAttribute('aria-invalid', 'true');
    }

    function hideFieldError(input) {
      var el = fieldErrorEl(input);
      if (el) {
        el.textContent = '';
        el.setAttribute('hidden', '');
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

    function validatePassword() {
      var value = passwordInput.value || '';
      if (value.length < 8 || value.length > 72 || !/[A-Za-z]/.test(value) || !/[0-9]/.test(value)) {
        showFieldError(passwordInput, 'Mật khẩu cần từ 8 đến 72 ký tự, gồm chữ và số');
        return false;
      }
      hideFieldError(passwordInput);
      return true;
    }

    function validateConfirm() {
      if (confirmInput.value !== passwordInput.value) {
        showFieldError(confirmInput, 'Mật khẩu nhập lại không khớp');
        return false;
      }
      hideFieldError(confirmInput);
      return true;
    }

    [passwordInput, confirmInput].forEach(function (input) {
      input.addEventListener('input', function () {
        hideFieldError(input);
      });
    });
    passwordInput.addEventListener('blur', validatePassword);
    confirmInput.addEventListener('blur', validateConfirm);

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      if (form.dataset.submitting === '1') return;

      hideFormError();
      hideFieldError(passwordInput);
      hideFieldError(confirmInput);

      var valid = true;
      if (!validatePassword()) {
        valid = false;
      }
      if (!validateConfirm()) {
        valid = false;
      }
      if (!valid) {
        var firstInvalid = document.querySelector('.field .input.is-invalid');
        if (firstInvalid) firstInvalid.focus();
        return;
      }

      var token = (tokenInput && tokenInput.value) || '';
      if (!token && !hasGrant) {
        showFormError('Phiên đặt lại mật khẩu không hợp lệ. Vui lòng xác minh lại email và số điện thoại.');
        return;
      }

      form.dataset.submitting = '1';
      var request = function () {
        var payload = { newPassword: passwordInput.value };
        if (token) {
          payload.token = token;
        }
        return window.ABMT.api.post('/api/auth/reset-password', payload);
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
          if (window.FormDraft) {
            try {
              window.FormDraft.clearForm(form);
            } catch (draftError) {}
          }
          if (window.ABMT && window.ABMT.toast) {
            window.ABMT.toast.success('Đặt lại mật khẩu thành công. Vui lòng đăng nhập.');
          }
          window.location.replace('/login?reset=1');
        })
        .catch(function (error) {
          var status = error && error.status;
          var details = error && error.errors;

          if (status === 400 && Array.isArray(details)) {
            details.forEach(function (item) {
              if (item && item.field === 'newPassword') {
                showFieldError(passwordInput, 'Mật khẩu cần từ 8 đến 72 ký tự, gồm chữ và số');
              }
            });
            if (!passwordInput.classList.contains('is-invalid')) {
              showFormError('Thông tin chưa hợp lệ, vui lòng kiểm tra lại.');
            }
          } else if (status === 400) {
            showFormError(
              (error && error.message) ||
                'Phiên đặt lại mật khẩu đã hết hạn hoặc đã được sử dụng. Vui lòng xác minh lại.',
            );
          } else if (status === 429) {
            showFormError(
              (error && error.message) ||
                'Bạn thao tác quá nhiều lần, vui lòng thử lại sau ít phút.',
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
