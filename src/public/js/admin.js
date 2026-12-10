(function () {
  'use strict';

  function cssVar(name) {
    var value = window.getComputedStyle(document.documentElement).getPropertyValue(name);
    return value ? value.trim() : '';
  }

  /* === Sidebar === */
  function initSidebar() {
    var sidebar = document.getElementById('sb');
    var toggle = document.getElementById('tg'); // nút hamburger mobile (header)
    var scrim = document.getElementById('scrim');
    var sbToggle = document.getElementById('admSbToggle'); // nút thu gọn/mở rộng trong sidebar
    var resizeHandle = document.getElementById('admSbResize');
    if (!sidebar) return;

    function openSidebarMobile() {
      sidebar.classList.add('is-open');
      if (scrim) scrim.classList.add('is-open');
      document.body.classList.add('no-scroll');
      if (toggle) toggle.setAttribute('aria-expanded', 'true');
    }
    function closeSidebarMobile() {
      sidebar.classList.remove('is-open');
      if (scrim) scrim.classList.remove('is-open');
      document.body.classList.remove('no-scroll');
      if (toggle) toggle.setAttribute('aria-expanded', 'false');
    }
    function isDesktop() { return window.innerWidth >= 901; }
    function setCollapsed(mode) {
      try { localStorage.setItem('admSbCollapsed', mode); } catch(e) {}
      document.documentElement.setAttribute('data-adm-collapsed', mode);
      if (sbToggle) {
        sbToggle.setAttribute('aria-label', mode === 'icon' ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên');
        sbToggle.setAttribute('aria-expanded', mode === 'icon' ? 'false' : 'true');
      }
    }
    function setWidth(px) {
      var w = Math.max(64, Math.min(360, px));
      if (w < 120) { setCollapsed('icon'); return; }
      document.documentElement.style.setProperty('--adm-sbw', w + 'px');
      try { localStorage.setItem('admSbWidth', String(Math.round(w))); } catch(e) {}
      setCollapsed('open');
    }

    // Nút hamburger (mobile) - có thể vắng trên một số trang; không được chặn các bind bên dưới.
    if (toggle) {
      toggle.addEventListener('click', function () {
        if (isDesktop()) {
          var cur = document.documentElement.getAttribute('data-adm-collapsed') || 'open';
          setCollapsed(cur === 'icon' ? 'open' : 'icon');
        } else {
          if (sidebar.classList.contains('is-open')) closeSidebarMobile(); else openSidebarMobile();
        }
      });
    }

    // Nút thu gọn/mở rộng trong sidebar - bind độc lập, không phụ thuộc #tg.
    if (sbToggle) {
      sbToggle.addEventListener('click', function () {
        var cur = document.documentElement.getAttribute('data-adm-collapsed') || 'open';
        setCollapsed(cur === 'icon' ? 'open' : 'icon');
      });
    }

    document.addEventListener('keydown', function (event) {
      if ((event.ctrlKey || event.metaKey) && (event.key === 'b' || event.key === 'B')) {
        event.preventDefault();
        var cur = document.documentElement.getAttribute('data-adm-collapsed') || 'open';
        setCollapsed(cur === 'icon' ? 'open' : 'icon');
      }
      if (event.key === 'Escape') closeSidebarMobile();
    });

    if (scrim) scrim.addEventListener('click', closeSidebarMobile);
    var closeBtn = sidebar.querySelector('[data-adm-close]') || sidebar.querySelector('.admin-side-close');
    if (closeBtn) closeBtn.addEventListener('click', closeSidebarMobile);
    sidebar.addEventListener('click', function (event) {
      if (event.target.closest('a')) closeSidebarMobile();
    });

    // Kéo thay đổi độ rộng sidebar - bind độc lập.
    if (resizeHandle) {
      var dragging = false;
      resizeHandle.addEventListener('mousedown', function (e) {
        if (!isDesktop()) return;
        dragging = true;
        resizeHandle.classList.add('is-dragging');
        document.body.style.userSelect = 'none';
        e.preventDefault();
      });
      document.addEventListener('mousemove', function (e) {
        if (!dragging) return;
        setWidth(e.clientX);
      });
      document.addEventListener('mouseup', function () {
        if (!dragging) return;
        dragging = false;
        resizeHandle.classList.remove('is-dragging');
        document.body.style.userSelect = '';
      });
      resizeHandle.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowLeft') { e.preventDefault(); var cur = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--adm-sbw')) || 260; setWidth(cur - 10); }
        if (e.key === 'ArrowRight') { e.preventDefault(); var cur = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--adm-sbw')) || 260; setWidth(cur + 10); }
      });
    }

    if (window.matchMedia) {
      var mq = window.matchMedia('(min-width: 901px)');
      var onChange = function (event) { if (event.matches) closeSidebarMobile(); };
      if (mq.addEventListener) mq.addEventListener('change', onChange);
      else if (mq.addListener) mq.addListener(onChange);
    }
  }

  /* === Logout === */
  function initLogout() {
    var button = document.querySelector('[data-adm-logout]');
    if (!button || !window.ABMT || !window.ABMT.api) return;

    var inProgress = false;

    button.addEventListener('click', function () {
      if (inProgress) return;
      inProgress = true;
      button.disabled = true;

      window.ABMT.api.post('/api/auth/logout')
        .then(function () {
          if (window.FormDraft) window.FormDraft.clearAll();
          window.location.replace('/login');
        })
        .catch(function (error) {
          if (error && (error.status === 401 || error.code === 401)) {
            if (window.FormDraft) window.FormDraft.clearAll();
            var next = encodeURIComponent(window.location.pathname + window.location.search);
            window.location.replace('/login?next=' + next);
            return;
          }
          if (window.ABMT.toast) window.ABMT.toast.fromError(error);
          inProgress = false;
          button.disabled = false;
        });
    });
  }

  /* === Charts === */
  var charts = Object.create(null);

  function readChartData() {
    var el = document.getElementById('admin-chart-data');
    if (!el) return null;
    try {
      return JSON.parse(el.textContent || '{}');
    } catch (error) {
      return null;
    }
  }

  function seriesOf(source) {
    if (!source || typeof source !== 'object') return null;
    var labels = Array.isArray(source.labels) ? source.labels : [];
    var values = Array.isArray(source.data)
      ? source.data
      : Array.isArray(source.values)
        ? source.values
        : [];
    if (labels.length === 0 || values.length === 0) return null;
    return { labels: labels, values: values.map(function (v) { return Number(v) || 0; }) };
  }

  function showChartFallback(canvas, message) {
    if (!canvas) return;
    var box = canvas.parentNode;
    canvas.hidden = true;
    if (!box) return;
    var fallback = box.querySelector('[data-chart-fallback]');
    if (!fallback) {
      fallback = document.createElement('p');
      fallback.className = 'chart-fallback';
      fallback.setAttribute('data-chart-fallback', '');
      box.appendChild(fallback);
    }
    fallback.textContent = message;
    fallback.hidden = false;
  }

  function showChartCanvas(canvas) {
    if (!canvas) return;
    canvas.hidden = false;
    var box = canvas.parentNode;
    if (!box) return;
    var fallback = box.querySelector('[data-chart-fallback]');
    if (fallback) fallback.hidden = true;
  }

  function formatCompact(value) {
    var number = Number(value) || 0;
    if (number >= 1000000000) return (number / 1000000000).toFixed(1) + ' tỷ';
    if (number >= 1000000) return (number / 1000000).toFixed(0) + ' tr';
    if (number >= 1000) return (number / 1000).toFixed(0) + ' k';
    return String(number);
  }

  function initCharts() {
    var revenueCanvas = document.getElementById('chart');
    var donutCanvas = document.getElementById('donut');
    if (!revenueCanvas && !donutCanvas) return;

    var data = readChartData();
    if (!window.Chart) {
      showChartFallback(revenueCanvas, 'Không tải được thư viện biểu đồ.');
      showChartFallback(donutCanvas, 'Không tải được thư viện biểu đồ.');
      return;
    }

    var colors = {
      ink: cssVar('--ink-soft') || '#5f6773',
      inkStrong: cssVar('--ink-strong') || '#2a2f36',
      line: cssVar('--line') || '#e3e6ea',
      surface: cssVar('--surface') || '#f7f4ee',
      accent: cssVar('--accent') || '#e8c987',
      accentDeep: cssVar('--accent-deep') || '#a97a24',
      danger: cssVar('--danger') || '#b3261e',
      sky: cssVar('--sky') || '#cfe3f3',
      lilac: cssVar('--lilac') || '#e2d7f2',
      sand: cssVar('--sand') || '#efe3cf',
    };

    window.Chart.defaults.color = colors.ink;
    window.Chart.defaults.borderColor = colors.line;

    if (revenueCanvas) {
      var revenue = data ? seriesOf(data.revenue) || seriesOf(data.chart) || seriesOf(data.orders) : null;
      if (!revenue) {
        showChartFallback(revenueCanvas, 'Chưa có dữ liệu để vẽ biểu đồ.');
      } else {
        showChartCanvas(revenueCanvas);
        if (charts.revenue) charts.revenue.destroy();
        charts.revenue = new window.Chart(revenueCanvas, {
          type: 'bar',
          data: {
            labels: revenue.labels,
            datasets: [
              {
                label: 'Doanh thu',
                data: revenue.values,
                backgroundColor: colors.accentDeep,
                borderRadius: 6,
                maxBarThickness: 42,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              legend: { display: false },
              tooltip: {
                callbacks: {
                  label: function (context) {
                    return formatCompact(context.parsed.y) + ' ₫';
                  },
                },
              },
            },
            scales: {
              x: {
                grid: { display: false },
                ticks: { color: colors.ink },
              },
              y: {
                beginAtZero: true,
                grid: { color: colors.line },
                ticks: {
                  color: colors.ink,
                  callback: function (value) { return formatCompact(value); },
                },
              },
            },
          },
        });
      }
    }

    if (donutCanvas) {
      var donut = data ? seriesOf(data.donut) : null;
      var total = donut ? donut.values.reduce(function (sum, v) { return sum + v; }, 0) : 0;
      if (!donut || total <= 0) {
        showChartFallback(donutCanvas, 'Chưa có dữ liệu để vẽ biểu đồ.');
      } else {
        showChartCanvas(donutCanvas);
        if (charts.donut) charts.donut.destroy();
        var donutColors = Array.isArray(data.donut && data.donut.backgroundColor) && data.donut.backgroundColor.length > 0
          ? data.donut.backgroundColor
          : [
              colors.danger,
              colors.accentDeep,
              colors.ink,
              colors.sky,
              colors.lilac,
              colors.sand,
            ];
        charts.donut = new window.Chart(donutCanvas, {
          type: 'doughnut',
          data: {
            labels: donut.labels,
            datasets: [
              {
                data: donut.values,
                backgroundColor: donutColors,
                borderColor: colors.surface,
                borderWidth: 2,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '62%',
            plugins: {
              legend: {
                position: 'bottom',
                labels: { color: colors.inkStrong, boxWidth: 12, padding: 12 },
              },
            },
          },
        });
      }
    }
  }

  /* === Variants === */
  function initVariants() {
    var form = document.getElementById('pForm');
    var rowsEl = document.getElementById('variant-rows');
    var tpl = document.getElementById('variant-row-tpl');
    var addBtn = document.getElementById('addVariant');
    if (!form || !rowsEl) return;
        // Auto-attached by form-draft.js via data-draft-key

    function getRows() {
      return Array.prototype.slice.call(rowsEl.querySelectorAll('.variant-row'));
    }

    function fieldOf(row, name) {
      return row.querySelector('[data-field="' + name + '"]');
    }

    function getErrorEl(row) {
      var el = row.querySelector('.variant-error');
      if (!el) {
        el = document.createElement('p');
        el.className = 'variant-error';
        row.appendChild(el);
      }
      return el;
    }

    function reindex() {
      getRows().forEach(function (row, index) {
        row.dataset.index = String(index);
        Array.prototype.forEach.call(row.querySelectorAll('[data-field]'), function (input) {
          input.name = 'variants[' + index + '][' + input.dataset.field + ']';
        });
      });
    }

    function syncRemoveButtons() {
      var rows = getRows();
      rows.forEach(function (row) {
        var btn = row.querySelector('[data-remove-variant]');
        if (btn) btn.disabled = rows.length <= 1;
      });
    }

    function clearRowError(row) {
      row.classList.remove('has-error');
      var errorEl = row.querySelector('.variant-error');
      if (errorEl) errorEl.textContent = '';
      Array.prototype.forEach.call(row.querySelectorAll('[aria-invalid="true"]'), function (input) {
        input.removeAttribute('aria-invalid');
      });
    }

    function isNonNegativeInteger(value) {
      return /^\d+$/.test(String(value));
    }

    var SKU_PATTERN = /^SP-(AO|QU|VY|DM|PK|GD|TN)-\d{3}-[A-Z0-9]{1,5}-[A-Z0-9]{1,10}$/;

    function validateRow(row) {
      var messages = [];
      var color = fieldOf(row, 'color');
      var size = fieldOf(row, 'size');
      var sku = fieldOf(row, 'sku');
      var price = fieldOf(row, 'price');
      var stock = fieldOf(row, 'stock');

      if (!color || color.value.trim() === '') messages.push('Nhập màu sắc.');
      if (!size || size.value.trim() === '') messages.push('Nhập kích cỡ.');
      if (!sku || !SKU_PATTERN.test(sku.value.trim().toUpperCase())) {
        messages.push('SKU không đúng định dạng SP-{CAT}-{NNN}-{SIZE}-{COLOR}.');
      }
      if (stock && stock.value !== '' && !isNonNegativeInteger(stock.value)) {
        messages.push('Tồn kho phải là số nguyên không âm.');
      }
      if (price && price.value !== '' && !isNonNegativeInteger(price.value)) {
        messages.push('Giá phải là số nguyên không âm.');
      }

      return {
        row: row,
        messages: messages,
        color: color ? color.value.trim() : '',
        size: size ? size.value.trim() : '',
        stock: stock,
      };
    }

    function validateVariants() {
      var rows = getRows();
      if (rows.length === 0) {
        if (window.ABMT && window.ABMT.toast) {
          window.ABMT.toast.error('Sản phẩm phải có ít nhất một biến thể.');
        }
        return false;
      }

      var entries = rows.map(validateRow);
      var keyMap = Object.create(null);

      entries.forEach(function (entry) {
        if (entry.color && entry.size) {
          var key = entry.size.toUpperCase() + '__' + entry.color.toLowerCase();
          if (!keyMap[key]) keyMap[key] = [];
          keyMap[key].push(entry);
        }
      });

      Object.keys(keyMap).forEach(function (key) {
        if (keyMap[key].length > 1) {
          keyMap[key].forEach(function (entry) {
            entry.messages.push('Biến thể trùng Size/Màu.');
          });
        }
      });

      var firstInvalid = null;
      entries.forEach(function (entry) {
        var errorEl = getErrorEl(entry.row);
        clearRowError(entry.row);

        if (entry.messages.length > 0) {
          entry.row.classList.add('has-error');
          errorEl.textContent = entry.messages.join(' ');
          Array.prototype.forEach.call(entry.row.querySelectorAll('[data-field]'), function (input) {
            input.setAttribute('aria-invalid', 'true');
          });
          if (!firstInvalid) firstInvalid = entry.row;
        }

        if (entry.stock && entry.stock.value === '') entry.stock.value = '0';
      });

      if (firstInvalid) {
        var focusable = firstInvalid.querySelector('[data-field][aria-invalid="true"]') || firstInvalid;
        focusable.focus();
        return false;
      }
      return true;
    }

    reindex();
    syncRemoveButtons();

    if (addBtn && tpl) {
      addBtn.addEventListener('click', function () {
        var node = tpl.content && tpl.content.firstElementChild
          ? tpl.content.firstElementChild.cloneNode(true)
          : null;
        if (!node) return;
        rowsEl.appendChild(node);
        reindex();
        syncRemoveButtons();
        var firstInput = node.querySelector('[data-field]');
        if (firstInput) firstInput.focus();
      });
    }

    rowsEl.addEventListener('click', function (event) {
      var btn = event.target.closest('[data-remove-variant]');
      if (!btn) return;
      var row = btn.closest('.variant-row');
      if (!row) return;
      if (getRows().length <= 1) {
        if (window.ABMT && window.ABMT.toast) {
          window.ABMT.toast.error('Sản phẩm phải có ít nhất một biến thể.');
        }
        return;
      }
      row.parentNode.removeChild(row);
      reindex();
      syncRemoveButtons();
    });

    form.addEventListener('input', function (event) {
      var input = event.target.closest('[data-integer]');
      if (!input) return;
      var cleaned = input.value.replace(/[^\d]/g, '');
      if (cleaned !== input.value) input.value = cleaned;
      var row = input.closest('.variant-row');
      if (row) clearRowError(row);
    });

    form.addEventListener('keydown', function (event) {
      var input = event.target.closest('[data-integer]');
      if (!input) return;
      if (['-', '+', '.', ',', 'e', 'E'].indexOf(event.key) !== -1) {
        event.preventDefault();
      }
    });

    function collectProductPayload() {
      var nameEl = form.querySelector('[name="name"]');
      var categoryEl = form.querySelector('[name="category"]');
      var priceEl = form.querySelector('[name="basePrice"]');
      var descEl = form.querySelector('[name="description"]');
      var slugEl = form.querySelector('[name="slug"]');
      var imagesEl = form.querySelector('[name="images"]');
      var isActiveEl = form.querySelector('[name="isActive"]');

      var variants = getRows().map(function (row) {
        function read(field) {
          var el = fieldOf(row, field);
          return el ? String(el.value).trim() : '';
        }
        var priceRaw = read('price');
        var stockRaw = read('stock');
        return {
          color: read('color'),
          size: read('size').toUpperCase(),
          sku: read('sku').toUpperCase(),
          price: priceRaw === '' ? null : Number(priceRaw),
          stock: stockRaw === '' ? 0 : Number(stockRaw),
        };
      });

      var onSaleEl = form.querySelector('[name="isOnSale"]');
      var salePriceEl = form.querySelector('[name="salePrice"]');
      var isOnSale = !!(onSaleEl && onSaleEl.checked);
      var payload = {
        name: nameEl ? nameEl.value.trim() : '',
        category: categoryEl ? categoryEl.value : '',
        basePrice: priceEl ? Number(String(priceEl.value).trim()) : 0,
        description: descEl ? descEl.value.trim() : '',
        images: imagesEl ? imagesEl.value.split('\n').map(function(s){return s.trim();}).filter(Boolean) : [],
        variants: variants,
        isOnSale: isOnSale,
      };
      if (isOnSale && salePriceEl) payload.salePrice = Number(String(salePriceEl.value).trim());
      if (slugEl) payload.slug = slugEl.value.trim();
      if (isActiveEl) payload.isActive = isActiveEl.value === 'true';
      else if (!form.getAttribute('data-edit-id')) payload.isActive = true;
      return payload;
    }

    function submitProduct(button) {
      var payload = collectProductPayload();
      var editId = form.getAttribute('data-edit-id') || (document.getElementById('edit-product-id') && document.getElementById('edit-product-id').value) || '';
      var request = function () {
        if (editId) return window.ABMT.api.put('/api/products/' + editId, payload);
        return window.ABMT.api.post('/api/products', payload);
      };
      var action = button && window.ABMT.loading
        ? window.ABMT.loading.wrap(button, request)
        : request();

      Promise.resolve(action)
        .then(function () {
          if (window.FormDraft) window.FormDraft.clearForm(form);
          if (window.ABMT && window.ABMT.toast) {
            window.ABMT.toast.success(editId ? 'Đã cập nhật sản phẩm.' : 'Đã tạo sản phẩm.');
          }
          window.setTimeout(function () {
            window.location.href = '/admin/products';
          }, 450);
        })
        .catch(function (error) {
          if (window.ABMT && window.ABMT.toast) {
            window.ABMT.toast.fromError(error);
          }
        });
    }

    form.addEventListener('submit', function (event) {
      reindex();
      if (!validateVariants()) {
        event.preventDefault();
        return;
      }
      if (form.dataset.api !== 'json') return;
      event.preventDefault();
      submitProduct(event.submitter || form.querySelector('button[type="submit"]'));
    });
  }

  function reloadWithToast(message, type) {
    if (window.ABMT && window.ABMT.toast && window.ABMT.toast[type]) {
      window.ABMT.toast[type](message);
    }
    window.setTimeout(function () {
      window.location.reload();
    }, 350);
  }

  function initCategories() {
    var form = document.getElementById('categoryForm');
    var list = document.getElementById('categoryList');
    if (!form || !list) return;
    // Auto-attached by form-draft.js via data-draft-key

    var nameEl = document.getElementById('categoryName');
    var parentEl = document.getElementById('categoryParent');
    var orderEl = document.getElementById('categoryOrder');
    var submitEl = document.getElementById('categorySubmit');
    var cancelEl = document.getElementById('categoryCancel');
    var editingId = '';

    function resetForm() {
      editingId = '';
      form.reset();
      if (orderEl) orderEl.value = '0';
      if (submitEl) submitEl.textContent = 'Thêm mới';
      if (cancelEl) cancelEl.hidden = true;
      Array.prototype.forEach.call(parentEl.options, function (option) {
        option.disabled = false;
      });
    }

    if (cancelEl) {
      cancelEl.addEventListener('click', resetForm);
    }

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      if (!nameEl || !nameEl.value.trim()) {
        if (window.ABMT && window.ABMT.toast) {
          window.ABMT.toast.error('Vui lòng nhập tên danh mục.');
        }
        return;
      }

      var payload = {
        name: nameEl.value.trim(),
        parentId: parentEl && parentEl.value ? parentEl.value : null,
        order: orderEl ? Number(orderEl.value) || 0 : 0,
      };
      var request = editingId
        ? window.ABMT.api.put('/api/categories/' + encodeURIComponent(editingId), payload)
        : window.ABMT.api.post('/api/categories', payload);

      Promise.resolve(request)
        .then(function () {
          if (window.FormDraft) window.FormDraft.clearForm(form);
          reloadWithToast(editingId ? 'Đã cập nhật danh mục.' : 'Đã thêm danh mục.', 'success');
        })
        .catch(function (error) {
          if (window.ABMT && window.ABMT.toast) {
            window.ABMT.toast.fromError(error);
          }
        });
    });

    list.addEventListener('click', function (event) {
      var editButton = event.target.closest('[data-action="edit-category"]');
      if (editButton) {
        var row = editButton.closest('tr');
        if (!row) return;
        editingId = row.getAttribute('data-id') || '';
        if (nameEl) nameEl.value = row.getAttribute('data-name') || '';
        if (orderEl) orderEl.value = row.getAttribute('data-order') || '0';
        if (parentEl) {
          var parentId = row.getAttribute('data-parent-id') || '';
          parentEl.value = parentId;
          Array.prototype.forEach.call(parentEl.options, function (option) {
            option.disabled = option.value === editingId;
          });
        }
        if (submitEl) submitEl.textContent = 'Cập nhật';
        if (cancelEl) cancelEl.hidden = false;
        if (nameEl) nameEl.focus();
        return;
      }

      var deleteButton = event.target.closest('[data-action="delete-category"]');
      if (!deleteButton) return;
      if (!window.confirm('Xóa danh mục này?')) return;
      var id = deleteButton.getAttribute('data-id') || '';
      Promise.resolve(window.ABMT.api.delete('/api/categories/' + encodeURIComponent(id)))
        .then(function () {
          reloadWithToast('Đã xóa danh mục.', 'success');
        })
        .catch(function (error) {
          if (window.ABMT && window.ABMT.toast) {
            window.ABMT.toast.fromError(error);
          }
        });
    });
  }

  function initUsers() {
    var list = document.getElementById('userList');
    var searchForm = document.getElementById('userSearchForm');
    if (searchForm) {
      var roleFilter = document.getElementById('roleFilter');
      if (roleFilter) {
        roleFilter.addEventListener('change', function () {
          if (typeof searchForm.requestSubmit === 'function') searchForm.requestSubmit();
          else searchForm.submit();
        });
      }

      searchForm.addEventListener('submit', function (event) {
        event.preventDefault();
        var input = document.getElementById('userSearch');
        var tabInput = searchForm.querySelector('input[name="tab"]');
        var tab = tabInput && tabInput.value === 'staff' ? 'staff' : 'customers';
        var keyword = input ? input.value.trim() : '';
        var params = new URLSearchParams();
        params.set('tab', tab);
        if (keyword) params.set('q', keyword);
        if (tab === 'staff' && roleFilter && roleFilter.value) {
          params.set('role', roleFilter.value);
        }
        window.location.href = '/admin/accounts?' + params.toString();
      });
    }

    if (list && window.ABMT && window.ABMT.api) {
      Array.prototype.forEach.call(list.querySelectorAll('.user-role'), function (select) {
        select.classList.add('adm-select');
        select.setAttribute('data-previous-role', select.value);
      });

      list.addEventListener('change', function (event) {
        var select = event.target.closest('.user-role');
        if (!select || select.disabled) return;
        var id = select.getAttribute('data-user-id') || '';
        var role = select.value;
        var previousRole = select.getAttribute('data-previous-role') || 'customer';
        if (previousRole === role) return;
        select.disabled = true;

        Promise.resolve(
          window.ABMT.api.patch('/api/admin/users/' + encodeURIComponent(id) + '/role', { role: role })
        )
          .then(function () {
            select.setAttribute('data-previous-role', role);
            var row = select.closest('tr');
            var toggleBtn = row ? row.querySelector('[data-action="toggle-status"]') : null;
            if (toggleBtn) {
              toggleBtn.hidden = role === 'admin';
            }
            if (window.ABMT && window.ABMT.toast) {
              window.ABMT.toast.success('Đã cập nhật quyền người dùng.');
            }
          })
          .catch(function (error) {
            select.value = previousRole;
            if (window.ABMT && window.ABMT.toast) {
              window.ABMT.toast.fromError(error);
            }
          })
          .then(function () {
            select.disabled = false;
          });
      });

      list.addEventListener('click', function (event) {
        var button = event.target.closest('[data-action="toggle-status"]');
        if (!button || button.disabled) return;

        var currentStatus = button.getAttribute('data-status') === 'active' ? 'active' : 'blocked';
        var nextStatus = currentStatus === 'active' ? 'blocked' : 'active';
        var name = button.getAttribute('data-user-name') || 'người dùng';
        var confirmMessage = nextStatus === 'blocked'
          ? 'Khóa tài khoản ' + name + '?'
          : 'Mở khóa tài khoản ' + name + '?';
        if (!window.confirm(confirmMessage)) return;

        var userId = button.getAttribute('data-user-id') || '';
        button.disabled = true;

        Promise.resolve(
          window.ABMT.api.patch('/api/admin/users/' + encodeURIComponent(userId) + '/status', { status: nextStatus })
        )
          .then(function () {
            var row = button.closest('tr');
            var badge = row ? row.querySelector('[data-status-label]') : null;
            if (badge) {
              badge.setAttribute('data-status-label', nextStatus);
              badge.classList.toggle('badge-soft', nextStatus === 'active');
              badge.classList.toggle('badge-danger', nextStatus !== 'active');
              badge.textContent = nextStatus === 'active' ? 'Hoạt động' : 'Bị khóa';
            }

            button.setAttribute('data-status', nextStatus);
            button.classList.toggle('adm-btn--danger', nextStatus === 'active');
            button.classList.toggle('adm-btn--outline', nextStatus !== 'active');
            button.textContent = nextStatus === 'active' ? 'Khóa tài khoản' : 'Mở khóa';

            if (window.ABMT && window.ABMT.toast) {
              window.ABMT.toast.success(
                nextStatus === 'blocked' ? 'Đã khóa tài khoản.' : 'Đã mở khóa tài khoản.'
              );
            }
          })
          .catch(function (error) {
            if (window.ABMT && window.ABMT.toast) {
              window.ABMT.toast.fromError(error);
            }
          })
          .then(function () {
            button.disabled = false;
          });
      });
    }

    initCreateStaff();
  }

  function initCreateStaff() {
    var openButton = document.getElementById('openCreateStaff');
    var dialog = document.getElementById('staff-dialog');
    var form = document.getElementById('staff-form');
    if (!openButton || !dialog || !form) return;

    var errorBox = dialog.querySelector('[data-staff-error]');
    var cancelButton = dialog.querySelector('[data-staff-cancel]');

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
          window.location.reload();
        })
        .catch(function (error) {
          showError(error && error.message ? error.message : 'Không thể thêm nhân sự.');
          if (submit) submit.disabled = false;
        });
    });
  }

  initSidebar();
  initLogout();
  initCharts();
  initVariants();
  initCategories();
  initUsers();
})();
