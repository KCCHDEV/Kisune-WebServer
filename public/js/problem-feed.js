// กระดานปัญหา — ported from the Next.js ProblemFeed component (form + list + comments).
(() => {
  const mount = document.getElementById('problem-feed');
  if (!mount) return;

  const REPORT_THRESHOLD = 3;
  const PAGE = 8;
  const micro = 'font-mono text-[10px] leading-none tracking-[0.13em] uppercase';
  const input = 'w-full rounded-xl border border-hair bg-ink-2/70 px-3.5 py-2.5 text-[15px] leading-relaxed text-text outline-none transition-colors placeholder:text-faint focus:border-pink/55';

  /** Static class strings so Tailwind keeps every one of them. */
  const ROLES = [
    { key: 'การเรียน', dot: 'bg-pink', chip: 'border-pink/45 bg-pink/12 text-pink' },
    { key: 'การทำงาน', dot: 'bg-blue', chip: 'border-blue/45 bg-blue/12 text-blue' },
    { key: 'การเงิน', dot: 'bg-violet', chip: 'border-violet/45 bg-violet/12 text-violet' },
    { key: 'บ้านและครอบครัว', dot: 'bg-mint', chip: 'border-mint/45 bg-mint/12 text-mint' },
    { key: 'การเดินทาง', dot: 'bg-pink', chip: 'border-pink/45 bg-pink/12 text-pink' },
    { key: 'อื่น ๆ', dot: 'bg-blue', chip: 'border-blue/45 bg-blue/12 text-blue' },
  ];
  const roleMeta = (role) => ROLES.find((item) => item.key === role) || null;

  const esc = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cx = (...parts) => parts.filter(Boolean).join(' ');

  function ago(iso) {
    const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (minutes < 1) return 'เมื่อครู่';
    if (minutes < 60) return minutes + ' นาทีที่แล้ว';
    const hours = Math.round(minutes / 60);
    if (hours < 24) return hours + ' ชั่วโมงที่แล้ว';
    return Math.round(hours / 24) + ' วันที่แล้ว';
  }

  async function api(url, options) {
    const res = await fetch(url, options);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'เกิดข้อผิดพลาด');
    return data;
  }

  let initial = [];
  try { initial = JSON.parse(document.getElementById('initial-notes').textContent || '[]'); } catch {}

  const state = { notes: initial, filter: null, limit: PAGE, error: '' };
  /** per-note UI state: open thread, reply target, draft, busy, error, reported */
  const ui = {};
  const noteUi = (id) => (ui[id] ||= { open: false, text: '', author: '', replyTo: null, busy: false, error: '', reported: false });
  const form = { problem: '', want: '', author: '', role: null, busy: false, error: '' };

  /* ------------------------------------------------------------- form */
  function formHtml() {
    const ready = form.problem.trim().length >= 4;
    return `
      <form id="share-problem" class="scroll-mt-24 rounded-panel border border-hair bg-panel-2 p-5 lg:sticky lg:top-24">
        <h3 class="text-[19px] font-semibold tracking-[-0.025em]">เล่าปัญหาในชีวิตประจำวัน</h3>
        <p class="mt-1.5 text-[14px] leading-relaxed text-dim">เรื่องเล็กหรือเรื่องใหญ่ก็เล่าได้ ไม่ต้องสมัครสมาชิก</p>
        <label class="mt-5 block">
          <span class="${micro} mb-1.5 flex justify-between text-faint"><span>ในแต่ละวัน คุณเจอปัญหาอะไร</span><span data-count="problem">${form.problem.length}/400</span></span>
          <textarea name="problem" rows="3" maxlength="400" required placeholder="เช่น กลับจากทำงานเหนื่อยจนไม่มีเวลาทำอาหาร ต้องสั่งข้าวทุกวันจนค่าใช้จ่ายสูง" class="${input} resize-y">${esc(form.problem)}</textarea>
        </label>
        <label class="mt-3 block">
          <span class="${micro} mb-1.5 flex justify-between text-faint"><span>อยากให้ชีวิตง่ายขึ้นยังไง (ไม่บังคับ)</span><span data-count="want">${form.want.length}/400</span></span>
          <textarea name="want" rows="3" maxlength="400" placeholder="เช่น อยากมีเมนูง่าย ๆ ที่เตรียมไว้ล่วงหน้าได้ ช่วยประหยัดทั้งเวลาและเงิน" class="${input} resize-y">${esc(form.want)}</textarea>
        </label>
        <fieldset class="mt-4">
          <legend class="${micro} mb-2 text-faint">เรื่องนี้เกี่ยวกับอะไร (ไม่บังคับ)</legend>
          <div class="flex flex-wrap gap-1.5">
            ${ROLES.map((option) => `<button type="button" data-role="${esc(option.key)}" aria-pressed="${form.role === option.key}" class="${cx('rounded-full border px-3 py-1.5 font-mono text-[11px] transition-colors', form.role === option.key ? option.chip : 'border-hair text-faint hover:border-hair hover:text-dim')}">${esc(option.key)}</button>`).join('')}
          </div>
        </fieldset>
        <label class="mt-4 block">
          <span class="${micro} mb-1.5 block text-faint">ชื่อ (ไม่บังคับ)</span>
          <input name="author" maxlength="40" placeholder="ไม่กรอกก็ได้" value="${esc(form.author)}" class="${input}" />
        </label>
        ${form.error ? `<p class="mt-3 text-[14px] text-pink">${esc(form.error)}</p>` : ''}
        <button type="submit" ${form.busy || !ready ? 'disabled' : ''} class="mt-5 inline-flex min-h-11 w-full items-center justify-center rounded-full border border-text bg-text px-6 text-[15px] font-medium text-ink transition-all hover:-translate-y-0.5 disabled:translate-y-0 disabled:opacity-40">${form.busy ? 'กำลังส่ง…' : 'ส่งปัญหานี้'}</button>
      </form>`;
  }

  /* ------------------------------------------------------------- note */
  function commentHtml(comment, replies) {
    return `
      <li>
        <div class="rounded-xl bg-ink-2/60 px-3.5 py-2.5">
          <p class="${micro} text-faint">${esc(comment.author || 'ไม่ระบุชื่อ')} · ${ago(comment.createdAt)}</p>
          <p class="mt-1 text-[15px] leading-relaxed">${esc(comment.text)}</p>
          <button type="button" data-reply="${esc(comment.id)}" class="${cx(micro, 'mt-2 text-blue transition-opacity hover:opacity-70')}">ตอบกลับ</button>
        </div>
        ${replies.length ? `<ul class="mt-2 grid gap-2 border-l border-hair-soft pl-3.5">${replies.map((reply) => `
          <li class="rounded-lg bg-ink-2/35 px-3 py-2">
            <p class="${micro} text-faint">${esc(reply.author || 'ไม่ระบุชื่อ')} · ${ago(reply.createdAt)}</p>
            <p class="mt-1 text-[14px] leading-relaxed text-dim">${esc(reply.text)}</p>
          </li>`).join('')}</ul>` : ''}
      </li>`;
  }

  function noteHtml(note) {
    const s = noteUi(note.id);
    const role = roleMeta(note.role);
    const roots = note.comments.filter((c) => c.parentId === null);
    const repliesOf = (id) => note.comments.filter((c) => c.parentId === id);
    const replyTo = s.replyTo && note.comments.find((c) => c.id === s.replyTo);

    return `
      <article data-note="${esc(note.id)}" class="rounded-panel border border-hair bg-panel-2 transition-colors hover:border-hair-soft">
        <header class="flex flex-wrap items-center gap-x-2.5 gap-y-1 px-5 pt-4">
          ${role
            ? `<span class="${cx('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px]', role.chip)}"><span class="${cx('size-1.5 rounded-full', role.dot)}"></span>${esc(role.key)}</span>`
            : `<span class="${micro} text-faint">ทั่วไป</span>`}
          <span class="${micro} text-faint">${ago(note.createdAt)}${note.author ? ' · ' + esc(note.author) : ''}</span>
        </header>
        <div class="px-5 pt-3">
          <h3 class="text-[clamp(1.0625rem,1.5vw,1.25rem)] leading-snug font-medium tracking-[-0.025em]">${esc(note.problem)}</h3>
          ${note.want ? `<p class="mt-2.5 border-l-2 border-pink/40 pl-3 text-[15px] leading-relaxed text-dim">${esc(note.want)}</p>` : ''}
        </div>
        <footer class="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-hair-soft px-5 py-3">
          <button type="button" data-toggle aria-expanded="${s.open}" class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[14px] text-dim transition-colors hover:bg-hair-soft hover:text-text">${note.comments.length > 0 ? note.comments.length + ' ความคิดเห็น' : 'เขียนความคิดเห็น'}</button>
          <button type="button" data-report ${s.busy || s.reported ? 'disabled' : ''} title="แจ้งว่าไม่เหมาะสม · ครบ ${REPORT_THRESHOLD} ครั้งจะถูกซ่อน" class="${cx(micro, 'rounded-full px-2.5 py-1 text-faint transition-colors hover:text-pink disabled:opacity-50')}">${s.reported ? 'แจ้งแล้ว' : 'ไม่เหมาะสม'}</button>
        </footer>
        ${s.open ? `
        <div class="border-t border-hair-soft px-5 py-4">
          ${note.comments.length === 0
            ? `<p class="${micro} mb-3 text-faint">ยังไม่มีความคิดเห็น — เป็นคนแรกที่ตอบ</p>`
            : `<ul class="thread -mx-1 mb-4 grid gap-3 px-1">${roots.map((c) => commentHtml(c, repliesOf(c.id))).join('')}</ul>`}
          ${replyTo ? `<p class="${micro} mb-2 text-blue">ตอบกลับ ${esc(replyTo.author || 'ไม่ระบุชื่อ')}<button type="button" data-cancel-reply class="ml-2 text-faint hover:text-text">ยกเลิก</button></p>` : ''}
          <textarea data-comment-text rows="2" maxlength="600" placeholder="เขียนความคิดเห็นหรือคำตอบ…" class="${input} resize-y">${esc(s.text)}</textarea>
          <div class="mt-2.5 flex flex-wrap items-center gap-2">
            <input data-comment-author maxlength="40" placeholder="ชื่อ (ไม่บังคับ)" value="${esc(s.author)}" class="min-w-32 flex-1 rounded-full border border-hair bg-ink-2/70 px-3.5 py-2 text-[14px] outline-none transition-colors placeholder:text-faint focus:border-pink/55" />
            <button type="button" data-send ${s.busy || s.text.trim().length < 2 ? 'disabled' : ''} class="min-h-10 rounded-full border border-text bg-text px-5 text-[14px] font-medium text-ink transition-all hover:-translate-y-0.5 disabled:translate-y-0 disabled:opacity-40">ส่ง</button>
          </div>
          ${s.error ? `<p class="mt-2 text-[13px] text-pink">${esc(s.error)}</p>` : ''}
        </div>` : ''}
      </article>`;
  }

  /* --------------------------------------------------------- list/view */
  function listHtml() {
    const { notes, filter } = state;
    const counts = Object.fromEntries(ROLES.map((r) => [r.key, notes.filter((n) => n.role === r.key).length]));
    const visible = filter ? notes.filter((n) => n.role === filter) : notes;
    const shown = visible.slice(0, state.limit);
    const remaining = visible.length - shown.length;
    const pill = (active) => (active ? 'border-text bg-text text-ink' : 'border-hair text-faint hover:text-dim');

    return `
      <div class="min-w-0">
        <div class="mb-5 flex flex-wrap items-center gap-2">
          <button type="button" data-filter="" aria-pressed="${filter === null}" class="${cx('rounded-full border px-3 py-1.5 font-mono text-[11px] transition-colors', pill(filter === null))}">ทั้งหมด ${notes.length}</button>
          ${ROLES.filter((r) => counts[r.key] > 0).map((r) => `<button type="button" data-filter="${esc(r.key)}" aria-pressed="${filter === r.key}" class="${cx('inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-mono text-[11px] transition-colors', pill(filter === r.key))}"><span class="${cx('size-1.5 rounded-full', r.dot)}"></span>${esc(r.key)} ${counts[r.key]}</button>`).join('')}
        </div>
        ${visible.length === 0 ? `
          <div class="rounded-panel border border-hair-soft px-6 py-14 text-center">
            <p class="text-[16px] text-dim">${filter ? 'ยังไม่มีปัญหาที่ระบุว่า ' + esc(filter) : 'ยังไม่มีปัญหาที่ส่งเข้ามา'}</p>
            <p class="mt-1.5 text-[14px] text-faint">เป็นคนแรกที่ส่งก็ได้ ทางซ้ายเลย</p>
          </div>` : ''}
        <ul class="grid gap-3.5">${shown.map((n) => `<li data-li="${esc(n.id)}">${noteHtml(n)}</li>`).join('')}</ul>
        ${remaining > 0 ? `<button type="button" data-more class="mt-5 min-h-11 w-full rounded-full border border-hair text-[14px] text-dim transition-colors hover:border-hair-soft hover:text-text">แสดงอีก ${Math.min(PAGE, remaining)} รายการ</button>` : ''}
        ${state.error ? `<p class="mt-4 text-[14px] text-pink">${esc(state.error)} — <button type="button" data-retry class="underline">ลองใหม่</button></p>` : ''}
      </div>`;
  }

  mount.className = 'grid gap-10 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] lg:gap-14';
  mount.innerHTML = '<div data-form></div><div data-list></div>';
  const formEl = mount.querySelector('[data-form]');
  const listEl = mount.querySelector('[data-list]');
  const renderForm = () => {
    const active = document.activeElement;
    const name = active && formEl.contains(active) ? active.name : null;
    formEl.innerHTML = formHtml();
    if (name) { const el = formEl.querySelector(`[name="${name}"]`); el?.focus(); if (el?.setSelectionRange) el.setSelectionRange(el.value.length, el.value.length); }
  };
  const renderList = () => { listEl.innerHTML = listHtml(); };
  const renderNote = (id) => {
    const li = listEl.querySelector(`[data-li="${CSS.escape(id)}"]`);
    const note = state.notes.find((n) => n.id === id);
    if (li && note) li.innerHTML = noteHtml(note);
  };
  renderForm();
  renderList();

  /* ------------------------------------------------------------ events */
  // form inputs: update counters/button without re-rendering (keeps focus and caret)
  formEl.addEventListener('input', (event) => {
    const el = event.target;
    if (!el.name) return;
    form[el.name] = el.value;
    const counter = formEl.querySelector(`[data-count="${el.name}"]`);
    if (counter) counter.textContent = el.value.length + '/400';
    formEl.querySelector('button[type="submit"]').disabled = form.busy || form.problem.trim().length < 4;
  });
  formEl.addEventListener('click', (event) => {
    const button = event.target.closest('[data-role]');
    if (!button) return;
    form.role = form.role === button.dataset.role ? null : button.dataset.role;
    renderForm();
  });
  formEl.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (form.busy || form.problem.trim().length < 4) return;
    form.busy = true; form.error = '';
    renderForm();
    try {
      const data = await api('/api/notes', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ problem: form.problem, want: form.want, author: form.author, role: form.role }),
      });
      state.notes = [data.note, ...state.notes];
      state.filter = null; state.limit = PAGE;
      Object.assign(form, { problem: '', want: '', author: '', role: null });
      renderList();
    } catch (err) {
      form.error = err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ';
    } finally {
      form.busy = false;
      renderForm();
    }
  });

  async function load() {
    try {
      const data = await api('/api/notes', { cache: 'no-store' });
      state.notes = data.notes; state.error = '';
    } catch (err) {
      state.error = err instanceof Error ? err.message : 'โหลดไม่สำเร็จ';
    }
    renderList();
  }

  listEl.addEventListener('input', (event) => {
    const article = event.target.closest('[data-note]');
    if (!article) return;
    const s = noteUi(article.dataset.note);
    if (event.target.matches('[data-comment-text]')) {
      s.text = event.target.value;
      article.querySelector('[data-send]').disabled = s.busy || s.text.trim().length < 2;
    } else if (event.target.matches('[data-comment-author]')) s.author = event.target.value;
  });

  listEl.addEventListener('click', async (event) => {
    const t = event.target;
    const filter = t.closest('[data-filter]');
    if (filter) { state.filter = filter.dataset.filter && state.filter !== filter.dataset.filter ? filter.dataset.filter : null; renderList(); return; }
    if (t.closest('[data-more]')) { state.limit += PAGE; renderList(); return; }
    if (t.closest('[data-retry]')) { void load(); return; }

    const article = t.closest('[data-note]');
    if (!article) return;
    const id = article.dataset.note;
    const s = noteUi(id);
    const note = state.notes.find((n) => n.id === id);
    if (!note) return;

    if (t.closest('[data-toggle]')) { s.open = !s.open; renderNote(id); return; }
    if (t.closest('[data-cancel-reply]')) { s.replyTo = null; renderNote(id); return; }
    const reply = t.closest('[data-reply]');
    if (reply) { s.replyTo = reply.dataset.reply; renderNote(id); listEl.querySelector(`[data-li="${CSS.escape(id)}"] [data-comment-text]`)?.focus(); return; }

    if (t.closest('[data-send]')) {
      const body = s.text.trim();
      if (body.length < 2 || s.busy) return;
      s.busy = true; s.error = ''; renderNote(id);
      try {
        const data = await api(`/api/notes/${encodeURIComponent(id)}/comments`, {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ text: body, author: s.author, parentId: s.replyTo }),
        });
        note.comments = [...note.comments, data.comment];
        s.text = ''; s.replyTo = null;
      } catch (err) {
        s.error = err instanceof Error ? err.message : 'ส่งไม่สำเร็จ';
      } finally {
        s.busy = false; renderNote(id);
      }
      return;
    }

    if (t.closest('[data-report]')) {
      if (s.busy || s.reported) return;
      s.busy = true; renderNote(id);
      try {
        const data = await api(`/api/notes/${encodeURIComponent(id)}/report`, { method: 'POST' });
        s.reported = true;
        // past the threshold the server stops serving it, so drop it here too
        if (data.hidden) { state.notes = state.notes.filter((n) => n.id !== id); s.busy = false; renderList(); return; }
      } catch (err) {
        s.error = err instanceof Error ? err.message : 'แจ้งไม่สำเร็จ';
      } finally {
        s.busy = false;
        if (listEl.querySelector(`[data-li="${CSS.escape(id)}"]`)) renderNote(id);
      }
    }
  });

  // The list is already in the HTML from the server, so this is only a quiet background refresh.
  api('/api/notes', { cache: 'no-store' })
    .then((data) => { state.notes = data.notes; state.error = ''; renderList(); })
    .catch((err) => { if (state.notes.length === 0) { state.error = err instanceof Error ? err.message : 'โหลดไม่สำเร็จ'; renderList(); } });
})();
