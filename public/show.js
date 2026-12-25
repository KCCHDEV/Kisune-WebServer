(function () {
  var root = document.querySelector('.show')
  if (!root || root.dataset.ready === '1') return
  root.dataset.ready = '1'

  var log = root.querySelector('[data-show-log]')
  var status = root.querySelector('[data-show-status]')
  var clock = root.querySelector('[data-show-ms]')
  var copy = root.querySelector('[data-show-copy]')
  var command = root.querySelector('[data-show-cmd]')
  var intro = root.querySelector('[data-show-intro]')
  var skip = root.querySelector('[data-show-skip]')
  var canvas = root.querySelector('[data-show-sparks]')
  var path = root.querySelector('[data-show-path]')
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  var seen = false
  try { seen = sessionStorage.getItem('kitsune-intro') === '1' } catch (err) {}
  try {
    var nav = performance.getEntriesByType('navigation')[0]
    if (!nav || nav.type === 'navigate' || nav.type === 'reload') seen = false
  } catch (err) {}
  var routes = [
    { method: 'GET', path: '/healthz' },
    { method: 'GET', path: '/api/hello?name=Kitsune' },
    { method: 'GET', path: '/docs/todos' },
    { method: 'GET', path: '/examples/stream' },
    { method: 'GET', path: '/openapi/json' }
  ]
  var timers = []

  function later(fn, ms) {
    timers.push(window.setTimeout(fn, ms))
  }

  function addLine(method, pathName, result, kind) {
    var item = document.createElement('li')
    item.className = kind || ''
    var left = document.createElement('span')
    left.textContent = method ? method + '  ' + pathName : pathName
    var right = document.createElement('span')
    right.textContent = result
    item.appendChild(left)
    item.appendChild(right)
    log.appendChild(item)
    while (log.children.length > 5) log.removeChild(log.firstChild)
  }

  function setClock(ms, ok, label) {
    if (clock) clock.textContent = ms ? String(ms) : '—'
    status.textContent = label
    status.dataset.ok = ok ? '1' : '0'
  }

  function ping() {
    var started = performance.now()
    return fetch('/healthz', { headers: { Accept: 'application/json' } })
      .then(function (res) { return res.json().then(function () { return res }) })
      .then(function (res) {
        var ms = Math.max(1, Math.round(performance.now() - started))
        setClock(ms, res.ok, res.ok ? 'ตอบจากโปรเซสนี้' : 'เซิร์ฟเวอร์ไม่พร้อม')
        return ms
      })
      .catch(function () {
        setClock(0, false, 'ต่อเซิร์ฟเวอร์ไม่ได้')
        return 0
      })
  }

  function play(index) {
    if (!document.body.contains(root)) return
    var route = routes[index % routes.length]
    var started = performance.now()
    fetch(route.path, { method: route.method })
      .then(function (res) {
        var ms = Math.max(1, Math.round(performance.now() - started))
        addLine(route.method, route.path, res.status + '   ' + ms + ' ms', res.ok ? 'is-ok' : 'is-bad')
        setClock(ms, res.ok, res.ok ? 'ตอบจากโปรเซสนี้' : 'เซิร์ฟเวอร์ไม่พร้อม')
      })
      .catch(function () {
        addLine(route.method, route.path, 'error', 'is-bad')
        setClock(0, false, 'ต่อเซิร์ฟเวอร์ไม่ได้')
      })
      .then(function () {
        window.setTimeout(function () { play(index + 1) }, reduce ? 2400 : 1400)
      })
  }

  function hideIntro() {
    if (!intro) return
    intro.classList.add('is-gone')
    intro.hidden = true
    document.body.classList.remove('show-lock')
  }

  function finishIntro() {
    timers.forEach(window.clearTimeout)
    timers = []
    if (intro && !intro.hidden) {
      intro.classList.add('is-open')
      window.setTimeout(hideIntro, reduce ? 0 : 860)
    } else {
      document.body.classList.remove('show-lock')
    }
    root.classList.add('will-animate')
    root.classList.add('is-ready')
    try { sessionStorage.setItem('kitsune-intro', '1') } catch (err) {}
    revealSoon()
  }

  function startIntro() {
    if (!intro || reduce || seen) {
      hideIntro()
      if (!reduce) root.classList.add('will-animate')
      root.classList.add('is-ready')
      revealSoon()
      return
    }
    intro.hidden = false
    root.classList.add('will-animate')
    document.body.classList.add('show-lock')
    intro.classList.add('is-play')
    later(function () { intro.classList.add('is-named') }, 900)
    later(finishIntro, 3400)
  }

  function sparks() {
    if (!canvas || reduce) return
    var ctx = canvas.getContext('2d')
    var dots = []
    function resize() {
      canvas.width = window.innerWidth
      canvas.height = window.innerHeight
    }
    function spawn() {
      dots = []
      var count = Math.min(64, Math.round(window.innerWidth / 22))
      for (var i = 0; i < count; i++) {
        dots.push({
          x: Math.random() * canvas.width,
          y: Math.random() * canvas.height,
          r: 0.5 + Math.random() * 2.2,
          v: 0.12 + Math.random() * 0.42,
          a: 0.12 + Math.random() * 0.5,
          gold: Math.random() > 0.55
        })
      }
    }
    function frame() {
      if (!document.body.contains(canvas)) return
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      dots.forEach(function (dot) {
        dot.y -= dot.v
        if (dot.y < -6) {
          dot.y = canvas.height + 6
          dot.x = Math.random() * canvas.width
        }
        ctx.beginPath()
        ctx.fillStyle = dot.gold
          ? 'rgba(232, 176, 92,' + dot.a + ')'
          : 'rgba(212, 69, 44,' + dot.a + ')'
        ctx.arc(dot.x, dot.y, dot.r, 0, Math.PI * 2)
        ctx.fill()
      })
      window.requestAnimationFrame(frame)
    }
    resize()
    spawn()
    frame()
    window.addEventListener('resize', function () {
      resize()
      spawn()
    })
  }

  function revealNode(node) {
    node.classList.add('is-in')
  }

  function revealSoon() {
    var nodes = root.querySelectorAll('[data-reveal]')
    nodes.forEach(function (node) {
      var box = node.getBoundingClientRect()
      if (box.top < window.innerHeight - 24 && box.bottom > 0) revealNode(node)
    })
  }

  function reveal() {
    var nodes = root.querySelectorAll('[data-reveal]')
    if (reduce || !('IntersectionObserver' in window)) {
      nodes.forEach(revealNode)
      return
    }
    var watch = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          revealNode(entry.target)
          watch.unobserve(entry.target)
        }
      })
    }, { threshold: 0.01, rootMargin: '80px 0px 80px 0px' })
    nodes.forEach(function (node) { watch.observe(node) })
    window.addEventListener('scroll', revealSoon, { passive: true })
  }

  function walk() {
    if (!path || reduce) return
    var steps = path.querySelectorAll('li')
    var index = 0
    window.setInterval(function () {
      if (!document.body.contains(path)) return
      steps[index].classList.remove('is-on')
      index = (index + 1) % steps.length
      steps[index].classList.add('is-on')
      path.style.setProperty('--step', String(index))
    }, 1400)
  }

  function glow() {
    if (reduce) return
    root.addEventListener('pointermove', function (event) {
      root.style.setProperty('--mx', event.clientX + 'px')
      root.style.setProperty('--my', event.clientY + 'px')
    })
  }

  if (copy && command) {
    copy.addEventListener('click', function () {
      var text = command.textContent
      var done = function () {
        copy.textContent = 'คัดลอกแล้ว'
        window.setTimeout(function () { copy.textContent = 'คัดลอก' }, 1600)
      }
      var fallback = function () {
        var field = document.createElement('textarea')
        field.value = text
        field.setAttribute('readonly', '')
        field.style.position = 'fixed'
        field.style.left = '-9999px'
        document.body.appendChild(field)
        field.select()
        try { document.execCommand('copy'); done() } catch (err) {}
        document.body.removeChild(field)
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(fallback)
      } else {
        fallback()
      }
    })
  }

  if (skip) skip.addEventListener('click', finishIntro)
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && intro && !intro.hidden) finishIntro()
  })

  startIntro()
  sparks()
  reveal()
  walk()
  glow()

  ping().then(function (ms) {
    if (ms) addLine('GET', '/healthz', '200   ' + ms + ' ms', 'is-ok')
    if (reduce) return
    play(1)
  })
})()
