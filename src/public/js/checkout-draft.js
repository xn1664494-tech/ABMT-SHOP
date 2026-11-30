(function () {
  'use strict';

  if (!window.FormDraft) return;
  var form = document.getElementById('checkoutForm');
  if (!form) return;

  var draft = window.FormDraft.attach(form, { key: 'checkout', ttlMinutes: 120 });

  form.addEventListener('checkout:success', function () {
    if (draft) draft.clear();
    else window.FormDraft.clear('checkout');
  });
})();
