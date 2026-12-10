(function () {
  'use strict';

  var PLACEHOLDER = '/images/placeholder/product.svg';
  var PAGE_SIZE = 12;
  var STATUS_VALUES = ['all', 'in_stock', 'low', 'out'];
  var state = {
    products: [],
    pagination: {},
    summary: {},
    expanded: {},
    status: 'all',
    page: 1,
    loading: false,
  };
  var pendingAdjust = null;
  var pendingHistory = null;
  var numberFormat = new Intl.NumberFormat('vi-VN');

  function toast() { return window.ABMT && window.ABMT.toast ? window.ABMT.toast : null; }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function num(value) {
    var n = Number(value);
    return isFinite(n) ? numberFormat.format(n) : '0';
  }

  function formatDate(value) {
    if (!value) return '—';
    var d = new Date(value);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleString('vi-VN');
  }

  function el(id) { return document.getElementById(id); }

  function statusLabel(status) {
    if (status === 'out_of_stock') return 'Hết hàng';
    if (status === 'low_stock') return 'Sắp hết';
    return 'Còn hàng';
  }

  function statusChip(status) {
    var tone = status === 'out_of_stock' ? 'out' : (status === 'low_stock' ? 'low' : 'in');
    return '<span class="adm-inv-chip adm-inv-chip--' + tone + '">' + statusLabel(status) + '</span>';
  }

  function readFilters() {
    var params = new URLSearchParams(window.location.search);
    var status = params.get('status') || 'all';
    if (STATUS_VALUES.indexOf(status) === -1) status = 'all';
    var page = parseInt(params.get('page'), 10);
    return {
      q: params.get('q') || '',
      category: params.get('category') || '',
      status: status,
      page: page > 0 ? page : 1,
    };
  }

  function currentFilters() {
    return {
      q: el('invQ').value.trim(),
      category: el('invCategory').value,
      status: el('invStatus').value || 'all',
    };
  }

  function exportUrl(filters) {
    var params = new URLSearchParams();
    if (filters.q) params.set('q', filters.q);
    if (filters.category) params.set('category', filters.category);
    if (filters.status && filters.status !== 'all') params.set('status', filters.status);
    var qs = params.toString();
    return '/api/admin/inventory/export' + (qs ? '?' + qs : '');
  }

  function syncUrl(filters) {
    var params = new URLSearchParams();
    if (filters.q) params.set('q', filters.q);
    if (filters.category) params.set('category', filters.category);
    if (filters.status && filters.status !== 'all') params.set('status', filters.status);
    if (state.page > 1) params.set('page', String(state.page));
    var qs = params.toString();
    var next = window.location.pathname + (qs ? '?' + qs : '');
    try { window.history.replaceState({}, '', next); } catch (e) { /* ignore */ }
    var exportLink = el('invExportBtn');
    if (exportLink) exportLink.setAttribute('href', exportUrl(filters));
  }

  function buildQuery(filters) {
    return new URLSearchParams({
      view: 'product',
      q: filters.q,
      category: filters.category,
      status: filters.status,
      page: String(state.page),
      limit: String(PAGE_SIZE),
    });
  }

  async function loadData() {
    if (state.loading) return;
    state.loading = true;
    var filters = currentFilters();
    state.status = filters.status;
    syncUrl(filters);
    try {
      var res = await window.ABMT.api.get('/api/admin/inventory?' + buildQuery(filters).toString());
      var data = res && res.data ? res.data : { products: [], pagination: {}, summary: {} };
      state.products = Array.isArray(data.products) ? data.products : [];
      state.pagination = data.pagination || {};
      state.summary = data.summary || {};
      // Máy chủ kéo trang vượt quá về trang cuối; đồng bộ lại để URL/nút phân trang đúng.
      state.page = Number(state.pagination.page) || state.page;
      // Giữ trạng thái mở rộng của sản phẩm đang xem; sản phẩm không còn trong trang thì bỏ.
      var visible = {};
      state.products.forEach(function (product) {
        if (state.expanded[product.productId]) visible[product.productId] = true;
      });
      state.expanded = visible;
      renderSummary(state.summary);
      renderProducts(state.products);
      renderPagination(state.pagination);
      updateToggleAllLabel();
    } catch (error) {
      var body = el('invBody');
      if (body) {
        body.innerHTML = '<tr><td colspan="6" class="adm-empty-item">Không tải được dữ liệu tồn kho. Vui lòng thử lại.</td></tr>';
      }
      var info = el('inv-result-info');
      if (info) info.textContent = 'Lỗi tải dữ liệu';
      var t = toast();
      if (t) t.fromError(error);
    } finally {
      state.loading = false;
    }
  }

  function renderSummary(summary) {
    var s = summary || {};
    el('inv-total-products').textContent = s.totalProducts != null ? num(s.totalProducts) : '—';
    el('inv-total-variants').textContent = s.totalSkus != null ? num(s.totalSkus) : '—';
    el('inv-in-products').textContent = s.inStockProducts != null ? num(s.inStockProducts) : '—';
    el('inv-in').textContent = s.inStock != null ? num(s.inStock) : '—';
    el('inv-low-products').textContent = s.lowStockProducts != null ? num(s.lowStockProducts) : '—';
    el('inv-low').textContent = s.lowStock != null ? num(s.lowStock) : '—';
    el('inv-out-products').textContent = s.outOfStockProducts != null ? num(s.outOfStockProducts) : '—';
    el('inv-out').textContent = s.outOfStock != null ? num(s.outOfStock) : '—';
    el('inv-total-stock').textContent = s.totalStock != null ? num(s.totalStock) : '—';

    document.querySelectorAll('[data-inv-status]').forEach(function (btn) {
      var isActive = btn.getAttribute('data-inv-status') === state.status;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });
  }

  function productRow(product) {
    var id = String(product.productId || '');
    var expanded = !!state.expanded[id];
    var image = product.image ? product.image : PLACEHOLDER;
    var slugLine = product.productSlug ? '<span class="adm-s2">' + esc(product.productSlug) + '</span>' : '';
    var toggleLabel = (expanded ? 'Thu gọn ' : 'Mở rộng ') + (product.productName || 'sản phẩm');
    return '' +
      '<tr class="adm-inv-row" data-inv-product="' + esc(id) + '">' +
        '<td class="col-inv-expand">' +
          '<button type="button" class="adm-inv-expand" data-inv-toggle="' + esc(id) + '" aria-expanded="' + (expanded ? 'true' : 'false') + '" aria-controls="inv-variants-' + esc(id) + '" aria-label="' + esc(toggleLabel) + '" title="' + esc(toggleLabel) + '">' +
            '<svg class="ico" aria-hidden="true"><use href="#i-chev"></use></svg>' +
          '</button>' +
        '</td>' +
        '<td>' +
          '<div class="adm-inv-prod">' +
            '<img class="adm-inv-thumb" data-inv-thumb src="' + esc(image) + '" data-fallback="' + esc(PLACEHOLDER) + '" alt="' + esc(product.productName || '') + '" width="44" height="44" loading="lazy" decoding="async">' +
            '<div class="adm-inv-prod-text">' +
              '<b class="adm-inv-name">' + esc(product.productName || '—') + '</b>' +
              slugLine +
            '</div>' +
          '</div>' +
        '</td>' +
        '<td class="col-inv-cat" title="' + esc(product.categoryName || '') + '">' + esc(product.categoryName || '—') + '</td>' +
        '<td class="adm-r"><b>' + num(product.totalStock) + '</b></td>' +
        '<td class="adm-c">' + num(product.variantCount) + '</td>' +
        '<td>' + statusChip(product.status) + '</td>' +
      '</tr>' +
      '<tr class="adm-inv-detail" id="inv-variants-' + esc(id) + '"' + (expanded ? '' : ' hidden') + '>' +
        '<td colspan="6">' + variantsTable(product) + '</td>' +
      '</tr>';
  }

  function variantsTable(product) {
    var variants = Array.isArray(product.variants) ? product.variants : [];
    if (!variants.length) {
      return '<table class="adm-inv-variants"><tbody><tr><td class="adm-empty-item">Sản phẩm chưa có biến thể</td></tr></tbody></table>';
    }
    var head = '<thead><tr><th>SKU</th><th>Màu</th><th>Size</th><th class="adm-r">Tồn</th><th>Trạng thái</th><th class="adm-r">Thao tác</th></tr></thead>';
    var rows = variants.map(function (variant) {
      var sku = variant.sku || '';
      var dataAttrs = 'data-pid="' + esc(product.productId) + '" data-sku="' + esc(sku) + '" data-stock="' + esc(Number(variant.stock) || 0) + '" data-name="' + esc(product.productName) + '" data-color="' + esc(variant.color) + '" data-size="' + esc(variant.size) + '"';
      return '<tr>' +
        '<td><span class="adm-code">' + esc(sku || '—') + '</span></td>' +
        '<td>' + esc(variant.color || '—') + '</td>' +
        '<td>' + esc(variant.size || '—') + '</td>' +
        '<td class="adm-r"><b>' + num(variant.stock) + '</b></td>' +
        '<td>' + statusChip(variant.status) + '</td>' +
        '<td class="adm-r"><div class="adm-inv-actions">' +
          '<button type="button" class="adm-btn adm-btn--sm" data-inv-adj="add" ' + dataAttrs + '>Nhập</button>' +
          '<button type="button" class="adm-btn adm-btn--sm adm-btn--outline" data-inv-adj="subtract" ' + dataAttrs + '>Xuất</button>' +
          '<button type="button" class="adm-btn adm-btn--sm adm-btn--ghost" data-inv-history ' + dataAttrs + '>Lịch sử</button>' +
        '</div></td>' +
      '</tr>';
    }).join('');
    return '<table class="adm-inv-variants">' + head + '<tbody>' + rows + '</tbody></table>';
  }

  function renderProducts(products) {
    var body = el('invBody');
    var info = el('inv-result-info');
    if (!products.length) {
      body.innerHTML = '<tr><td colspan="6" class="adm-empty-item">Không tìm thấy sản phẩm phù hợp với bộ lọc.</td></tr>';
      if (info) info.textContent = '0 sản phẩm';
      return;
    }
    body.innerHTML = products.map(productRow).join('');
    if (info) {
      var total = Number(state.pagination.total) || products.length;
      var page = Number(state.pagination.page) || 1;
      var limit = Number(state.pagination.limit) || products.length;
      var from = (page - 1) * limit + 1;
      var to = Math.min(from + products.length - 1, total);
      info.textContent = 'Hiển thị ' + from + '–' + to + ' / ' + total + ' sản phẩm';
    }
    attachImageFallbacks();
  }

  function attachImageFallbacks() {
    var images = el('invBody').querySelectorAll('img[data-inv-thumb]');
    Array.prototype.forEach.call(images, function (img) {
      img.addEventListener('error', function () {
        var fallback = img.getAttribute('data-fallback') || PLACEHOLDER;
        if (img.getAttribute('src') === fallback) return;
        img.setAttribute('src', fallback);
      });
    });
  }

  function renderPagination(pagination) {
    var box = el('invPagination');
    var totalPages = Number(pagination.totalPages) || 1;
    var page = Number(pagination.page) || 1;
    if (totalPages <= 1) { box.innerHTML = ''; return; }
    box.innerHTML =
      '<button type="button" class="adm-btn adm-btn--ghost adm-btn--sm" id="invPrev"' + (page <= 1 ? ' disabled' : '') + '>Trước</button>' +
      '<span class="adm-page-info">Trang ' + page + '/' + totalPages + '</span>' +
      '<button type="button" class="adm-btn adm-btn--ghost adm-btn--sm" id="invNext"' + (page >= totalPages ? ' disabled' : '') + '>Sau</button>';
    var prev = el('invPrev');
    var next = el('invNext');
    if (prev) prev.addEventListener('click', function () { if (state.page > 1) { state.page -= 1; loadData(); } });
    if (next) next.addEventListener('click', function () { if (state.page < totalPages) { state.page += 1; loadData(); } });
  }

  function updateToggleAllLabel() {
    var button = el('invToggleAll');
    if (!button) return;
    var allExpanded = state.products.length > 0 && state.products.every(function (product) {
      return !!state.expanded[product.productId];
    });
    button.textContent = allExpanded ? 'Thu gọn tất cả' : 'Mở rộng tất cả';
    button.setAttribute('aria-expanded', allExpanded ? 'true' : 'false');
  }

  function setExpanded(productId, expanded) {
    if (expanded) state.expanded[productId] = true;
    else delete state.expanded[productId];
    var detail = document.getElementById('inv-variants-' + productId);
    var toggle = document.querySelector('[data-inv-toggle="' + productId + '"]');
    if (detail) detail.hidden = !expanded;
    if (toggle) {
      toggle.setAttribute('aria-expanded', expanded ? 'true' : 'false');
      var label = (expanded ? 'Thu gọn ' : 'Mở rộng ') + toggle.closest('tr').querySelector('.adm-inv-name').textContent;
      toggle.setAttribute('aria-label', label);
      toggle.setAttribute('title', label);
    }
  }

  function toggleAll() {
    var allExpanded = state.products.length > 0 && state.products.every(function (product) {
      return !!state.expanded[product.productId];
    });
    state.products.forEach(function (product) {
      setExpanded(product.productId, !allExpanded);
    });
    updateToggleAllLabel();
  }

  function applyFilters() {
    state.page = 1;
    loadData();
  }

  function resetFilters() {
    el('invQ').value = '';
    el('invCategory').value = '';
    el('invStatus').value = 'all';
    state.page = 1;
    loadData();
  }

  /* ------------------------------ Điều chỉnh kho ------------------------------ */

  function openAdjustDialog(mode, dataset) {
    var stock = Number(dataset.stock) || 0;
    pendingAdjust = {
      mode: mode === 'subtract' ? 'subtract' : 'add',
      productId: dataset.pid,
      sku: dataset.sku,
      stock: stock,
      name: dataset.name || '',
      color: dataset.color || '',
      size: dataset.size || '',
    };
    var isAdd = pendingAdjust.mode === 'add';
    el('inv-dialog-title').textContent = isAdd ? 'Nhập kho' : 'Xuất kho';
    el('inv-dialog-product').textContent = pendingAdjust.name;
    el('inv-dialog-info').textContent = 'SKU: ' + pendingAdjust.sku +
      (pendingAdjust.color ? ' · Màu: ' + pendingAdjust.color : '') +
      (pendingAdjust.size ? ' · Size: ' + pendingAdjust.size : '');
    el('inv-dialog-before').textContent = num(stock);
    el('inv-dialog-after-label').textContent = isAdd ? 'Tồn sau khi nhập' : 'Tồn sau khi xuất';
    el('inv-dialog-qty-label').textContent = isAdd ? 'Số lượng nhập thêm *' : 'Số lượng xuất bớt *';
    el('inv-dialog-qty').value = '1';
    el('inv-dialog-note').value = '';
    el('inv-dialog-reason').value = isAdd ? 'Nhập hàng mới' : 'Bán hàng';
    el('inv-dialog-error').hidden = true;
    el('inv-dialog-error').textContent = '';
    updatePreview();
    var dialog = el('inv-dialog');
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
    el('inv-dialog-qty').focus();
    el('inv-dialog-qty').select();
  }

  function readQuantity() {
    var value = Number(el('inv-dialog-qty').value);
    return Number.isInteger(value) ? value : NaN;
  }

  function updatePreview() {
    if (!pendingAdjust) return;
    var qty = readQuantity();
    var afterBox = el('inv-dialog-after');
    var stat = afterBox.closest('.adm-inv-dialog-stat');
    if (!Number.isInteger(qty) || qty < 1) {
      afterBox.textContent = '—';
      stat.classList.remove('is-out');
      return;
    }
    var after = pendingAdjust.mode === 'add' ? pendingAdjust.stock + qty : pendingAdjust.stock - qty;
    afterBox.textContent = num(after);
    stat.classList.toggle('is-out', after <= 0);
  }

  function closeAdjustDialog() {
    var dialog = el('inv-dialog');
    if (dialog.open) dialog.close();
    else dialog.removeAttribute('open');
    pendingAdjust = null;
  }

  async function submitAdjust() {
    if (!pendingAdjust) return;
    var qty = readQuantity();
    var error = el('inv-dialog-error');
    function fail(message) {
      error.textContent = message;
      error.hidden = false;
    }
    if (!Number.isInteger(qty) || qty < 1) { fail('Số lượng phải là số nguyên lớn hơn 0.'); return; }
    if (qty > 100000) { fail('Số lượng tối đa là 100.000.'); return; }
    if (pendingAdjust.mode === 'subtract' && qty > pendingAdjust.stock) {
      fail('Số lượng xuất vượt quá tồn hiện tại (' + num(pendingAdjust.stock) + ').');
      return;
    }
    var reason = el('inv-dialog-reason').value;
    if (!reason) { fail('Vui lòng chọn lý do.'); return; }
    var note = el('inv-dialog-note').value.trim();
    error.hidden = true;

    var confirmBtn = el('inv-dialog-confirm');
    confirmBtn.disabled = true;
    try {
      await window.ABMT.api.patch(
        '/api/admin/inventory/' + encodeURIComponent(pendingAdjust.productId) + '/' + encodeURIComponent(pendingAdjust.sku),
        { mode: pendingAdjust.mode, quantity: qty, reason: reason, note: note }
      );
      var isAdd = pendingAdjust.mode === 'add';
      var sku = pendingAdjust.sku;
      closeAdjustDialog();
      var t = toast();
      if (t) t.success((isAdd ? 'Đã nhập ' : 'Đã xuất ') + num(qty) + ' cho SKU ' + sku);
      await loadData();
    } catch (err) {
      fail((err && err.message) || 'Không cập nhật được tồn kho.');
    } finally {
      confirmBtn.disabled = false;
    }
  }

  /* -------------------------------- Lịch sử -------------------------------- */

  function openHistoryDialog(dataset) {
    pendingHistory = {
      productId: dataset.pid,
      sku: dataset.sku,
      name: dataset.name || '',
    };
    el('inv-history-sub').textContent = pendingHistory.name + ' · SKU: ' + pendingHistory.sku;
    el('inv-history-list').innerHTML = '<li class="adm-inv-history-empty">Đang tải…</li>';
    el('inv-history-error').hidden = true;
    var dialog = el('inv-history-dialog');
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
    loadHistory();
  }

  async function loadHistory() {
    if (!pendingHistory) return;
    try {
      var res = await window.ABMT.api.get(
        '/api/admin/inventory/' + encodeURIComponent(pendingHistory.productId) + '/' + encodeURIComponent(pendingHistory.sku) + '/history'
      );
      var items = res && res.data && Array.isArray(res.data.items) ? res.data.items : [];
      renderHistory(items);
    } catch (error) {
      el('inv-history-list').innerHTML = '<li class="adm-inv-history-empty">Không tải được lịch sử.</li>';
      var box = el('inv-history-error');
      box.textContent = (error && error.message) || 'Lỗi tải lịch sử.';
      box.hidden = false;
    }
  }

  function renderHistory(items) {
    var list = el('inv-history-list');
    if (!items.length) {
      list.innerHTML = '<li class="adm-inv-history-empty">Chưa có lịch sử điều chỉnh cho SKU này.</li>';
      return;
    }
    list.innerHTML = items.map(function (item) {
      var before = item.before || {};
      var after = item.after || {};
      var delta = Number(after.delta);
      if (!isFinite(delta)) delta = (Number(after.stock) || 0) - (Number(before.stock) || 0);
      var deltaText = (delta > 0 ? '+' : '') + num(delta);
      var tone = delta >= 0 ? 'is-plus' : 'is-minus';
      return '<li>' +
        '<div class="adm-inv-history-head">' +
          '<span class="adm-inv-history-delta ' + tone + '">' + esc(deltaText) + '</span>' +
          '<span>' + num(before.stock) + ' → ' + num(after.stock) + '</span>' +
          '<span class="adm-inv-history-meta">' + esc(formatDate(item.timestamp)) + '</span>' +
        '</div>' +
        (after.reason ? '<span class="adm-inv-history-meta">Lý do: ' + esc(after.reason) + '</span>' : '') +
        (after.note ? '<span class="adm-inv-history-note">Ghi chú: ' + esc(after.note) + '</span>' : '') +
      '</li>';
    }).join('');
  }

  function closeHistoryDialog() {
    var dialog = el('inv-history-dialog');
    if (dialog.open) dialog.close();
    else dialog.removeAttribute('open');
    pendingHistory = null;
  }

  /* --------------------------------- Events --------------------------------- */

  var filterForm = el('invFilterForm');
  if (filterForm) {
    filterForm.addEventListener('submit', function (event) {
      event.preventDefault();
      applyFilters();
    });
  }

  el('invResetBtn').addEventListener('click', resetFilters);
  el('invToggleAll').addEventListener('click', toggleAll);

  document.querySelectorAll('[data-inv-status]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var status = btn.getAttribute('data-inv-status');
      if (STATUS_VALUES.indexOf(status) === -1) status = 'all';
      el('invStatus').value = status;
      state.status = status;
      state.page = 1;
      // Phản hồi ngay khi bấm, không chờ dữ liệu trả về.
      document.querySelectorAll('[data-inv-status]').forEach(function (item) {
        var isActive = item === btn;
        item.classList.toggle('is-active', isActive);
        item.setAttribute('aria-pressed', isActive ? 'true' : 'false');
      });
      loadData();
    });
  });

  document.addEventListener('click', function (event) {
    var toggle = event.target.closest('[data-inv-toggle]');
    if (toggle) {
      var productId = toggle.getAttribute('data-inv-toggle');
      setExpanded(productId, !state.expanded[productId]);
      updateToggleAllLabel();
      return;
    }

    var adjust = event.target.closest('[data-inv-adj]');
    if (adjust) {
      openAdjustDialog(adjust.getAttribute('data-inv-adj'), adjust.dataset);
      return;
    }

    var history = event.target.closest('[data-inv-history]');
    if (history) {
      openHistoryDialog(history.dataset);
    }
  });

  el('inv-dialog-qty').addEventListener('input', updatePreview);
  el('inv-dialog-cancel').addEventListener('click', closeAdjustDialog);
  el('inv-dialog-confirm').addEventListener('click', submitAdjust);
  el('inv-dialog-form').addEventListener('submit', function (event) {
    event.preventDefault();
    submitAdjust();
  });
  el('inv-dialog').addEventListener('click', function (event) {
    if (event.target === el('inv-dialog')) closeAdjustDialog();
  });

  el('inv-history-close').addEventListener('click', closeHistoryDialog);
  el('inv-history-dialog').addEventListener('click', function (event) {
    if (event.target === el('inv-history-dialog')) closeHistoryDialog();
  });

  /* ---------------------------------- Init ---------------------------------- */

  (function init() {
    var filters = readFilters();
    el('invQ').value = filters.q;
    var category = el('invCategory');
    category.value = filters.category;
    if (category.value !== filters.category) category.value = '';
    el('invStatus').value = filters.status;
    state.status = filters.status;
    state.page = filters.page;
    var exportLink = el('invExportBtn');
    if (exportLink) exportLink.setAttribute('href', exportUrl(filters));
    loadData();
  })();
})();
