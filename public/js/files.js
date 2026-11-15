// ฝากไฟล์ฟรี — ported from the Next.js FileUploader component.
(() => {
  const root = document.querySelector('[data-uploader]');
  if (!root) return;
  const $ = (s) => root.querySelector(s);
  const MB = 1024 * 1024, MAX = 512 * MB;
  const TIERS = [[10, 'สูงสุด 90 วัน'], [50, '60 วัน'], [100, '30 วัน'], [256, '14 วัน'], [512, '7 วัน']];
  const tierLabel = (size) => (TIERS.find(([mb]) => size <= mb * MB) || TIERS[TIERS.length - 1])[1];
  const fmtSize = (size) => (size < MB ? (size / 1024).toFixed(1) + ' KB' : (size / MB).toFixed(1) + ' MB');
  const fmtDate = new Intl.DateTimeFormat('th-TH', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Bangkok' });

  const input = $('[data-input]'), drop = $('[data-drop]'), actions = $('[data-actions]');
  const uploadBtn = $('[data-upload]'), cancelBtn = $('[data-cancel]'), progress = $('[data-progress]');
  const errorEl = $('[data-error]'), result = $('[data-result]');
  let file = null, xhr = null, uploaded = null;

  const setError = (message) => { errorEl.textContent = message || ''; errorEl.hidden = !message; };
  const busy = () => xhr !== null;

  function choose(next) {
    if (busy() || !next) return;
    setError(''); result.hidden = true; uploaded = null;
    $('[data-copy]').textContent = 'คัดลอกลิงก์';
    if (next.size <= 0 || next.size > MAX) { file = null; render(); setError('เลือกไฟล์ที่ไม่ว่างและมีขนาดไม่เกิน 512 MB'); return; }
    file = next; render();
  }

  function render() {
    $('[data-file-name]').textContent = file ? file.name : 'ลากไฟล์มาวาง หรือกดเลือกไฟล์';
    $('[data-file-meta]').textContent = file ? `${fmtSize(file.size)} · เก็บ ${tierLabel(file.size)}` : 'ฟรี · สูงสุด 512 MB ต่อไฟล์ · แชร์ด้วยลิงก์';
    actions.hidden = !file;
    drop.disabled = busy(); input.disabled = busy();
    uploadBtn.disabled = busy();
    cancelBtn.hidden = !busy();
    progress.hidden = !busy();
  }

  drop.addEventListener('click', () => { input.value = ''; input.click(); });
  input.addEventListener('change', () => choose(input.files[0]));
  drop.addEventListener('dragover', (e) => e.preventDefault());
  drop.addEventListener('drop', (e) => { e.preventDefault(); choose(e.dataTransfer.files[0]); });
  cancelBtn.addEventListener('click', () => xhr && xhr.abort());

  uploadBtn.addEventListener('click', () => {
    if (!file || busy()) return;
    setError(''); progress.value = 0;
    const current = file;
    xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/files');
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.setRequestHeader('X-File-Name', encodeURIComponent(current.name));
    xhr.setRequestHeader('X-File-Size', String(current.size));
    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable) return;
      const pct = Math.round(event.loaded / event.total * 100);
      progress.value = pct;
      uploadBtn.textContent = pct === 100 ? 'กำลังบันทึกไฟล์…' : `กำลังอัปโหลด ${pct}%`;
    };
    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText);
        if (xhr.status === 201) { uploaded = data.file; file = null; showResult(); }
        else setError(data.error || 'อัปโหลดไม่สำเร็จ');
      } catch { setError('อัปโหลดไม่สำเร็จ กรุณาลองอีกครั้ง'); }
    };
    xhr.onerror = () => setError('เชื่อมต่อระบบไม่ได้ กรุณาลองอีกครั้ง');
    xhr.onabort = () => setError('ยกเลิกการอัปโหลดแล้ว');
    xhr.onloadend = () => { xhr = null; uploadBtn.textContent = 'อัปโหลดไฟล์'; render(); };
    render();
    uploadBtn.textContent = 'กำลังอัปโหลด 0%';
    xhr.send(current);
  });

  function showResult() {
    const link = `${location.origin}/files/${uploaded.id}`;
    $('[data-result-file]').textContent = `${uploaded.name} · ${fmtSize(uploaded.size)}`;
    $('[data-result-expiry]').textContent = 'หมดอายุ ' + fmtDate.format(new Date(uploaded.expiresAt));
    $('[data-link]').value = link;
    $('[data-open]').href = `/files/${uploaded.id}`;
    result.hidden = false;
  }
  $('[data-link]').addEventListener('focus', (e) => e.target.select());
  $('[data-copy]').addEventListener('click', async (e) => {
    try { await navigator.clipboard.writeText($('[data-link]').value); e.target.textContent = 'คัดลอกแล้ว ✓'; }
    catch { setError('คัดลอกอัตโนมัติไม่ได้ กรุณาคัดลอกจากช่องลิงก์'); }
  });
  render();
})();
