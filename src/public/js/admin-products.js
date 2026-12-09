(function () {
  'use strict';

  var toast = function () { return window.ABMT && window.ABMT.toast ? window.ABMT.toast : null; };

  function getSelectedIds() {
    var checks = document.querySelectorAll('.product-row-check:checked');
    return Array.prototype.map.call(checks, function (el) { return el.value; });
  }

  function updateBulkBar() {
    var bar = document.getElementById('productBulkBar');
    var countEl = document.getElementById('productBulkCount');
    if (!bar) return;
    var ids = getSelectedIds();
    if (ids.length === 0) {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;
    if (countEl) countEl.textContent = ids.length + ' sản phẩm đã chọn';
  }

  var selectAll = document.getElementById('productSelectAll');
  if (selectAll) {
    selectAll.addEventListener('change', function () {
      var checked = selectAll.checked;
      Array.prototype.forEach.call(document.querySelectorAll('.product-row-check'), function (el) {
        el.checked = checked;
      });
      updateBulkBar();
    });
  }

  document.addEventListener('change', function (e) {
    if (e.target && e.target.classList && e.target.classList.contains('product-row-check')) {
      updateBulkBar();
    }
  });

  // Single actions
  document.addEventListener('click', async function (e) {
    var btn = e.target.closest('[data-product-action]');
    if (!btn) return;
    var action = btn.getAttribute('data-product-action');
    var id = btn.getAttribute('data-product-id');
    if (!id || !window.ABMT || !window.ABMT.api) return;

    if (action === 'toggle-active') {
      var isActive = btn.getAttribute('data-active') === '1';
      var next = !isActive;
      if (!confirm(next ? 'Hiện sản phẩm này?' : 'Ẩn sản phẩm này khỏi cửa hàng?')) return;
      btn.disabled = true;
      try {
        await window.ABMT.api.patch('/api/products/' + id, { isActive: next });
        var t = toast(); if (t) t.success(next ? 'Đã hiện sản phẩm' : 'Đã ẩn sản phẩm');
        window.location.reload();
      } catch (err) {
        var t = toast(); if (t) t.fromError(err);
        btn.disabled = false;
      }
      return;
    }

    if (action === 'delete') {
      if (!confirm('Xóa mềm sản phẩm này? Sản phẩm sẽ ẩn khỏi cửa hàng, đơn cũ vẫn giữ.')) return;
      btn.disabled = true;
      try {
        await window.ABMT.api.delete('/api/products/' + id);
        var t = toast(); if (t) t.success('Đã xóa sản phẩm');
        window.location.reload();
      } catch (err) {
        var t = toast(); if (t) t.fromError(err);
        btn.disabled = false;
      }
      return;
    }

    if (action === 'restore') {
      if (!confirm('Khôi phục sản phẩm này?')) return;
      btn.disabled = true;
      try {
        await window.ABMT.api.patch('/api/admin/products/' + id + '/restore');
        var t = toast(); if (t) t.success('Đã khôi phục sản phẩm');
        window.location.reload();
      } catch (err) {
        var t = toast(); if (t) t.fromError(err);
        btn.disabled = false;
      }
      return;
    }

    if (action === 'duplicate') {
      if (!confirm('Nhân bản sản phẩm này? (bản sao sẽ ở trạng thái ẩn, tồn kho = 0)')) return;
      btn.disabled = true;
      try {
        var res = await window.ABMT.api.post('/api/admin/products/' + id + '/duplicate');
        var newId = res && res.data && res.data.id;
        var t = toast(); if (t) t.success('Đã nhân bản sản phẩm');
        if (newId) window.location.href = '/admin/products/' + newId + '/edit';
        else window.location.reload();
      } catch (err) {
        var t = toast(); if (t) t.fromError(err);
        btn.disabled = false;
      }
      return;
    }
  });

  // Bulk actions
  document.addEventListener('click', async function (e) {
    var btn = e.target.closest('[data-bulk-action]');
    if (!btn) return;
    var action = btn.getAttribute('data-bulk-action');
    var ids = getSelectedIds();
    if (!ids.length) return;
    if (ids.length > 100) { alert('Tối đa 100 sản phẩm mỗi lần'); return; }

    var actionLabels = { hide: 'ẩn', show: 'hiện', delete: 'xóa mềm', restore: 'khôi phục' };
    if (!confirm('Bạn có chắc muốn ' + (actionLabels[action] || action) + ' ' + ids.length + ' sản phẩm?')) return;

    btn.disabled = true;
    try {
      var res = await window.ABMT.api.patch('/api/admin/products/bulk', { ids: ids, action: action });
      var data = res && res.data ? res.data : {};
      var msg = 'Thành công: ' + (data.succeeded ? data.succeeded.length : 0);
      if (data.failed && data.failed.length) msg += ', lỗi: ' + data.failed.length;
      var t = toast(); if (t) t.success(msg);
      window.location.reload();
    } catch (err) {
      var t = toast(); if (t) t.fromError(err);
      btn.disabled = false;
    }
  });

  // ===== Form thêm/sửa sản phẩm: tải ảnh từ máy (chỉ khi có widget ảnh) =====
  (function initProductImages() {
    var fileInput = document.getElementById('p-image-file');
    var dropZone = document.getElementById('p-image-drop');
    var previewEl = document.getElementById('p-image-preview');
    var hiddenInput = document.getElementById('p-images');
    var errorEl = document.getElementById('p-image-error');
    var countEl = document.getElementById('p-image-count');
    var form = document.getElementById('pForm');
    if (!fileInput || !dropZone || !previewEl || !hiddenInput) return;

    var MIN_IMAGES = 3;
    var MAX_IMAGES = 6;
    var MAX_FILE_BYTES = 5 * 1024 * 1024;
    var ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
    var uploading = false;

    function parseUrls(value) {
      return String(value || '').split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
    }

    var urls = parseUrls(hiddenInput.value);

    function showError(msg) {
      if (!errorEl) return;
      errorEl.hidden = !msg;
      errorEl.textContent = msg || '';
    }

    function countMessage() {
      if (urls.length < MIN_IMAGES) {
        return 'Cần ít nhất 3 ảnh (tối đa 6). Hiện có ' + urls.length + ' ảnh.';
      }
      return '';
    }

    function syncHidden(dispatch) {
      hiddenInput.value = urls.join('\n');
      if (dispatch) {
        hiddenInput.dispatchEvent(new Event('input', { bubbles: true }));
        hiddenInput.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }

    function render(uploadingNow) {
      previewEl.innerHTML = '';
      urls.forEach(function (url, index) {
        var item = document.createElement('div');
        item.className = 'adm-upload-item';

        var img = document.createElement('img');
        img.src = url;
        img.alt = 'Ảnh sản phẩm ' + (index + 1);
        item.appendChild(img);

        if (index === 0) {
          var cover = document.createElement('span');
          cover.className = 'adm-upload-cover';
          cover.textContent = 'Ảnh đại diện';
          item.appendChild(cover);
        }

        var removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'adm-upload-remove';
        removeBtn.setAttribute('data-remove-image', String(index));
        removeBtn.setAttribute('aria-label', 'Xóa ảnh ' + (index + 1));
        removeBtn.title = 'Xóa ảnh';
        removeBtn.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';
        item.appendChild(removeBtn);

        previewEl.appendChild(item);
      });
      if (countEl) {
        countEl.textContent = uploadingNow
          ? 'Đang tải ảnh lên...'
          : 'Đã chọn ' + urls.length + ' ảnh (tối đa 6). Ảnh đầu tiên là ảnh đại diện.';
      }
    }

    function csrfTokenFromCookie() {
      var match = document.cookie.match(/(?:^|; )csrfToken=([^;]+)/);
      return match ? decodeURIComponent(match[1]) : '';
    }

    function uploadFiles(fileList) {
      if (uploading) return;
      var files = Array.prototype.slice.call(fileList || []);
      if (!files.length) return;

      var errors = [];
      var valid = [];
      files.forEach(function (file) {
        if (ALLOWED_TYPES.indexOf(file.type) === -1) {
          errors.push('“' + file.name + '” không đúng định dạng (chỉ chấp nhận JPG, PNG hoặc WebP).');
        } else if (file.size > MAX_FILE_BYTES) {
          errors.push('“' + file.name + '” vượt quá dung lượng 5MB.');
        } else {
          valid.push(file);
        }
      });

      var room = MAX_IMAGES - urls.length;
      if (room <= 0) {
        errors.push('Tối đa 6 ảnh. Vui lòng xóa bớt ảnh trước khi thêm.');
        valid = [];
      } else if (valid.length > room) {
        errors.push('Chỉ tải được thêm ' + room + ' ảnh (tối đa 6 ảnh). Các ảnh vượt quá đã bị bỏ qua.');
        valid = valid.slice(0, room);
      }

      if (errors.length) showError(errors.join(' '));
      else showError('');
      if (!valid.length) return;

      var formData = new FormData();
      valid.forEach(function (file) { formData.append('images', file); });

      uploading = true;
      render(true);
      var token = csrfTokenFromCookie();
      fetch('/api/admin/products/images', {
        method: 'POST',
        credentials: 'same-origin',
        headers: token ? { 'X-CSRF-Token': token, Accept: 'application/json' } : { Accept: 'application/json' },
        body: formData,
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (!res.ok) {
            var msg = (data && (data.message || data.error)) || ('Không tải được ảnh lên (HTTP ' + res.status + ').');
            throw new Error(msg);
          }
          return data;
        });
      }).then(function (data) {
        var uploaded = data && data.data && Array.isArray(data.data.images) ? data.data.images : [];
        if (!uploaded.length) throw new Error('Máy chủ không trả về ảnh đã tải lên. Vui lòng thử lại.');
        urls = urls.concat(uploaded).slice(0, MAX_IMAGES);
        syncHidden(true);
        render(false);
        showError(countMessage());
        var t = toast(); if (t) t.success('Đã tải lên ' + uploaded.length + ' ảnh.');
      }).catch(function (err) {
        render(false);
        showError((err && err.message) || 'Không tải được ảnh lên. Vui lòng thử lại.');
        var t = toast(); if (t && err) t.error(err.message);
      }).finally(function () {
        uploading = false;
        render(false);
        fileInput.value = '';
      });
    }

    dropZone.addEventListener('click', function (event) {
      if (event.target === fileInput) return;
      fileInput.click();
    });
    dropZone.addEventListener('keydown', function (event) {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        fileInput.click();
      }
    });
    fileInput.addEventListener('change', function () {
      uploadFiles(fileInput.files);
    });
    ['dragenter', 'dragover'].forEach(function (name) {
      dropZone.addEventListener(name, function (event) {
        event.preventDefault();
        dropZone.classList.add('is-dragover');
      });
    });
    ['dragleave', 'drop'].forEach(function (name) {
      dropZone.addEventListener(name, function (event) {
        event.preventDefault();
        dropZone.classList.remove('is-dragover');
        if (name === 'drop' && event.dataTransfer) uploadFiles(event.dataTransfer.files);
      });
    });

    previewEl.addEventListener('click', function (event) {
      var btn = event.target.closest('[data-remove-image]');
      if (!btn) return;
      var index = Number(btn.getAttribute('data-remove-image'));
      if (isNaN(index) || index < 0 || index >= urls.length) return;
      urls.splice(index, 1);
      syncHidden(true);
      render(false);
      showError(countMessage());
    });

    if (form) {
      // Chặn lưu khi chưa đủ ảnh: chạy ở capture của cửa sổ để chặn trước handler submit của admin.js.
      window.addEventListener('submit', function (event) {
        if (event.target !== form) return;
        if (uploading) {
          event.preventDefault();
          event.stopPropagation();
          showError('Ảnh đang tải lên, vui lòng đợi tải xong rồi lưu.');
          return;
        }
        if (urls.length < MIN_IMAGES || urls.length > MAX_IMAGES) {
          event.preventDefault();
          event.stopPropagation();
          showError(countMessage() || 'Số lượng ảnh phải từ 3 đến 6.');
          dropZone.focus();
        }
      }, true);

      // Bản nháp chỉ giữ danh sách URL đã tải lên (file không được giữ) — khôi phục lưới xem trước.
      form.addEventListener('formdraft:restored', function () {
        urls = parseUrls(hiddenInput.value).slice(0, MAX_IMAGES);
        render(false);
        showError(countMessage());
      });
      hiddenInput.addEventListener('input', function () {
        var next = parseUrls(hiddenInput.value);
        if (next.join('\n') !== urls.join('\n')) {
          urls = next.slice(0, MAX_IMAGES);
          render(false);
        }
      });
    }

    render(false);
    if (urls.length) showError(countMessage());
  })();
})();