// AI Rank by User — ported from the Next.js AiLeaderboard, AiComments and ProviderLogo components.
(() => {
  const mount = document.getElementById('ai-rank');
  if (!mount) return;
  const init = JSON.parse(document.getElementById('ai-rank-data').textContent);
  const signedIn = init.signedIn;
  const PAGE = 24;

  const state = { models: init.models, search: '', provider: '', limit: PAGE, busy: false, message: '', open: new Set() };
  /** per-model comment state */
  const cm = {};
  const cs = (id) => (cm[id] ||= { comments: [], nextBefore: null, text: '', busy: true, error: '', loaded: false, started: false });

  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const logos = { anthropic: 'anthropic', openai: 'openai', google: 'google', deepseek: 'deepseek', mistral: 'mistral', 'mistral ai': 'mistral', xai: 'xai', 'moonshot ai': 'moonshot-ai', alibaba: 'alibaba', microsoft: 'microsoft' };
  const logo = (provider) => {
    const file = logos[provider.trim().toLowerCase()];
    const initials = esc(Array.from(provider.trim()).slice(0, 2).join(''));
    return `<span class="inline-flex size-6 shrink-0 items-center justify-center rounded-md border border-hair bg-white p-1">${file
      ? `<img src="/images/providers/${file}.svg" alt="${esc(provider)} logo" width="16" height="16" class="size-4 object-contain" data-logo />`
      : `<span aria-hidden="true" class="text-[9px] font-semibold uppercase text-slate-700">${initials}</span>`}</span>`;
  };
  const fmt = (iso) => new Date(iso).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', dateStyle: 'medium', timeStyle: 'short' });

  async function api(url, method, body) {
    const response = await fetch(url, { method, ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'ระบบขัดข้อง กรุณาลองใหม่');
    return data;
  }

  /* ----------------------------------------------------------- comments */
  function commentsHtml(model) {
    const s = cs(model.id);
    return `<div class="mt-4 border-t border-hair pt-5" data-comments="${esc(model.id)}">
      ${signedIn
        ? `<form data-comment-form><label class="block text-xs text-dim">แบ่งปันประสบการณ์ใช้งาน<textarea required minlength="2" maxlength="2000" placeholder="โมเดลนี้ช่วยงานอะไรได้ดี มีอะไรที่อยากแนะนำ?" class="mt-2 min-h-24 w-full resize-y rounded-xl border border-hair bg-ink px-4 py-3 text-sm text-text outline-none focus:border-mint/50">${esc(s.text)}</textarea></label><div class="mt-2 flex items-center justify-between"><span class="text-xs text-faint" data-count>${s.text.length}/2,000</span><button data-send ${s.busy || s.text.trim().length < 2 ? 'disabled' : ''} class="rounded-lg bg-mint px-4 py-2 text-xs text-on-accent disabled:opacity-40">ส่งความคิดเห็น</button></div></form>`
        : '<p class="text-sm text-dim"><a href="/login" class="text-mint underline underline-offset-4">เข้าสู่ระบบ</a> เพื่อร่วมแสดงความคิดเห็น</p>'}
      ${s.error ? `<p role="alert" class="mt-4 text-sm text-danger">${esc(s.error)}</p>` : ''}
      ${!s.loaded && !s.busy ? '<button data-reload class="mt-3 text-xs text-mint">ลองโหลดใหม่</button>' : ''}
      ${s.busy ? '<p role="status" class="mt-4 text-xs text-dim">กำลังโหลด…</p>' : ''}
      ${s.loaded && !s.comments.length ? '<p class="mt-6 text-sm text-faint">ยังไม่มีความคิดเห็น มาแบ่งปันเป็นคนแรกได้เลย</p>' : ''}
      <ul class="mt-5 space-y-4">${s.comments.map((c) => `<li class="rounded-xl bg-wash/[.025] p-4"><div class="flex items-start gap-3"><span aria-hidden="true" class="grid size-8 shrink-0 place-items-center rounded-full bg-mint/10 text-sm text-mint">${esc(Array.from(c.author)[0] || '')}</span><div class="min-w-0 flex-1"><p class="break-words text-sm">${esc(c.author)}</p><time datetime="${esc(c.createdAt)}" class="text-[10px] text-faint">${esc(fmt(c.createdAt))}</time></div>${c.canDelete ? `<button data-delete="${c.id}" ${s.busy ? 'disabled' : ''} class="text-xs text-dim hover:text-danger">ลบ</button>` : ''}</div><p class="mt-3 whitespace-pre-wrap break-words text-sm leading-7 text-dim">${esc(c.text)}</p></li>`).join('')}</ul>
      ${s.nextBefore ? `<button data-more ${s.busy ? 'disabled' : ''} class="mt-5 text-xs text-mint">โหลดความคิดเห็นเพิ่มเติม ↓</button>` : ''}
    </div>`;
  }

  async function commentRequest(model, method, body) {
    const s = cs(model.id);
    s.busy = true; s.error = ''; renderItem(model.id);
    const endpoint = `/api/ai-rank/${encodeURIComponent(model.id)}/comments`;
    try {
      const data = await api(endpoint + (method === 'GET' && s.nextBefore ? `?before=${s.nextBefore}` : ''), method, body);
      s.comments = method === 'GET' && s.loaded ? [...s.comments, ...data.comments] : data.comments;
      s.nextBefore = data.nextBefore; s.loaded = true;
      model.commentCount = data.total;
      if (method === 'POST') s.text = '';
    } catch (error) { s.error = error instanceof Error ? error.message : 'ระบบขัดข้อง กรุณาลองใหม่'; }
    finally { s.busy = false; renderItem(model.id); }
  }

  /* --------------------------------------------------------------- list */
  function itemHtml(model) {
    const rank = model.sourceRank;
    const open = state.open.has(model.id);
    return `<div class="grid grid-cols-[40px_minmax(0,1fr)] items-start gap-x-3 gap-y-2 sm:grid-cols-[40px_minmax(0,1fr)_90px]">
        <span class="flex size-10 shrink-0 flex-col items-center justify-center rounded-xl border border-hair font-mono text-lg text-mint">${rank ? String(rank).padStart(2, '0') : '—'}<span class="text-[8px] tracking-wider text-dim">${rank ? 'TOP' : ''}</span></span>
        <div class="min-w-0 flex-1"><div class="flex min-w-0 items-center gap-2">${logo(model.provider)}<p class="min-w-0 break-words text-[10px] uppercase tracking-widest text-dim">${esc(model.provider)}</p></div>
          <h2 class="mt-1 break-words text-lg font-medium leading-6">${esc(model.name)}</h2>
          <p class="mt-2 break-words text-xs leading-6 text-dim">${esc(model.description)}</p>
          <a href="${esc(model.url)}" target="_blank" rel="noopener noreferrer" class="mt-3 inline-block text-xs text-blue">ข้อมูลโมเดล ↗</a></div>
        <div class="col-start-2 flex items-baseline gap-2 sm:col-start-3 sm:row-start-1 sm:block sm:text-right"><p class="font-mono text-2xl text-mint">${model.average === null ? '—' : model.average.toFixed(2)}<span class="ml-1 text-sm text-faint">/ 5</span></p><p class="mt-1 text-xs text-dim">${model.votes ? model.votes + ' คะแนน' : 'ยังไม่มีคะแนน'}</p></div>
      </div>
      <div class="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-hair pt-3"><p class="text-xs text-dim">${model.myRating ? `คะแนนของคุณ ${model.myRating}/5 · กดเพื่อเปลี่ยน` : 'คุณให้โมเดลนี้กี่ดาว?'}</p>
        <div role="group" aria-label="ให้คะแนน ${esc(model.name)}" class="flex gap-1">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-rate="${n}" ${!signedIn || state.busy ? 'disabled' : ''} aria-label="${esc(model.name)} ${n} ดาว" aria-pressed="${model.myRating === n}" class="grid size-10 place-items-center rounded-lg text-2xl transition-colors enabled:hover:bg-mint/10 enabled:hover:text-mint disabled:cursor-not-allowed ${n <= (model.myRating || 0) ? 'text-mint' : 'text-faint'}">★</button>`).join('')}</div></div>
      <button type="button" data-toggle-comments aria-expanded="${open}" class="mt-2 inline-flex min-h-10 items-center text-xs text-blue">${open ? 'ปิดความคิดเห็น' : 'ความคิดเห็น'} (${model.commentCount}) ${open ? '↑' : '↓'}</button>
      ${open ? commentsHtml(model) : ''}`;
  }

  const filtered = () => state.models.filter((m) => (!state.provider || m.provider === state.provider) && `${m.name} ${m.provider}`.toLowerCase().includes(state.search.toLowerCase()));

  function shellHtml() {
    const providers = Array.from(new Set(state.models.map((m) => m.provider))).sort();
    return `
      <div class="my-6 flex flex-wrap items-center gap-x-8 gap-y-3 border-y border-hair py-4"><div class="flex items-baseline gap-3"><span class="font-mono text-xl text-mint" data-total>${state.models.length}</span><span class="text-xs text-dim">โมเดล</span></div><div class="flex items-baseline gap-3"><span class="font-mono text-2xl text-blue" data-votes>0</span><span class="text-xs text-dim">คะแนนจากผู้ใช้</span></div><p class="text-[11px] text-faint sm:ml-auto">เรียงตามอันดับ BenchLM · TOP ก่อน</p></div>
      <div class="mb-4 grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,240px)]"><label class="min-w-0"><span class="sr-only">ค้นหาโมเดล</span><input data-search placeholder="ค้นหาโมเดลหรือผู้พัฒนา…" class="h-11 w-full min-w-0 rounded-xl border border-hair bg-ink-2 px-4 text-sm outline-none focus:border-mint/50" /></label><label class="flex min-w-0 items-center gap-2 text-xs text-dim"><span class="shrink-0">ผู้พัฒนา</span><select data-provider class="h-11 w-full min-w-0 rounded-xl border border-hair bg-ink-2 px-3 text-sm text-text"><option value="">ทั้งหมด</option>${providers.map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join('')}</select></label></div>
      <p class="mb-4 text-xs text-faint" data-shown></p>
      ${signedIn ? '' : '<p class="mb-4 rounded-xl border border-mint/20 bg-mint/5 px-4 py-3 text-xs text-dim"><a href="/login" class="text-mint underline underline-offset-4">เข้าสู่ระบบ</a> เพื่อให้คะแนนโมเดลที่คุณเคยใช้งาน</p>'}
      <p role="status" aria-live="polite" data-message class="sr-only"></p>
      <ol class="grid items-start gap-4 lg:grid-cols-2" data-list></ol>
      <button data-more-models hidden class="mt-8 w-full rounded-xl border border-hair p-4 text-sm text-mint hover:border-mint/40">แสดงโมเดลเพิ่มเติม ↓</button>
      <p data-empty hidden class="py-12 text-center text-dim"></p>
      <p class="mt-8 text-xs leading-6 text-faint">คะแนนสะท้อนความคิดเห็นของผู้ใช้ · หนึ่งบัญชีให้คะแนนได้หนึ่งครั้งต่อโมเดลและแก้ไขได้<br />ลำดับโมเดลอ้างอิงอันดับ benchmark ของ BenchLM · คะแนนดาวเป็นความคิดเห็นของสมาชิกในเว็บนี้<br />รายชื่ออ้างอิงจาก <a href="https://benchlm.ai/models" target="_blank" rel="noopener noreferrer" class="text-blue">BenchLM ↗</a> · นำเข้า ${esc(new Date(init.importedAt).toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok' }))}</p>`;
  }

  mount.innerHTML = shellHtml();
  const $ = (s) => mount.querySelector(s);
  const list = $('[data-list]');

  function render() {
    const all = filtered();
    const visible = all.slice(0, state.limit);
    $('[data-total]').textContent = state.models.length;
    $('[data-votes]').textContent = state.models.reduce((sum, m) => sum + m.votes, 0);
    $('[data-shown]').textContent = `แสดง ${visible.length} จาก ${all.length} โมเดล`;
    list.innerHTML = visible.map((m) => `<li data-model="${esc(m.id)}" class="min-w-0 rounded-2xl border border-hair bg-ink-2/70 p-4 sm:p-5">${itemHtml(m)}</li>`).join('');
    $('[data-more-models]').hidden = all.length <= state.limit;
    const empty = $('[data-empty]');
    empty.hidden = visible.length > 0;
    empty.textContent = state.models.length ? 'ไม่พบโมเดลที่ค้นหา' : 'กำลังเตรียมรายชื่อโมเดลสำหรับให้คะแนน';
    const msg = $('[data-message]');
    msg.textContent = state.message;
    msg.className = state.message ? 'mb-3 text-sm text-mint' : 'sr-only';
    list.querySelectorAll('[data-logo]').forEach((img) => img.addEventListener('error', () => { img.replaceWith(Object.assign(document.createElement('span'), { className: 'text-[9px] font-semibold uppercase text-slate-700', textContent: Array.from(img.alt.replace(/ logo$/, '').trim()).slice(0, 2).join('') })); }, { once: true }));
  }

  function renderItem(id) {
    const li = list.querySelector(`[data-model="${CSS.escape(id)}"]`);
    const model = state.models.find((m) => m.id === id);
    if (!li || !model) return;
    const active = document.activeElement;
    const typing = active && li.contains(active) && active.tagName === 'TEXTAREA';
    li.innerHTML = itemHtml(model);
    if (typing) li.querySelector('textarea')?.focus();
    li.querySelectorAll('[data-logo]').forEach((img) => img.addEventListener('error', () => img.remove(), { once: true }));
    $('[data-votes]').textContent = state.models.reduce((sum, m) => sum + m.votes, 0);
  }

  /* ------------------------------------------------------------- events */
  $('[data-search]').addEventListener('input', (e) => { state.search = e.target.value; state.limit = PAGE; render(); });
  $('[data-provider]').addEventListener('change', (e) => { state.provider = e.target.value; state.limit = PAGE; render(); });
  $('[data-more-models]').addEventListener('click', () => { state.limit += PAGE; render(); });

  list.addEventListener('input', (e) => {
    const li = e.target.closest('[data-model]');
    if (!li || e.target.tagName !== 'TEXTAREA') return;
    const s = cs(li.dataset.model);
    s.text = e.target.value;
    li.querySelector('[data-count]').textContent = `${s.text.length.toLocaleString('en-US')}/2,000`;
    li.querySelector('[data-send]').disabled = s.busy || s.text.trim().length < 2;
  });
  list.addEventListener('submit', (e) => {
    e.preventDefault();
    const li = e.target.closest('[data-model]');
    const model = state.models.find((m) => m.id === li.dataset.model);
    void commentRequest(model, 'POST', { text: cs(model.id).text });
  });
  list.addEventListener('click', async (e) => {
    const li = e.target.closest('[data-model]');
    if (!li) return;
    const model = state.models.find((m) => m.id === li.dataset.model);
    const t = e.target;

    const rate = t.closest('[data-rate]');
    if (rate) {
      state.busy = true; state.message = ''; render();
      try {
        const data = await api('/api/ai-rank', 'POST', { modelId: model.id, score: Number(rate.dataset.rate) });
        state.models = data.models; state.message = 'บันทึกคะแนนแล้ว ขอบคุณที่ร่วมจัดอันดับ';
      } catch (error) { state.message = error instanceof Error ? error.message : 'บันทึกไม่สำเร็จ กรุณาลองใหม่'; }
      finally { state.busy = false; render(); }
      return;
    }
    if (t.closest('[data-toggle-comments]')) {
      if (state.open.has(model.id)) state.open.delete(model.id); else state.open.add(model.id);
      const s = cs(model.id);
      renderItem(model.id);
      if (state.open.has(model.id) && !s.started) { s.started = true; s.busy = false; void commentRequest(model, 'GET'); }
      return;
    }
    if (t.closest('[data-more]') || t.closest('[data-reload]')) { void commentRequest(model, 'GET'); return; }
    const del = t.closest('[data-delete]');
    if (del && window.confirm('ลบความคิดเห็นนี้?')) void commentRequest(model, 'DELETE', { commentId: Number(del.dataset.delete) });
  });

  render();
})();
