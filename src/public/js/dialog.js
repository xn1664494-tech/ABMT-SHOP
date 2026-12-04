(function () {
  'use strict';

  var dialogs = document.querySelectorAll('dialog');
  if (!dialogs.length) return;

  function syncScrollLock() {
    var anyOpen = false;
    var all = document.querySelectorAll('dialog[open]');
    for (var i = 0; i < all.length; i += 1) {
      if (all[i].open) {
        anyOpen = true;
        break;
      }
    }
    document.body.classList.toggle('no-scroll', anyOpen);
  }

  function focusFirstField(dialog) {
    if (!dialog.open) return;
    if (dialog.contains(document.activeElement)) return;

    var first = dialog.querySelector(
      'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
    );
    if (!first) return;
    try {
      first.focus();
    } catch (error) {
      /* mot so trinh duyet chan focus bang script - bo qua. */
    }
  }

  Array.prototype.forEach.call(dialogs, function (dialog) {
    dialog.addEventListener('toggle', function () {
      focusFirstField(dialog);
      syncScrollLock();
    });
    dialog.addEventListener('close', syncScrollLock);
    // Dong bo cho truong hop dialog da mo san khi script chay.
    if (dialog.open) focusFirstField(dialog);
  });

  syncScrollLock();
})();
