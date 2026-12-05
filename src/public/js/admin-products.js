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
})();