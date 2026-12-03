(function () {
  'use strict';

  function cssVar(name) {
    var value = window.getComputedStyle(document.documentElement).getPropertyValue(name);
    return value ? value.trim() : '';
  }

  /* === Sidebar === */
  function initSidebar() {
    var sidebar = document.getElementById('sb');
    var toggle = document.getElementById('tg');
    var scrim = document.getElementById('scrim');
    if (!sidebar || !toggle) return;

    function openSidebar() {
      sidebar.classList.add('is-open');
      if (scrim) scrim.classList.add('is-open');
      document.body.classList.add('no-scroll');
      toggle.setAttribute('aria-expanded', 'true');
    }

    function closeSidebar() {
      sidebar.classList.remove('is-open');
      if (scrim) scrim.classList.remove('is-open');
      document.body.classList.remove('no-scroll');
      toggle.setAttribute('aria-expanded', 'false');
    }

    toggle.addEventListener('click', function () {
      if (sidebar.classList.contains('is-open')) {
        closeSidebar();
      } else {
        openSidebar();
      }
    });

    if (scrim) scrim.addEventListener('click', closeSidebar);

    var closeBtn = sidebar.querySelector('[data-adm-close]') || sidebar.querySelector('.admin-side-close');
    if (closeBtn) closeBtn.addEventListener('click', closeSidebar);

    sidebar.addEventListener('click', function (event) {
      if (event.target.closest('a')) closeSidebar();
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') closeSidebar();
    });

    if (window.matchMedia) {
      var mq = window.matchMedia('(min-width: 1024px)');
      var onChange = function (event) {
        if (event.matches) closeSidebar();
      };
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

  /* === Product images === */
  var PRODUCT_IMAGE_LIMIT = 5;
  var PRODUCT_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
  var PRODUCT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
  var PRODUCT_IMAGE_URL = /^(https?:\/\/\S{1,2048}|\/uploads\/products\/[A-Za-z0-9._-]+)$/i;

  function readCsrfToken() {
    var match = document.cookie.match(/(?:^|;\s*)csrfToken=([^;]+)/);
    if (match) return Promise.resolve(decodeURIComponent(match[1]));
    return fetch('/api/auth/csrf', {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    })
      .then(function (response) {
        return response.ok ? response.json() : null;
      })
      .then(function (body) {
        return body && body.data && body.data.csrfToken ? body.data.csrfToken : '';
      })
      .catch(function () { return ''; });
  }

  function initProductImages(form) {
    var root = form ? form.querySelector('[data-pimg]') : null;
    var drop = document.getElementById('pimgDrop');
    var fileInput = document.getElementById('pimgFile');
    var list = document.getElementById('pimgList');
    var urlInput = document.getElementById('pimgUrl');
    var addUrlBtn = document.getElementById('pimgAddUrl');
    var hidden = document.getElementById('pimgHidden');
    var errorBox = root ? root.querySelector('[data-pimg-error]') : null;

    var items = [];
    var seq = 0;

    function showError(message) {
      if (!errorBox) return;
      errorBox.textContent = message || '';
      errorBox.hidden = !message;
    }

    function countActive() {
      return items.filter(function (item) {
        return item.status === 'ready' || item.status === 'uploading';
      }).length;
    }

    function parseHidden() {
      if (!hidden) return [];
      try {
        var parsed = JSON.parse(hidden.value || '[]');
        if (!Array.isArray(parsed)) return [];
        return parsed.filter(function (url) {
          return typeof url === 'string' && PRODUCT_IMAGE_URL.test(url.trim());
        }).map(function (url) { return url.trim(); });
      } catch (error) {
        return [];
      }
    }

    function syncHidden() {
      if (!hidden) return;
      var urls = items.filter(function (item) {
        return item.status === 'ready' && item.url;
      }).map(function (item) { return item.url; }).slice(0, PRODUCT_IMAGE_LIMIT);
      var next = JSON.stringify(urls);
      if (hidden.value === next) return;
      hidden.value = next;
      // FormDraft lắng nghe input/change để lưu danh sách URL.
      ['input', 'change'].forEach(function (type) {
        hidden.dispatchEvent(new Event(type, { bubbles: true }));
      });
    }

    function actionButton(label, action) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'adm-btn adm-btn--sm adm-btn--outline';
      button.setAttribute('data-pimg-action', action);
      button.textContent = label;
      return button;
    }

    function render() {
      if (!list) return;
      list.innerHTML = '';

      items.forEach(function (item, index) {
        var row = document.createElement('li');
        row.className = 'pimg-item pimg-item--' + item.status;
        row.setAttribute('data-pimg-id', String(item.id));

        if (item.status === 'ready') {
          var image = document.createElement('img');
          image.src = item.url;
          image.alt = item.name ? 'Ảnh ' + item.name : 'Ảnh sản phẩm';
          image.loading = 'lazy';
          image.decoding = 'async';
          image.width = 96;
          image.height = 96;
          row.appendChild(image);
          if (index === 0) {
            var badge = document.createElement('span');
            badge.className = 'pimg-badge';
            badge.textContent = 'Ảnh chính';
            row.appendChild(badge);
          }
        } else {
          var placeholder = document.createElement('div');
          placeholder.className = 'pimg-placeholder';
          placeholder.textContent = item.status === 'uploading' ? 'Đang tải...' : 'Lỗi';
          row.appendChild(placeholder);
        }

        var meta = document.createElement('div');
        meta.className = 'pimg-meta';

        if (item.status === 'error') {
          var errorText = document.createElement('p');
          errorText.className = 'pimg-item-error';
          errorText.textContent = item.error || 'Tải ảnh thất bại';
          meta.appendChild(errorText);
        } else if (item.status === 'uploading') {
          var note = document.createElement('p');
          note.className = 'pimg-item-note';
          note.textContent = item.name || 'Đang tải ảnh...';
          meta.appendChild(note);
        }

        var actions = document.createElement('div');
        actions.className = 'pimg-actions';
        if (item.status === 'ready') {
          if (index > 0) actions.appendChild(actionButton('Ảnh chính', 'primary'));
          if (index > 0) actions.appendChild(actionButton('↑', 'up'));
          if (index < items.length - 1) actions.appendChild(actionButton('↓', 'down'));
        }
        var remove = actionButton('Xóa', 'remove');
        actions.appendChild(remove);
        meta.appendChild(actions);
        row.appendChild(meta);
        list.appendChild(row);
      });

      syncHidden();
      var isFull = countActive() >= PRODUCT_IMAGE_LIMIT;
      if (fileInput) fileInput.disabled = isFull;
      if (drop) drop.classList.toggle('is-full', isFull);
    }

    function hydrateFromHidden() {
      items = parseHidden().slice(0, PRODUCT_IMAGE_LIMIT).map(function (url) {
        seq += 1;
        return { id: seq, url: url, status: 'ready', name: url.split('/').pop() };
      });
      render();
    }

    function uploadFile(item, file) {
      readCsrfToken()
        .then(function (token) {
          var body = new FormData();
          body.append('image', file);
          var headers = {};
          if (token) headers['X-CSRF-Token'] = token;
          return fetch('/api/admin/uploads/product-image', {
            method: 'POST',
            credentials: 'same-origin',
            headers: headers,
            body: body,
          });
        })
        .then(function (response) {
          return response.json().catch(function () { return {}; }).then(function (payload) {
            if (!response.ok) {
              throw new Error((payload && (payload.error || payload.message)) || 'Không tải được ảnh.');
            }
            return (payload && payload.data && payload.data.url) || (payload && payload.url) || '';
          });
        })
        .then(function (url) {
          if (!url) throw new Error('Máy chủ không trả về URL ảnh.');
          item.status = 'ready';
          item.url = url;
          item.name = url.split('/').pop();
          render();
        })
        .catch(function (error) {
          item.status = 'error';
          item.error = (error && error.message) || 'Tải ảnh thất bại.';
          render();
        });
    }

    function addFiles(fileList) {
      var files = Array.prototype.slice.call(fileList || []);
      if (files.length === 0) return;
      showError('');

      files.forEach(function (file) {
        if (countActive() >= PRODUCT_IMAGE_LIMIT) {
          showError('Chỉ được tải lên tối đa ' + PRODUCT_IMAGE_LIMIT + ' ảnh.');
          return;
        }

        seq += 1;
        var item = { id: seq, name: file.name, status: 'uploading', error: '' };
        if (PRODUCT_IMAGE_TYPES.indexOf(file.type) === -1) {
          item.status = 'error';
          item.error = 'Chỉ hỗ trợ ảnh JPG, PNG hoặc WebP.';
          items.push(item);
          render();
          return;
        }
        if (file.size > PRODUCT_IMAGE_MAX_BYTES) {
          item.status = 'error';
          item.error = 'Ảnh tối đa 2MB.';
          items.push(item);
          render();
          return;
        }

        items.push(item);
        render();
        uploadFile(item, file);
      });
    }

    function addUrl() {
      if (!urlInput) return;
      var value = String(urlInput.value || '').trim();
      if (!value) return;
      if (!PRODUCT_IMAGE_URL.test(value)) {
        showError('URL ảnh phải bắt đầu bằng http/https hoặc /uploads/products/.');
        return;
      }
      if (countActive() >= PRODUCT_IMAGE_LIMIT) {
        showError('Chỉ được thêm tối đa ' + PRODUCT_IMAGE_LIMIT + ' ảnh.');
        return;
      }
      var duplicated = items.some(function (item) {
        return item.status === 'ready' && item.url === value;
      });
      if (duplicated) {
        showError('Ảnh này đã có trong danh sách.');
        return;
      }
      showError('');
      seq += 1;
      items.push({ id: seq, url: value, status: 'ready', name: value.split('/').pop() });
      urlInput.value = '';
      render();
    }

    if (drop && fileInput) {
      drop.addEventListener('click', function (event) {
        if (event.target !== fileInput) fileInput.click();
      });
      drop.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          fileInput.click();
        }
      });
      fileInput.addEventListener('change', function () {
        addFiles(fileInput.files);
        fileInput.value = '';
      });
      ['dragenter', 'dragover'].forEach(function (type) {
        drop.addEventListener(type, function (event) {
          event.preventDefault();
          drop.classList.add('is-drag');
        });
      });
      ['dragleave', 'dragend'].forEach(function (type) {
        drop.addEventListener(type, function () {
          drop.classList.remove('is-drag');
        });
      });
      drop.addEventListener('drop', function (event) {
        event.preventDefault();
        drop.classList.remove('is-drag');
        addFiles(event.dataTransfer ? event.dataTransfer.files : null);
      });
    }

    if (addUrlBtn) addUrlBtn.addEventListener('click', addUrl);
    if (urlInput) {
      urlInput.addEventListener('keydown', function (event) {
        if (event.key === 'Enter') {
          event.preventDefault();
          addUrl();
        }
      });
    }

    if (list) {
      list.addEventListener('click', function (event) {
        var button = event.target.closest('[data-pimg-action]');
        if (!button) return;
        var holder = button.closest('[data-pimg-id]');
        if (!holder) return;
        var id = holder.getAttribute('data-pimg-id');
        var index = -1;
        for (var i = 0; i < items.length; i += 1) {
          if (String(items[i].id) === id) { index = i; break; }
        }
        if (index === -1) return;

        var action = button.getAttribute('data-pimg-action');
        if (action === 'remove') {
          items.splice(index, 1);
        } else if (action === 'primary' && index > 0) {
          var primary = items.splice(index, 1)[0];
          items.unshift(primary);
        } else if (action === 'up' && index > 0) {
          var prev = items[index - 1];
          items[index - 1] = items[index];
          items[index] = prev;
        } else if (action === 'down' && index < items.length - 1) {
          var next = items[index + 1];
          items[index + 1] = items[index];
          items[index] = next;
        }
        showError('');
        render();
      });
    }

    if (form) {
      form.addEventListener('formdraft:restored', hydrateFromHidden);
      form.addEventListener('formdraft:cleared', function () {
        items = [];
        showError('');
        render();
      });
    }

    hydrateFromHidden();

    return {
      getImages: function () {
        return parseHidden().slice(0, PRODUCT_IMAGE_LIMIT);
      },
    };
  }

  /* === Variants === */
  function initVariants() {
    var form = document.getElementById('pForm');
    var rowsEl = document.getElementById('variant-rows');
    var tpl = document.getElementById('variant-row-tpl');
    var addBtn = document.getElementById('addVariant');
    if (!form || !rowsEl) return;

    var images = initProductImages(form);
    var initialRowCount = getRows().length;
    if (window.FormDraft) window.FormDraft.attach(form, { key: 'admin-product' });

    form.addEventListener('formdraft:cleared', function () {
      var rows = getRows();
      // Chỉ bỏ các dòng được thêm từ bản nháp; giữ các biến thể gốc của sản phẩm.
      for (var i = rows.length - 1; i >= initialRowCount; i -= 1) {
        rows[i].parentNode.removeChild(rows[i]);
      }
      reindex();
      syncRemoveButtons();
    });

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

      var variants = getRows().map(function (row) {
        function read(field) {
          var el = fieldOf(row, field);
          return el ? String(el.value).trim() : '';
        }
        var priceRaw = read('price');
        var stockRaw = read('stock');
        var colorCode = read('colorCode');
        var variant = {
          color: read('color'),
          size: read('size').toUpperCase(),
          sku: read('sku').toUpperCase(),
          price: priceRaw === '' ? null : Number(priceRaw),
          stock: stockRaw === '' ? 0 : Number(stockRaw),
        };
        if (colorCode) variant.colorCode = colorCode;
        return variant;
      });

      var isActive = form.getAttribute('data-is-active') !== 'false';

      return {
        name: nameEl ? nameEl.value.trim() : '',
        category: categoryEl ? categoryEl.value : '',
        basePrice: priceEl ? Number(String(priceEl.value).trim()) : 0,
        description: descEl ? descEl.value.trim() : '',
        images: images ? images.getImages() : [],
        variants: variants,
        isActive: isActive,
      };
    }

    function submitProduct(button) {
      var payload = collectProductPayload();
      var mode = form.getAttribute('data-mode');
      var productId = form.getAttribute('data-product-id');
      var editing = mode === 'edit' && Boolean(productId);
      var request = function () {
        if (editing) {
          return window.ABMT.api.put(
            '/api/products/' + encodeURIComponent(productId),
            payload,
          );
        }
        return window.ABMT.api.post('/api/products', payload);
      };
      var action = button && window.ABMT.loading
        ? window.ABMT.loading.wrap(button, request)
        : request();

      Promise.resolve(action)
        .then(function () {
          if (window.FormDraft) window.FormDraft.clearForm(form);
          if (window.ABMT && window.ABMT.toast) {
            window.ABMT.toast.success(editing ? 'Đã cập nhật sản phẩm.' : 'Đã tạo sản phẩm.');
          }
          window.setTimeout(function () {
            window.location.href = '/admin';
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
    if (window.FormDraft) window.FormDraft.attach(form, { key: 'admin-category' });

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
    var staffDraft = window.FormDraft
      ? window.FormDraft.attach(form, { key: 'admin-staff' })
      : null;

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
      // Giữ dữ liệu vừa khôi phục từ bản nháp; chỉ reset khi form trống.
      if (!(staffDraft && staffDraft.restored)) form.reset();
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
          if (window.FormDraft) window.FormDraft.clearForm(form);
          if (staffDraft) staffDraft.restored = null;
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
