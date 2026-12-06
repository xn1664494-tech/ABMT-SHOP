(function () {
  'use strict';

  var button = document.querySelector('[data-scroll-top]');
  if (!button) return;

  var THRESHOLD = 300;
  var ticking = false;

  function updateVisibility() {
    ticking = false;
    var scrollTop = window.scrollY || window.pageYOffset || document.documentElement.scrollTop || 0;
    var visible = scrollTop > THRESHOLD;
    if (visible === button.classList.contains('is-visible')) return;
    button.classList.toggle('is-visible', visible);
    button.setAttribute('aria-hidden', visible ? 'false' : 'true');
  }

  function onScroll() {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(updateVisibility);
  }

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });

  button.addEventListener('click', function () {
    var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion || typeof window.scrollTo !== 'function') {
      window.scrollTo(0, 0);
      return;
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
  });

  updateVisibility();
})();
