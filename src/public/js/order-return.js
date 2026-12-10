(function () {
  'use strict';

  var form = document.getElementById('returnRequestForm');
  if (!form) return;

  var orderCode = form.getAttribute('data-order-code') || '';
  var maxImages = parseInt(form.getAttribute('data-max-images'), 10) || 6;
  var maxBytes = parseInt(form.getAttribute('data-max-bytes'), 10) || 5 * 1024 * 1024;
  var draftKey = 'abmt:return-draft:' + orderCode;

  var description = form.querySelector('[data-description]');
  var descriptionCounter = form.querySelector('[data-description-counter]');
  var descriptionError = form.querySelector('[data-description-error]');
  var reasonError = form.querySelector('[data-reason-error]');
  var imagesError = form.querySelector('[data-images-error]');
  var formError = form.querySelector('[data-form-error]');
  var submitButton = form.querySelector('[data-return-submit]');
  var imageAdd = form.querySelector('[data-image-add]');
  var imageInput = form.querySelector('[data-image-input]');
  var imageGrid = form.querySelector('[data-image-grid]');
  var imageCount = form.querySelector('[data-image-count]');
  var progress = form.querySelector('[data-upload-progress]');
  var progressBar = form.querySelector('[data-upload-bar]');
  var progressText = form.querySelector('[data-upload-text]');
  var template = document.getElementById('returnImageTemplate');

  var uploadedImages = [];
  var uploading = false;
  var submitted = false;

  var MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

  function notify(message, type) {
    var t = window.ABMT && window.ABMT.toast ? window.ABMT.toast : null;
    if (!t) return;
    if (type === 'error' && typeof t.error === 'function') t.error(message);
    else if (type === 'success' && typeof t.success === 'function') t.success(message);
    else if (typeof t.info === 'function') t.info(message);
  }

  function getCookie(name) {
    var match = document.cookie.match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
    return match ? decodeURIComponent(match[1]) : '';
  }

  function fetchCsrfToken() {
    var cookieToken = getCookie('csrfToken');
    if (cookieToken) return Promise.resolve(cookieToken);
    return fetch('/api/auth/csrf', {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    })
      .then(function (response) {
        return response.ok ? response.json() : null;
      })
      .then(function (data) {
        return data && data.data && data.data.csrfToken ? data.data.csrfToken : '';
      })
      .catch(function () { return ''; });
  }

  function selectedReasonCode() {
    var checked = form.querySelector('input[name="reasonCode"]:checked');
    return checked ? checked.value : '';
  }

  function descriptionText() {
    return String((description && description.value) || '').trim();
  }

  function showFieldError(node, message) {
    if (!node) return;
    node.textContent = message || '';
    node.hidden = !message;
  }

  function updateCounter() {
    if (!descriptionCounter) return;
    var length = String((description && description.value) || '').length;
    descriptionCounter.textContent = length + '/2000';
  }

  function updateImageCount() {
    if (imageCount) imageCount.textContent = uploadedImages.length + '/' + maxImages;
    if (imageAdd) imageAdd.disabled = uploading || uploadedImages.length >= maxImages;
  }

  function validate(silent) {
    var reasonCode = selectedReasonCode();
    var text = descriptionText();
    var imagesOk = uploadedImages.length >= 1 && uploadedImages.length <= maxImages;
    var descriptionOk = text.length >= 10;

    if (!silent) {
      showFieldError(reasonError, reasonCode ? '' : 'Vui lòng chọn lý do hoàn trả.');
      showFieldError(
        descriptionError,
        descriptionOk
          ? ''
          : (text.length === 0
            ? 'Vui lòng mô tả chi tiết tình trạng sản phẩm (tối thiểu 10 ký tự).'
            : 'Mô tả chi tiết phải có ít nhất 10 ký tự.'),
      );
      showFieldError(
        imagesError,
        imagesOk
          ? ''
          : (uploadedImages.length === 0
            ? 'Vui lòng thêm ít nhất 1 ảnh bằng chứng.'
            : 'Chỉ được thêm tối đa ' + maxImages + ' ảnh.'),
      );
    }

    var valid = Boolean(reasonCode) && descriptionOk && imagesOk && !uploading;
    if (submitButton) {
      submitButton.disabled = !!uploading || !!submitted;
      submitButton.setAttribute('aria-disabled', valid ? 'false' : 'true');
      submitButton.classList.toggle('is-incomplete', !valid);
    }
    return valid;
  }

  function saveDraft() {
    try {
      window.localStorage.setItem(draftKey, JSON.stringify({
        savedAt: Date.now(),
        reasonCode: selectedReasonCode(),
        reason: description ? description.value : '',
        images: uploadedImages,
      }));
    } catch (error) {
      // localStorage có thể bị chặn; bỏ qua.
    }
  }

  function clearDraft() {
    try {
      window.localStorage.removeItem(draftKey);
    } catch (error) {
      // ignore
    }
  }

  function removeImage(url) {
    uploadedImages = uploadedImages.filter(function (item) { return item !== url; });
    renderImages();
    saveDraft();
    validate(true);
    updateImageCount();
  }

  function renderImages() {
    if (!imageGrid) return;
    imageGrid.textContent = '';
    uploadedImages.slice(0, maxImages).forEach(function (url) {
      if (!template || !template.content) return;
      var fragment = template.content.cloneNode(true);
      var link = fragment.querySelector('[data-lightbox]');
      var img = fragment.querySelector('[data-image-thumb]');
      var remove = fragment.querySelector('[data-image-remove]');
      if (link) link.setAttribute('href', url);
      if (img) {
        img.setAttribute('src', url);
        img.setAttribute('loading', 'lazy');
      }
      if (remove) {
        remove.addEventListener('click', function () { removeImage(url); });
      }
      imageGrid.appendChild(fragment);
    });
    updateImageCount();
  }

  function resetProgress() {
    if (progress) progress.hidden = true;
    if (progressBar) progressBar.style.width = '0%';
  }

  function setProgress(percent, label) {
    if (progress) progress.hidden = false;
    if (progressBar) progressBar.style.width = Math.max(0, Math.min(100, percent)) + '%';
    if (progressText) progressText.textContent = label || 'Đang tải ảnh…';
  }

  function readErrorMessage(xhr) {
    try {
      var data = JSON.parse(xhr.responseText);
      return data && (data.message || data.error) ? (data.message || data.error) : '';
    } catch (error) {
      return '';
    }
  }

  function uploadFile(file) {
    return new Promise(function (resolve, reject) {
      fetchCsrfToken().then(function (token) {
        var xhr = new XMLHttpRequest();
        xhr.open('POST', '/api/orders/' + encodeURIComponent(orderCode) + '/return/images', true);
        xhr.withCredentials = true;
        if (token) xhr.setRequestHeader('X-CSRF-Token', token);
        xhr.setRequestHeader('Accept', 'application/json');

        xhr.upload.addEventListener('progress', function (event) {
          if (!event.lengthComputable) return;
          var percent = Math.round((event.loaded / event.total) * 100);
          setProgress(percent, 'Đang tải ảnh… ' + percent + '%');
        });

        xhr.onload = function () {
          if (xhr.status >= 200 && xhr.status < 300) {
            try {
              var data = JSON.parse(xhr.responseText);
              var url = data && data.data && data.data.url;
              if (!url) return reject(new Error('Máy chủ không trả về đường dẫn ảnh.'));
              return resolve(url);
            } catch (error) {
              return reject(new Error('Phản hồi tải ảnh không hợp lệ.'));
            }
          }
          reject(new Error(readErrorMessage(xhr) || 'Không tải được ảnh, vui lòng thử lại.'));
        };
        xhr.onerror = function () {
          reject(new Error('Không kết nối được tới máy chủ.'));
        };
        xhr.ontimeout = function () {
          reject(new Error('Tải ảnh quá lâu, vui lòng thử lại.'));
        };

        var body = new FormData();
        body.append('image', file);
        xhr.send(body);
      }).catch(reject);
    });
  }

  function handleFiles(files) {
    var list = Array.prototype.slice.call(files || []);
    if (!list.length || uploading) return;

    var remaining = maxImages - uploadedImages.length;
    if (remaining <= 0) {
      showFieldError(imagesError, 'Chỉ được thêm tối đa ' + maxImages + ' ảnh.');
      return;
    }

    var queue = list.slice(0, remaining);
    if (list.length > remaining) {
      showFieldError(imagesError, 'Chỉ được thêm tối đa ' + maxImages + ' ảnh.');
    } else {
      showFieldError(imagesError, '');
    }

    uploading = true;
    updateImageCount();
    validate(true);

    (async function run() {
      for (var i = 0; i < queue.length; i += 1) {
        var file = queue[i];
        if (MIME_TYPES.indexOf(file.type) === -1) {
          showFieldError(imagesError, 'Chỉ chấp nhận ảnh JPG, PNG hoặc WEBP.');
          continue;
        }
        if (file.size > maxBytes) {
          showFieldError(imagesError, 'Ảnh "' + file.name + '" vượt quá dung lượng cho phép.');
          continue;
        }
        try {
          var url = await uploadFile(file);
          uploadedImages.push(url);
          renderImages();
          saveDraft();
        } catch (error) {
          showFieldError(imagesError, (error && error.message) || 'Không tải được ảnh.');
          notify((error && error.message) || 'Không tải được ảnh.', 'error');
        }
      }
      uploading = false;
      resetProgress();
      updateImageCount();
      validate(true);
    })();
  }

  function restoreDraft() {
    var raw = '';
    try {
      raw = window.localStorage.getItem(draftKey) || '';
    } catch (error) {
      raw = '';
    }
    if (!raw) {
      updateCounter();
      updateImageCount();
      validate(true);
      return;
    }
    try {
      var draft = JSON.parse(raw);
      var savedAt = draft && Number(draft.savedAt) || 0;
      if (!savedAt || savedAt + 5 * 60 * 1000 < Date.now()) {
        clearDraft();
        updateCounter();
        updateImageCount();
        validate(true);
        return;
      }
      if (draft && typeof draft.reason === 'string' && description) {
        description.value = draft.reason.slice(0, 2000);
      }
      if (draft && Array.isArray(draft.images)) {
        uploadedImages = draft.images.filter(function (url) {
          return typeof url === 'string' && url.indexOf('/uploads/returns/' + orderCode + '/') === 0;
        }).slice(0, maxImages);
      }
      if (draft && draft.reasonCode) {
        var radio = form.querySelector('input[name="reasonCode"][value="' + draft.reasonCode + '"]');
        if (radio) radio.checked = true;
      }
    } catch (error) {
      // Dữ liệu nháp hỏng: bỏ qua và bắt đầu mới.
    }
    updateCounter();
    renderImages();
    validate(true);
  }

  if (description) {
    description.addEventListener('input', function () {
      updateCounter();
      showFieldError(descriptionError, '');
      saveDraft();
      validate(true);
    });
  }

  form.addEventListener('change', function (event) {
    if (event.target && event.target.name === 'reasonCode') {
      showFieldError(reasonError, '');
      saveDraft();
      validate(true);
    }
  });

  if (imageAdd && imageInput) {
    imageAdd.addEventListener('click', function () {
      if (uploading || uploadedImages.length >= maxImages) return;
      imageInput.click();
    });
    imageInput.addEventListener('change', function () {
      handleFiles(imageInput.files);
      imageInput.value = '';
    });
  }

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    if (submitted) return;
    if (!validate(false)) {
      var firstError = form.querySelector('.return-field-error:not([hidden])');
      if (firstError && typeof firstError.scrollIntoView === 'function') {
        firstError.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }

    var api = window.ABMT && window.ABMT.api ? window.ABMT.api : null;
    if (!api) {
      showFieldError(formError, 'Không thể gửi yêu cầu, vui lòng tải lại trang.');
      return;
    }

    var payload = {
      reasonCode: selectedReasonCode(),
      reason: descriptionText(),
      images: uploadedImages.slice(),
    };

    submitted = true;
    if (submitButton) submitButton.textContent = 'Đang gửi…';
    showFieldError(formError, '');

    var request = function () {
      return api.post('/api/orders/' + encodeURIComponent(orderCode) + '/return', payload);
    };
    var task = (window.ABMT && typeof window.ABMT.withButtonLock === 'function' && submitButton)
      ? window.ABMT.withButtonLock(submitButton, request)
      : request();
    if (!task) {
      submitted = false;
      if (submitButton) submitButton.textContent = 'Gửi yêu cầu hoàn trả';
      return;
    }

    Promise.resolve(task)
      .then(function () {
        clearDraft();
        if (window.FormDraft && typeof window.FormDraft.clearForm === 'function') {
          try { window.FormDraft.clearForm(form); window.FormDraft.clear('order-return-' + orderCode); } catch (e) {}
        }
        notify('Yêu cầu hoàn trả đã được gửi', 'success');
        window.location.href = '/account/orders/' + encodeURIComponent(orderCode);
      })
      .catch(function (error) {
        submitted = false;
        if (submitButton) {
          submitButton.disabled = false;
          submitButton.textContent = 'Gửi yêu cầu hoàn trả';
        }
        var message = (error && error.message) || 'Có lỗi xảy ra, vui lòng thử lại.';
        showFieldError(formError, message);
        notify(message, 'error');
      });
  });

  window.addEventListener('beforeunload', function (event) {
    if (!submitted && (descriptionText() || uploadedImages.length || selectedReasonCode())) {
      saveDraft();
    }
  });

  restoreDraft();
})();
