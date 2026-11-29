// The one script a rendered page (src/pages.ts) links, and only when it has math, a Mermaid diagram or code with a
// language. Each library is fetched only for what the page has.
const math = document.querySelectorAll('.math')
const diagrams = document.querySelectorAll('pre.mermaid')
const code = document.querySelectorAll('pre > code[class^="language-"]')

if (math.length) import('./math.js').then((m) => m.draw(math))
if (diagrams.length) import('./mermaid.js').then((m) => m.draw(diagrams))
if (code.length) import('./code.js').then((m) => m.draw(code))
