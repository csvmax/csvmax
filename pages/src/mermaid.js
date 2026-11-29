// Mermaid diagrams on a rendered page, drawn by Pele (pele/lazy fetches each diagram type's chunk when first
// needed), in black on white. The SVG is made inert as the file manager's MermaidDiagram.vue does it. One Pele
// can't draw keeps its source, with the reason above it.
import { render, detectType, registered, load } from 'pele/lazy'

const root = document.documentElement.style
for (const [name, value] of Object.entries({ bg: '#fff', fg: '#000', 'fg-on-light': '#000', 'fg-on-dark': '#fff', muted: '#666', line: '#000', surface: '#f4f4f4', 'surface-alt': '#e8e8e8', border: '#888', accent: '#000', critical: '#b00', error: '#b00' })) {
  root.setProperty(`--pele-${name}`, value)
}

/** The SVG as a node: parsed as XML, then without scripts, foreign content, images, links, handlers or imports. */
function inert(svg) {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
  const el = doc.documentElement
  if (el.nodeName !== 'svg') throw new Error('No diagram')
  el.querySelectorAll('script, foreignObject, image, use, a, iframe, object, embed').forEach((n) => n.remove())
  for (const node of [el, ...el.querySelectorAll('*')]) {
    for (const { name } of [...node.attributes]) if (/^on|href$/i.test(name)) node.removeAttribute(name)
  }
  el.querySelectorAll('style').forEach((s) => (s.textContent = s.textContent.replace(/@import[^;]*;?/g, '')))
  return document.importNode(el, true)
}

let count = 0
export async function draw(elements) {
  for (const pre of elements) {
    const text = pre.textContent
    try {
      const type = detectType(text)
      if (type && !registered(type) && !(await load(type))) throw new Error(`Couldn’t load the ${type} renderer`)
      const { svg } = render(text, {
        fontFamily: 'Georgia, serif',
        idPrefix: `pele-${++count}-`,
        maxWidth: pre.clientWidth || undefined,
        links: false,
        images: false,
      })
      pre.replaceChildren(inert(svg))
    } catch (e) {
      const note = document.createElement('p')
      note.className = 'meta'
      note.textContent = `Diagram not drawn: ${(e?.message ?? String(e)).split('\n')[0]}`
      pre.before(note)
    }
  }
}
