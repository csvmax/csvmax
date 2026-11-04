// URL and Email columns: what a cell links to. The cell keeps exactly
// what was typed; this only works out where a click on it goes.

const EMAIL = /^[^\s@<>()[\]\\,;:"/]+@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i
// example.com, www.example.com/docs?q=1, localhost-free: a name with a dot and a top-level domain of letters.
const DOMAIN = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,24}(?::\d{1,5})?(?:[/?#]\S*)?$/i

const valid = (url) => {
  try {
    return new URL(url).hostname ? url : null
  } catch {
    return null
  }
}

/**
 * Where a cell's text links to: an http(s) address as written, a bare domain
 * with https:// in front, an email address (or mailto: one) as mailto:. Null
 * for anything else — javascript:, other schemes, plain words — which shows as
 * text, flagged.
 */
export function linkOf(text) {
  const t = String(text ?? '').trim()
  if (!t || /\s/.test(t)) return null
  if (/^https?:\/\//i.test(t)) return valid(t)
  if (/^mailto:/i.test(t)) return EMAIL.test(t.slice(7)) ? t : null
  if (EMAIL.test(t)) return `mailto:${t}`
  return DOMAIN.test(t) ? valid(`https://${t}`) : null
}

/** Whether a cell's text is one email address, for Email columns (written as it is, without mailto:). */
export const isEmail = (text) => EMAIL.test(String(text ?? '').trim())

/** A cell's text as a Markdown link, [text](url), for Copy as Markdown; text that isn't a link as it is. */
export function markdownLink(text) {
  const href = linkOf(text)
  if (!href) return text
  const label = String(text).trim().replace(/[\\[\]]/g, '\\$&')
  return `[${label}](${/[()<>\s]/.test(href) ? `<${href.replace(/[<>]/g, encodeURIComponent)}>` : href})`
}
