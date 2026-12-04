(function () {
  'use strict';
  if (!window.FormDraft) return;
  var form = document.getElementById('checkoutForm');
  if (!form) return;
  form.addEventListener('checkout:success', function () {
    window.FormDraft.clearForm(form);
  });
})();
