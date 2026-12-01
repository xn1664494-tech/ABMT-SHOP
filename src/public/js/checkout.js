(function () {
  'use strict';

  var aList = document.getElementById('aList');
  if (!aList) {
    return;
  }

  var checkoutForm = document.getElementById('checkoutForm');
  var addressForm = document.getElementById('aForm');
  var noteEl = document.getElementById('note');
  var noteCnt = document.getElementById('noteCnt');
  var payInfo = document.getElementById('payInfo');
  var payContainer = document.getElementById('oPay') || document;
  var submitting = false;
  var autocompleteReady = false;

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

  function syncAddressMode() {
    var selected = getSelectedAddress();
    var useNew = isNewAddress(selected);
    if (addressForm) addressForm.hidden = !useNew;
    if (useNew) ensureAutocomplete();
    updateRecipientPreview();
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
      delete payload.address.isDefault;
    } else {
      payload.addressId = selected.value;
    }

    return payload;
  }

  function redirectAfterSuccess(response) {
    var checkoutForm = document.getElementById('checkoutForm');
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

    submitting = true;

    var request = function () {
      return window.ABMT.api.post('/api/orders', payload);
    };
    var action = button && window.ABMT.loading
      ? window.ABMT.loading.wrap(button, request)
      : request();

    Promise.resolve(action)
      .then(function (response) {
        redirectAfterSuccess(response);
      })
      .catch(function (error) {
        submitting = false;
        if (error && error.code === "PHONE_NOT_VERIFIED") {
          if (window.ABMT && window.ABMT.toast) {
            window.ABMT.toast.error("Ban can xac minh so dien thoai truoc khi dat hang.");
          }
          return;
        }
        if (window.ABMT && window.ABMT.toast) {
          window.ABMT.toast.fromError(error);
        }
      });
  }

  aList.addEventListener('change', function (event) {
    if (event.target && event.target.name === 'addressId') {
      syncAddressMode();
    }
  });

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
