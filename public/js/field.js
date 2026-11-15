// Yurachi Studio — "Field terminal" client (ทุกหน้า) · ดัดแปลงจากต้นแบบ endfield-welcome.html
// boot, motion toggle, เมนูมือถือ, พิมพ์ทีละตัว, นับเลข, scramble หัวข้อ, reveal, reticle, การ์ดเอียง,
// terrain WebGL (hero + การ์ดแนะนำ), ticker, ตัวกรองผลงาน, ฟอร์มร่างอีเมล, ตัวเลขสด
// ทุกส่วนเช็กก่อนว่ามี element — หน้าอื่น (login, files, …) ใช้ไฟล์เดียวกันได้
(() => {
  const root = document.documentElement;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const store = {
    get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
  };
  let motion = !root.classList.contains('motion-off');

  /* ---------- Motion ---------- */
  const motionBtn = $('#ef-motion-btn');
  function setMotion(on, save) {
    motion = on;
    root.classList.toggle('motion-off', !on);
    motionBtn?.setAttribute('aria-pressed', String(on));
    const belt = $('#ef-belt-svg');
    if (belt?.pauseAnimations) on ? belt.unpauseAnimations() : belt.pauseAnimations();
    if (save) store.set('ef-motion', on ? 'on' : 'off');
  }
  motionBtn?.addEventListener('click', () => setMotion(!motion, true));
  setMotion(motion, false);

  /* ---------- Boot ---------- */
  const boot = $('#ef-boot');
  let booted = false;
  function finishBoot() {
    if (booted) return;
    booted = true;
    boot?.classList.add('done');
    delete root.dataset.boot;
    root.classList.add('ready');
    startIntro();
  }
  if (!boot || root.dataset.boot !== '1') finishBoot();
  else {
    try { sessionStorage.setItem('ef-booted', '1'); } catch {}
    const items = $$('#ef-boot-log li');
    const bar = $('#ef-boot-bar'), pct = $('#ef-boot-pct');
    const t0 = performance.now(), D = 1700;
    const tick = () => {
      if (booted) return;
      const p = Math.min((performance.now() - t0) / D, 1);
      bar.style.transform = `scaleX(${p})`;
      pct.textContent = String(Math.round(p * 100)).padStart(3, '0') + '%';
      items.forEach((li, i) => li.classList.toggle('on', p > i / items.length));
      if (p < 1) requestAnimationFrame(tick); else setTimeout(finishBoot, 250);
    };
    requestAnimationFrame(tick);
    setTimeout(finishBoot, 3500); // กันค้าง (แท็บพื้นหลังที่ rAF ไม่วิ่ง)
    addEventListener('keydown', finishBoot, { once: true });
    boot.addEventListener('pointerdown', finishBoot, { once: true });
  }

  /* ---------- Intro: พิมพ์ทีละตัว + นับเลข ---------- */
  function startIntro() {
    if (!motion) return;
    const typed = $('.ef-typed');
    if (typed) {
      const full = typed.dataset.text || typed.textContent;
      const chars = [...full];
      typed.textContent = '';
      let i = 0;
      const ti = setInterval(() => { typed.textContent = chars.slice(0, ++i).join(''); if (i >= chars.length) clearInterval(ti); }, 42);
    }
    $$('[data-count]').forEach((el) => {
      const end = Number(el.dataset.count) || 0, s = performance.now() + 500, d = 1500;
      const step = (now) => {
        const p = Math.max(0, Math.min((now - s) / d, 1));
        el.textContent = String(Math.round(end * (1 - Math.pow(1 - p, 3))));
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }

  /* ---------- Scramble หัวข้อ (ข้อความจริงอยู่ใน span ที่ screen reader อ่าน) ---------- */
  const glyphs = '▚▞▙▟█▓▒░/\\<>_-=+#%$&01';
  $$('[data-scramble]').forEach((h) => {
    const txt = h.textContent;
    h.textContent = '';
    const sr = document.createElement('span'); sr.className = 'sr-only'; sr.textContent = txt;
    const vis = document.createElement('span'); vis.className = 'scr'; vis.setAttribute('aria-hidden', 'true'); vis.textContent = txt;
    h.append(sr, vis);
  });
  function scramble(h) {
    const el = $('.scr', h);
    if (!el || !motion) return;
    const txt = [...$('.sr-only', h).textContent];
    let f = 0;
    const total = 22;
    const run = () => {
      // ตัวไทยที่เป็นสระ/วรรณยุกต์บน-ล่างคงไว้ ไม่สุ่ม เพื่อไม่ให้ตัวอักษรลอย
      el.textContent = txt.map((c, i) => (c === ' ' || /[ัิ-ฺ็-๎]/.test(c) || i < (f / total) * txt.length ? c : glyphs[(Math.random() * glyphs.length) | 0])).join('');
      if (++f <= total) requestAnimationFrame(run); else el.textContent = txt.join('');
    };
    run();
  }

  /* ---------- Reveal ---------- */
  const reveals = $$('.reveal');
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add('is-in');
      const h = e.target.querySelector('[data-scramble]');
      if (h) scramble(h);
      io.unobserve(e.target);
    }), { threshold: 0.15 });
    reveals.forEach((el) => {
      if (el.classList.contains('ef-card')) el.style.transitionDelay = ([...el.parentNode.children].indexOf(el) % 3) * 90 + 'ms';
      io.observe(el);
    });
  } else reveals.forEach((el) => el.classList.add('is-in'));

  /* ---------- Reticle + พิกัด ---------- */
  const ret = $('#ef-reticle');
  const cx = $('#ef-cx'), cy = $('#ef-cy');
  let mx = innerWidth / 2, my = innerHeight / 2, rx = mx, ry = my, nmx = 0, nmy = 0;
  addEventListener('pointermove', (e) => {
    mx = e.clientX; my = e.clientY;
    nmx = (mx / innerWidth) * 2 - 1; nmy = (my / innerHeight) * 2 - 1;
    if (ret && e.pointerType === 'mouse') {
      ret.classList.add('live');
      ret.classList.toggle('hot', !!e.target.closest?.('a, button, input, textarea, select'));
    }
    if (cx) cx.textContent = (412 + nmx * 80).toFixed(2).padStart(7, '0');
    if (cy) cy.textContent = (1180 + nmy * 60).toFixed(2);
  }, { passive: true });
  if (ret && matchMedia('(pointer: fine)').matches) {
    const follow = () => {
      rx += (mx - rx) * 0.2; ry += (my - ry) * 0.2;
      ret.style.transform = `translate(${rx}px, ${ry}px)` + (ret.classList.contains('hot') ? ' rotate(45deg)' : '');
      requestAnimationFrame(follow);
    };
    requestAnimationFrame(follow);
  }

  /* ---------- การ์ดเอียง ---------- */
  $$('.ef-card').forEach((card) => {
    card.addEventListener('pointermove', (e) => {
      if (!motion || e.pointerType !== 'mouse') return;
      const r = card.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      card.style.transform = `rotateY(${x * 7}deg) rotateX(${-y * 7}deg) translateZ(0)`;
    });
    card.addEventListener('pointerleave', () => { card.style.transform = ''; });
  });

  /* ---------- ตัวเลขสด: uptime, เวลาท้องถิ่น, ผู้เข้าชม ---------- */
  const sig = $('#ef-sig');
  if (sig) setInterval(() => { if (motion && !document.hidden) sig.textContent = (98.6 + Math.random() * 1.3).toFixed(1); }, 1500);
  const clock = $('#ef-clock');
  if (clock) {
    const fmt = new Intl.DateTimeFormat('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
    const tickClock = () => { clock.textContent = fmt.format(new Date()); };
    tickClock(); setInterval(tickClock, 1000);
  }
  const visitors = $('#ef-visitors');
  if (visitors) {
    fetch('/api/visitors').then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (!d || typeof d.total !== 'number') return;
      const end = d.total, s = performance.now(), dur = 1200;
      const step = (now) => {
        const p = Math.min((now - s) / dur, 1);
        visitors.textContent = (motion ? Math.round(end * (1 - Math.pow(1 - p, 3))) : end).toLocaleString('th-TH');
        if (p < 1 && motion) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }).catch(() => {});
  }

  /* ---------- Terrain WebGL ---------- */
  function makeTerrain(canvas, opts) {
    const gl = canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: false });
    if (!gl) return null;
    const vs = `
      attribute vec2 p; uniform float t; uniform float asp; uniform vec2 m; uniform float amp;
      varying float vZ; varying float vH;
      float hash(vec2 q){ return fract(sin(dot(q, vec2(127.1,311.7))) * 43758.5453); }
      float noise(vec2 q){ vec2 i=floor(q), f=fract(q); vec2 u=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),u.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x), u.y); }
      float fbm(vec2 q){ float a=.5, s=0.; for(int i=0;i<4;i++){ s+=a*noise(q); q*=2.03; a*=.5; } return s; }
      void main(){
        vec2 q = vec2(p.x, p.y - t*1.6);
        float valley = smoothstep(.0, 9., abs(p.x));
        float h = (fbm(q*.16) - .35) * 5.5 * amp * (.25 + valley);
        vH = h; vZ = p.y;
        vec3 c = vec3(p.x, h, p.y) - vec3(m.x*2., 3.8 - m.y*.4, 0.);
        float pitch = .46 + m.y*.05; float cy = cos(pitch), sy = sin(pitch);
        vec3 v = vec3(c.x, c.y*cy - c.z*sy, c.y*sy + c.z*cy);
        float f = 1.6, n = .1, fr = 120.;
        gl_Position = vec4(v.x*f/asp, v.y*f, (v.z*(fr+n)/(n-fr)) + 2.*fr*n/(n-fr), -v.z);
      }`;
    const fs = `
      precision highp float; uniform float t; varying float vZ; varying float vH;
      void main(){
        float fog = smoothstep(-72., -18., vZ);
        float near = 1. - smoothstep(-3., -1., vZ);
        float scanZ = -mod(t*14., 80.);
        float scan = 1. - smoothstep(0., 2.2, abs(vZ - scanZ));
        vec3 base = mix(vec3(.42,.43,.46), vec3(.92,.92,.94), clamp(vH*.3+.35,0.,1.));
        vec3 col = mix(base, vec3(1., .898, 0.), scan);
        float peak = smoothstep(1.4, 2.6, vH);
        col = mix(col, vec3(1., .353, .122), peak*.8);
        gl_FragColor = vec4(col, (.62 + scan*.38 + peak*.3) * fog * near);
      }`;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null; };
    const prog = gl.createProgram();
    const a = sh(gl.VERTEX_SHADER, vs), b = sh(gl.FRAGMENT_SHADER, fs);
    if (!a || !b) return null;
    gl.attachShader(prog, a); gl.attachShader(prog, b); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    gl.useProgram(prog);
    const W = opts.cols, H = opts.rows, sx = opts.span / W, sz = 70 / H;
    const P = (i, j) => [-opts.span / 2 + i * sx, -1 - j * sz];
    const verts = [];
    for (let j = 0; j <= H; j++) for (let i = 0; i < W; i++) verts.push(...P(i, j), ...P(i + 1, j));
    for (let i = 0; i <= W; i++) for (let j = 0; j < H; j++) verts.push(...P(i, j), ...P(i, j + 1));
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uT = gl.getUniformLocation(prog, 't'), uA = gl.getUniformLocation(prog, 'asp'), uM = gl.getUniformLocation(prog, 'm'), uAmp = gl.getUniformLocation(prog, 'amp');
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    const count = verts.length / 2;
    let w = 0, h = 0;
    const sm = [0, 0];
    return (time, mouse) => {
      const r = canvas.getBoundingClientRect();
      if (r.width !== w || r.height !== h) {
        w = r.width; h = r.height;
        const dpr = Math.min(devicePixelRatio || 1, 2);
        canvas.width = Math.max(1, w * dpr); canvas.height = Math.max(1, h * dpr);
        gl.viewport(0, 0, canvas.width, canvas.height);
      }
      if (!w || !h) return;
      sm[0] += (mouse[0] - sm[0]) * 0.05; sm[1] += (mouse[1] - sm[1]) * 0.05;
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(uT, time); gl.uniform1f(uA, w / h); gl.uniform2f(uM, sm[0], sm[1]); gl.uniform1f(uAmp, opts.amp);
      gl.drawArrays(gl.LINES, 0, count);
    };
  }

  const heroCanvas = $('#ef-terrain');
  const drawHero = heroCanvas ? makeTerrain(heroCanvas, { cols: 70, rows: 56, span: 60, amp: 1 }) : null;
  if (drawHero) $('.ef-hero-fallback')?.remove();
  const miniCanvas = $('.ef-mini');
  const drawMini = miniCanvas ? makeTerrain(miniCanvas, { cols: 40, rows: 36, span: 36, amp: 1.4 }) : null;
  if (drawHero || drawMini) {
    let heroVisible = true, miniVisible = false, drewOnce = false;
    if (heroCanvas) new IntersectionObserver(([e]) => { heroVisible = e.isIntersecting; }).observe(heroCanvas);
    if (miniCanvas) new IntersectionObserver(([e]) => { miniVisible = e.isIntersecting; }).observe(miniCanvas);
    let simT = 12, last = performance.now();
    const loop = (now) => {
      const dt = Math.min((now - last) / 1000, 0.05); last = now;
      if (motion && !document.hidden) simT += dt;
      if (drawHero && (heroVisible && (motion || !drewOnce))) { drawHero(simT, motion ? [nmx, nmy] : [0, 0]); drewOnce = true; }
      if (drawMini && miniVisible) drawMini(simT * 0.8 + 40, [0, 0]);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  /* ---------- Ticker ---------- */
  const ticker = $('#ef-ticker'), tBtn = $('#ef-ticker-toggle');
  tBtn?.addEventListener('click', () => {
    const p = ticker.classList.toggle('is-paused');
    tBtn.setAttribute('aria-pressed', String(p));
    tBtn.firstChild.textContent = p ? 'Play' : 'Pause';
  });

  /* ---------- เมนูมือถือ ---------- */
  const menuBtn = $('#ef-menu-btn'), nav = $('#primary-nav');
  if (menuBtn && nav) {
    const setMenu = (open) => {
      nav.classList.toggle('is-open', open);
      menuBtn.setAttribute('aria-expanded', String(open));
      menuBtn.setAttribute('aria-label', open ? 'ปิดเมนู' : 'เปิดเมนู');
      if (open) setTimeout(() => $('a', nav)?.focus(), 60);
    };
    menuBtn.addEventListener('click', () => setMenu(menuBtn.getAttribute('aria-expanded') !== 'true'));
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && menuBtn.getAttribute('aria-expanded') === 'true') { setMenu(false); menuBtn.focus(); } });
    nav.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
  }

  /* ---------- ไฮไลต์เมนูตาม section ที่กำลังดู ---------- */
  const navLinks = $$('[data-nav]');
  const sections = navLinks.map((a) => document.getElementById(a.dataset.nav)).filter(Boolean);
  if (sections.length && 'IntersectionObserver' in window) {
    const spy = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (!e.isIntersecting) return;
      navLinks.forEach((a) => (a.dataset.nav === e.target.id ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
    }), { rootMargin: '-45% 0px -50% 0px' });
    sections.forEach((s) => spy.observe(s));
  }

  /* ---------- ตัวกรองผลงาน ---------- */
  const chips = $$('.ef-filters [data-filter]');
  const cards = $$('#ef-cards .ef-card');
  const empty = $('#ef-empty'), fStatus = $('#ef-filter-status');
  function applyFilter(type) {
    let shown = 0;
    cards.forEach((c) => {
      const m = type === 'all' || c.dataset.type === type;
      c.hidden = !m;
      if (m) { if (c.dataset.type !== 'cta') shown++; c.classList.add('is-in'); }
    });
    chips.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filter === type)));
    if (empty) empty.hidden = shown !== 0;
    if (fStatus) fStatus.textContent = shown ? `แสดง ${shown} ผลงาน` : 'ยังไม่มีผลงานในหมวดนี้';
  }
  chips.forEach((b) => b.addEventListener('click', () => applyFilter(b.dataset.filter)));
  $('#ef-show-all')?.addEventListener('click', () => { applyFilter('all'); chips[0]?.focus(); });

  /* ---------- ฟอร์มส่งโจทย์ → ร่างอีเมล ---------- */
  const form = $('#ef-brief');
  if (form) {
    const text = $('#ef-brief-text'), name = $('#ef-brief-name');
    const err = $('#ef-brief-error'), st = $('#ef-brief-status');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      st.textContent = '';
      const brief = text.value.trim();
      if (brief.length < 8) {
        text.removeAttribute('aria-invalid'); void text.offsetWidth; text.setAttribute('aria-invalid', 'true');
        err.hidden = false; text.focus();
        return;
      }
      text.removeAttribute('aria-invalid'); err.hidden = true;
      const who = name.value.trim();
      const subject = `โจทย์ใหม่จากเว็บ Yurachi Studio${who ? ' — ' + who : ''}`;
      const body = `${brief}\n\n— ${who || 'ส่งจากหน้าเว็บ'}`;
      location.href = `mailto:${form.dataset.mailto}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      st.textContent = '> เปิดแอปอีเมลพร้อมร่างข้อความแล้ว — ตรวจแล้วกดส่งได้เลย';
    });
    text.addEventListener('input', () => {
      if (text.getAttribute('aria-invalid') === 'true' && text.value.trim().length >= 8) { text.removeAttribute('aria-invalid'); err.hidden = true; }
    });
  }
})();
