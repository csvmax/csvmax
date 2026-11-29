// Math on a rendered page: each .math element holds its TeX source, drawn by KaTeX in place (as the file
// manager's preview does, ui/src/comark-math.js). \href and the like stay off (trust: false).
import katex from 'katex'
import 'katex/dist/katex.min.css'

export function draw(elements) {
  for (const el of elements) {
    el.innerHTML = katex.renderToString(el.textContent, {
      displayMode: el.classList.contains('block'),
      throwOnError: false,
      trust: false,
      strict: false,
      maxSize: 50,
      maxExpand: 500,
    })
  }
}
