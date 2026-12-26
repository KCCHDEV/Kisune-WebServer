(() => {
  const result = document.querySelector('main > [data-kitsune-stream-result]')
  if (!result) return

  if (result.dataset.title) document.title = result.dataset.title
  const metadata = result.querySelector(':scope > template[data-kitsune-stream-head]')
  if (metadata && window.kit?.replaceMetadata) {
    window.kit.replaceMetadata(metadata.content)
  } else {
    const description = document.querySelector('meta[name="description"]')
    if (description && result.dataset.description) description.setAttribute('content', result.dataset.description)
  }
  metadata?.remove()

  const pending = result.parentElement.querySelector(':scope > [data-kitsune-stream-loading]')
  if (pending) pending.remove()
  while (result.firstChild) result.before(result.firstChild)
  result.remove()
})()
