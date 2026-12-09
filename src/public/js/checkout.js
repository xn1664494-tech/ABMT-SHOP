(function () {
  'use strict';

  var aList = document.getElementById('aList');
  if (!aList) {
    return;
  }

  var checkoutForm = document.getElementById('checkoutForm');
  var addressForm = document.getElementById('aForm');
  var saveAddressCheckbox = document.getElementById('checkout-save-address');
  var setDefaultCheckbox = document.getElementById('checkout-set-default');
  var addressSaveOptions = document.getElementById('checkoutAddressSaveOptions');
  var addressSaveNote = document.getElementById('checkoutSaveAddressNote');
  var isLoggedIn = !!(document.body && document.body.getAttribute('data-user-id'));
  var noteEl = document.getElementById('note');
  var noteCnt = document.getElementById('noteCnt');
  var payInfo = document.getElementById('payInfo');
  var payContainer = document.getElementById('oPay') || document;
  var submitting = false;
  var autocompleteReady = false;
  var resolving = false;

  var requirePhoneVerified = document.body && document.body.getAttribute('data-require-phone-verified') === 'true';
  var phoneVerified = document.body && document.body.getAttribute('data-phone-verified') === 'true';
  var pendingOrder = false;
  var phoneBanner = document.getElementById('phoneVerifyBanner');
  var phoneModalApi = window.ABMT && window.ABMT.phoneVerify ? window.ABMT.phoneVerify : window.ABMTPhoneVerify;

  function isPhoneNotVerifiedError(error) {
    if (!error) return false;
    var code = error.code || (error.data && error.data.code) || '';
    if (code === 'PHONE_NOT_VERIFIED') return true;
    var message = String(error.message || '');
    return /chưa xác minh số điện thoại|chua xac minh so dien thoai/i.test(message);
  }

  function recipientPhone() {
    return textValue('co-phone');
  }

  function openPhoneModal() {
    if (!phoneModalApi || typeof phoneModalApi.open !== 'function') return;
    phoneModalApi.open({ phone: recipientPhone() });
  }

  function handleUnauthorized(error) {
    if (error && (error.status === 401 || error.code === 401)) {
      var next = encodeURIComponent(window.location.pathname + window.location.search);
      window.location.replace('/login?next=' + next);
      return true;
    }
    return false;
  }

  function getAddressRadios() {
    return aList.querySelectorAll('input[name="addressId"]');
  }

  function getSelectedAddress() {
    var radios = getAddressRadios();
    for (var i = 0; i < radios.length; i += 1) {
      if (radios[i].checked) return radios[i];
    }
    return null;
  }

  function isNewAddress(radio) {
    return !radio || radio.value === '' || radio.value === 'new';
  }

  function ensureAutocomplete() {
    if (autocompleteReady || !addressForm) return;
    autocompleteReady = true;
    if (window.ABMT && window.ABMT.address && window.ABMT.address.initAutocomplete) {
      var combo = addressForm.querySelector('[data-addr-combo]');
      if (combo) window.ABMT.address.initAutocomplete(combo);
    }
  }

  function resolveNewAddress() {
    var selected = getSelectedAddress();
    var addressApi = window.ABMT && window.ABMT.address;
    if (!isNewAddress(selected) || !addressForm || !addressApi || typeof addressApi.resolveTyped !== 'function') {
      return Promise.resolve(true);
    }
    ensureAutocomplete();
    var combo = addressForm.querySelector('[data-addr-combo]');
    return combo ? addressApi.resolveTyped(combo) : Promise.resolve(true);
  }

  function syncAddressMode() {
    var selected = getSelectedAddress();
    var useNew = isNewAddress(selected);
    if (addressForm) addressForm.hidden = !useNew;
    if (useNew) ensureAutocomplete();
    syncAddressSaveOptions();
    updateRecipientPreview();
  }

  function getSavedAddressCount() {
    var saved = getAddressRadios();
    var count = 0;
    for (var i = 0; i < saved.length; i += 1) {
      if (saved[i].value && saved[i].value !== 'new') count += 1;
    }
    return count;
  }

  function syncAddressSaveOptions() {
    if (!saveAddressCheckbox || !setDefaultCheckbox) return;

    var selected = getSelectedAddress();
    var visible = isLoggedIn && isNewAddress(selected);
    var full = getSavedAddressCount() >= 3;

    if (addressSaveOptions) addressSaveOptions.hidden = !visible;
    if (addressSaveNote) addressSaveNote.hidden = !(visible && full);

    if (visible && full && saveAddressCheckbox.checked) {
      saveAddressCheckbox.checked = false;
    }

    saveAddressCheckbox.disabled = !visible || full;
    setDefaultCheckbox.disabled = !visible || !saveAddressCheckbox.checked;
  }

  function saveAddressChecked() {
    var selected = getSelectedAddress();
    return !!(
      isLoggedIn &&
      isNewAddress(selected) &&
      saveAddressCheckbox &&
      saveAddressCheckbox.checked &&
      !saveAddressCheckbox.disabled
    );
  }

  function setDefaultChecked() {
    return !!(saveAddressChecked() && setDefaultCheckbox && setDefaultCheckbox.checked && !setDefaultCheckbox.disabled);
  }

  function updateNoteCount() {
    if (!noteEl || !noteCnt) return;
    var max = Number(noteEl.maxLength) > 0 ? noteEl.maxLength : 0;
    var length = noteEl.value.length;
    noteCnt.textContent = max > 0 ? length + '/' + max : String(length);
  }

  function syncPayInfo() {
    var checked = payContainer.querySelector('input[name="paymentMethod"]:checked');
    if (!payInfo) return;
    var info = checked && checked.dataset ? checked.dataset.info : '';
    payInfo.textContent = info || '';
    payInfo.style.whiteSpace = 'pre-line';
    payInfo.hidden = !info;
  }

  function textValue(id) {
    var el = document.getElementById(id);
    return el ? String(el.value || '').trim() : '';
  }

  function updateRecipientPreview() {
    var empty = document.getElementById('shipPreviewEmpty');
    var list = document.getElementById('shipPreviewList');
    var nameEl = document.getElementById('shipPreviewName');
    var phoneEl = document.getElementById('shipPreviewPhone');
    var addrEl = document.getElementById('shipPreviewAddr');
    if (!empty || !list) return;

    var selected = getSelectedAddress();
    var name = '';
    var phone = '';
    var address = '';

    if (isNewAddress(selected)) {
      name = textValue('co-name');
      phone = textValue('co-phone');
      var ward = addressForm ? (addressForm.querySelector('[name="ward"]') || {}).value || '' : '';
      var province = addressForm ? (addressForm.querySelector('[name="province"]') || {}).value || '' : '';
      var street = textValue('co-street');
      address = [street, ward, province].filter(function (v) { return String(v || '').trim(); }).join(', ');
    } else if (selected) {
      name = selected.dataset.recipient || '';
      phone = selected.dataset.phone || '';
      address = selected.dataset.address || '';
    }

    var hasAny = !!(name || phone || address);
    empty.hidden = hasAny;
    list.hidden = !hasAny;
    if (nameEl) nameEl.textContent = name || '—';
    if (phoneEl) phoneEl.textContent = phone || '—';
    if (addrEl) addrEl.textContent = address || '—';
  }

  function getPaymentMethod() {
    var checked = payContainer.querySelector('input[name="paymentMethod"]:checked');
    return checked ? checked.value : 'cod';
  }

  function buildPayload() {
    var selected = getSelectedAddress();
    var payload = {
      note: noteEl ? noteEl.value.trim() : '',
      paymentMethod: getPaymentMethod(),
    };

    var itemInput = checkoutForm ? checkoutForm.querySelector('input[name="item"]') : null;
    if (itemInput && itemInput.value) {
      payload.item = itemInput.value;
    }

    if (isNewAddress(selected)) {
      if (!addressForm) {
        throw new Error('Thiếu thông tin địa chỉ giao hàng.');
      }
      var addressApi = window.ABMT && window.ABMT.address;
      if (!addressApi || !addressApi.validate || !addressApi.buildAddressPayload) {
        throw new Error('Không khởi tạo được biểu mẫu địa chỉ.');
      }
      if (!addressApi.validate(addressForm)) {
        throw new Error('__validation__');
      }
      payload.address = addressApi.buildAddressPayload(addressForm);
      payload.address.isDefault = setDefaultChecked();
    } else {
      payload.addressId = selected.value;
    }

    return payload;
  }

  function redirectAfterSuccess(response) {
    var checkoutForm = document.getElementById('checkoutForm');
    if (checkoutForm && window.FormDraft && typeof window.FormDraft.clearForm === 'function') {
      try { window.FormDraft.clearForm(checkoutForm); } catch (e) {}
    }
    if (checkoutForm) {
      var event = document.createEvent('Event');
      event.initEvent('checkout:success', true, true);
      checkoutForm.dispatchEvent(event);
    }
    var data = response && response.data ? response.data : response || {};
    if (window.ABMT && window.ABMT.toast) {
      window.ABMT.toast.success('Đặt hàng thành công.');
    }
    var target = data.redirectUrl || '/account';
    if (data.redirectUrl) {
      window.location.href = target;
      return;
    }
    window.setTimeout(function () {
      window.location.href = target;
    }, 450);
  }

  function warnAddressSaveFailed(error) {
    var message = 'Không thể lưu địa chỉ vào sổ địa chỉ, nhưng đơn hàng vẫn được tiếp tục.';
    if (window.ABMT && window.ABMT.toast) {
      if (typeof window.ABMT.toast.error === 'function') window.ABMT.toast.error(message);
      else if (typeof window.ABMT.toast.show === 'function') window.ABMT.toast.show(message, { type: 'error' });
    }
  }

  function saveAddressIfRequested(orderPayload) {
    if (!orderPayload || !orderPayload.address || !saveAddressChecked()) return Promise.resolve();

    var addressPayload = {};
    Object.keys(orderPayload.address).forEach(function (key) {
      addressPayload[key] = orderPayload.address[key];
    });
    addressPayload.isDefault = setDefaultChecked();

    return window.ABMT.api.post('/api/profile/addresses', addressPayload).catch(function (error) {
      warnAddressSaveFailed(error);
    });
  }

  function sendOrder(payload, button) {
    if (submitting) return;
    submitting = true;

    var request = function () {
      return window.ABMT.api.post('/api/orders', payload);
    };

    saveAddressIfRequested(payload).then(function () {
      var action = button && window.ABMT.loading
        ? window.ABMT.loading.wrap(button, request)
        : request();

      return Promise.resolve(action);
    }).then(function (response) {
      redirectAfterSuccess(response);
    }).catch(function (error) {
        submitting = false;
        if (isPhoneNotVerifiedError(error)) {
          phoneVerified = false;
          showBanner();
          pendingOrder = true;
          openPhoneModal();
          return;
        }
        if (handleUnauthorized(error)) return;
        if (window.ABMT && window.ABMT.toast) {
          window.ABMT.toast.fromError(error);
        }
      });
  }

  function showBanner() {
    if (phoneBanner && requirePhoneVerified && !phoneVerified) phoneBanner.hidden = false;
  }

  function hideBanner() {
    if (phoneBanner) phoneBanner.hidden = true;
  }

  function handleSubmit(event) {
    if (event) event.preventDefault();
    if (submitting) return;

    var agree = document.getElementById('agreePolicy');
    var agreeErr = document.getElementById('agreePolicyError');
    if (agree && !agree.checked) {
      if (agreeErr) agreeErr.textContent = 'Vui lòng đồng ý với chính sách mua bán để tiếp tục.';
      if (agree.focus) agree.focus();
      return;
    }
    if (agreeErr) agreeErr.textContent = '';

    if (resolving) return;
    resolving = true;
    resolveNewAddress().then(function () {
      resolving = false;
      if (submitting) return;

      var payload;
      try {
        payload = buildPayload();
      } catch (error) {
        if (error && error.message === '__validation__') {
          if (window.ABMT && window.ABMT.toast) {
            window.ABMT.toast.error('Vui lòng kiểm tra lại địa chỉ giao hàng.');
          }
          return;
        }
        if (window.ABMT && window.ABMT.toast) {
          window.ABMT.toast.error(error && error.message ? error.message : 'Không thể đặt hàng.');
        }
        return;
      }

      var button =
        (event && event.submitter) ||
        document.getElementById('placeOrder') ||
        (checkoutForm ? checkoutForm.querySelector('[type="submit"]') : null);

      if (requirePhoneVerified && !phoneVerified) {
        pendingOrder = true;
        openPhoneModal();
        return;
      }

      sendOrder(payload, button);
    }, function () {
      resolving = false;
    });
  }

  function onPhoneVerified(event) {
    var detail = (event && event.detail) || {};
    phoneVerified = detail.phoneVerified !== false;
    hideBanner();
    if (pendingOrder) {
      // Người dùng đã bấm "Đặt hàng" trước đó: tiếp tục đúng một lần với form hiện tại.
      pendingOrder = false;
      resolveNewAddress().then(function () {
        var payload;
        try {
          payload = buildPayload();
        } catch (error) {
          if (window.ABMT && window.ABMT.toast) {
            window.ABMT.toast.error(error && error.message && error.message !== '__validation__'
              ? error.message
              : 'Vui lòng kiểm tra lại địa chỉ giao hàng.');
          }
          return;
        }
        sendOrder(payload, document.getElementById('placeOrder'));
      });
      return;
    }
    if (window.ABMT && window.ABMT.toast) {
      window.ABMT.toast.success('Đã xác minh, bạn có thể đặt hàng.');
    }
  }

  aList.addEventListener('change', function (event) {
    if (event.target && event.target.name === 'addressId') {
      syncAddressMode();
    }
  });

  if (saveAddressCheckbox) {
    saveAddressCheckbox.addEventListener('change', syncAddressSaveOptions);
  }
  if (setDefaultCheckbox) {
    setDefaultCheckbox.addEventListener('change', syncAddressSaveOptions);
  }

  if (noteEl) {
    noteEl.addEventListener('input', updateNoteCount);
    updateNoteCount();
  }

  payContainer.addEventListener('change', function (event) {
    if (event.target && event.target.name === 'paymentMethod') {
      syncPayInfo();
    }
  });

  if (addressForm) {
    addressForm.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') event.preventDefault();
    });
    addressForm.addEventListener('input', function () {
      updateRecipientPreview();
    });
    addressForm.addEventListener('change', function () {
      updateRecipientPreview();
    });
    addressForm.addEventListener('address:selected', function () {
      updateRecipientPreview();
    });
    addressForm.addEventListener('address:changed', function () {
      updateRecipientPreview();
    });
  }

  if (checkoutForm) {
    checkoutForm.addEventListener('submit', handleSubmit);
    checkoutForm.addEventListener('formdraft:restored', syncAddressSaveOptions);
  }

  window.addEventListener('abmt:phone-verified', onPhoneVerified);

  var bannerOpen = document.querySelector('[data-phone-banner-open]');
  if (bannerOpen) {
    bannerOpen.addEventListener('click', function (e) {
      e.preventDefault();
      openPhoneModal();
    });
  }

  var agreePolicy = document.getElementById('agreePolicy');
  if (agreePolicy) {
    agreePolicy.addEventListener('change', function () {
      var agreeErr = document.getElementById('agreePolicyError');
      if (agreePolicy.checked && agreeErr) agreeErr.textContent = '';
    });
  }

  syncAddressMode();
  syncPayInfo();
})();
