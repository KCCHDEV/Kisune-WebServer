// Login / register / profile forms — ported from the Next.js AuthForm and ProfileForm.
(() => {
  const idle = { login: 'เข้าสู่ระบบ', register: 'สร้างบัญชี' };
  const post = async (url, method, body) => {
    const response = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const result = await response.json().catch(() => ({}));
    return { response, result };
  };
  const setBusy = (form, busy, label) => {
    form.setAttribute('aria-busy', String(busy));
    form.querySelector('fieldset').disabled = busy;
    const button = form.querySelector('[data-submit]');
    button.disabled = busy;
    if (label) button.textContent = busy ? 'กำลังดำเนินการ…' : label;
  };
  const show = (el, message) => { el.textContent = message || ''; el.hidden = !message; };

  /* ---------------------------------------------------- login / register */
  const authForm = document.querySelector('[data-auth-form]');
  if (authForm) {
    const mode = authForm.dataset.authForm;
    const error = authForm.querySelector('[data-error]');
    const toggle = authForm.querySelector('[data-toggle-password]');
    toggle.addEventListener('click', () => {
      const showing = toggle.getAttribute('aria-pressed') !== 'true';
      toggle.setAttribute('aria-pressed', String(showing));
      toggle.textContent = showing ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน';
      authForm.querySelectorAll('[data-password]').forEach((input) => { input.type = showing ? 'text' : 'password'; });
    });
    authForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      show(error, '');
      const input = Object.fromEntries(new FormData(authForm));
      if (mode === 'register' && input.password !== input.confirmPassword) { show(error, 'รหัสผ่านทั้งสองช่องไม่ตรงกัน'); return; }
      setBusy(authForm, true, idle[mode]);
      try {
        const { response, result } = await post(`/api/auth/${mode}`, 'POST', input);
        if (!response.ok) { show(error, result.error || 'ทำรายการไม่สำเร็จ'); return; }
        location.replace('/profile');
      } catch { show(error, 'เชื่อมต่อระบบไม่ได้ กรุณาลองอีกครั้ง'); }
      finally { setBusy(authForm, false, idle[mode]); }
    });
  }

  /* ------------------------------------------------------------ profile */
  const profileForm = document.querySelector('[data-profile-form]');
  if (profileForm) {
    const error = profileForm.querySelector('[data-error]');
    const saved = profileForm.querySelector('[data-saved]');
    const signout = document.querySelector('[data-signout]');
    profileForm.addEventListener('input', () => { saved.hidden = true; });
    profileForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      show(error, ''); saved.hidden = true;
      // read the values first: a disabled fieldset is left out of FormData
      const input = Object.fromEntries(new FormData(profileForm));
      setBusy(profileForm, true, 'บันทึกโปรไฟล์');
      try {
        const { response, result } = await post('/api/profile', 'PATCH', input);
        if (response.status === 401) { location.replace('/login'); return; }
        if (!response.ok) { show(error, result.error || 'บันทึกไม่สำเร็จ'); return; }
        document.querySelector('[data-profile-name]').textContent = result.user.name;
        saved.hidden = false;
      } catch { show(error, 'เชื่อมต่อระบบไม่ได้ กรุณาลองอีกครั้ง'); }
      finally { setBusy(profileForm, false, 'บันทึกโปรไฟล์'); }
    });
    signout.addEventListener('click', async () => {
      signout.disabled = true; show(error, '');
      try {
        const { response } = await post('/api/auth/logout', 'POST', {});
        if (!response.ok) { show(error, 'ออกจากระบบไม่สำเร็จ กรุณาลองใหม่'); return; }
        location.replace('/login');
      } catch { show(error, 'เชื่อมต่อระบบไม่ได้ กรุณาลองอีกครั้ง'); }
      finally { signout.disabled = false; }
    });
  }
})();
