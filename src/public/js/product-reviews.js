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
  var confirmDialog = root.querySelector('[data-review-confirm]');
  var confirmText = root.querySelector('[data-review-confirm-text]');
  var confirmTitle = document.getElementById('pdp-review-confirm-title');
  var confirmSubmit = root.querySelector('[data-review-confirm-submit]');
  var confirmCancel = root.querySelector('[data-review-confirm-cancel]');

  var REACTION_TYPES = ['👍', '❤️', '😂', '😮', '😢'];
  var confirmState = null;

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

  function serverMessage(error, fallback) {
    if (!error) return fallback;
    if (error.message) return String(error.message);
    if (error.error) return String(error.error);
    if (error.data && (error.data.message || error.data.error)) return String(error.data.message || error.data.error);
    return fallback;
  }

  function profanityViolations(error) {
    if (!error) return [];
    if (Array.isArray(error.violations)) return error.violations.map(String);
    if (error.data && Array.isArray(error.data.violations)) return error.data.violations.map(String);
    var details = (error.details || (error.data && error.data.details) || []) || [];
    for (var i = 0; i < details.length; i += 1) {
      if (details[i] && Array.isArray(details[i].violations)) return details[i].violations.map(String);
    }
    return [];
  }

  function profanityMessage(error, subject) {
    var words = profanityViolations(error).map(function (word) { return '«' + word + '»'; }).join(', ');
    var label = subject || 'Bình luận';
    if (!words) return serverMessage(error, label + ' chứa từ ngữ không phù hợp. Vui lòng chỉnh sửa rồi gửi lại.');
    return label + ' chứa từ ngữ không phù hợp: ' + words + '. Vui lòng chỉnh sửa rồi gửi lại.';
  }

  function errorCode(error) {
    return (error && (error.code || (error.data && error.data.code))) || '';
  }

  function makeTrashIcon() {
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '18');
    svg.setAttribute('height', '18');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v5"/><path d="M14 11v5"/>';
    return svg;
  }

  function openConfirm(state, title, message) {
    confirmState = state;
    if (confirmTitle) confirmTitle.textContent = title || 'Xóa nội dung?';
    if (confirmText) confirmText.textContent = message || 'Bạn có chắc muốn xóa nội dung này không? Hành động này không thể hoàn tác.';
    if (!confirmDialog) return;
    if (typeof confirmDialog.showModal === 'function') confirmDialog.showModal();
    else confirmDialog.hidden = false;
  }

  function closeConfirm() {
    confirmState = null;
    if (!confirmDialog) return;
    if (typeof confirmDialog.close === 'function') confirmDialog.close();
    else confirmDialog.hidden = true;
  }

  function refreshReviews() {
    state.page = 1;
    fetchReviews(false);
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
    var video = root.querySelector('[data-review-lightbox-video]');
    if (!box || !img) return;
    if (video) {
      video.pause();
      video.hidden = true;
      video.removeAttribute('src');
    }
    img.hidden = false;
    img.src = src;
    box.hidden = false;
    box.setAttribute('aria-hidden', 'false');
  }

  function openVideoLightbox(src) {
    var box = root.querySelector('[data-review-lightbox]');
    var img = root.querySelector('[data-review-lightbox-img]');
    var video = root.querySelector('[data-review-lightbox-video]');
    if (!box || !video) return;
    if (img) { img.src = ''; img.hidden = true; }
    video.src = src;
    video.hidden = false;
    box.hidden = false;
    box.setAttribute('aria-hidden', 'false');
    var play = video.play();
    if (play && typeof play.catch === 'function') play.catch(function () {});
  }

  function closeLightbox() {
    var box = root.querySelector('[data-review-lightbox]');
    var img = root.querySelector('[data-review-lightbox-img]');
    var video = root.querySelector('[data-review-lightbox-video]');
    if (!box) return;
    box.hidden = true;
    box.setAttribute('aria-hidden', 'true');
    if (img) { img.src = ''; img.hidden = false; }
    if (video) {
      video.pause();
      video.hidden = true;
      video.removeAttribute('src');
    }
  }

  function renderReply(reply, reviewId) {
    var row = document.createElement('div');
    row.className = 'pdp-review-reply' + (reply.isAdmin ? ' is-admin' : '');
    row.setAttribute('data-review-reply-id', reply.id || '');

    var top = document.createElement('div');
    top.className = 'pdp-review-reply-top';
    var author = document.createElement('strong');
    author.className = 'pdp-review-reply-author';
    author.textContent = reply.authorName || 'Người dùng';
    top.appendChild(author);

    if (reply.isAdmin) {
      var admin = document.createElement('span');
      admin.className = 'pdp-review-admin-badge';
      admin.textContent = 'Admin';
      top.appendChild(admin);
    }

    if (reply.createdAt) {
      var date = document.createElement('time');
      date.className = 'pdp-review-reply-date';
      date.textContent = formatDate(reply.createdAt);
      date.setAttribute('datetime', String(reply.createdAt));
      top.appendChild(date);
    }

    if (reply.canDelete) {
      var removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'pdp-review-reply-delete';
      removeBtn.setAttribute('aria-label', 'Xóa phản hồi');
      removeBtn.title = 'Xóa phản hồi';
      removeBtn.appendChild(makeTrashIcon());
      removeBtn.addEventListener('click', function () {
        openConfirm(
          { type: 'reply', reviewId: reviewId, replyId: reply.id },
          'Xóa phản hồi?',
          'Bạn có chắc muốn xóa phản hồi này không?'
        );
      });
      top.appendChild(removeBtn);
    }

    var content = document.createElement('p');
    content.className = 'pdp-review-reply-content';
    content.textContent = reply.content || '';

    row.appendChild(top);
    row.appendChild(content);
    return row;
  }

  function renderItem(item) {
    var article = document.createElement('article');
    article.className = 'pdp-review-item';
    article.setAttribute('data-review-id', item.id || '');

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
    var purchased = document.createElement('span');
    purchased.className = 'pdp-review-purchased';
    purchased.textContent = 'Đã mua hàng';
    authorBlock.appendChild(author);
    authorBlock.appendChild(purchased);

    var side = document.createElement('div');
    side.className = 'pdp-review-aside';
    var stars = document.createElement('span');
    stars.className = 'pdp-review-item-stars';
    var rating = Number(item.rating) || 0;
    stars.setAttribute('aria-label', rating + ' trên 5 sao');
    for (var s = 1; s <= 5; s++) stars.appendChild(makeStarSvg(s <= rating));
    var date = document.createElement('time');
    date.className = 'pdp-review-date';
    date.textContent = formatDate(item.createdAt);
    if (item.createdAt) date.setAttribute('datetime', String(item.createdAt));
    side.appendChild(stars);
    side.appendChild(date);

    head.appendChild(avatar);
    head.appendChild(authorBlock);
    head.appendChild(side);

    if (item.canDelete) {
      var removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'pdp-review-delete';
      removeBtn.setAttribute('aria-label', 'Xóa bình luận');
      removeBtn.title = 'Xóa bình luận';
      removeBtn.appendChild(makeTrashIcon());
      removeBtn.addEventListener('click', function () {
        openConfirm(
          { type: 'review', reviewId: item.id },
          'Xóa bình luận?',
          'Bạn có chắc muốn xóa bình luận này không? Ảnh, video, reaction và phản hồi kèm theo cũng sẽ bị xóa.'
        );
      });
      article.appendChild(removeBtn);
    }

    article.appendChild(head);

    var metaParts = [];
    if (item.variantColor) metaParts.push('Màu ' + item.variantColor);
    if (item.variantSize) metaParts.push('Size ' + item.variantSize);
    if (metaParts.length) {
      var meta = document.createElement('p');
      meta.className = 'pdp-review-variant pdp-review-variant-chip';
      meta.textContent = metaParts.join(' · ');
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
          var videoBtn = document.createElement('button');
          videoBtn.type = 'button';
          videoBtn.className = 'pdp-review-media-thumb pdp-review-media-video-thumb';
          videoBtn.setAttribute('aria-label', 'Phát video đánh giá');
          var video = document.createElement('video');
          video.className = 'pdp-review-media-video';
          video.preload = 'metadata';
          video.muted = true;
          video.src = m.url;
          var badge = document.createElement('span');
          badge.className = 'pdp-review-play-badge';
          badge.textContent = 'Phát';
          videoBtn.appendChild(video);
          videoBtn.appendChild(badge);
          videoBtn.addEventListener('click', function () { openVideoLightbox(m.url); });
          mediaWrap.appendChild(videoBtn);
        }
      });
      if (mediaWrap.children.length) article.appendChild(mediaWrap);
    }

    // Khu vực reaction + phản hồi 1 cấp.
    var reactionWrap = document.createElement('div');
    reactionWrap.className = 'pdp-review-reactions';
    reactionWrap.setAttribute('aria-label', 'Cảm xúc cho bình luận');
    var reactionCounts = item.reactionCounts || item.reactions || {};
    REACTION_TYPES.forEach(function (type) {
      var reactionBtn = document.createElement('button');
      reactionBtn.type = 'button';
      reactionBtn.className = 'pdp-review-reaction' + (item.userReaction === type ? ' is-active' : '');
      reactionBtn.setAttribute('data-reaction-type', type);
      reactionBtn.setAttribute('aria-pressed', item.userReaction === type ? 'true' : 'false');
      reactionBtn.setAttribute('aria-label', 'Reaction ' + type);
      var emoji = document.createElement('span');
      emoji.className = 'pdp-review-reaction-emoji';
      emoji.textContent = type;
      var count = document.createElement('span');
      count.className = 'pdp-review-reaction-count';
      count.textContent = String(Number(reactionCounts[type]) || 0);
      reactionBtn.appendChild(emoji);
      reactionBtn.appendChild(count);
      reactionBtn.addEventListener('click', function () { toggleReaction(item, type, article); });
      reactionWrap.appendChild(reactionBtn);
    });
    article.appendChild(reactionWrap);

    var reactionFeedback = document.createElement('p');
    reactionFeedback.className = 'pdp-review-inline-error';
    reactionFeedback.setAttribute('data-review-reaction-error', '');
    reactionFeedback.hidden = true;
    article.appendChild(reactionFeedback);

    var replies = Array.isArray(item.replies) ? item.replies : [];
    var repliesWrap = document.createElement('div');
    repliesWrap.className = 'pdp-review-replies';
    if (replies.length) {
      var repliesTitle = document.createElement('p');
      repliesTitle.className = 'pdp-review-replies-title';
      repliesTitle.textContent = 'Phản hồi (' + replies.length + ')';
      repliesWrap.appendChild(repliesTitle);
    }
    replies.forEach(function (reply) { repliesWrap.appendChild(renderReply(reply, item.id)); });
    article.appendChild(repliesWrap);

    var replyOpenBtn = document.createElement('button');
    replyOpenBtn.type = 'button';
    replyOpenBtn.className = 'pdp-review-reply-toggle';
    replyOpenBtn.textContent = 'Phản hồi';
    article.appendChild(replyOpenBtn);

    var replyForm = document.createElement('form');
    replyForm.className = 'pdp-review-reply-form';
    replyForm.hidden = true;
    var replyTextarea = document.createElement('textarea');
    replyTextarea.className = 'input pdp-review-reply-input';
    replyTextarea.maxLength = 500;
    replyTextarea.rows = 2;
    replyTextarea.placeholder = 'Viết phản hồi...';
    var replyError = document.createElement('p');
    replyError.className = 'pdp-review-inline-error';
    replyError.hidden = true;
    var replyActions = document.createElement('div');
    replyActions.className = 'pdp-review-reply-actions';
    var replyCancel = document.createElement('button');
    replyCancel.type = 'button';
    replyCancel.className = 'btn btn-ghost';
    replyCancel.textContent = 'Hủy';
    var replySubmit = document.createElement('button');
    replySubmit.type = 'submit';
    replySubmit.className = 'btn btn-primary';
    replySubmit.textContent = 'Gửi';
    replyActions.appendChild(replyCancel);
    replyActions.appendChild(replySubmit);
    replyForm.appendChild(replyTextarea);
    replyForm.appendChild(replyError);
    replyForm.appendChild(replyActions);
    article.appendChild(replyForm);

    replyOpenBtn.addEventListener('click', function () {
      replyForm.hidden = !replyForm.hidden;
      if (!replyForm.hidden) replyTextarea.focus();
    });
    replyCancel.addEventListener('click', function () { replyForm.hidden = true; replyError.hidden = true; });
    replyTextarea.addEventListener('input', function () { replyError.hidden = true; replyError.textContent = ''; replyTextarea.classList.remove('is-invalid'); });
    replyForm.addEventListener('submit', function (event) {
      event.preventDefault();
      var content = String(replyTextarea.value || '').trim();
      if (!content) { replyError.textContent = 'Vui lòng nhập nội dung phản hồi.'; replyError.hidden = false; return; }
      if (content.length > 500) { replyError.textContent = 'Phản hồi tối đa 500 ký tự'; replyError.hidden = false; return; }
      var client = window.ABMT && window.ABMT.api;
      if (!client) return;
      replySubmit.disabled = true;
      client.post('/api/reviews/' + encodeURIComponent(item.id) + '/replies', { content: content })
        .then(refreshReviews)
        .catch(function (error) {
          var message = errorCode(error) === 'PROFANITY' ? profanityMessage(error, 'Phản hồi') : serverMessage(error, 'Không thể gửi phản hồi. Vui lòng thử lại.');
          replyError.textContent = message;
          replyError.hidden = false;
          if (errorCode(error) === 'PROFANITY') {
            replyTextarea.classList.add('is-invalid');
            replyTextarea.focus();
          }
        })
        .finally(function () { replySubmit.disabled = false; });
    });

    return article;
  }

  function toggleReaction(item, type, article) {
    var errorEl = article.querySelector('[data-review-reaction-error]');
    if (errorEl) { errorEl.hidden = true; errorEl.textContent = ''; }
    if (!item.isLoggedIn) {
      if (errorEl) { errorEl.textContent = 'Vui lòng đăng nhập để reaction.'; errorEl.hidden = false; }
      return;
    }
    var client = window.ABMT && window.ABMT.api;
    if (!client) return;
    var url = '/api/reviews/' + encodeURIComponent(item.id) + '/reactions';
    var request = item.userReaction === type ? client.delete(url) : client.post(url, { type: type });
    Promise.resolve(request).then(refreshReviews).catch(function (error) {
      if (errorEl) { errorEl.textContent = serverMessage(error, 'Không thể cập nhật reaction.'); errorEl.hidden = false; }
    });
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

  function removeRenderedReview(reviewId) {
    if (!listEl) return;
    var articles = listEl.querySelectorAll('.pdp-review-item');
    Array.prototype.forEach.call(articles, function (article) {
      if (article.getAttribute('data-review-id') === String(reviewId)) {
        if (article.parentNode) article.parentNode.removeChild(article);
      }
    });
  }

  if (confirmCancel) confirmCancel.addEventListener('click', closeConfirm);
  if (confirmSubmit) {
    confirmSubmit.addEventListener('click', function () {
      if (!confirmState) return;
      var client = window.ABMT && window.ABMT.api;
      if (!client) return;
      var pending = confirmState;
      confirmSubmit.disabled = true;

      var request;
      if (pending.type === 'review') {
        request = client.delete('/api/reviews/' + encodeURIComponent(pending.reviewId));
      } else if (pending.type === 'reply') {
        request = client.delete(
          '/api/reviews/' + encodeURIComponent(pending.reviewId) + '/replies/' + encodeURIComponent(pending.replyId)
        );
      } else {
        closeConfirm();
        return;
      }

      Promise.resolve(request).then(function (response) {
        var body = response || {};
        var data = body.data || body || {};
        if (pending.type === 'review') {
          removeRenderedReview(pending.reviewId);
          if (data.summary) renderSummary(data.summary);
        } else {
          return refreshReviews();
        }
        closeConfirm();
      }).catch(function (error) {
        if (confirmText) confirmText.textContent = serverMessage(error, 'Không thể xóa. Vui lòng thử lại.');
      }).finally(function () { confirmSubmit.disabled = false; });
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
