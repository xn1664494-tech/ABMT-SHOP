(function () {
  'use strict';

  function ready(fn) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', fn);
    } else {
      fn();
    }
  }

  ready(function () {
    var dialog = document.getElementById('accAddressDialog');
    var form = document.getElementById('accAddressForm');

    function getToast() {
      return window.ABMT && window.ABMT.toast ? window.ABMT.toast : null;
    }

    function clearDraft() {
      if (window.FormDraft && form) {
        try { window.FormDraft.clearForm(form); } catch (e) {}
      }
    }

    function runLocked(button, request) {
      if (button && button.loadingStatus) return null;
      if (window.ABMT && typeof window.ABMT.withButtonLock === 'function') {
        return window.ABMT.withButtonLock(button, request);
      }
      return request();
    }

    function handleUnauthorized(error) {
      if (error && (error.status === 401 || error.code === 401)) {
        var next = encodeURIComponent(window.location.pathname + window.location.search);
        window.location.replace('/login?next=' + next);
        return true;
      }
      return false;
    }

    function closeDialog() {
      if (!dialog) return;
      if (typeof dialog.close === 'function' && dialog.open) {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
      }
    }

    function showDialog() {
      if (!dialog) return;
      if (typeof dialog.showModal === 'function') {
        if (!dialog.open) dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
    }

    function addressFull(address) {
      return [address.street, address.ward, address.city]
        .filter(Boolean)
        .join(', ');
    }

    function addressValue(address, names, fallback) {
      for (var i = 0; i < names.length; i += 1) {
        if (address && address[names[i]] !== undefined && address[names[i]] !== null && address[names[i]] !== '') {
          return String(address[names[i]]);
        }
      }
      return fallback || '';
    }

    function isDefaultAddress(address) {
      return Boolean(address && (address.isDefault || address.dataset && address.dataset.isDefault === '1'));
    }

    function renderAddressCard(address) {
      var id = addressValue(address, ['_id', 'id'], '');
      var recipient = addressValue(address, ['recipient', 'fullName', 'label', 'name'], 'Người nhận');
      var phone = addressValue(address, ['phone'], '');
      var city = addressValue(address, ['city', 'province'], '');
      var ward = addressValue(address, ['ward'], '');
      var street = addressValue(address, ['street', 'detail', 'address'], '');
      var provinceCode = addressValue(address, ['provinceCode'], '');
      var wardCode = addressValue(address, ['wardCode'], '');
      var addressLabel = addressValue(address, ['addressLabel'], '') || [ward, city].filter(Boolean).join(', ');
      var isDefault = isDefaultAddress(address);

      var card = document.createElement('article');
      card.className = 'acc-address-card';
      card.setAttribute('data-acc-address', '');
      card.dataset.id = id;
      card.dataset.recipient = recipient;
      card.dataset.phone = phone;
      card.dataset.city = city;
      card.dataset.ward = ward;
      card.dataset.street = street;
      card.dataset.provinceCode = provinceCode;
      card.dataset.wardCode = wardCode;
      card.dataset.addressLabel = addressLabel;
      card.dataset.isDefault = isDefault ? '1' : '0';

      var head = document.createElement('div');
      head.className = 'acc-address-head';
      var name = document.createElement('p');
      name.className = 'acc-address-name';
      name.textContent = recipient;
      head.appendChild(name);
      if (isDefault) appendDefaultBadge(head);
      card.appendChild(head);

      var phoneLine = document.createElement('p');
      phoneLine.className = 'acc-address-text';
      phoneLine.textContent = phone || '—';
      card.appendChild(phoneLine);

      var addressLine = document.createElement('p');
      addressLine.className = 'acc-address-text';
      addressLine.textContent = addressFull({ street: street, ward: ward, city: city });
      card.appendChild(addressLine);

      var actions = document.createElement('div');
      actions.className = 'acc-address-actions';
      var edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'btn btn-sm btn-ghost';
      edit.setAttribute('data-acc-edit', '');
      edit.textContent = 'Sửa';
      actions.appendChild(edit);

      var remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'btn btn-sm btn-danger';
      remove.setAttribute('data-acc-delete', '');
      remove.textContent = 'Xóa';
      actions.appendChild(remove);

      if (!isDefault) {
        var makeDefault = document.createElement('button');
        makeDefault.type = 'button';
        makeDefault.className = 'btn btn-sm btn-ghost';
        makeDefault.setAttribute('data-acc-default', '');
        makeDefault.textContent = 'Đặt mặc định';
        actions.appendChild(makeDefault);
      }

      card.appendChild(actions);
      return card;
    }

    function appendDefaultBadge(head) {
      var badge = document.createElement('span');
      badge.className = 'acc-badge acc-badge--default';
      badge.textContent = 'Mặc định';
      head.appendChild(badge);
    }

    function addressSection() {
      return document.querySelector('[aria-labelledby="acc-addresses-title"]');
    }

    function addressList(create) {
      var section = addressSection();
      if (!section) return null;
      var list = section.querySelector('.acc-address-list');
      if (!list && create) {
        list = document.createElement('div');
        list.className = 'acc-address-list';
        var note = section.querySelector('.acc-address-note');
        if (note) section.insertBefore(list, note);
        else section.appendChild(list);
      }
      return list;
    }

    function syncAddressEmptyState() {
      var section = addressSection();
      if (!section) return;
      var list = addressList(false);
      var hasCards = Boolean(list && list.querySelector('.acc-address-card'));
      var empty = section.querySelector('.acc-empty');
      var note = section.querySelector('.acc-address-note');
      if (empty) empty.hidden = hasCards;
      if (list) list.hidden = !hasCards;
      if (note) note.hidden = !hasCards;
    }

    function findCard(id) {
      var list = addressList(false);
      if (!list || !id) return null;
      var cards = list.querySelectorAll('.acc-address-card');
      for (var i = 0; i < cards.length; i += 1) {
        if (cards[i].dataset.id === id) return cards[i];
      }
      return null;
    }

    function readCardData(card) {
      if (!card) return {};
      var data = card.dataset || {};
      return {
        _id: data.id || '',
        recipient: data.recipient || '',
        phone: data.phone || '',
        city: data.city || '',
        ward: data.ward || '',
        street: data.street || '',
        provinceCode: data.provinceCode || '',
        wardCode: data.wardCode || '',
        addressLabel: data.addressLabel || '',
        isDefault: data.isDefault === '1',
      };
    }

    function setDefaultBadge(card, isDefault) {
      if (!card) return;
      var head = card.querySelector('.acc-address-head');
      var badge = card.querySelector('.acc-badge--default');
      card.dataset.isDefault = isDefault ? '1' : '0';
      if (isDefault && !badge && head) appendDefaultBadge(head);
      if (!isDefault && badge) badge.remove();
      var makeDefault = card.querySelector('[data-acc-default]');
      if (isDefault && makeDefault) makeDefault.remove();
      if (!isDefault && !makeDefault) {
        var actions = card.querySelector('.acc-address-actions');
        if (actions) {
          var button = document.createElement('button');
          button.type = 'button';
          button.className = 'btn btn-sm btn-ghost';
          button.setAttribute('data-acc-default', '');
          button.textContent = 'Đặt mặc định';
          actions.appendChild(button);
        }
      }
    }

    function openEditor(card) {
      if (!dialog || !form) return;
      var data = readCardData(card);
      var isAdding = !card;
      var title = document.getElementById('accAddressDialogTitle');
      var submit = form.querySelector('button[type="submit"]');

      form.reset();
      form.dataset.mode = isAdding ? 'add' : 'edit';
      form.dataset.submitting = '0';
      form.elements.id.value = data._id || '';
      form.elements.fullName.value = data.recipient || '';
      form.elements.phone.value = data.phone || '';
      form.elements.province.value = data.city || '';
      form.elements.provinceCode.value = data.provinceCode || '';
      form.elements.ward.value = data.ward || '';
      form.elements.wardCode.value = data.wardCode || '';
      form.elements.addressLabel.value = data.addressLabel || [data.ward, data.city].filter(Boolean).join(', ');
      form.elements.detail.value = data.street || '';

      var combo = form.querySelector('[data-addr-combo]');
      if (combo && window.ABMT && window.ABMT.address && typeof window.ABMT.address.initAutocomplete === 'function') {
        window.ABMT.address.initAutocomplete(combo);
      }
      if (combo) {
        var search = combo.querySelector('[data-addr-search]');
        var chip = combo.querySelector('[data-addr-chip]');
        var chipLabel = combo.querySelector('[data-addr-chip-label]');
        if (search) search.value = data.ward || data.addressLabel || '';
        if (chip) chip.hidden = !data.wardCode;
        if (chipLabel) chipLabel.textContent = form.elements.addressLabel.value || '';
        if (data.wardCode && form.elements.wardCode) {
          form.elements.wardCode.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }

      // Địa chỉ cũ chưa có mã xã/tỉnh: thử tra cứu theo tên đã lưu.
      if (!data.wardCode && (data.ward || data.city) && window.ABMT && window.ABMT.api && typeof window.ABMT.api.get === 'function') {
        var queryText = [data.ward, data.city].filter(Boolean).join(', ');
        var idAtRequest = form.elements.id.value;
        window.ABMT.api
          .get('/api/address/suggest?q=' + encodeURIComponent(queryText) + '&limit=5')
          .then(function (response) {
            if (form.elements.id.value !== idAtRequest) return;
            var suggestions = response && response.data && Array.isArray(response.data.suggestions)
              ? response.data.suggestions
              : [];
            if (suggestions.length !== 1 || !suggestions[0]) return;
            var found = suggestions[0];
            form.elements.province.value = found.provinceName || data.city || '';
            form.elements.provinceCode.value = found.provinceCode || '';
            form.elements.ward.value = found.wardName || data.ward || '';
            form.elements.wardCode.value = found.wardCode || '';
            var foundLabel = found.label || [found.wardName, found.provinceName].filter(Boolean).join(', ');
            form.elements.addressLabel.value = foundLabel;
            if (combo) {
              var searchInput = combo.querySelector('[data-addr-search]');
              var chip = combo.querySelector('[data-addr-chip]');
              var chipLabel = combo.querySelector('[data-addr-chip-label]');
              if (searchInput) searchInput.value = found.wardName || '';
              if (chipLabel) chipLabel.textContent = foundLabel;
              if (chip) chip.hidden = false;
            }
            if (form.elements.wardCode) {
              form.elements.wardCode.dispatchEvent(new Event('change', { bubbles: true }));
            }
          })
          .catch(function () {});
      }

      if (title) title.textContent = isAdding ? 'Thêm địa chỉ' : 'Sửa địa chỉ';
      if (submit) submit.textContent = isAdding ? 'Lưu địa chỉ' : 'Lưu thay đổi';
      showDialog();
    }

    function responseData(response) {
      return response && response.data ? response.data : response || {};
    }

    function responseAddress(response) {
      var data = responseData(response);
      return data.address || response && response.address || data;
    }

    document.addEventListener('click', function (event) {
      var target = event.target;
      if (!target || typeof target.closest !== 'function') return;

      var addButton = target.closest('[data-acc-add]');
      if (addButton) {
        event.preventDefault();
        openEditor(null);
        return;
      }

      var editButton = target.closest('[data-acc-edit]');
      if (editButton) {
        event.preventDefault();
        openEditor(editButton.closest('[data-acc-address]'));
        return;
      }

      var deleteButton = target.closest('[data-acc-delete]');
      if (deleteButton) {
        event.preventDefault();
        confirmDelete(deleteButton.closest('[data-acc-address]'), deleteButton);
        return;
      }

      var defaultButton = target.closest('[data-acc-default]');
      if (defaultButton) {
        event.preventDefault();
        setAsDefault(defaultButton.closest('[data-acc-address]'), defaultButton);
        return;
      }

      if (target.closest('[data-acc-cancel]')) {
        event.preventDefault();
        closeDialog();
      }
    });

    if (dialog) {
      dialog.addEventListener('click', function (event) {
        if (event.target === dialog) closeDialog();
      });
    }

    if (form) {
      form.addEventListener('submit', function (event) {
        event.preventDefault();
        if (form.dataset.submitting === '1') return;

        var toast = getToast();
        var addressApi = window.ABMT && window.ABMT.address;
        var combo = form.querySelector('[data-addr-combo]');
        if (addressApi && typeof addressApi.clearErrors === 'function') {
          addressApi.clearErrors(form);
        }

        var resolve = combo && addressApi && typeof addressApi.resolveTyped === 'function'
          ? addressApi.resolveTyped(combo)
          : Promise.resolve(true);

        Promise.resolve(resolve).then(function () {
          if (form.dataset.submitting === '1') return;

          var id = (form.elements.id.value || '').trim();
          var payload = {
            fullName: (form.elements.fullName.value || '').trim(),
            phone: (form.elements.phone.value || '').replace(/\s+/g, ''),
            province: (form.elements.province.value || '').trim(),
            provinceCode: (form.elements.provinceCode.value || '').trim(),
            ward: (form.elements.ward.value || '').trim(),
            wardCode: (form.elements.wardCode.value || '').trim(),
            detail: (form.elements.detail.value || '').trim(),
          };

          var errors = [];
          function markError(field, message) {
            if (!field) return;
            if (addressApi && typeof addressApi.setFieldError === 'function') {
              addressApi.setFieldError(field, message);
            }
            errors.push({ field: field, message: message });
          }

          if (!payload.fullName) markError(form.elements.fullName, 'Vui lòng nhập họ tên.');
          if (!payload.phone) {
            markError(form.elements.phone, 'Vui lòng nhập số điện thoại.');
          } else if (!/^(0|\+84)[0-9]{9,10}$/.test(payload.phone)) {
            markError(form.elements.phone, 'Số điện thoại không hợp lệ (bắt đầu bằng 0 hoặc +84).');
          }
          if (!payload.wardCode) {
            var searchField = combo ? combo.querySelector('[data-addr-search]') : null;
            markError(searchField || form.elements.ward, 'Vui lòng chọn phường/xã từ danh sách gợi ý');
          }
          if (!payload.detail) markError(form.elements.detail, 'Vui lòng nhập địa chỉ cụ thể.');

          if (errors.length > 0) {
            if (errors[0].field && typeof errors[0].field.focus === 'function') {
              errors[0].field.focus();
            }
            if (toast) toast.error(errors[0].message);
            return;
          }

          form.dataset.submitting = '1';
          var button = form.querySelector('button[type="submit"]');
          var request = function () {
            if (id) {
              return window.ABMT.api.put('/api/profile/addresses/' + encodeURIComponent(id), payload);
            }
            return window.ABMT.api.post('/api/profile/addresses', payload);
          };

          var task = runLocked(button, request);
          if (!task) {
            form.dataset.submitting = '0';
            return;
          }

          Promise.resolve(task)
            .then(function (result) {
              var saved = responseAddress(result);
              var previous = readCardData(findCard(id));
              var renderedAddress = Object.assign({}, previous, {
                recipient: payload.fullName,
                phone: payload.phone,
                city: payload.province,
                ward: payload.ward,
                street: payload.detail,
                provinceCode: payload.provinceCode,
                wardCode: payload.wardCode,
                addressLabel: [payload.ward, payload.province].filter(Boolean).join(', '),
              }, saved);

              renderedAddress._id = renderedAddress._id || renderedAddress.id || id;
              renderedAddress.recipient = renderedAddress.recipient || payload.fullName;
              renderedAddress.phone = renderedAddress.phone || payload.phone;
              renderedAddress.city = renderedAddress.city || payload.province;
              renderedAddress.ward = renderedAddress.ward || payload.ward;
              renderedAddress.street = renderedAddress.street || payload.detail;
              renderedAddress.isDefault = typeof saved.isDefault === 'boolean'
                ? saved.isDefault
                : Boolean(previous.isDefault);

              var list = addressList(true);
              var card = renderAddressCard(renderedAddress);
              var existing = id ? findCard(id) : null;
              if (existing) existing.replaceWith(card);
              else if (list) list.appendChild(card);

              if (renderedAddress.isDefault) {
                var cards = list ? list.querySelectorAll('.acc-address-card') : [];
                Array.prototype.forEach.call(cards, function (item) {
                  setDefaultBadge(item, item === card);
                });
              }

              syncAddressEmptyState();
              closeDialog();
              clearDraft();
              if (toast) toast.success(id ? 'Cập nhật địa chỉ thành công.' : 'Đã lưu địa chỉ mới.');
            })
            .catch(function (error) {
              if (handleUnauthorized(error)) return;
              if (toast) toast.fromError(error);
            })
            .finally(function () {
              form.dataset.submitting = '0';
            });
        });
      });
    }

    function confirmDelete(card, trigger) {
      if (!card) return;
      var id = (card.dataset && card.dataset.id) || '';
      if (!id) return;

      if (!window.confirm('Bạn có chắc muốn xóa địa chỉ này?')) return;

      var toast = getToast();
      var request = function () {
        return window.ABMT.api.delete('/api/profile/addresses/' + encodeURIComponent(id));
      };
      var task = runLocked(trigger, request);
      if (!task) return;

      Promise.resolve(task)
        .then(function () {
          card.remove();
          syncAddressEmptyState();
          clearDraft();
          if (toast) toast.success('Đã xóa địa chỉ.');
        })
        .catch(function (error) {
          if (handleUnauthorized(error)) return;
          if (toast) toast.fromError(error);
        });
    }

    function setAsDefault(card, trigger) {
      if (!card) return;
      var id = (card.dataset && card.dataset.id) || '';
      if (!id) return;

      var toast = getToast();
      var request = function () {
        return window.ABMT.api.patch('/api/profile/addresses/' + encodeURIComponent(id) + '/default', {});
      };
      var task = runLocked(trigger, request);
      if (!task) return;

      Promise.resolve(task)
        .then(function () {
          var list = addressList(false);
          var cards = list ? list.querySelectorAll('.acc-address-card') : [];
          Array.prototype.forEach.call(cards, function (item) {
            setDefaultBadge(item, item === card);
          });
          clearDraft();
          if (toast) toast.success('Đã đặt địa chỉ mặc định.');
        })
        .catch(function (error) {
          if (handleUnauthorized(error)) return;
          if (toast) toast.fromError(error);
        });
    }

    // Mở dialog thêm địa chỉ khi vào từ link /account?tab=addresses&add=1
    if (dialog) {
      try {
        var params = new URLSearchParams(window.location.search);
        if (params.get('add') === '1') {
          openEditor(null);
          params.delete('add');
          var nextQuery = params.toString();
          var nextUrl = window.location.pathname + (nextQuery ? '?' + nextQuery : '') + (window.location.hash || '');
          window.history.replaceState({}, '', nextUrl);
        }
      } catch (e) {}
    }
  });
})();
