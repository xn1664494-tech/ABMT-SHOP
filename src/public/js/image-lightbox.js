(function () {
  'use strict';

  if (window.__abmtLightboxInstalled) return;
  window.__abmtLightboxInstalled = true;

  var dialog = null;
  var image = null;

  function ensureDialog() {
    if (dialog) return dialog;

    dialog = document.createElement('dialog');
    dialog.className = 'abmt-lightbox';
    dialog.setAttribute('aria-label', 'Xem ảnh bằng chứng');

    image = document.createElement('img');
    image.className = 'abmt-lightbox-img';
    image.alt = 'Ảnh bằng chứng';

    var close = document.createElement('button');
    close.type = 'button';
    close.className = 'abmt-lightbox-close';
    close.setAttribute('aria-label', 'Đóng');
    close.innerHTML = '&times;';
    close.addEventListener('click', function () {
      if (typeof dialog.close === 'function') dialog.close();
    });

    dialog.appendChild(image);
    dialog.appendChild(close);
    dialog.addEventListener('click', function (event) {
      if (event.target === dialog && typeof dialog.close === 'function') dialog.close();
    });
    dialog.addEventListener('cancel', function () {
      if (typeof dialog.close === 'function') dialog.close();
    });

    document.body.appendChild(dialog);
    return dialog;
  }

  document.addEventListener('click', function (event) {
    var trigger = event.target.closest('[data-lightbox]');
    if (!trigger) return;

    var href = trigger.getAttribute('href') || '';
    if (!href || href === '#') return;

    event.preventDefault();
    ensureDialog();
    image.setAttribute('src', href);
    if (typeof dialog.showModal === 'function') {
      dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  });
})();
