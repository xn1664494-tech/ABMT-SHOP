(function () {
  'use strict';

  function ready(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
    else fn();
  }

  ready(initProductDetail);

  function initProductDetail() {
    const variantsScript = document.querySelector('script[type="application/json"]#variants-data');
    let variants = [];
    if (variantsScript) {
      try { variants = JSON.parse(variantsScript.textContent || '[]'); } catch (_) { variants = []; }
    }
    if (!Array.isArray(variants)) variants = [];

    const colorContainer = document.querySelector('#colors');
    const sizeContainer = document.querySelector('#sizes');
    const priceEl = document.querySelector('#price');
    const skuEl = document.querySelector('#sku');
    const statusEl = document.querySelector('#status');
    const qtyInput = document.querySelector('#qty');
    const qtyMinus = document.querySelector('#minus');
    const qtyPlus = document.querySelector('#plus');
    const addToCartBtn = document.querySelector('#add, #add-to-cart');
    const buyNowBtn = document.querySelector('#buy-now');
    const cartFeedback = document.querySelector('#cart-feedback');
    const slides = Array.from(document.querySelectorAll('.pdp-slide[data-slide]'));
    const thumbs = Array.from(document.querySelectorAll('.pdp-thumb[data-thumb]'));

    // Gallery: toggle hidden on pre-rendered slides; thumbnails are buttons.
    function showSlide(index) {
      if (!slides.length) return;
      const target = slides[index] ? index : 0;
      slides.forEach((slide, i) => {
        if (i === target) slide.removeAttribute('hidden');
        else slide.setAttribute('hidden', '');
      });
      thumbs.forEach((thumb, i) => {
        const active = i === target;
        thumb.classList.toggle('is-active', active);
        thumb.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    }
    thumbs.forEach((thumb) => {
      thumb.addEventListener('click', () => {
        const index = parseInt(thumb.dataset.thumb, 10);
        showSlide(Number.isInteger(index) ? index : 0);
      });
    });

    const state = { color: null, size: null };
    let busy = false;
    const fmt = (n) => Number(n || 0).toLocaleString('vi-VN') + 'đ';

    function currentVariant() {
      return variants.find((v) => v.color === state.color && v.size === state.size) || null;
    }

    function hideFeedback() {
      if (cartFeedback) cartFeedback.hidden = true;
    }

    function maxQty() {
      const variant = currentVariant();
      return variant ? Math.max(0, Number(variant.stock) || 0) : 0;
    }

    // Ép số lượng về số nguyên trong đoạn 1..tồn kho (kể cả khi gõ tay).
    function clampQty() {
      if (!qtyInput) return 1;
      const max = maxQty();
      let value = parseInt(qtyInput.value, 10);
      if (!Number.isFinite(value) || value < 1) value = 1;
      if (max > 0 && value > max) value = max;
      if (max <= 0) value = 1;
      qtyInput.value = String(value);
      if (qtyMinus) qtyMinus.disabled = busy || max <= 0 || value <= 1;
      if (qtyPlus) qtyPlus.disabled = busy || max <= 0 || value >= max;
      return value;
    }

    function renderInfo() {
      const variant = currentVariant();
      const inStock = !!variant && Number(variant.stock) > 0;
      if (variant) {
        if (priceEl) priceEl.textContent = fmt(variant.price);
        if (skuEl) skuEl.textContent = variant.sku || '—';
        if (statusEl) {
          const stock = Number(variant.stock) || 0;
          statusEl.textContent = stock > 0
            ? (stock <= 5 ? 'Còn ' + stock + ' sản phẩm' : 'Còn hàng')
            : 'Hết hàng';
          statusEl.classList.toggle('is-low', stock > 0 && stock <= 5);
        }
      } else {
        if (priceEl && addToCartBtn) {
          const base = Number(addToCartBtn.dataset.basePrice || 0);
          if (base > 0) priceEl.textContent = fmt(base);
        }
        if (skuEl) skuEl.textContent = '—';
        if (statusEl) {
          statusEl.textContent = state.color && state.size ? 'Biến thể không tồn tại' : 'Chọn màu và kích cỡ';
          statusEl.classList.remove('is-low');
        }
      }
      if (qtyInput) qtyInput.disabled = busy || !inStock;
      clampQty();
      if (addToCartBtn) addToCartBtn.disabled = busy || !inStock;
      if (buyNowBtn) buyNowBtn.disabled = busy || !inStock;
    }

    function updateSizesForColor() {
      if (!sizeContainer) return;
      sizeContainer.querySelectorAll('.btn-size').forEach((btn) => {
        const size = btn.dataset.size;
        const variant = variants.find((v) => v.color === state.color && v.size === size);
        const available = !!state.color && !!variant && Number(variant.stock) > 0;
        btn.disabled = !available;
        btn.setAttribute('aria-disabled', available ? 'false' : 'true');
        btn.setAttribute('title', available ? '' : 'Hết hàng');
        btn.classList.toggle('is-out-of-stock', !available);
        if (!available && state.size === size) {
          state.size = null;
          btn.setAttribute('aria-pressed', 'false');
          btn.classList.remove('selected');
        }
      });
    }

    function selectColor(color, btn) {
      if (state.color === color) return;
      state.color = color;
      state.size = null;
      colorContainer.querySelectorAll('.btn-color').forEach((b) => {
        b.classList.remove('selected');
        b.setAttribute('aria-pressed', 'false');
      });
      if (btn) {
        btn.classList.add('selected');
        btn.setAttribute('aria-pressed', 'true');
      }
      sizeContainer.querySelectorAll('.btn-size').forEach((b) => {
        b.classList.remove('selected');
        b.setAttribute('aria-pressed', 'false');
      });
      hideFeedback();
      updateSizesForColor();
      renderInfo();
    }

    if (colorContainer) {
      colorContainer.querySelectorAll('.btn-color').forEach((btn) => {
        btn.addEventListener('click', () => selectColor(btn.dataset.color, btn));
      });
      // Tự chọn màu đầu tiên còn hàng khi tải trang.
      const firstAvailable = Array.from(colorContainer.querySelectorAll('.btn-color')).find((btn) => {
        const color = btn.dataset.color;
        return variants.some((v) => v.color === color && Number(v.stock) > 0);
      });
      if (firstAvailable) selectColor(firstAvailable.dataset.color, firstAvailable);
    }

    if (sizeContainer) {
      sizeContainer.querySelectorAll('.btn-size').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (busy || btn.disabled || btn.getAttribute('aria-disabled') === 'true') return;
          const size = btn.dataset.size;
          if (state.size === size) {
            state.size = null;
            btn.classList.remove('selected');
            btn.setAttribute('aria-pressed', 'false');
          } else {
            state.size = size;
            sizeContainer.querySelectorAll('.btn-size').forEach((b) => {
              b.classList.remove('selected');
              b.setAttribute('aria-pressed', 'false');
            });
            btn.classList.add('selected');
            btn.setAttribute('aria-pressed', 'true');
          }
          hideFeedback();
          clampQty();
          renderInfo();
        });
      });
    }

    if (qtyInput) {
      qtyInput.addEventListener('input', clampQty);
      qtyInput.addEventListener('change', clampQty);
      qtyInput.addEventListener('blur', clampQty);
    }

    if (qtyMinus && qtyInput) {
      qtyMinus.addEventListener('click', () => {
        if (busy || qtyInput.disabled) return;
        let v = parseInt(qtyInput.value, 10) - 1;
        if (v < 1) v = 1;
        qtyInput.value = String(v);
        clampQty();
      });
    }
    if (qtyPlus && qtyInput) {
      qtyPlus.addEventListener('click', () => {
        if (busy || qtyInput.disabled) return;
        let v = parseInt(qtyInput.value, 10) + 1;
        const max = maxQty();
        if (v > max) v = max;
        qtyInput.value = String(v);
        clampQty();
      });
    }

    function updateCartBadge(response) {
      const data = response && response.data ? response.data : {};
      let count = data.count;
      if (count === undefined && Array.isArray(data.items)) {
        count = data.items.reduce((sum, item) => sum + (Number(item.qty) || 0), 0);
      }
      if (count === undefined) return;
      const link = document.querySelector('.header-cart');
      if (!link) return;
      let badge = link.querySelector('.header-cart-badge');
      if (count > 0 && !badge) {
        badge = document.createElement('span');
        badge.className = 'header-cart-badge';
        badge.setAttribute('aria-hidden', 'true');
        link.appendChild(badge);
      }
      if (count > 0 && badge) {
        badge.textContent = count > 99 ? '99+' : String(count);
      } else if (count <= 0 && badge) {
        badge.parentNode.removeChild(badge);
      }
      link.setAttribute('aria-label', count > 0 ? 'Giỏ hàng, ' + count + ' sản phẩm' : 'Giỏ hàng');
    }

    function addToCart(mode) {
      if (busy) return;
      const variant = currentVariant();
      if (!state.color) return ABMT.toast.error('Vui lòng chọn màu');
      if (!state.size) return ABMT.toast.error('Vui lòng chọn kích cỡ');
      if (!variant || Number(variant.stock) <= 0) return ABMT.toast.error('Biến thể này đã hết hàng');

      const quantity = clampQty();
      if (quantity < 1 || quantity > Number(variant.stock)) {
        return ABMT.toast.error('Số lượng không hợp lệ');
      }

      const product = addToCartBtn ? addToCartBtn.dataset.productId : '';
      const payload = { product, size: state.size, color: state.color, qty: quantity };
      const loggedIn = buyNowBtn ? buyNowBtn.dataset.loggedIn === '1' : false;
      const modeBuyNow = mode === 'buy-now';

      busy = true;
      if (qtyInput) qtyInput.disabled = true;
      if (qtyMinus) qtyMinus.disabled = true;
      if (qtyPlus) qtyPlus.disabled = true;

      const work = () => window.ABMT.api.post('/api/cart/items', payload);

      // Khoá cả hai nút trong lúc gửi: chạy luồng chính qua withButtonLock,
      // nút còn lại bị disable thủ công rồi mở lại cùng lúc.
      const primary = modeBuyNow ? buyNowBtn : addToCartBtn;
      const secondary = modeBuyNow ? addToCartBtn : buyNowBtn;
      if (secondary) {
        secondary.disabled = true;
        secondary.setAttribute('aria-busy', 'true');
      }

      let request;
      if (primary && typeof ABMT.withButtonLock === 'function') {
        request = ABMT.withButtonLock(primary, work);
      } else {
        if (primary) {
          primary.disabled = true;
          primary.setAttribute('aria-busy', 'true');
        }
        request = work();
      }
      if (!request || typeof request.then !== 'function') {
        request = Promise.resolve(request);
      }

      return request
        .then((response) => {
          if (modeBuyNow && !loggedIn) {
            ABMT.toast.info('Vui lòng đăng nhập để thanh toán');
            location.href = '/login?next=' + encodeURIComponent('/checkout');
            return;
          }
          updateCartBadge(response);
          if (!modeBuyNow) {
            if (cartFeedback) cartFeedback.hidden = false;
            ABMT.toast.success('Thêm vào giỏ thành công');
            return;
          }
          const items = response && response.data && Array.isArray(response.data.items)
            ? response.data.items : [];
          const item = items.find((entry) => entry && entry.sku === variant.sku
            && String(entry.product) === String(product));
          if (item && item._id) {
            location.href = '/checkout?item=' + encodeURIComponent(String(item._id));
          } else {
            location.href = '/checkout';
          }
        })
        .catch((error) => ABMT.toast.fromError(error))
        .finally(() => {
          busy = false;
          if (secondary) {
            secondary.removeAttribute('aria-busy');
            secondary.disabled = false;
          }
          renderInfo();
        });
    }

    if (addToCartBtn) {
      addToCartBtn.addEventListener('click', () => addToCart('add'));
    }
    if (buyNowBtn) {
      buyNowBtn.addEventListener('click', () => addToCart('buy-now'));
    }

    showSlide(0);
    updateSizesForColor();
    renderInfo();
  }
})();
