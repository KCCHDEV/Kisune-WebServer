(() => {
  const root = document.documentElement
  try {
    const saved = localStorage.getItem('theme')
    if (saved === 'light' || saved === 'dark') root.dataset.theme = saved
  } catch {}

  const applyTheme = () => {
    const dark = root.dataset.theme
      ? root.dataset.theme === 'dark'
      : matchMedia('(prefers-color-scheme: dark)').matches
    root.dataset.theme = dark ? 'light' : 'dark'
    try { localStorage.setItem('theme', root.dataset.theme) } catch {}
  }

  let switching = false
  window.toggleTheme = (event) => {
    if (switching) return
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce || typeof document.startViewTransition !== 'function') {
      applyTheme()
      return
    }
    const x = event && typeof event.clientX === 'number' ? event.clientX : window.innerWidth - 48
    const y = event && typeof event.clientY === 'number' ? event.clientY : 36
    root.style.setProperty('--theme-x', `${x}px`)
    root.style.setProperty('--theme-y', `${y}px`)
    switching = true
    const transition = document.startViewTransition(() => { applyTheme() })
    transition.finished.finally(() => { switching = false })
  }
})()
