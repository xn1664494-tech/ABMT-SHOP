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

  function selectedRating() {
    var checked = form.querySelector('.review-star-input:checked');
    return checked ? Number(checked.value) : 0;
  }

  function paintStars(activeValue) {
    starLabels.forEach(function (label) {
      var value = Number(label.getAttribute('data-star')) || 0;
      var active = value <= activeValue;
      label.classList.toggle('is-active', active);
      label.classList.toggle('is-hover', false);
    });
  }

  function updateHint(value, isHover) {
    if (!hint) return;
    if (!value) {
      hint.textContent = 'Chọn từ 1 đến 5 sao.';
      return;
    }
    var label = ratingLabels[value] || '';
    hint.textContent = (isHover ? 'Xem trước: ' : 'Bạn đã chọn: ') + value + ' sao - ' + label + '.';
  }

  function syncFromChecked() {
    var value = selectedRating();
    paintStars(value);
    updateHint(value, false);
  }

  starInputs.forEach(function (input) {
    input.addEventListener('change', function () {
      syncFromChecked();
      showRatingError('');
      showError('');
    });
    input.addEventListener('focus', function () {
      syncFromChecked();
    });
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
    label.addEventListener('mouseleave', function () {
      syncFromChecked();
    });
  });

  function updateCounter() {
    if (!counter || !commentInput) return;
    var len = String(commentInput.value || '').length;
    counter.textContent = len + '/1000';
  }
  if (commentInput) {
    commentInput.addEventListener('input', updateCounter);
    updateCounter();
  }

  function clearPreview() {
    if (!preview) return;
    while (preview.firstChild) preview.removeChild(preview.firstChild);
  }

  function renderPreview(files) {
    clearPreview();
    if (!preview || !files || !files.length) return;
    Array.prototype.forEach.call(files, function (file) {
      var wrap = document.createElement('div');
      wrap.className = 'review-preview-item';
      var type = String(file.type || '');
      if (type.indexOf('image/') === 0) {
        var img = document.createElement('img');
        img.className = 'review-preview-media';
        img.alt = 'Xem trước ảnh';
        img.src = URL.createObjectURL(file);
        img.onload = function () { URL.revokeObjectURL(img.src); };
        wrap.appendChild(img);
      } else if (type.indexOf('video/') === 0) {
        var video = document.createElement('video');
        video.className = 'review-preview-media';
        video.controls = true;
        video.preload = 'metadata';
        video.src = URL.createObjectURL(file);
        wrap.appendChild(video);
      } else {
        var name = document.createElement('span');
        name.className = 'review-preview-name';
        name.textContent = file.name || 'Tệp';
        wrap.appendChild(name);
      }
      var meta = document.createElement('span');
      meta.className = 'review-preview-meta';
      var sizeMb = (Number(file.size) || 0) / (1024 * 1024);
      meta.textContent = (file.name || 'Tệp') + ' (' + sizeMb.toFixed(1) + ' MB)';
      wrap.appendChild(meta);
      preview.appendChild(wrap);
    });
  }

  if (mediaInput) {
    mediaInput.addEventListener('change', function () {
      renderPreview(mediaInput.files);
      showError('');
    });
  }

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    showError('');
    showRatingError('');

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
        } else {
          showError(message);
        }
        return;
      }

      if (window.FormDraft && typeof window.FormDraft.clearForm === 'function') {
        window.FormDraft.clearForm(form);
      }
      try {
        var payload = { type: 'success', message: 'Gửi đánh giá thành công.' };
        sessionStorage.setItem('abmt.flash', JSON.stringify(payload));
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
