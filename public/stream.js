(() => {
  const result = document.querySelector('main > [data-kitsune-stream-result]')
  if (!result) return

  if (result.dataset.title) document.title = result.dataset.title
  const description = document.querySelector('meta[name="description"]')
  if (description && result.dataset.description) {
    description.setAttribute('content', result.dataset.description)
  }

  const pending = result.parentElement.querySelector(':scope > [data-kitsune-stream-loading]')
  if (pending) pending.remove()
  while (result.firstChild) result.before(result.firstChild)
  result.remove()
})()
