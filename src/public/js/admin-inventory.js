(function () {
  'use strict';
  var currentStatus = 'all';
  var currentPage = 1;
  var pendingAdjust = null;

  function toast() { return window.ABMT && window.ABMT.toast ? window.ABMT.toast : null; }

  async function loadData() {
    var q = document.getElementById('invQ').value.trim();
    var category = document.getElementById('invCategory').value;
    var status = document.getElementById('invStatus').value;
    var onlyActive = document.getElementById('invOnlyActive').value;
    var params = new URLSearchParams({ q: q, category: category, status: status, onlyActive: onlyActive, page: String(currentPage), limit: '20' });
    try {
      var res = await window.ABMT.api.get('/api/admin/inventory?' + params.toString());
      var data = res && res.data ? res.data : { items: [], pagination: {}, summary: {} };
      renderSummary(data.summary || {});
      renderRows(data.items || []);
      renderPagination(data.pagination || {});
    } catch (e) {
      document.getElementById('invBody').innerHTML = '<tr><td colspan="8" class="adm-empty-item">Lỗi tải dữ liệu</td></tr>';
    }
  }

  function renderSummary(s) {
    document.getElementById('inv-total').textContent = s.totalSkus != null ? s.totalSkus : '-';
    document.getElementById('inv-in').textContent = s.inStock != null ? s.inStock : '-';
    document.getElementById('inv-low').textContent = s.lowStock != null ? s.lowStock : '-';
    document.getElementById('inv-out').textContent = s.outOfStock != null ? s.outOfStock : '-';
  }

  function renderRows(items) {
    var tbody = document.getElementById('invBody');
    if (!items.length) { tbody.innerHTML = '<tr><td colspan="8" class="adm-empty-item">Không có dữ liệu</td></tr>'; return; }
    tbody.innerHTML = items.map(function (r) {
      var statusBadge = r.status === 'out_of_stock' ? '<span class="badge badge-danger">Hết hàng</span>' : (r.status === 'low_stock' ? '<span class="badge badge-soft">Sắp hết</span>' : '<span class="badge badge-soft">Còn hàng</span>');
      return '<tr><td>' + (r.productName || '-') + ' <a href="/admin/products/' + r.productId + '/edit" class="adm-s2">(sửa)</a></td><td>' + (r.sku || '-') + '</td><td>' + (r.color || '-') + '</td><td>' + (r.size || '-') + '</td><td class="adm-r">' + r.stock + '</td><td>' + statusBadge + '</td><td class="adm-r">' + (Number(r.price)||0).toLocaleString('vi-VN') + '₫</td><td class="adm-r"><button class="adm-btn adm-btn--sm" data-inv-adj="add" data-pid="' + r.productId + '" data-sku="' + r.sku + '" data-stock="' + r.stock + '">+ Nhập</button> <button class="adm-btn adm-btn--sm adm-btn--outline" data-inv-adj="subtract" data-pid="' + r.productId + '" data-sku="' + r.sku + '" data-stock="' + r.stock + '">- Xuất</button> <button class="adm-btn adm-btn--sm adm-btn--ghost" data-inv-adj="set" data-pid="' + r.productId + '" data-sku="' + r.sku + '" data-stock="' + r.stock + '">Đặt</button></td></tr>';
    }).join('');
  }

  function renderPagination(p) {
    var el = document.getElementById('invPagination');
    if (!p.totalPages || p.totalPages <= 1) { el.innerHTML = ''; return; }
    var html = '';
    if (p.page > 1) html += '<button class="adm-btn adm-btn--ghost adm-btn--sm" id="invPrev">Trước</button>';
    html += '<span class="adm-page-info">Trang ' + p.page + '/' + p.totalPages + '</span>';
    if (p.page < p.totalPages) html += '<button class="adm-btn adm-btn--ghost adm-btn--sm" id="invNext">Sau</button>';
    el.innerHTML = html;
    var prev = document.getElementById('invPrev'); if (prev) prev.onclick = function(){ currentPage--; loadData(); };
    var next = document.getElementById('invNext'); if (next) next.onclick = function(){ currentPage++; loadData(); };
  }

  var invFilterForm = document.getElementById('invFilterForm');
  if (invFilterForm) {
    invFilterForm.addEventListener('submit', function (e) {
      e.preventDefault();
      currentPage = 1;
      loadData();
    });
  }
  document.getElementById('invApplyBtn').addEventListener('click', function(){ currentPage = 1; loadData(); });
  document.querySelectorAll('[data-inv-status]').forEach(function(btn){
    btn.addEventListener('click', function(){
      var st = btn.getAttribute('data-inv-status');
      document.getElementById('invStatus').value = st === 'in_stock' ? 'all' : st;
      currentPage = 1; loadData();
    });
  });

  document.addEventListener('click', function(e){
    var btn = e.target.closest('[data-inv-adj]');
    if (!btn) return;
    var mode = btn.getAttribute('data-inv-adj');
    pendingAdjust = { productId: btn.getAttribute('data-pid'), sku: btn.getAttribute('data-sku'), mode: mode, before: Number(btn.getAttribute('data-stock'))||0 };
    document.getElementById('inv-dialog-title').textContent = mode === 'add' ? 'Nhập kho (+)' : (mode === 'subtract' ? 'Điều chỉnh (-)' : 'Đặt số lượng');
    document.getElementById('inv-dialog-info').textContent = 'SKU: ' + pendingAdjust.sku + ' — Tồn hiện tại: ' + pendingAdjust.before;
    document.getElementById('inv-dialog-error').hidden = true;
    document.getElementById('inv-dialog-form').reset();
    var dialog = document.getElementById('inv-dialog');
    if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open','');
  });

  document.getElementById('inv-dialog-cancel').addEventListener('click', function(){
    document.getElementById('inv-dialog').close();
  });
  document.getElementById('inv-dialog-confirm').addEventListener('click', async function(){
    if (!pendingAdjust) return;
    var form = document.getElementById('inv-dialog-form');
    var quantity = Number(form.querySelector('[name="quantity"]').value);
    var reason = form.querySelector('[name="reason"]').value;
    var note = form.querySelector('[name="note"]').value;
    if (!Number.isInteger(quantity) || quantity < 0) { document.getElementById('inv-dialog-error').textContent = 'Số lượng không hợp lệ'; document.getElementById('inv-dialog-error').hidden = false; return; }
    try {
      await window.ABMT.api.patch('/api/admin/inventory/' + pendingAdjust.productId + '/' + encodeURIComponent(pendingAdjust.sku), { mode: pendingAdjust.mode, quantity: quantity, reason: reason, note: note });
      var _df = document.getElementById('inv-dialog-form'); if (window.FormDraft && _df) { try { window.FormDraft.clearForm(_df); } catch(e){} }
        var t = toast(); if (t) t.success('Đã cập nhật tồn kho');
      document.getElementById('inv-dialog').close();
      loadData();
    } catch (err) {
      document.getElementById('inv-dialog-error').textContent = (err && err.message) || 'Lỗi';
      document.getElementById('inv-dialog-error').hidden = false;
    }
  });

  loadData();
})();