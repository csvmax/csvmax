// A base's apps (docs/bases.md's Apps, public/apps-guide.md): user-written HTML pages that show the base's tables, each run
// in a sandboxed frame that can't reach csvmax's page, storage or the network, and talks to csvmax only through
// postMessage (the bridge: the csvmax global below, answered by appbridge.js).
//
// Two frames, both sandbox="allow-scripts" (no allow-same-origin: opaque origins) loaded from srcdoc: an outer one,
// whose only part is to hold the policy below, and the app's own inside it. A frame's own navigations (location.href =
// …) are checked against its parent's frame-src, not its own policy: the outer frame's frame-src 'none' is what keeps
// the app from navigating itself to a URL that carries data away. Both documents have the same policy (a srcdoc
// document takes on its parent's too). The app's frame posts to csvmax's window (parent.parent), and csvmax tells its
// messages from others' by their source: the outer frame's first child.

/**
 * The bridge's protocol version, csvmax.version in an app. A message of another version is ignored (the helper below
 * is always csvmax's own, so both sides have the same). 2: csvmax.context, and rows() and openRow() without a table
 * name read the context's table. 3: context.param and context.row, for an app a Button field opened (null otherwise).
 * 4: update, addRow and deleteRow for an app with edits: true (csvmax.canEdit), and ⌘Z / ⌘Y in an app undo and redo.
 */
export const PROTOCOL = 4

/** Where an app may load scripts, styles and fonts from (and nothing else from anywhere). */
export const CDNS = ['https://cdn.jsdelivr.net', 'https://unpkg.com', 'https://cdnjs.cloudflare.com']
const FONT_CSS = 'https://fonts.googleapis.com'
const FONT_FILES = 'https://fonts.gstatic.com'

/**
 * The app's Content Security Policy: no requests but scripts, styles and fonts from the CDNs (and Google Fonts), no
 * frames, workers, forms, plugins or <base>. Images and media only from data: and blob: URLs the app makes itself.
 * 'unsafe-eval' lets libraries that compile templates run (Alpine, Vue's full build): it reaches nothing more.
 */
export const POLICY = [
  "default-src 'none'",
  `script-src 'unsafe-inline' 'unsafe-eval' ${CDNS.join(' ')}`,
  `style-src 'unsafe-inline' ${CDNS.join(' ')} ${FONT_CSS}`,
  `font-src ${CDNS.join(' ')} ${FONT_FILES} data:`,
  'img-src data: blob:',
  'media-src data: blob:',
  "connect-src 'none'",
  "frame-src 'none'",
  "child-src 'none'",
  "worker-src 'none'",
  "manifest-src 'none'",
  "object-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
].join('; ')

// The csvmax global, first in the app's page (before its own scripts): run there, not here. __INIT__ is replaced with
// what the app knows from the start (init below). Kept in ES2017 so any library's page can have it first.
function helper() {
  'use strict'
  var init = __INIT__
  var V = init.version
  var host = window.parent.parent
  // WebRTC's ICE servers are reached over UDP, which no CSP directive covers: an app has none.
  ;['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCIceTransport'].forEach(function (k) {
    try {
      Object.defineProperty(window, k, { value: undefined, writable: false, configurable: false })
    } catch (e) {}
  })
  // Resource hints (preconnect, dns-prefetch…) open connections no CSP directive covers either: no <link> in the
  // page can be one. Its rel is filtered as it is set (rel, setAttribute, relList), and every way into the page strips
  // them first: nodes inserted (appendChild, append, before…) and HTML parsed in place (innerHTML, outerHTML,
  // insertAdjacentHTML, setHTMLUnsafe, document.write), which is parsed in an inert <template> first when it has a
  // <link>. The app's own markup has them taken out as it is parsed (the observer at the end).
  var HINT = /(^|\s)(preconnect|dns-prefetch|prefetch|prerender|preload|modulepreload)(?=\s|$)/gi
  var safeRel = function (v) {
    return String(v).replace(HINT, ' ').trim()
  }
  var isLink = function (n) {
    return n instanceof HTMLLinkElement
  }
  var strip = function (node) {
    if (!node || (node.nodeType !== 1 && node.nodeType !== 11)) return node
    var links = isLink(node) ? [node] : node.querySelectorAll('link')
    for (var i = 0; i < links.length; i++) {
      var rel = links[i].getAttribute('rel')
      if (rel && safeRel(rel) !== rel.trim()) setAttr.call(links[i], 'rel', safeRel(rel))
    }
    return node
  }
  var setAttr = Element.prototype.setAttribute
  Element.prototype.setAttribute = function (name, value) {
    return setAttr.call(this, name, isLink(this) && String(name).toLowerCase() === 'rel' ? safeRel(value) : value)
  }
  var setAttrNS = Element.prototype.setAttributeNS
  Element.prototype.setAttributeNS = function (ns, name, value) {
    return setAttrNS.call(this, ns, name, isLink(this) && String(name).toLowerCase() === 'rel' ? safeRel(value) : value)
  }
  // An attribute node: its value filtered once it is a link's rel, and as one is put on a link.
  var linkRel = function (attr, el) {
    return isLink(el) && attr.name.toLowerCase() === 'rel'
  }
  ;['value', 'nodeValue', 'textContent'].forEach(function (p) {
    var proto = p === 'value' ? Attr.prototype : Node.prototype
    var d = Object.getOwnPropertyDescriptor(proto, p)
    Object.defineProperty(proto, p, {
      get: d.get,
      set: function (v) {
        d.set.call(this, this instanceof Attr && linkRel(this, this.ownerElement) ? safeRel(v) : v)
      },
    })
  })
  var attrValue = Object.getOwnPropertyDescriptor(Attr.prototype, 'value')
  var wrapAttrNode = function (proto, m, owner) {
    var orig = proto[m]
    proto[m] = function (attr) {
      var el = owner(this)
      if (attr instanceof Attr && linkRel(attr, el)) attrValue.set.call(attr, safeRel(attrValue.get.call(attr)))
      return orig.apply(this, arguments)
    }
  }
  var ownersOf = new WeakMap()
  var attrsDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'attributes')
  Object.defineProperty(Element.prototype, 'attributes', {
    get: function () {
      var map = attrsDesc.get.call(this)
      ownersOf.set(map, this)
      return map
    },
  })
  wrapAttrNode(Element.prototype, 'setAttributeNode', function (el) { return el })
  wrapAttrNode(Element.prototype, 'setAttributeNodeNS', function (el) { return el })
  wrapAttrNode(NamedNodeMap.prototype, 'setNamedItem', function (map) { return ownersOf.get(map) })
  wrapAttrNode(NamedNodeMap.prototype, 'setNamedItemNS', function (map) { return ownersOf.get(map) })
  var relDesc = Object.getOwnPropertyDescriptor(HTMLLinkElement.prototype, 'rel')
  Object.defineProperty(HTMLLinkElement.prototype, 'rel', {
    get: relDesc.get,
    set: function (v) {
      relDesc.set.call(this, safeRel(v))
    },
  })
  // A link's relList: its tokens filtered too.
  var relLists = new WeakSet()
  var relListDesc = Object.getOwnPropertyDescriptor(HTMLLinkElement.prototype, 'relList')
  Object.defineProperty(HTMLLinkElement.prototype, 'relList', {
    get: function () {
      var l = relListDesc.get.call(this)
      relLists.add(l)
      return l
    },
  })
  var TL = DOMTokenList.prototype
  var isHint = function (t) {
    return !safeRel(t)
  }
  var tAdd = TL.add
  TL.add = function () {
    var args = Array.prototype.slice.call(arguments)
    return tAdd.apply(this, relLists.has(this) ? args.filter(function (t) { return !isHint(t) }) : args)
  }
  var tToggle = TL.toggle
  TL.toggle = function (t, force) {
    if (relLists.has(this) && isHint(t)) return false
    return arguments.length > 1 ? tToggle.call(this, t, force) : tToggle.call(this, t)
  }
  var tReplace = TL.replace
  TL.replace = function (a, b) {
    if (relLists.has(this) && isHint(b)) return false
    return tReplace.call(this, a, b)
  }
  var valueDesc = Object.getOwnPropertyDescriptor(TL, 'value')
  Object.defineProperty(TL, 'value', {
    get: valueDesc.get,
    set: function (v) {
      valueDesc.set.call(this, relLists.has(this) ? safeRel(v) : v)
    },
  })
  // Nodes going into the page.
  var wrapInsert = function (proto, names) {
    names.forEach(function (m) {
      var orig = proto[m]
      if (!orig) return
      proto[m] = function () {
        for (var i = 0; i < arguments.length; i++) strip(arguments[i])
        return orig.apply(this, arguments)
      }
    })
  }
  wrapInsert(Node.prototype, ['appendChild', 'insertBefore', 'replaceChild'])
  wrapInsert(Element.prototype, ['append', 'prepend', 'before', 'after', 'replaceWith', 'replaceChildren', 'insertAdjacentElement'])
  wrapInsert(DocumentFragment.prototype, ['append', 'prepend', 'replaceChildren'])
  wrapInsert(Document.prototype, ['append', 'prepend', 'replaceChildren'])
  // HTML parsed in place: with a <link> in it, parsed inert first and its hints taken out.
  var tpl = document.createElement('template')
  var innerDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML')
  var clean = function (html) {
    html = String(html)
    if (!/<link/i.test(html)) return html
    innerDesc.set.call(tpl, html)
    strip(tpl.content)
    return innerDesc.get.call(tpl)
  }
  ;['innerHTML', 'outerHTML'].forEach(function (p) {
    var d = Object.getOwnPropertyDescriptor(Element.prototype, p)
    Object.defineProperty(Element.prototype, p, {
      get: d.get,
      set: function (v) {
        d.set.call(this, clean(v))
      },
    })
  })
  var sd = Object.getOwnPropertyDescriptor(ShadowRoot.prototype, 'innerHTML')
  Object.defineProperty(ShadowRoot.prototype, 'innerHTML', {
    get: sd.get,
    set: function (v) {
      sd.set.call(this, clean(v))
    },
  })
  var wrapHtml = function (proto, m, at) {
    var orig = proto[m]
    if (!orig) return
    proto[m] = function () {
      var args = Array.prototype.slice.call(arguments)
      if (at < 0) args = args.map(clean)
      else args[at] = clean(args[at])
      return orig.apply(this, args)
    }
  }
  wrapHtml(Element.prototype, 'insertAdjacentHTML', 1)
  wrapHtml(Element.prototype, 'setHTMLUnsafe', 0)
  wrapHtml(ShadowRoot.prototype, 'setHTMLUnsafe', 0)
  wrapHtml(Document.prototype, 'write', -1)
  wrapHtml(Document.prototype, 'writeln', -1)
  wrapHtml(Range.prototype, 'createContextualFragment', 0)
  // The app's own markup, as it is parsed (its links come before any script of its could add more).
  // Anything else that makes one is undone as soon as it is seen.
  new MutationObserver(function (list) {
    list.forEach(function (m) {
      if (m.type === 'attributes') strip(m.target)
      else m.addedNodes.forEach(strip)
    })
  }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['rel'] })
  var calls = new Map()
  var next = 1
  var handlers = { change: [], theme: [] }
  function call(method, args) {
    return new Promise(function (resolve, reject) {
      var id = next++
      calls.set(id, { resolve: resolve, reject: reject })
      host.postMessage({ csvmax: V, type: 'call', id: id, method: method, args: args || {} }, '*')
    })
  }
  function emit(event, detail) {
    handlers[event].slice().forEach(function (fn) {
      try {
        fn(detail)
      } catch (e) {
        setTimeout(function () {
          throw e
        })
      }
    })
  }
  function applyTheme(t) {
    var root = document.documentElement
    root.dataset.theme = t.mode
    root.style.colorScheme = t.mode
    Object.keys(t.colors).forEach(function (k) {
      root.style.setProperty('--csvmax-' + k, t.colors[k])
    })
  }
  // Each row object csvmax gave, for edits: { table, id, key } (its table, its place, and its key: a hash of its cells
  // then, which csvmax checks so an edit never lands on another row).
  var sources = new WeakMap()
  function setId(o, id) {
    if (!Object.prototype.hasOwnProperty.call(o, '$id') || Object.getOwnPropertyDescriptor(o, '$id').configurable)
      Object.defineProperty(o, '$id', { value: id, configurable: true })
  }
  // Rows as objects by column name, each with its row's id as $id (not enumerable: Object.keys and JSON leave it out).
  function objects(names, rows, ids, keys, table) {
    return rows.map(function (r, i) {
      var o = {}
      for (var k = 0; k < names.length; k++) o[names[k]] = r[k]
      if (ids) {
        setId(o, ids[i])
        sources.set(o, { table: table, id: ids[i], key: keys ? keys[i] : null })
      }
      return o
    })
  }
  // A row as csvmax answers an edit or a Button with it: { columns: names, values, id, key }.
  function rowObject(r, table) {
    return objects(r.columns, [r.values], [r.id], [r.key], table)[0]
  }
  // The row an edit names (a row object csvmax gave, not a copy) and its table: the one named, or the row's own.
  function source(method, table, row) {
    var s = row && typeof row === 'object' ? sources.get(row) : null
    if (!s) throw new Error('csvmax.' + method + ' takes a row object from csvmax.rows() or csvmax.context.row (not a copy or its $id): CSVmax checks it is still the row the app read.')
    if (typeof table === 'string' && table !== s.table) throw new Error('csvmax.' + method + ': that row is from ' + s.table + ', not ' + table + '.')
    return s
  }
  // fn's Promise, or its throw as a rejection.
  function attempt(fn) {
    try {
      return fn()
    } catch (e) {
      return Promise.reject(e)
    }
  }
  addEventListener('message', function (e) {
    var m = e.data
    if (e.source !== host || !m || m.csvmax !== V) return
    if (m.type === 'reply' && calls.has(m.id)) {
      var c = calls.get(m.id)
      calls.delete(m.id)
      if ('error' in m) c.reject(new Error(m.error))
      else c.resolve(m.result)
    } else if (m.type === 'event' && handlers[m.event]) {
      if (m.event === 'theme') {
        csvmax.theme = m.detail
        applyTheme(m.detail)
      }
      emit(m.event, m.detail)
    }
  })
  // A press anywhere in the app brings its window to the front (csvmax can't see presses in a frame).
  addEventListener('pointerdown', function () {
    host.postMessage({ csvmax: V, type: 'pointerdown' }, '*')
  }, true)
  // ⌘Z and ⌘Y (or ⇧⌘Z; Ctrl elsewhere) undo and redo in csvmax, as on its page: the frame keeps the keys, so they go
  // over. Not in the app's own text boxes (their own undo), nor once the app handled the key (preventDefault).
  addEventListener('keydown', function (e) {
    if (!(e.metaKey || e.ctrlKey) || e.altKey || e.defaultPrevented) return
    var k = String(e.key).toLowerCase()
    if (k !== 'z' && k !== 'y') return
    var t = e.target
    if (t && t.closest && t.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return
    e.preventDefault()
    host.postMessage({ csvmax: V, type: 'undo', redo: k === 'y' || e.shiftKey }, '*')
  })
  var csvmax = {
    version: V,
    app: init.app,
    base: init.base,
    theme: init.theme,
    canEdit: init.canEdit === true,
    tables: function () {
      return call('tables')
    },
    context: init.context,
    rows: function (table, options) {
      // rows(options) and rows() in a view: the table it shows.
      if (typeof table !== 'string') {
        options = table
        table = init.context.table
      }
      var o = options || {}
      if (typeof table !== 'string') return Promise.reject(new Error('csvmax.rows: name a table. This app is in the header, not a view of one (csvmax.context.table is null).'))
      return call('rows', { table: table, view: o.view !== false, values: o.values !== false }).then(function (r) {
        var names = r.columns.map(function (c) {
          return c.name
        })
        return { table: r.table, view: r.view, columns: r.columns, rows: objects(names, r.rows, r.ids, r.keys, r.table) }
      })
    },
    // update(row, values), update(table, row, values): values ({ column: value }) into a row from rows(). Resolves to
    // the row as it is now (row itself then names it too, for the next edit).
    update: function (table, row, values) {
      if (typeof table !== 'string') {
        values = row
        row = table
        table = undefined
      }
      return attempt(function () {
        var s = source('update', table, row)
        return call('update', { table: s.table, id: s.id, key: s.key, values: values }).then(function (r) {
          sources.set(row, { table: s.table, id: r.id, key: r.key })
          setId(row, r.id)
          return rowObject(r, s.table)
        })
      })
    },
    // addRow(values), addRow(table, values): a row at the end of the table's file. Resolves to it.
    addRow: function (table, values) {
      if (typeof table !== 'string') {
        values = table
        table = init.context.table
      }
      if (typeof table !== 'string') return Promise.reject(new Error('csvmax.addRow: name a table. This app is in the header, not a view of one (csvmax.context.table is null).'))
      return call('addRow', { table: table, values: values }).then(function (r) {
        return rowObject(r, table)
      })
    },
    // deleteRow(row), deleteRow(table, row): a row from rows().
    deleteRow: function (table, row) {
      if (typeof table !== 'string') {
        row = table
        table = undefined
      }
      return attempt(function () {
        var s = source('deleteRow', table, row)
        return call('deleteRow', { table: s.table, id: s.id, key: s.key }).then(function () {
          sources.delete(row)
          return true
        })
      })
    },
    sql: function (query) {
      return call('sql', { query: String(query) }).then(function (r) {
        return { columns: r.columns, rows: objects(r.columns, r.rows, null) }
      })
    },
    openRow: function (table, row) {
      // openRow(row) in a view: a row of the table it shows.
      if (typeof table !== 'string' && arguments.length < 2) {
        row = table
        table = init.context.table
      }
      var id = typeof row === 'number' ? row : row && row.$id
      return call('openRow', { table: table, id: id })
    },
    on: function (event, fn) {
      if (!handlers[event]) throw new Error('csvmax.on: no event "' + event + '" (change, theme)')
      handlers[event].push(fn)
      return function () {
        csvmax.off(event, fn)
      }
    },
    off: function (event, fn) {
      var list = handlers[event] || []
      var i = list.indexOf(fn)
      if (i >= 0) list.splice(i, 1)
    },
  }
  // Opened by a Button field: its row, as rows() gives one (typed values by column name, its $id).
  csvmax.context.row = init.row ? rowObject(init.row, init.context.table) : null
  window.csvmax = csvmax
  applyTheme(init.theme)
}

const SCRIPT = `(${helper.toString()})()`

/** Text for an HTML attribute in double quotes. */
const attr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
/** JSON that can stand in a <script>. */
const scriptJson = (x) => JSON.stringify(x).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')

/**
 * The app's page: its HTML with the policy, the theme's defaults and the csvmax global put first, right after its
 * doctype (before it, the page would be in quirks mode). init: { version, app: { name }, base: { name }, context: {
 * table, param }, row, theme }: context.table the table a view shows or a Button field's, null for an app in the header;
 * param the Button's parameter and row ({ columns: names, values, id }) its row, null for an app not opened by one.
 */
export function appDocument(html, init) {
  html = withoutHints(html)
  const head =
    `<meta http-equiv="Content-Security-Policy" content="${attr(POLICY)}">` +
    '<meta http-equiv="x-dns-prefetch-control" content="off">' +
    // The theme's colors as defaults the app's own styles override (no specificity).
    '<style>:where(html){background:var(--csvmax-bg);color:var(--csvmax-ink)}</style>' +
    `<script>${SCRIPT.replace('__INIT__', () => scriptJson(init))}</script>`
  const doctype = /^\uFEFF?\s*(?:<!--[\s\S]*?-->\s*)*<!doctype[^>]*>/i.exec(html)
  return doctype ? doctype[0] + head + html.slice(doctype[0].length) : `<!doctype html>${head}${html}`
}

/**
 * The app's HTML without resource hints in its own markup (<link rel="preconnect"> and the like, which no CSP stops:
 * the helper takes care of those its scripts add). Parsed inert; as it was when it has no <link>.
 */
function withoutHints(html) {
  if (!/<link/i.test(html)) return html
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const hint = /(^|\s)(preconnect|dns-prefetch|prefetch|prerender|preload|modulepreload)(?=\s|$)/i
  let changed = false
  for (const l of doc.querySelectorAll('link[rel]'))
    if (hint.test(l.getAttribute('rel'))) {
      l.remove()
      changed = true
    }
  if (!changed) return html
  const dt = doc.doctype ? `<!doctype ${doc.doctype.name}>` : ''
  return dt + doc.documentElement.outerHTML
}

/** The outer frame's page: the policy, and the app's frame filling it. */
export function frameDocument(html, init, title) {
  return (
    `<!doctype html><meta http-equiv="Content-Security-Policy" content="${attr(POLICY)}">` +
    '<style>html,body{margin:0;height:100%;overflow:hidden;background:transparent}iframe{display:block;width:100%;height:100%;border:0}</style>' +
    `<iframe sandbox="allow-scripts" title="${attr(title)}" srcdoc="${attr(appDocument(html, init))}"></iframe>`
  )
}

// The page's colors an app gets (csvmax.theme.colors, and --csvmax-<name> in its page), by the CSS variable each is.
const COLORS = {
  bg: '--bg',
  surface: '--surface',
  ink: '--ink',
  muted: '--muted',
  muted2: '--muted-2',
  line: '--line',
  edge: '--edge',
  hover: '--hover',
  sel: '--sel',
  fill: '--fill',
  fillInk: '--fill-ink',
  red: '--red',
  blue: '--blue',
  yellow: '--yellow',
}
/** The theme as an app gets it: { mode: 'light' | 'dark', colors: { bg, surface, ink… } }, read from the page now. */
export function themeNow(mode) {
  const css = getComputedStyle(document.documentElement)
  return { mode, colors: Object.fromEntries(Object.entries(COLORS).map(([k, v]) => [k, css.getPropertyValue(v).trim()])) }
}

/** Why an app's name can't be used, or ''. others: the other apps' names. Its file is named after it. */
export function appNameProblem(name, others = []) {
  const n = name.trim()
  if (!n) return 'An app needs a name.'
  if (/[/\\:*?"<>|\u0000-\u001f]/.test(n)) return `“${n}”: an app’s name is its file’s name, so it can’t hold / \\ : * ? " < > or |.`
  if (others.some((o) => o.trim().toLowerCase() === n.toLowerCase())) return `There is an app called “${n}” already.`
  // A view's name is its view switcher's label, and the URL's view=.
  if (['table', 'gallery', 'text'].includes(n.toLowerCase())) return `“${n}” is one of the table’s own views: pick another name.`
  return ''
}

// The guide (public/apps-guide.md, csvmax.com/app/apps-guide.md): how to write an app, for people and AI agents. Copy
// prompt for AI is it with the base's tables after it. Read once per page.
let guide = null
export const guideUrl = () => new URL(`${import.meta.env.BASE_URL}apps-guide.md`, location.href).href
export function readGuide() {
  guide ??= fetch(guideUrl()).then((r) => {
    if (!r.ok) throw new Error(`the guide didn’t load (${r.status})`)
    return r.text()
  })
  guide.catch(() => (guide = null))
  return guide
}
