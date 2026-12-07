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

    const guideScript = document.querySelector('script[type="application/json"]#size-guide-data');
    let sizeGuide = null;
    if (guideScript) {
      try { sizeGuide = JSON.parse(guideScript.textContent || '[]'); } catch (_) { sizeGuide = null; }
    }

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
    const colorHint = document.querySelector('#colorHint');
    const sizeFeedback = document.querySelector('#size-feedback');
    const slides = Array.from(document.querySelectorAll('.pdp-slide[data-slide]'));
    const thumbs = Array.from(document.querySelectorAll('.pdp-thumb[data-thumb]'));
    const guideRows = Array.from(document.querySelectorAll('.size-guide-row'));
    const findHeight = document.querySelector('#find-height');
    const findWeight = document.querySelector('#find-weight');
    const findBtn = document.querySelector('#find-size-btn');
    const finderResult = document.querySelector('#size-finder-result');
    const finderText = document.querySelector('#size-finder-text');
    const chooseSizeBtn = document.querySelector('#choose-suggested-size');
    const reviewComment = document.querySelector('[data-review-comment]');
    const reviewCounter = document.querySelector('[data-review-counter]');
    const reviewRating = document.querySelector('[data-review-rating]');
    const reviewStarButtons = Array.from(document.querySelectorAll('[data-review-star]'));
    const sizeGuideLink = document.querySelector('[data-size-guide-link]');
    const sizeFinderClearDraft = document.querySelector('#size-finder-clear-draft');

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

    function showSizeFeedback(message) {
      if (!sizeFeedback) return;
      sizeFeedback.textContent = message || '';
      sizeFeedback.hidden = !message;
    }

    function clearSizeFeedback() {
      showSizeFeedback('');
    }

    function colorStock(color) {
      return variants
        .filter((variant) => variant.color === color)
        .reduce((sum, variant) => sum + (Number(variant.stock) || 0), 0);
    }

    function syncColorButtons() {
      if (!colorContainer) return;
      colorContainer.querySelectorAll('.btn-color').forEach((btn) => {
        const selected = state.color === btn.dataset.color;
        btn.classList.toggle('selected', selected);
        btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
      });
    }

    function syncSizeButtons() {
      if (!sizeContainer) return;
      sizeContainer.querySelectorAll('.btn-size').forEach((btn) => {
        const selected = state.size === btn.dataset.size;
        btn.classList.toggle('selected', selected);
        btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
      });
    }

    const SIZE_ORDER = sizeGuide && Array.isArray(sizeGuide.rows)
      ? sizeGuide.rows.map((row) => String(row.size))
      : [];

    function syncSizeGuideHighlight() {
      guideRows.forEach((row) => {
        const active = String(row.dataset.guideSize || '') === String(state.size || '');
        row.classList.toggle('is-current-size', active);
      });
    }

    function parseRange(value) {
      const match = String(value || '').match(/(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)/);
      if (!match) return null;
      return { min: Number(match[1]), max: Number(match[2]) };
    }

    function rangeDistance(value, range) {
      if (!range) return 0;
      if (value >= range.min && value <= range.max) return 0;
      return value < range.min ? range.min - value : value - range.max;
    }

    // Gợi ý size dựa trên chiều cao + cân nặng của bảng tham khảo (không gọi API).
    function suggestSize(height, weight) {
      const rows = (sizeGuide && Array.isArray(sizeGuide.rows)) ? sizeGuide.rows : [];
      if (!rows.length) return null;
      let best = null;
      rows.forEach((row) => {
        const values = Array.isArray(row.values) ? row.values : [];
        const hRange = parseRange(values[0]);
        const wRange = parseRange(values[1]);
        const score = rangeDistance(height, hRange) / 10 + rangeDistance(weight, wRange) / 5;
        if (!best || score < best.score) best = { size: String(row.size), score: score };
      });
      return best;
    }

    function stockForSize(size, color) {
      return variants
        .filter((variant) => String(variant.size) === String(size)
          && (!color || variant.color === color))
        .reduce((sum, variant) => sum + (Number(variant.stock) || 0), 0);
    }

    function nearestAvailableSize(size) {
      const target = SIZE_ORDER.indexOf(String(size));
      let best = null;
      SIZE_ORDER.forEach((candidate, index) => {
        if (stockForSize(candidate, state.color) <= 0) return;
        const distance = Math.abs(index - (target === -1 ? 0 : target));
        if (!best || distance < best.distance) best = { size: candidate, distance: distance };
      });
      if (best) return best.size;
      // Chưa chọn màu: xét tồn kho trên mọi màu.
      SIZE_ORDER.forEach((candidate, index) => {
        if (stockForSize(candidate, null) <= 0) return;
        const distance = Math.abs(index - (target === -1 ? 0 : target));
        if (!best || distance < best.distance) best = { size: candidate, distance: distance };
      });
      return best ? best.size : null;
    }

    function showFinderResult(message, size) {
      if (!finderResult || !finderText) return;
      finderText.textContent = '';
      const text = document.createElement('span');
      text.textContent = message;
      finderText.appendChild(text);
      if (size) {
        const strong = document.createElement('strong');
        strong.textContent = ' ' + size;
        finderText.appendChild(strong);
      }
      finderResult.hidden = false;
      if (chooseSizeBtn) {
        chooseSizeBtn.hidden = !size;
        chooseSizeBtn.dataset.size = size || '';
      }
    }

    function runSizeFinder() {
      const height = Number(findHeight && findHeight.value);
      const weight = Number(findWeight && findWeight.value);
      if (!Number.isFinite(height) || !Number.isFinite(weight) || height <= 0 || weight <= 0) {
        showFinderResult('Vui lòng nhập chiều cao và cân nặng hợp lệ.');
        return;
      }
      const suggestion = suggestSize(height, weight);
      if (!suggestion) {
        showFinderResult('Sản phẩm chưa có bảng size tham khảo.');
        return;
      }
      const available = stockForSize(suggestion.size, state.color) > 0
        || (!state.color && stockForSize(suggestion.size, null) > 0);
      if (available) {
        showFinderResult('Size phù hợp nhất: ', suggestion.size);
        return;
      }
      const fallback = nearestAvailableSize(suggestion.size);
      if (fallback) {
        showFinderResult('Size ' + suggestion.size + ' hiện hết hàng. Gợi ý size còn hàng: ', fallback);
      } else {
        showFinderResult('Size ' + suggestion.size + ' hiện hết hàng. Vui lòng liên hệ cửa hàng để được tư vấn.');
      }
    }

    function chooseSuggestedSize() {
      const size = chooseSizeBtn && chooseSizeBtn.dataset.size;
      if (!size) return;
      const button = sizeContainer && sizeContainer.querySelector('.btn-size[data-size="' + size + '"]');
      if (!button) return;
      if (!state.color) {
        const availableBtn = colorContainer
          && Array.from(colorContainer.querySelectorAll('.btn-color')).find((btn) => !btn.disabled);
        if (availableBtn) selectColor(availableBtn.dataset.color);
      }
      const target = sizeContainer.querySelector('.btn-size[data-size="' + size + '"]');
      if (!target || target.disabled || target.getAttribute('aria-disabled') === 'true') {
        showFinderResult('Size ' + size + ' hiện hết hàng. Vui lòng thử size khác.');
        return;
      }
      state.size = size;
      syncSizeButtons();
      syncSizeGuideHighlight();
      clearSizeFeedback();
      hideFeedback();
      clampQty();
      renderInfo();
      if (sizeContainer && sizeContainer.scrollIntoView) {
        sizeContainer.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }

    function updateColorAvailability() {
      if (!colorContainer) return;
      colorContainer.querySelectorAll('.btn-color').forEach((btn) => {
        const available = colorStock(btn.dataset.color) > 0;
        btn.disabled = !available;
        btn.setAttribute('aria-disabled', available ? 'false' : 'true');
        btn.setAttribute('title', available ? '' : 'Hết hàng');
        btn.classList.toggle('is-out-of-stock', !available);
      });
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
      const canBuy = !!state.color && !!state.size && inStock;

      if (colorHint) colorHint.hidden = !!state.color;
      syncSizeGuideHighlight();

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
          statusEl.textContent = !state.color
            ? 'Vui lòng chọn màu'
            : (!state.size ? 'Vui lòng chọn size' : 'Biến thể này đã hết hàng');
          statusEl.classList.remove('is-low');
        }
      }

      if (qtyInput) qtyInput.disabled = busy || !canBuy;
      clampQty();
      if (addToCartBtn) addToCartBtn.disabled = busy || !canBuy;
      if (buyNowBtn) buyNowBtn.disabled = busy || !canBuy;
    }

    function updateSizesForColor() {
      if (!sizeContainer) return;
      sizeContainer.querySelectorAll('.btn-size').forEach((btn) => {
        const size = btn.dataset.size;
        const variant = variants.find((v) => v.color === state.color && v.size === size);
        const available = !!state.color && !!variant && Number(variant.stock) > 0;
        const outOfStock = !!state.color && !available;
        btn.disabled = !available;
        btn.setAttribute('aria-disabled', available ? 'false' : 'true');
        btn.setAttribute('title', available ? '' : (state.color ? 'Hết hàng' : 'Chọn màu trước'));
        btn.classList.toggle('is-out-of-stock', outOfStock);
        btn.classList.toggle('is-locked', !state.color);
        if (!available && state.size === size) {
          state.size = null;
          btn.setAttribute('aria-pressed', 'false');
          btn.classList.remove('selected');
        }
      });
    }

    function selectColor(color) {
      if (state.color === color) return;
      const previousSize = state.size;
      let keptSize = false;

      state.color = color;
      if (previousSize) {
        const nextVariant = variants.find((v) => v.color === color && v.size === previousSize);
        if (nextVariant && Number(nextVariant.stock) > 0) {
          state.size = previousSize;
          keptSize = true;
        } else {
          state.size = null;
        }
      } else {
        state.size = null;
      }

      syncColorButtons();
      syncSizeButtons();
      hideFeedback();
      updateSizesForColor();

      if (previousSize && !keptSize) {
        showSizeFeedback('Size ' + previousSize + ' đã hết ở màu ' + color + '. Vui lòng chọn size khác.');
      } else {
        clearSizeFeedback();
      }

      renderInfo();
    }

    updateColorAvailability();

    if (colorContainer) {
      colorContainer.querySelectorAll('.btn-color').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (busy || btn.disabled) return;
          selectColor(btn.dataset.color);
        });
      });
      // Tự chọn màu đầu tiên còn hàng khi tải trang.
      const firstAvailable = Array.from(colorContainer.querySelectorAll('.btn-color')).find((btn) => !btn.disabled);
      if (firstAvailable) selectColor(firstAvailable.dataset.color);
    }

    if (sizeContainer) {
      sizeContainer.querySelectorAll('.btn-size').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (busy || btn.disabled || btn.getAttribute('aria-disabled') === 'true') return;
          const size = btn.dataset.size;
          state.size = state.size === size ? null : size;
          syncSizeButtons();
          hideFeedback();
          clearSizeFeedback();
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

    if (reviewComment && reviewCounter) {
      reviewComment.addEventListener('input', () => {
        const maxLength = Number(reviewComment.maxLength) > 0 ? reviewComment.maxLength : 1000;
        const length = String(reviewComment.value || '').length;
        reviewCounter.textContent = length + '/' + maxLength;
      });
    }
    function syncReviewStars(selectedRating) {
      reviewStarButtons.forEach((button) => {
        const value = Number(button.getAttribute('data-review-star')) || 0;
        const selected = value <= selectedRating;
        button.classList.toggle('is-selected', selected);
        button.setAttribute('aria-pressed', button.getAttribute('data-review-star') === String(selectedRating) ? 'true' : 'false');
      });
      if (reviewRating) reviewRating.setAttribute('data-review-rating', String(selectedRating));
    }
    reviewStarButtons.forEach((button) => {
      button.addEventListener('click', () => {
        const rating = Number(button.getAttribute('data-review-star')) || 0;
        syncReviewStars(rating);
      });
    });
    // Bình luận đánh giá: chưa gọi API (P10 sẽ nối); nút gửi giữ disabled.

    if (findBtn) findBtn.addEventListener('click', runSizeFinder);
    if (chooseSizeBtn) chooseSizeBtn.addEventListener('click', chooseSuggestedSize);
    [findHeight, findWeight].forEach((input) => {
      if (!input) return;
      input.addEventListener('formdraft:restored', () => {
        if (sizeFinderClearDraft) sizeFinderClearDraft.hidden = false;
      });
    });
    if (sizeFinderClearDraft) {
      sizeFinderClearDraft.addEventListener('click', () => {
        [findHeight, findWeight].forEach((input) => {
          if (!input) return;
          input.value = '';
          if (window.FormDraft && typeof window.FormDraft.clearStandalone === 'function') {
            try { window.FormDraft.clearStandalone(input); } catch (e) {}
          }
        });
        sizeFinderClearDraft.hidden = true;
        if (finderResult) finderResult.hidden = true;
      });
    }
    if (sizeGuideLink) {
      sizeGuideLink.addEventListener('click', (event) => {
        const target = document.querySelector('#size-guide');
        if (!target || !target.scrollIntoView) return;
        event.preventDefault();
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }

    showSlide(0);
    updateSizesForColor();
    renderInfo();
  }
})();
