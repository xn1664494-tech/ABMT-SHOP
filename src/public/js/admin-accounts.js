(function () {
  'use strict';

  var list = document.getElementById('userList');
  var dialog = document.getElementById('staff-dialog');
  var form = document.getElementById('staff-form');
  var errorBox = dialog ? dialog.querySelector('[data-staff-error]') : null;

  function showError(message) {
    if (!errorBox) return;
    errorBox.textContent = message || 'Có lỗi xảy ra. Vui lòng thử lại.';
    errorBox.hidden = false;
  }

  function clearError() {
    if (!errorBox) return;
    errorBox.textContent = '';
    errorBox.hidden = true;
  }

  function reload() {
    window.location.reload();
  }

  function initRoleSelects() {
    if (!list || !window.ABMT || !window.ABMT.api) return;

    list.addEventListener('change', function (event) {
      var select = event.target;
      if (!select.classList.contains('user-role') || select.disabled) return;

      var userId = select.getAttribute('data-user-id');
      var role = select.value;
      var previous = select.dataset.previous || '';
      if (!previous) {
        select.dataset.previous = role;
        return;
      }
      if (previous === role) return;

      select.disabled = true;
      window.ABMT.api
        .patch('/api/admin/users/' + encodeURIComponent(userId) + '/role', { role: role })
        .then(function () {
          reload();
        })
        .catch(function (error) {
          select.value = previous;
          showError(error && error.message ? error.message : 'Không thể đổi vai trò.');
          select.disabled = false;
        });
    });

    Array.prototype.forEach.call(list.querySelectorAll('.user-role'), function (select) {
      select.dataset.previous = select.value;
    });
  }

  function initStatusButtons() {
    if (!list || !window.ABMT || !window.ABMT.api) return;

    list.addEventListener('click', function (event) {
      var button = event.target.closest('[data-action="toggle-status"]');
      if (!button) return;

      var status = button.getAttribute('data-status');
      var next = status === 'active' ? 'blocked' : 'active';
      var name = button.getAttribute('data-user-name') || 'người dùng';
      var message = next === 'blocked'
        ? 'Khóa tài khoản ' + name + '?'
        : 'Mở khóa tài khoản ' + name + '?';
      if (!window.confirm(message)) return;

      var userId = button.getAttribute('data-user-id');
      button.disabled = true;
      window.ABMT.api
        .patch('/api/admin/users/' + encodeURIComponent(userId) + '/status', { status: next })
        .then(function () {
          reload();
        })
        .catch(function (error) {
          button.disabled = false;
          showError(error && error.message ? error.message : 'Không thể cập nhật trạng thái.');
        });
    });
  }

  function initCreateStaff() {
    var openButton = document.getElementById('openCreateStaff');
    var cancelButton = dialog ? dialog.querySelector('[data-staff-cancel]') : null;
    if (!openButton || !dialog || !form) return;

    openButton.addEventListener('click', function () {
      clearError();
      form.reset();
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    });

    if (cancelButton) {
      cancelButton.addEventListener('click', function () {
        if (typeof dialog.close === 'function') dialog.close();
        else dialog.removeAttribute('open');
      });
    }

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      clearError();

      var payload = {
        name: form.elements.name.value.trim(),
        email: form.elements.email.value.trim(),
        role: form.elements.role.value,
        password: form.elements.password.value,
      };
      if (payload.password.length < 8) {
        showError('Mật khẩu ban đầu tối thiểu 8 ký tự.');
        return;
      }
      if (!window.ABMT || !window.ABMT.api) return;

      var submit = form.querySelector('button[type="submit"]');
      if (submit) submit.disabled = true;
      window.ABMT.api
        .post('/api/admin/users/staff', payload)
        .then(function () {
          reload();
        })
        .catch(function (error) {
          showError(error && error.message ? error.message : 'Không thể thêm nhân sự.');
          if (submit) submit.disabled = false;
        });
    });
  }

  initRoleSelects();
  initStatusButtons();
  initCreateStaff();
})();
