// A tab opened before a deploy still runs the old build, whose lazily loaded parts (dialogs, the SQL engine, the
// Markdown reader, YAML…) the deploy removed from the server. Vite sends every failed import() and async component
// load as vite:preloadError; the first one shows a notice that offers a reload. It never reloads by itself: unsaved
// edits (a local file, the demo) would be lost. It is a manual popover, so it shows over an open dialog too.
import { icon } from './icons.js'

let notice = null
addEventListener('vite:preloadError', () => {
  if (notice) return
  notice = Object.assign(document.createElement('div'), { className: 'update-notice', popover: 'manual' })
  notice.setAttribute('role', 'status')
  notice.innerHTML =
    '<span>CSVmax was updated.</span><button type="button" class="reload">Reload</button>' +
    `<button type="button" class="close" title="Close" aria-label="Close">${icon('close')}</button>`
  notice.querySelector('.reload').onclick = () => location.reload()
  notice.querySelector('.close').onclick = () => notice.hidePopover()
  document.body.append(notice)
  notice.showPopover()
})
