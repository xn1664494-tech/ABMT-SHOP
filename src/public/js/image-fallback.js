(function () {
  'use strict';

  var BANNER_FALLBACK = '/images/placeholder/banner.svg';

  function isProductPhoto(img) {
    return img && img.tagName === 'IMG' && (img.hasAttribute('data-product-photo') || img.classList.contains('product-photo'));
  }

  function isBannerImage(img) {
    return img && img.tagName === 'IMG' && img.classList.contains('banner-image');
  }

  function handleBrokenImage(img) {
    if (!img || img.tagName !== 'IMG') return;

    if (isProductPhoto(img)) {
      img.classList.add('is-broken');
      return;
    }

    if (isBannerImage(img)) {
      if (img.getAttribute('data-fallback-applied') === '1') return;
      img.setAttribute('data-fallback-applied', '1');
      img.src = BANNER_FALLBACK;
    }
  }

  function handleErrorEvent(event) {
    var target = event && event.target;
    if (!target || target.tagName !== 'IMG') return;
    handleBrokenImage(target);
  }

  function scanExisting() {
    var imgs = document.querySelectorAll('img');
    for (var i = 0; i < imgs.length; i++) {
      var img = imgs[i];
      if (!img.complete) continue;
      if (img.naturalWidth === 0) {
        handleBrokenImage(img);
      }
    }
  }

  document.addEventListener('error', handleErrorEvent, true);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', scanExisting);
  } else {
    scanExisting();
  }
})();
