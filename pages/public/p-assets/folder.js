// Quick search on a public folder's page (src/pages.ts): every file under the public folder, subfolders included,
// from the JSON the page carries. Matching ignores case and accents ("concesion" finds "concesión"), and every
// word typed must appear in the file's path. Without this script, the Search link stays hidden.
//
// Plain ES5, loaded as a classic script and copied as it is (not built), so old and limited browsers such as the
// Kindle's run it too: no arrows, let/const, template literals, \p{} or newer DOM methods. `npm run build` checks
// it parses as ES5 (pages/vite.config.js).
(function () {
  var data = document.getElementById('search-data')
  var open = document.querySelector('.search-open')
  var box = document.getElementById('search')
  if (!data || !open || !box) return

  var MAX = 100
  // Accented letters for browsers without String.prototype.normalize; with it, NFD splits them into letter + mark.
  var ACCENTED = 'àáâãäåāăąçćčďèéêëēėęěğìíîïīįľñńňòóôõöōőŕřśşšţťùúûüūůűųýÿźżž'
  var PLAIN = 'aaaaaaaaacccdeeeeeeeegiiiiiilnnnooooooorrsssttuuuuuuuuyyzzz'
  var id = data.getAttribute('data-id')
  var paths = JSON.parse(data.textContent).sort(function (a, b) {
    return a.localeCompare(b, 'en', { numeric: true })
  })
  var keys = paths.map(fold)
  var input = box.querySelector('input')
  var results = box.querySelector('.results')
  var list = [document.querySelector('.tools'), document.querySelector('ul.files')]
  var searching = false
  var last = ''

  function fold(s) {
    s = s.toLowerCase()
    if (s.normalize) s = s.normalize('NFD')
    else s = s.replace(/[^\u0000-\u007f]/g, function (c) {
      var i = ACCENTED.indexOf(c)
      return i < 0 ? c : PLAIN.charAt(i)
    })
    return s.replace(/[\u0300-\u036f]/g, '')
  }

  function href(path) {
    return '/' + (/\.(md|markdown)$/i.test(path) ? 'p-md' : 'p') + '/' + id + '/' + path.split('/').map(encodeURIComponent).join('/')
  }

  // The hidden attribute, which the page's CSS hides, and an inline display for browsers that don't know it.
  function setShown(el, on) {
    if (!el) return
    if (on) el.removeAttribute('hidden')
    else el.setAttribute('hidden', '')
    el.style.display = on ? '' : 'none'
  }

  function line(className, text) {
    var li = document.createElement('li')
    li.className = className
    li.appendChild(document.createTextNode(text))
    return li
  }

  function item(path) {
    var li = document.createElement('li')
    var a = document.createElement('a')
    var slash = path.lastIndexOf('/')
    a.href = href(path)
    a.appendChild(document.createTextNode(path.slice(slash + 1)))
    li.appendChild(a)
    if (slash >= 0) {
      var where = document.createElement('span')
      where.className = 'where'
      where.appendChild(document.createTextNode(path.slice(0, slash + 1)))
      li.appendChild(where)
    }
    return li
  }

  function show(on) {
    searching = on
    setShown(box, on)
    for (var i = 0; i < list.length; i++) setShown(list[i], !on)
    if (on) return input.focus()
    input.value = last = ''
    results.innerHTML = ''
    open.focus()
  }

  // On input, and on keyup for browsers that don't fire input on every change; the same value isn't searched twice.
  function update() {
    if (input.value === last) return
    last = input.value
    results.innerHTML = ''
    var words = fold(last).split(/\s+/).filter(function (w) { return w })
    if (!words.length) return
    var found = paths.filter(function (path, i) {
      return words.every(function (w) { return keys[i].indexOf(w) >= 0 })
    })
    for (var i = 0; i < found.length && i < MAX; i++) results.appendChild(item(found[i]))
    if (!found.length) results.appendChild(line('none', 'No files match'))
    else if (found.length > MAX) results.appendChild(line('none', found.length - MAX + ' more; type more to narrow it down'))
  }

  input.addEventListener('input', update, false)
  input.addEventListener('keyup', update, false)
  open.addEventListener('click', function (e) {
    e.preventDefault()
    show(true)
  }, false)
  box.querySelector('button').addEventListener('click', function () { show(false) }, false)
  window.addEventListener('keydown', function (e) {
    if (searching && (e.key === 'Escape' || e.key === 'Esc' || e.keyCode === 27)) show(false)
  }, false)
  setShown(open, true)
})()
