(function () {
  'use strict';

  var root = document.querySelector('[data-product-id][data-review-list]') || document.getElementById('product-reviews');
  if (!root) return;

  var productId = root.getAttribute('data-product-id');
  if (!productId) return;

  var listEl = root.querySelector('[data-review-list]');
  var loadMoreBtn = root.querySelector('[data-review-load-more]');
  var chips = Array.prototype.slice.call(root.querySelectorAll('[data-review-filters] [data-filter]'));
  var avgEl = root.querySelector('[data-review-avg]');
  var countEl = root.querySelector('[data-review-count]');
  var avgStarsEl = root.querySelector('[data-review-avg-stars]');

  var state = {
    page: 1,
    limit: 5,
    totalPages: 0,
    loading: false,
    filter: { type: 'all', rating: null }
  };

  function qs(params) {
    var parts = [];
    Object.keys(params).forEach(function (key) {
      var value = params[key];
      if (value === undefined || value === null || value === '') return;
      parts.push(encodeURIComponent(key) + '=' + encodeURIComponent(String(value)));
    });
    return parts.length ? ('?' + parts.join('&')) : '';
  }

  function formatDate(value) {
    if (!value) return '';
    var d = new Date(value);
    if (isNaN(d.getTime())) return '';
    var dd = String(d.getDate()).padStart(2, '0');
    var mm = String(d.getMonth() + 1).padStart(2, '0');
    var yyyy = d.getFullYear();
    return dd + '/' + mm + '/' + yyyy;
  }

  function clearChildren(el) {
    while (el && el.firstChild) el.removeChild(el.firstChild);
  }

  function makeStarSvg(filled) {
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.setAttribute('class', 'pdp-review-star-svg' + (filled ? ' is-filled' : ''));
    var path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9L12 2.6z');
    svg.appendChild(path);
    return svg;
  }

  function renderSummary(summary) {
    if (!summary) return;
    var avg = Number(summary.average) || 0;
    var count = Number(summary.count) || 0;
    if (avgEl) avgEl.textContent = avg.toFixed(1);
    if (countEl) countEl.textContent = String(count);
    if (avgStarsEl) {
      clearChildren(avgStarsEl);
      for (var i = 1; i <= 5; i++) {
        avgStarsEl.appendChild(makeStarSvg(i <= Math.round(avg)));
      }
      avgStarsEl.setAttribute('aria-label', avg.toFixed(1) + ' trên 5 sao');
    }
    var dist = summary.distribution || {};
    for (var star = 1; star <= 5; star++) {
      var n = Number(dist[star]) || 0;
      var fill = root.querySelector('[data-review-dist-fill="' + star + '"]');
      var countNode = root.querySelector('[data-review-dist-count="' + star + '"]');
      var pct = count > 0 ? Math.round((n / count) * 100) : 0;
      if (fill) fill.style.width = pct + '%';
      if (countNode) countNode.textContent = String(n);
    }
  }

  function buildEmpty() {
    var wrap = document.createElement('div');
    wrap.className = 'pdp-reviews-empty';
    wrap.setAttribute('data-review-empty', '');
    wrap.setAttribute('role', 'status');

    var icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('class', 'pdp-reviews-empty-icon');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('aria-hidden', 'true');
    icon.setAttribute('focusable', 'false');
    var p1 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p1.setAttribute('d', 'M21 11.5a8.4 8.4 0 0 1-8.5 8.4 8.9 8.9 0 0 1-4-.9L3 21l1.8-4.8a8.4 8.4 0 0 1-1.3-4.7A8.4 8.4 0 0 1 12.5 3 8.4 8.4 0 0 1 21 11.5z');
    p1.setAttribute('fill', 'none');
    p1.setAttribute('stroke', 'currentColor');
    p1.setAttribute('stroke-width', '1.6');
    p1.setAttribute('stroke-linecap', 'round');
    p1.setAttribute('stroke-linejoin', 'round');
    var p2 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p2.setAttribute('d', 'M8 11h8M8 15h5');
    p2.setAttribute('fill', 'none');
    p2.setAttribute('stroke', 'currentColor');
    p2.setAttribute('stroke-width', '1.6');
    p2.setAttribute('stroke-linecap', 'round');
    icon.appendChild(p1);
    icon.appendChild(p2);
    wrap.appendChild(icon);

    var title = document.createElement('p');
    title.className = 'pdp-reviews-empty-title';
    title.textContent = 'Chưa có đánh giá nào';
    wrap.appendChild(title);

    var sub = document.createElement('p');
    sub.className = 'pdp-reviews-empty-sub';
    sub.textContent = 'Hãy là người đầu tiên đánh giá sau khi nhận hàng';
    wrap.appendChild(sub);

    return wrap;
  }

  function openLightbox(src) {
    var box = root.querySelector('[data-review-lightbox]');
    var img = root.querySelector('[data-review-lightbox-img]');
    if (!box || !img) return;
    img.src = src;
    box.hidden = false;
    box.setAttribute('aria-hidden', 'false');
  }

  function closeLightbox() {
    var box = root.querySelector('[data-review-lightbox]');
    var img = root.querySelector('[data-review-lightbox-img]');
    if (!box) return;
    box.hidden = true;
    box.setAttribute('aria-hidden', 'true');
    if (img) img.src = '';
  }

  function renderItem(item) {
    var article = document.createElement('article');
    article.className = 'pdp-review-item';

    var head = document.createElement('div');
    head.className = 'pdp-review-item-head';

    var avatar = document.createElement('span');
    avatar.className = 'pdp-review-avatar';
    avatar.setAttribute('aria-hidden', 'true');
    var name = String(item.authorName || 'N');
    avatar.textContent = name.charAt(0).toUpperCase();

    var authorBlock = document.createElement('div');
    authorBlock.className = 'pdp-review-author-block';
    var author = document.createElement('strong');
    author.className = 'pdp-review-author';
    author.textContent = item.authorName || 'Người dùng';
    var date = document.createElement('time');
    date.className = 'pdp-review-date';
    date.textContent = formatDate(item.createdAt);
    if (item.createdAt) date.setAttribute('datetime', String(item.createdAt));
    authorBlock.appendChild(author);
    authorBlock.appendChild(date);

    var stars = document.createElement('span');
    stars.className = 'pdp-review-item-stars';
    var rating = Number(item.rating) || 0;
    stars.setAttribute('aria-label', rating + ' trên 5 sao');
    for (var s = 1; s <= 5; s++) stars.appendChild(makeStarSvg(s <= rating));

    head.appendChild(avatar);
    head.appendChild(authorBlock);
    head.appendChild(stars);
    article.appendChild(head);

    var metaParts = [];
    if (item.variantColor) metaParts.push('Màu: ' + item.variantColor);
    if (item.variantSize) metaParts.push('Size: ' + item.variantSize);
    if (metaParts.length) {
      var meta = document.createElement('p');
      meta.className = 'pdp-review-variant';
      meta.textContent = metaParts.join(' • ');
      article.appendChild(meta);
    }

    if (item.comment) {
      var text = document.createElement('p');
      text.className = 'pdp-review-text';
      text.textContent = item.comment;
      article.appendChild(text);
    }

    var media = Array.isArray(item.media) ? item.media : [];
    if (media.length) {
      var mediaWrap = document.createElement('div');
      mediaWrap.className = 'pdp-review-media';
      mediaWrap.setAttribute('aria-label', 'Ảnh hoặc video đánh giá');
      media.forEach(function (m) {
        if (!m || !m.url) return;
        if (m.type === 'image') {
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'pdp-review-media-thumb';
          btn.setAttribute('data-review-image', m.url);
          btn.setAttribute('aria-label', 'Xem ảnh đánh giá');
          var img = document.createElement('img');
          img.src = m.url;
          img.alt = 'Ảnh đánh giá';
          img.loading = 'lazy';
          img.decoding = 'async';
          btn.appendChild(img);
          btn.addEventListener('click', function () { openLightbox(m.url); });
          mediaWrap.appendChild(btn);
        } else if (m.type === 'video') {
          var video = document.createElement('video');
          video.className = 'pdp-review-media-video';
          video.controls = true;
          video.preload = 'metadata';
          video.src = m.url;
          mediaWrap.appendChild(video);
        }
      });
      if (mediaWrap.children.length) article.appendChild(mediaWrap);
    }

    return article;
  }

  function renderList(items, append) {
    if (!listEl) return;
    if (!append) clearChildren(listEl);
    if (!items || !items.length) {
      if (!append) listEl.appendChild(buildEmpty());
      return;
    }
    items.forEach(function (item) {
      listEl.appendChild(renderItem(item));
    });
  }

  function setLoading(loading) {
    state.loading = loading;
    if (loadMoreBtn) {
      loadMoreBtn.disabled = loading;
      loadMoreBtn.textContent = loading ? 'Đang tải...' : 'Xem thêm';
    }
  }

  function buildParams() {
    var params = { page: state.page, limit: state.limit };
    if (state.filter.type === 'rating' && state.filter.rating) {
      params.rating = state.filter.rating;
    } else if (state.filter.type === 'hasComment') {
      params.hasComment = '1';
    } else if (state.filter.type === 'hasMedia') {
      params.hasMedia = '1';
    }
    return params;
  }

  function fetchReviews(append) {
    if (state.loading) return;
    setLoading(true);

    var url = '/api/reviews/product/' + encodeURIComponent(productId) + qs(buildParams());
    fetch(url, { headers: { 'Accept': 'application/json' } })
      .then(function (res) { return res.json().then(function (body) { return { ok: res.ok, body: body }; }); })
      .then(function (result) {
        var body = result.body || {};
        var data = body.data || {};
        if (!result.ok) {
          throw new Error((body && body.message) || 'Không thể tải đánh giá.');
        }
        renderSummary(data.summary);
        renderList(data.items || [], append);
        var p = data.pagination || {};
        state.totalPages = Number(p.totalPages) || 0;
        if (loadMoreBtn) {
          loadMoreBtn.hidden = !(state.page < state.totalPages);
        }
      })
      .catch(function () {
        if (!append && listEl && !listEl.children.length) {
          listEl.appendChild(buildEmpty());
        }
        if (loadMoreBtn) loadMoreBtn.hidden = true;
      })
      .finally(function () {
        setLoading(false);
      });
  }

  function setActiveChip(activeChip) {
    chips.forEach(function (chip) {
      var isActive = chip === activeChip;
      chip.classList.toggle('is-active', isActive);
      chip.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });
  }

  chips.forEach(function (chip) {
    chip.addEventListener('click', function () {
      if (state.loading) return;
      var type = chip.getAttribute('data-filter') || 'all';
      var rating = chip.getAttribute('data-rating');
      state.filter = { type: type, rating: rating ? Number(rating) : null };
      state.page = 1;
      setActiveChip(chip);
      fetchReviews(false);
    });
  });

  if (loadMoreBtn) {
    loadMoreBtn.addEventListener('click', function () {
      if (state.loading) return;
      if (state.page >= state.totalPages) return;
      state.page += 1;
      fetchReviews(true);
    });
  }

  // Lightbox close handlers
  root.addEventListener('click', function (event) {
    var target = event.target;
    if (target && target.closest && target.closest('[data-review-lightbox-close]')) {
      closeLightbox();
    }
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') closeLightbox();
  });

  // Initial load
  fetchReviews(false);
})();
