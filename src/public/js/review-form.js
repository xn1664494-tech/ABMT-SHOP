(function () {
  'use strict';

  var form = document.getElementById('review-form');
  if (!form) return;

  var starInputs = Array.prototype.slice.call(form.querySelectorAll('.review-star-input'));
  var starLabels = Array.prototype.slice.call(form.querySelectorAll('.review-star-label'));
  var commentInput = document.getElementById('review-comment');
  var counter = form.querySelector('[data-review-counter]');
  var mediaInput = document.getElementById('review-media');
  var preview = form.querySelector('[data-review-preview]');
  var errorBox = form.querySelector('[data-review-error]');
  var ratingError = form.querySelector('[data-rating-error]');
  var mediaError = form.querySelector('[data-media-error]');
  var commentError = form.querySelector('[data-comment-error]');
  var submitBtn = form.querySelector('[data-review-submit]');
  var hint = form.querySelector('[data-rating-hint]');

  var ratingLabels = { 1: 'Rất tệ', 2: 'Tệ', 3: 'Bình thường', 4: 'Tốt', 5: 'Tuyệt vời' };

  function getCsrfToken() {
    var match = document.cookie.match(new RegExp('(?:^|;\\s*)csrfToken=([^;]+)'));
    if (match) return Promise.resolve(match[1]);
    return fetch('/api/auth/csrf', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
      .then(function (r) { return r.json(); })
      .then(function (data) { return (data && data.data && data.data.csrfToken) || ''; })
      .catch(function () { return ''; });
  }

  function showError(message) {
    if (!errorBox) return;
    errorBox.hidden = !message;
    errorBox.textContent = message || '';
  }
  function showRatingError(message) {
    if (!ratingError) return;
    ratingError.hidden = !message;
    ratingError.textContent = message || '';
  }
  function showMediaError(message) {
    if (!mediaError) return;
    mediaError.hidden = !message;
    mediaError.textContent = message || '';
  }

  function showCommentError(message) {
    if (!commentError) return;
    commentError.hidden = !message;
    commentError.textContent = message || '';
  }

  function selectedRating() {
    var checked = form.querySelector('.review-star-input:checked');
    return checked ? Number(checked.value) : 0;
  }

  function paintStars(activeValue) {
    starLabels.forEach(function (label) {
      var value = Number(label.getAttribute('data-star')) || 0;
      label.classList.toggle('is-active', value <= activeValue);
      label.classList.toggle('is-hover', false);
    });
  }

  function updateHint(value, isHover) {
    if (!hint) return;
    if (!value) { hint.textContent = 'Chọn từ 1 đến 5 sao.'; return; }
    var label = ratingLabels[value] || '';
    hint.textContent = (isHover ? 'Xem trước: ' : 'Bạn đã chọn: ') + value + ' sao - ' + label + '.';
  }

  function syncFromChecked() {
    var value = selectedRating();
    paintStars(value);
    updateHint(value, false);
  }

  starInputs.forEach(function (input) {
    input.addEventListener('change', function () { syncFromChecked(); showRatingError(''); showError(''); });
    input.addEventListener('focus', function () { syncFromChecked(); });
  });

  starLabels.forEach(function (label) {
    var value = Number(label.getAttribute('data-star')) || 0;
    label.addEventListener('mouseenter', function () {
      paintStars(value);
      starLabels.forEach(function (l) {
        var v = Number(l.getAttribute('data-star')) || 0;
        l.classList.toggle('is-hover', v <= value && v > selectedRating());
      });
      updateHint(value, true);
    });
    label.addEventListener('mouseleave', function () { syncFromChecked(); });
  });

  function updateCounter() {
    if (!counter || !commentInput) return;
    var len = String(commentInput.value || '').length;
    counter.textContent = len + '/1000';
  }
  if (commentInput) {
    commentInput.addEventListener('input', function () {
      updateCounter();
      showCommentError('');
    });
    updateCounter();
  }

  function clearPreview() {
    if (!preview) return;
    while (preview.firstChild) preview.removeChild(preview.firstChild);
  }

  function getFiles() {
    return mediaInput && mediaInput.files ? Array.prototype.slice.call(mediaInput.files) : [];
  }

  function setFiles(files) {
    if (!mediaInput) return;
    try {
      var dt = new DataTransfer();
      files.forEach(function (f) { dt.items.add(f); });
      mediaInput.files = dt.files;
    } catch (e) {
      // Fallback: cannot programmatically set; keep original.
    }
  }

  function fileKind(file) {
    var type = String(file.type || '');
    if (type.indexOf('image/') === 0) return 'image';
    if (type.indexOf('video/') === 0) return 'video';
    return 'other';
  }

  function renderPreview() {
    clearPreview();
    var files = getFiles();
    if (!preview || !files.length) return;

    files.forEach(function (file, index) {
      var wrap = document.createElement('div');
      wrap.className = 'rv-preview-item';

      var mediaWrap = document.createElement('div');
      mediaWrap.className = 'rv-preview-media-wrap';
      var kind = fileKind(file);

      if (kind === 'image') {
        var img = document.createElement('img');
        img.className = 'rv-preview-media';
        img.alt = 'Xem trước ảnh';
        img.src = URL.createObjectURL(file);
        img.onload = function () { URL.revokeObjectURL(img.src); };
        mediaWrap.appendChild(img);
      } else if (kind === 'video') {
        var video = document.createElement('video');
        video.className = 'rv-preview-media';
        video.preload = 'metadata';
        video.muted = true;
        video.src = URL.createObjectURL(file);
        mediaWrap.appendChild(video);
        var badge = document.createElement('span');
        badge.className = 'rv-preview-badge';
        badge.textContent = 'Video';
        mediaWrap.appendChild(badge);
      } else {
        var ph = document.createElement('div');
        ph.className = 'rv-preview-media rv-preview-file';
        ph.textContent = 'Tệp';
        mediaWrap.appendChild(ph);
      }

      var removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'rv-preview-remove';
      removeBtn.setAttribute('aria-label', 'Xóa tệp ' + (file.name || ''));
      removeBtn.textContent = '×';
      removeBtn.addEventListener('click', function () {
        var current = getFiles();
        current.splice(index, 1);
        setFiles(current);
        renderPreview();
        showMediaError('');
      });
      mediaWrap.appendChild(removeBtn);
      wrap.appendChild(mediaWrap);

      var meta = document.createElement('div');
      meta.className = 'rv-preview-meta';
      var name = document.createElement('span');
      name.className = 'rv-preview-name';
      name.textContent = file.name || 'Tệp';
      var size = document.createElement('span');
      size.className = 'rv-preview-size';
      var sizeMb = (Number(file.size) || 0) / (1024 * 1024);
      size.textContent = sizeMb >= 1 ? sizeMb.toFixed(1) + ' MB' : Math.max(1, Math.round((Number(file.size) || 0) / 1024)) + ' KB';
      meta.appendChild(name);
      meta.appendChild(size);
      wrap.appendChild(meta);

      preview.appendChild(wrap);
    });
  }

  if (mediaInput) {
    mediaInput.addEventListener('change', function () {
      showMediaError('');
      renderPreview();
    });
  }

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    showError('');
    showRatingError('');
    showMediaError('');
    showCommentError('');

    var rating = selectedRating();
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      showRatingError('Vui lòng chọn số sao từ 1 đến 5.');
      var first = form.querySelector('.review-star-input');
      if (first) first.focus();
      return;
    }

    var comment = commentInput ? String(commentInput.value || '').trim() : '';
    if (comment.length > 1000) {
      showError('Nội dung đánh giá tối đa 1000 ký tự.');
      return;
    }

    var fd = new FormData(form);
    fd.set('rating', String(rating));
    fd.set('comment', comment);

    // Bỏ file rỗng (input file không chọn gì nhưng FormData vẫn gửi part rỗng).
    if (mediaInput && (!mediaInput.files || mediaInput.files.length === 0)) {
      fd.delete('media');
    }

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Đang gửi...';
    }

    getCsrfToken().then(function (csrfToken) {
      return fetch('/api/reviews', {
        method: 'POST',
        credentials: 'same-origin',
        headers: csrfToken ? { 'X-CSRF-Token': csrfToken, 'Accept': 'application/json' } : { 'Accept': 'application/json' },
        body: fd
      });
    }).then(function (res) {
      return res.json().then(function (body) { return { ok: res.ok, status: res.status, body: body }; });
    }).then(function (result) {
      var body = result.body || {};
      if (!result.ok) {
        var message = body.message || 'Không thể gửi đánh giá. Vui lòng thử lại.';
        if (body.details && body.details.length) {
          message = body.details.map(function (d) { return d.message; }).join(' ');
        }
        if (result.status === 400 && /sao/i.test(message)) {
          showRatingError(message);
        } else if (result.status === 400 && /(ảnh|video|tệp|dung lượng|định dạng|MB|KB)/i.test(message)) {
          showMediaError(message);
        } else if (result.status === 400 && /(không phù hợp|từ ngữ|bình luận)/i.test(message)) {
          showCommentError(message);
          if (commentInput) commentInput.focus();
        } else {
          showError(message);
        }
        return;
      }

      if (window.FormDraft && typeof window.FormDraft.clearForm === 'function') {
        window.FormDraft.clearForm(form);
      }
      try {
        sessionStorage.setItem('abmt.flash', JSON.stringify({ type: 'success', message: 'Gửi đánh giá thành công.' }));
      } catch (e) {}
      var back = form.querySelector('a[href]');
      var backUrl = back ? back.getAttribute('href') : '/account?tab=orders';
      window.location.href = backUrl;
    }).catch(function () {
      showError('Không thể gửi đánh giá. Vui lòng thử lại.');
    }).finally(function () {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Gửi đánh giá';
      }
    });
  });

  syncFromChecked();
})();
