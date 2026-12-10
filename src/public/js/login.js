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
    initLogin();
  });

  /**
   * Login page initialization
   * Exits early if no #loginForm element
   */
  var REGISTERED_EMAIL_KEY = 'abmt:registered-email';


  function fmtDateTime(v){ if(!v) return '?'; var d=new Date(v); return isNaN(d.getTime())?'?':d.toLocaleString('vi-VN'); }
  function closeBlockedModal(){ var d=document.getElementById('blockedAccountDialog'); if(d && d.open) d.close(); }
  function openBlockedModal(info){
    var d=document.getElementById('blockedAccountDialog'); if(!d) { alert(info.reasonText || 'T?i kho?n ?? b? kh?a.'); return; }
    d.dataset.email = info.email || '';
    d.dataset.password = info.password || '';
    d.dataset.hasPhone = info.hasPhone ? '1' : '0';
    var reason=document.getElementById('blockedReasonText'); if(reason) reason.textContent = info.reasonText || 'T?i kho?n c?a b?n ?? b? kh?a.';
    var at=document.getElementById('blockedAtText'); if(at) at.textContent = info.blockedAt ? ('Th?i gian kh?a: ' + fmtDateTime(info.blockedAt)) : '';
    var emailEl=document.getElementById('unlockEmail'); if(emailEl) emailEl.value = info.email || '';
    var phoneWrap=document.getElementById('unlockPhoneWrap'); if(phoneWrap) phoneWrap.hidden = !info.hasPhone;
    var phone=document.getElementById('unlockPhone'); if(phone){ phone.value=''; phone.required = !!info.hasPhone; }
    var msg=document.getElementById('unlockMessage'); if(msg) msg.value='';
    var statusBox=document.getElementById('unlockStatusBox');
    if(statusBox){
      statusBox.hidden = !info.unlockRequest;
      if(info.unlockRequest){
        var st=info.unlockRequest.status;
        var txt = st==='pending' ? 'Y?u c?u m? kh?a c?a b?n ?ang ch? qu?n tr? vi?n x?t duy?t.' :
          (st==='rejected' ? ('Y?u c?u m? kh?a tr??c ?? ?? b? t? ch?i.' + (info.unlockRequest.adminNote ? (' L? do: ' + info.unlockRequest.adminNote) : '')) :
          (st==='approved' ? 'Y?u c?u m? kh?a ?? ???c duy?t. Vui l?ng th? ??ng nh?p l?i.' : ''));
        statusBox.textContent = txt;
        statusBox.className = 'auth-error' + (st==='pending' ? '' : '');
        statusBox.style.background = st==='pending' ? '#fff8e6' : (st==='rejected' ? '#fff1f1' : '#f0fbf3');
        statusBox.style.borderColor = st==='pending' ? '#f0d98a' : (st==='rejected' ? '#f2caca' : '#bfe5c8');
        statusBox.style.color = '#333';
      }
    }
    var formErr=document.getElementById('unlockFormError'); if(formErr){ formErr.hidden=true; formErr.textContent=''; }
    d.querySelectorAll('[data-unlock-err]').forEach(function(el){ el.hidden=true; el.textContent=''; });
    if(typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open','');
  }

  function initBlockedModal(){
    var d=document.getElementById('blockedAccountDialog'); if(!d) return;
    var closeBtn=document.getElementById('blockedDialogClose');
    if(closeBtn) closeBtn.addEventListener('click', closeBlockedModal);
    d.addEventListener('click', function(e){ if(e.target===d) closeBlockedModal(); });
    var chatBtn=document.getElementById('blockedChatAdminBtn');
    if(chatBtn) chatBtn.addEventListener('click', function(){
      closeBlockedModal();
      try {
        if(window.ABMTChat && typeof window.ABMTChat.open === 'function') {
          window.ABMTChat.open({ mode:'unlock', email: d.dataset.email || '' });
        } else {
          // fallback: m? widget chat
          var toggle=document.querySelector('[data-chat-toggle], #chatWidgetToggle, .chat-widget-toggle');
          if(toggle) toggle.click();
          sessionStorage.setItem('abmt_chat_mode','unlock');
          sessionStorage.setItem('abmt_chat_email', d.dataset.email || '');
        }
      } catch(_) {}
    });

    var form=document.getElementById('unlockRequestForm');
    if(!form) return;
    form.addEventListener('submit', function(e){
      e.preventDefault();
      var client = window.ABMT && window.ABMT.api;
      if(!client) return;
      var email = d.dataset.email || (document.getElementById('unlockEmail')||{}).value || '';
      var password = d.dataset.password || '';
      var phone = ((document.getElementById('unlockPhone')||{}).value || '').trim();
      var message = ((document.getElementById('unlockMessage')||{}).value || '').trim();
      var hasPhone = d.dataset.hasPhone === '1';
      form.querySelectorAll('[data-unlock-err]').forEach(function(el){ el.hidden=true; el.textContent=''; });
      var general=document.getElementById('unlockFormError'); if(general){ general.hidden=true; general.textContent=''; }
      var hasErr=false;
      if(hasPhone && !phone){ var pe=form.querySelector('[data-unlock-err="phone"]'); if(pe){pe.textContent='Vui l?ng nh?p s? ?i?n tho?i ?? ??ng k?.'; pe.hidden=false;} hasErr=true; }
      if(message.length < 20){ var me=form.querySelector('[data-unlock-err="message"]'); if(me){me.textContent='Vui l?ng nh?p gi?i tr?nh ?t nh?t 20 k? t?.'; me.hidden=false;} hasErr=true; }
      if(hasErr) return;
      var submit=form.querySelector('[type="submit"]'); if(submit) submit.disabled=true;
      client.post('/api/auth/unlock-requests', { email: email, password: password, phone: phone, message: message })
        .then(function(res){
          var box=document.getElementById('unlockStatusBox');
          if(box){ box.hidden=false; box.textContent=(res && res.message) || '?? g?i y?u c?u m? kh?a. Vui l?ng ch? qu?n tr? vi?n x?t duy?t.'; box.style.background='#f0fbf3'; box.style.borderColor='#bfe5c8'; box.style.color='#1f5a2a'; }
          if(submit) submit.disabled=false;
        })
        .catch(function(err){
          var msg=(err && err.message) || 'Kh?ng th? g?i y?u c?u m? kh?a.';
          var errs = err && (err.errors || err.details || []);
          if(Array.isArray(errs) && errs.length){
            errs.forEach(function(it){
              var el=form.querySelector('[data-unlock-err="'+(it.field||'')+'"]');
              if(el){ el.textContent=it.message||msg; el.hidden=false; } else if(general){ general.textContent=it.message||msg; general.hidden=false; }
            });
          } else if(general){ general.textContent=msg; general.hidden=false; }
          if(submit) submit.disabled=false;
        });
    });
  }

  function initLogin() {
    const form = document.getElementById('loginForm');
    if (!form) return;

    const emailInput = form.elements.email;
    const passwordInput = form.elements.password;
    const loginError = document.getElementById('loginError');
    initBlockedModal();

    function getFieldError(input) {
      return input.closest('.field').querySelector('.field-error');
    }

    function showFieldError(input, message) {
      var el = getFieldError(input);
      if (el) {
        el.textContent = message;
        el.removeAttribute('hidden');
      }
      input.classList.add('is-invalid');
      input.setAttribute('aria-invalid', 'true');
    }

    function hideFieldError(input) {
      var el = getFieldError(input);
      if (el) {
        el.textContent = '';
        el.setAttribute('hidden', '');
      }
      input.classList.remove('is-invalid');
      input.setAttribute('aria-invalid', 'false');
    }

    function validateForm() {
      var valid = true;

      var emailValue = (emailInput.value || '').trim();
      var emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(emailValue)) {
        valid = false;
        showFieldError(emailInput, 'Email không hợp lệ');
      } else {
        hideFieldError(emailInput);
      }

      var passwordValue = passwordInput.value || '';
      if (!passwordValue) {
        valid = false;
        showFieldError(passwordInput, 'Vui lòng nhập mật khẩu');
      } else {
        hideFieldError(passwordInput);
      }

      if (!valid) {
        if (emailInput.classList.contains('is-invalid')) {
          emailInput.focus();
        } else {
          passwordInput.focus();
        }
      }
      return valid;
    }

    function getQueryParam(name) {
      const params = new URLSearchParams(window.location.search);
      return params.get(name) || '';
    }

    function isSafeNext(next) {
      if (typeof next !== 'string' || next === '') {
        return false;
      }
      if (!next.startsWith('/') || next.startsWith('//')) {
        return false;
      }
      if (next.includes('\\') || next.includes('://')) {
        return false;
      }
      return true;
    }

    function showError(message) {
      if (loginError) {
        loginError.textContent = message;
        loginError.removeAttribute('hidden');
      }
    }

    function hideError() {
      if (loginError) {
        loginError.textContent = '';
        loginError.setAttribute('hidden', '');
      }
    }

    var resetNotice = document.getElementById('loginReset');
    if (getQueryParam('reset') === '1' && resetNotice) {
      resetNotice.removeAttribute('hidden');
    }

    var registeredNotice = document.getElementById('loginRegistered');
    if (getQueryParam('registered') === '1') {
      if (registeredNotice) registeredNotice.removeAttribute('hidden');
      var registeredEmail = '';
      try {
        registeredEmail = window.sessionStorage.getItem(REGISTERED_EMAIL_KEY) || '';
        window.sessionStorage.removeItem(REGISTERED_EMAIL_KEY);
      } catch (storageError) {}
      if (registeredEmail) emailInput.value = registeredEmail;
    }

    // Form submit
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (form.dataset.submitting === '1') return;

      hideError();
      hideFieldError(emailInput);
      hideFieldError(passwordInput);

      if (!validateForm()) {
        showError('Vui lòng điền đầy đủ email và mật khẩu hợp lệ');
        return;
      }

      var submitBtn = form.querySelector('button[type="submit"]');
      form.dataset.submitting = '1';

      var request = function () {
        return window.ABMT.api.post('/api/auth/login', {
          email: emailInput.value.trim(),
          password: passwordInput.value,
        });
      };
      var task = (window.ABMT.withButtonLock && submitBtn)
        ? window.ABMT.withButtonLock(submitBtn, request)
        : request();

      if (!task) {
        form.dataset.submitting = '0';
        return;
      }

      Promise.resolve(task)
        .then(function (response) {
          // Đăng nhập thành công (200): không có redirectUrl từ API.
          // Lấy next từ query string, kiểm tra an toàn; hợp lệ → đến next,
          // ngược lại (khách mở /login trực tiếp) → về trang chủ.
          const nextFromUrl = getQueryParam('next');
          const redirectTarget = isSafeNext(nextFromUrl) ? nextFromUrl : '/';
          // replace để nút Back không quay lại trang login
          if (window.FormDraft) { try { window.FormDraft.clearForm(form); window.FormDraft.clear('login-form'); } catch (e) {} }
      window.location.replace(redirectTarget);
        })
                .catch(function (error) {
          var code = error && (error.code || (error.data && error.data.code));
          var data = (error && (error.data || (error.details && error.details.data))) || (error && error.data) || {};
          if (code === 'ACCOUNT_BLOCKED' || (error && error.status === 403 && data && data.reasonText)) {
            openBlockedModal({
              email: (emailInput.value || '').trim(),
              password: passwordInput.value || '',
              reasonText: data.reasonText || (error && error.message) || 'T?i kho?n c?a b?n ?? b? kh?a.',
              blockedAt: data.blockedAt || null,
              hasPhone: !!data.hasPhone,
              unlockRequest: data.unlockRequest || null
            });
            return;
          }
          if (error && (error.code === 401 || error.status === 401)) {
            showError(error.message || 'Email ho?c m?t kh?u kh?ng ch?nh x?c');
          } else {
            ABMT.toast.fromError(error);
          }
        }).finally(function () {
          form.dataset.submitting = '0';
        });
    });
  }

})();
