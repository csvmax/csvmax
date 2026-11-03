// KaTeX for the card reader's maths (comark.js), fetched with the first document that has some.
import katex from 'katex'
import 'katex/dist/katex.min.css'

/** A formula as KaTeX markup; a formula it can't read shows in red with the reason as its title. */
export const renderMath = (content, displayMode) =>
  katex.renderToString(content, { displayMode, throwOnError: false, trust: false, strict: false, maxSize: 50, maxExpand: 500 })
