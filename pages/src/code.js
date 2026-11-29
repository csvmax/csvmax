// Code on a rendered page, colored by Shiki with GitHub's light theme, loading only the grammars it uses (as the
// file manager's preview does, ui/src/comark.js). Colors are set through the DOM, never as HTML.
import { createHighlighterCore } from 'shiki/core'
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript'
import { bundledLanguages } from 'shiki/langs'
import light from 'shiki/dist/themes/github-light.mjs'

export async function draw(elements) {
  const blocks = [...elements].map((code) => ({ code, lang: code.className.slice('language-'.length) })).filter((b) => b.lang in bundledLanguages)
  if (!blocks.length) return
  const highlighter = await createHighlighterCore({ themes: [light], langs: [], engine: createJavaScriptRegexEngine({ forgiving: true }) })
  const langs = [...new Set(blocks.map((b) => b.lang))]
  await Promise.all(langs.map((l) => bundledLanguages[l]().then((m) => highlighter.loadLanguage(...m.default))))
  for (const { code, lang } of blocks) {
    const { tokens } = highlighter.codeToTokens(code.textContent, { lang, theme: 'github-light' })
    const lines = tokens.flatMap((line, i) => [
      ...(i ? ['\n'] : []),
      ...line.map((t) => {
        const span = document.createElement('span')
        span.textContent = t.content
        if (t.color) span.style.color = t.color
        if (t.fontStyle & 1) span.style.fontStyle = 'italic'
        if (t.fontStyle & 2) span.style.fontWeight = 'bold'
        return span
      }),
    ])
    code.replaceChildren(...lines)
  }
}
