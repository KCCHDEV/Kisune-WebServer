// TChat — ported from the Next.js TChat component (rooms, polling messages, uploads, link previews).
(() => {
  const root = document.querySelector('[data-tchat]');
  if (!root) return;
  const $ = (s) => root.querySelector(s);
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const state = { rooms: [], roomId: '', messages: [], before: null, text: '', roomName: '', roomSearch: '', attachment: null, busy: false, sidebar: true };
  let active = '';

  const sidebar = $('[data-sidebar]'), wrap = $('[data-panel-wrap]'), panel = $('[data-panel]'), errorEl = $('[data-error]');
  const room = () => state.rooms.find((r) => r.id === state.roomId);
  const setError = (message) => { errorEl.textContent = message || ''; errorEl.hidden = !message; };

  async function api(path, body) {
    const response = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'เกิดข้อผิดพลาด');
    return data;
  }
  const fmt = (iso) => new Date(iso).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', dateStyle: 'short', timeStyle: 'short' });
  const mergeMessages = (incoming) => { state.messages = Array.from(new Map([...state.messages, ...incoming].map((m) => [m.id, m])).values()).sort((a, b) => a.id - b.id); };

  /* ------------------------------------------------------------ sidebar */
  function renderSidebarVisibility() {
    sidebar.classList.toggle('hidden', !state.sidebar);
    sidebar.classList.toggle('flex', state.sidebar);
    wrap.classList.toggle('hidden', state.sidebar);
    wrap.classList.toggle('flex', !state.sidebar);
  }

  function renderCreate() {
    const own = state.rooms.find((r) => r.owned);
    const host = $('[data-create]');
    if (own) {
      host.innerHTML = `<button type="button" data-select="${esc(own.id)}" class="mb-4 w-full rounded-xl border border-mint/20 bg-mint/5 p-3 text-left text-xs text-mint">ห้องของคุณ: ${esc(own.name)}<span class="mt-1 block text-faint">สร้างได้ 1 ห้องต่อบัญชี</span></button>`;
    } else if (!host.querySelector('form')) {
      host.innerHTML = `<form data-create-form class="mb-5 flex gap-2"><input aria-label="ชื่อห้องใหม่" name="name" required minlength="2" maxlength="60" placeholder="สร้างห้องใหม่…" class="min-w-0 flex-1 rounded-lg border border-hair bg-ink p-2 text-sm" /><button aria-label="สร้างห้อง" class="rounded-lg bg-mint px-3 text-on-accent">+</button></form>`;
    }
  }

  function renderRooms() {
    renderCreate();
    const q = state.roomSearch.trim().toLocaleLowerCase();
    const filtered = state.rooms.filter((r) => `${r.name} ${r.ownerName}`.toLocaleLowerCase().includes(q));
    $('[data-rooms]').innerHTML = filtered.map((r) => `<li><button type="button" data-select="${esc(r.id)}" class="w-full rounded-xl p-3 text-left ${state.roomId === r.id ? 'bg-mint/10 text-mint' : 'text-dim hover:bg-wash/5'}"><span class="block break-words text-sm"># ${esc(r.name)}</span><span class="mt-1 block break-words text-[11px] text-dim">เจ้าของ: ${esc(r.ownerName)}</span><span class="text-[10px] text-faint">${r.members} สมาชิก · ${r.joined ? 'เข้าร่วมแล้ว' : 'กดเพื่อเข้าร่วม'}</span></button></li>`).join('');
    $('[data-rooms-note]').textContent = !state.rooms.length ? 'ยังไม่มีห้อง ลองสร้างห้องแรกได้เลย' : !filtered.length ? 'ไม่พบห้องหรือเจ้าของที่ค้นหา' : '';
  }

  /* -------------------------------------------------------------- panel */
  function linkified(text) {
    const parts = text.split(/(https?:\/\/[^\s<>]+)/g);
    const isUrl = (p) => /^https?:\/\//.test(p);
    const media = parts.filter(isUrl).flatMap((url) => {
      try {
        const path = new URL(url).pathname;
        return /\.(png|jpe?g|gif|webp)$/i.test(path) ? [{ url, kind: 'image' }] : /\.(mp4|webm)$/i.test(path) ? [{ url, kind: 'video' }] : [];
      } catch { return []; }
    }).slice(0, 3);
    return `<p class="whitespace-pre-wrap break-words text-sm leading-6">${parts.map((p) => (isUrl(p) ? `<a href="${esc(p)}" target="_blank" rel="noopener noreferrer" class="break-all text-blue underline underline-offset-2">${esc(p)}</a>` : esc(p))).join('')}</p>`
      + media.map(({ url, kind }) => `<div class="mt-2 max-w-md">${kind === 'image' ? `<img src="${esc(url)}" alt="รูปภาพจากลิงก์" width="480" height="320" referrerpolicy="no-referrer" class="max-h-80 w-auto max-w-full rounded-xl object-contain" />` : `<video src="${esc(url)}" controls preload="none" class="max-h-80 max-w-full rounded-xl"></video>`}</div>`).join('');
  }

  function messageHtml(m) {
    const src = m.fileId ? `/api/tchat/media/${encodeURIComponent(m.fileId)}` : '';
    const file = m.fileId ? `<div class="mt-2 max-w-md">${m.mime && m.mime.startsWith('image/') ? `<img src="${src}" alt="${esc(m.fileName || 'รูปภาพ')}" width="480" height="320" class="max-h-80 w-auto max-w-full rounded-xl object-contain" />` : m.mime && m.mime.startsWith('video/') ? `<video controls preload="metadata" src="${src}" class="max-h-80 max-w-full rounded-xl"></video>` : ''}<a href="${src}" target="_blank" rel="noopener noreferrer" class="mt-2 inline-block break-all text-xs text-blue">📎 ${esc(m.fileName)} ↗</a></div>` : '';
    return `<li class="flex gap-3"><span aria-hidden="true" class="grid size-8 shrink-0 place-items-center rounded-xl bg-violet/15 text-sm text-violet">${esc(Array.from(m.author)[0] || '')}</span><div class="min-w-0 flex-1"><div class="mb-1 flex flex-wrap items-baseline gap-2"><span class="break-words text-sm font-medium ${m.own ? 'text-mint' : 'text-text'}">${esc(m.author)}</span><time class="text-[10px] text-faint" datetime="${esc(m.createdAt)}">${esc(fmt(m.createdAt))}</time></div>${linkified(m.text)}${file}</div></li>`;
  }

  function renderHeader() {
    const r = room();
    $('[data-room-title]').textContent = r ? `# ${r.name}` : 'เลือกห้องเพื่อเริ่มคุย';
    $('[data-room-owner]').textContent = r ? `เจ้าของ: ${r.ownerName}` : '';
    $('[data-room-members]').textContent = r ? `${r.members} สมาชิก` : '';
  }

  /** full panel render — only when the room (or whether we've joined it) changes */
  let panelKey = '';
  function renderPanel() {
    const r = room();
    const key = r ? `${r.id}:${r.joined ? 1 : 0}` : '';
    renderHeader();
    if (key === panelKey) return;
    panelKey = key;
    if (!r) {
      panel.innerHTML = '<div class="grid flex-1 place-items-center p-8 text-center text-dim"><p>สร้างห้องหรือเลือกห้องจากรายการ<br /><span class="text-xs">คุย แชร์ลิงก์ รูปภาพ และวิดีโอได้ที่นี่</span></p></div>';
    } else if (!r.joined) {
      panel.innerHTML = '<div class="flex flex-1 flex-col items-center justify-center gap-5 p-6"><p class="text-dim">เข้าร่วมห้องเพื่ออ่านและส่งข้อความ</p><button type="button" data-join class="rounded-xl bg-mint px-6 py-3 text-sm text-on-accent">เข้าร่วมห้อง</button></div>';
    } else {
      panel.innerHTML = `<div data-scroller class="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6"><button type="button" data-older hidden class="mb-5 text-xs text-blue">↑ โหลดข้อความก่อนหน้า</button><p data-empty class="py-8 text-center text-sm text-faint">ยังไม่มีข้อความ ทักทายเพื่อนในห้องได้เลย</p><ol data-messages class="space-y-5"></ol><div data-bottom></div></div>
        <form data-send-form class="shrink-0 border-t border-hair p-3 sm:p-4"><div data-attachment hidden class="mb-2 flex items-center gap-3 text-xs text-mint"><span class="truncate" data-attachment-name></span><button type="button" data-attachment-clear>ยกเลิก</button></div>
          <div class="flex items-end gap-2 rounded-xl border border-hair bg-ink-2 p-2"><label data-attach-label class="grid size-10 shrink-0 cursor-pointer place-items-center text-xl text-dim"><span aria-hidden="true">+</span><span class="sr-only">แนบรูปภาพ วิดีโอ หรือไฟล์</span><input type="file" data-file class="sr-only" /></label>
            <textarea aria-label="ข้อความ" data-text maxlength="4000" rows="2" placeholder="ส่งข้อความถึง # ${esc(r.name)}" class="min-w-0 flex-1 resize-none bg-transparent py-2 text-sm outline-none"></textarea>
            <button data-send class="h-10 rounded-lg bg-mint px-4 text-sm text-on-accent disabled:opacity-40">ส่ง</button></div>
          <p class="mt-2 text-[10px] text-faint">Enter ส่ง · Shift+Enter ขึ้นบรรทัดใหม่ · ไฟล์สูงสุด 25 MB เก็บตามขนาดสูงสุด 3 เดือน</p></form>`;
      renderMessages(true);
      renderComposer();
    }
  }

  function renderMessages(scroll) {
    const list = panel.querySelector('[data-messages]');
    if (!list) return;
    const scroller = panel.querySelector('[data-scroller]');
    const nearBottom = scroll || scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 120;
    list.innerHTML = state.messages.map(messageHtml).join('');
    panel.querySelector('[data-empty]').hidden = state.messages.length > 0;
    panel.querySelector('[data-older]').hidden = !state.before;
    if (nearBottom) requestAnimationFrame(() => panel.querySelector('[data-bottom]')?.scrollIntoView({ block: 'end' }));
  }

  function renderComposer() {
    const form = panel.querySelector('[data-send-form]');
    if (!form) return;
    const att = form.querySelector('[data-attachment]');
    att.hidden = !state.attachment;
    form.querySelector('[data-attachment-name]').textContent = state.attachment ? `📎 ${state.attachment.name}` : '';
    form.querySelector('[data-send]').disabled = state.busy || (!state.text.trim() && !state.attachment);
    form.querySelector('[data-send]').textContent = state.busy ? '…' : 'ส่ง';
    form.querySelector('[data-file]').disabled = state.busy;
    form.querySelector('[data-attach-label]').classList.toggle('pointer-events-none', state.busy);
    form.querySelector('[data-attach-label]').classList.toggle('opacity-50', state.busy);
  }

  const setBusy = (busy) => { state.busy = busy; renderComposer(); const b = panel.querySelector('[data-join]'); if (b) b.disabled = busy; };

  /* -------------------------------------------------------------- actions */
  function selectRoom(id) {
    active = id; state.roomId = id; state.messages = []; state.before = null; state.attachment = null; state.text = '';
    setError(''); state.sidebar = false;
    panelKey = '';
    renderSidebarVisibility(); renderRooms(); renderPanel();
    startMessagePolling();
  }

  async function refreshRooms() {
    try { state.rooms = (await api('/api/tchat')).rooms; renderRooms(); renderPanel(); }
    catch (e) { setError(e instanceof Error ? e.message : 'โหลดห้องไม่สำเร็จ'); }
  }

  let pollTimer = 0, pollGen = 0;
  function startMessagePolling() {
    clearInterval(pollTimer);
    const r = room();
    if (!r || !r.joined) return;
    const gen = ++pollGen, id = r.id;
    let first = true;
    const refresh = async () => {
      try {
        const data = await api(`/api/tchat/${encodeURIComponent(id)}`);
        if (gen !== pollGen) return;
        mergeMessages(data.messages);
        if (first) { state.before = data.nextBefore; first = false; }
        renderMessages(false);
      } catch (e) { if (gen === pollGen) setError(e instanceof Error ? e.message : 'โหลดข้อความไม่สำเร็จ'); }
    };
    void refresh();
    pollTimer = setInterval(() => { if (!document.hidden) void refresh(); }, 2000);
  }

  async function send() {
    if (state.busy) return;
    const target = state.roomId;
    setBusy(true); setError('');
    try {
      const data = await api(`/api/tchat/${encodeURIComponent(target)}`, { text: state.text, fileId: state.attachment && state.attachment.fileId });
      if (active === target) {
        mergeMessages(data.messages);
        state.text = ''; state.attachment = null;
        const ta = panel.querySelector('[data-text]'); if (ta) ta.value = '';
        renderMessages(true);
      }
    } catch (e) { setError(e instanceof Error ? e.message : 'ส่งข้อความไม่สำเร็จ'); }
    finally { setBusy(false); }
  }

  async function upload(file) {
    if (file.size > 25 * 1024 ** 2) { setError('ไฟล์ต้องไม่เกิน 25 MB'); return; }
    const target = state.roomId;
    setBusy(true); setError('');
    try {
      const response = await fetch(`/api/tchat/${encodeURIComponent(target)}/upload`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name), 'X-File-Size': String(file.size) }, body: file });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'อัปโหลดไม่สำเร็จ');
      if (active === target) state.attachment = data;
    } catch (e) { setError(e instanceof Error ? e.message : 'อัปโหลดไม่สำเร็จ'); }
    finally { setBusy(false); }
  }

  /* --------------------------------------------------------------- events */
  root.addEventListener('click', async (e) => {
    const t = e.target;
    const sel = t.closest('[data-select]');
    if (sel) { selectRoom(sel.dataset.select); return; }
    if (t.closest('[data-show-sidebar]')) { state.sidebar = true; renderSidebarVisibility(); return; }
    if (t.closest('[data-attachment-clear]')) { state.attachment = null; renderComposer(); return; }
    if (t.closest('[data-join]')) {
      setBusy(true);
      try { await api(`/api/tchat/${encodeURIComponent(state.roomId)}`, { action: 'join' }); await refreshRooms(); startMessagePolling(); }
      catch (err) { setError(err instanceof Error ? err.message : 'เข้าห้องไม่สำเร็จ'); }
      finally { setBusy(false); }
      return;
    }
    if (t.closest('[data-older]') && state.before && !state.busy) {
      const target = state.roomId;
      setBusy(true);
      try {
        const data = await api(`/api/tchat/${encodeURIComponent(target)}?before=${state.before}`);
        if (active === target) { state.messages = [...data.messages, ...state.messages]; state.before = data.nextBefore; renderMessages(false); }
      } catch (err) { setError(err instanceof Error ? err.message : 'โหลดไม่สำเร็จ'); }
      finally { setBusy(false); }
    }
  });

  root.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (e.target.matches('[data-send-form]')) { void send(); return; }
    if (e.target.matches('[data-create-form]')) {
      const input = e.target.elements.name;
      setBusy(true);
      try {
        const data = await api('/api/tchat', { name: input.value });
        state.rooms = data.rooms; selectRoom(data.id);
      } catch (err) { setError(err instanceof Error ? err.message : 'สร้างห้องไม่สำเร็จ'); }
      finally { setBusy(false); }
    }
  });

  root.addEventListener('input', (e) => {
    if (e.target.matches('[data-text]')) { state.text = e.target.value; renderComposer(); }
    else if (e.target.matches('[data-room-search]')) { state.roomSearch = e.target.value; renderRooms(); }
  });
  root.addEventListener('change', (e) => {
    if (e.target.matches('[data-file]')) { const f = e.target.files[0]; if (f) void upload(f); e.target.value = ''; }
  });
  root.addEventListener('keydown', (e) => {
    if (e.target.matches('[data-text]') && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); e.target.form.requestSubmit(); }
  });

  renderSidebarVisibility();
  renderRooms();
  renderPanel();
  void refreshRooms();
  setInterval(() => { if (!document.hidden) void refreshRooms(); }, 10000);
})();
