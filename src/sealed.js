// Encrypted bases: one <Name>.base.enc file holding a base and all its tables, encrypted in the browser with a
// passphrase (WebCrypto: PBKDF2-SHA256, AES-GCM). SERVER-API.md has the format. The passphrase and what it unlocks
// stay in this tab's memory (keys below); nothing readable goes to the server or to the browser's storage.

export const isSealed = (key) => /\.base\.enc$/i.test(key)
/** The name an encrypted base file starts with: its file name without .base.enc. */
export const sealedName = (key) => key.split('/').at(-1).replace(/\.base\.enc$/i, '')

const ITERATIONS = 600000
// Line 1, the readable header, is at most this many bytes without its line break: Highland reads the first 4,096
// bytes, line break included.
export const HEADER_MAX = 4095

const utf8 = new TextEncoder()
const bytesOf = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
function base64(bytes) {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

/**
 * A file's header and ciphertext lines, a BOM and \r\n line breaks read too; throws saying why it isn't an encrypted
 * base. line1Bytes: the header's own bytes (the authenticated data), as the file has them.
 */
function lines(text) {
  const t = text.replace(/^\uFEFF/, '')
  const nl = t.indexOf('\n')
  if (nl < 0) throw new Error('it isn’t an encrypted base (no second line)')
  const line1 = t.slice(0, nl).replace(/\r$/, '')
  if (utf8.encode(line1).length > HEADER_MAX) throw new Error('it isn’t an encrypted base (line 1 is over 4,095 bytes)')
  return [line1, t.slice(nl + 1).trim()]
}

/**
 * Line 1 of an encrypted base as an object, checked: { name?, icon?, iconColor?, background?, kdf, cipher }. Throws
 * saying why when it isn't one this version reads.
 */
export function readHeader(line) {
  let h
  try {
    h = JSON.parse(line)
  } catch {
    throw new Error('it isn’t an encrypted base (line 1 isn’t JSON)')
  }
  if (h?.csvmax !== 'encrypted-base') throw new Error('it isn’t an encrypted base')
  if (h.v !== 1) throw new Error(`it is encrypted with a newer version of csvmax (format ${h.v}); reload to update`)
  const k = h.kdf
  const c = h.cipher
  if (k?.name !== 'PBKDF2' || k.hash !== 'SHA-256' || !Number.isInteger(k.iterations) || k.iterations < 1 || typeof k.salt !== 'string')
    throw new Error('its key settings aren’t ones csvmax reads')
  if (c?.name !== 'AES-GCM' || typeof c.iv !== 'string') throw new Error('its cipher isn’t one csvmax reads')
  return h
}

/** The readable part of an encrypted base, from its text (or at least its first line): { name, icon, iconColor, background }, each only when set. */
export function headerInfo(text) {
  const h = readHeader(text.replace(/^\uFEFF/, '').split('\n')[0].replace(/\r$/, ''))
  const str = (x) => (typeof x === 'string' ? x : undefined)
  return { name: str(h.name), icon: str(h.icon), iconColor: str(h.iconColor), background: str(h.background) }
}

/** The key settings of an encrypted base's text: { salt, iterations }. Throws as readHeader does. */
export function kdfOf(text) {
  const { kdf } = readHeader(lines(text)[0])
  return { salt: kdf.salt, iterations: kdf.iterations }
}

/** The AES-GCM key for passphrase and salt (base64). Takes about half a second: PBKDF2 with 600,000 iterations. */
export async function deriveKey(passphrase, salt, iterations = ITERATIONS) {
  const material = await crypto.subtle.importKey('raw', utf8.encode(passphrase), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', iterations, salt: bytesOf(salt) },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}
export const newSalt = () => base64(crypto.getRandomValues(new Uint8Array(16)))

export class WrongPassphrase extends Error {}

/** The content of an encrypted base's text, decrypted with key; throws WrongPassphrase when the key doesn't open it. */
export async function unseal(text, key) {
  const [line1, line2] = lines(text)
  const h = readHeader(line1)
  let plain
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytesOf(h.cipher.iv), additionalData: utf8.encode(line1) }, key, bytesOf(line2))
  } catch {
    throw new WrongPassphrase('Wrong passphrase')
  }
  const content = JSON.parse(new TextDecoder().decode(plain))
  if (content?.csvmax !== 'encrypted-base-content' || !Array.isArray(content.tables)) throw new Error('what it holds isn’t a base')
  return content
}

/**
 * An encrypted base's text: content ({ base, tables }) encrypted with key under a fresh random IV; its header shows
 * the base's name, icon, icon color and background, and the salt key was derived with. Throws when the header would
 * be over 4 KB (a very long name).
 */
export async function seal(content, key, salt) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const line1 = headerLine(content.base, salt, base64(iv))
  const problem = headerProblem(content.base)
  if (problem) throw new Error(problem)
  const plain = utf8.encode(JSON.stringify({ csvmax: 'encrypted-base-content', v: 1, ...content }))
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8.encode(line1) }, key, plain)
  return `${line1}\n${base64(new Uint8Array(cipher))}`
}

/** Line 1 for a base's fields (name, icon, iconColor, background). Written without a BOM, ended by \n alone. */
function headerLine(b, salt, iv) {
  return JSON.stringify({
    csvmax: 'encrypted-base',
    v: 1,
    ...(b.name ? { name: b.name } : {}),
    ...(b.icon ? { icon: b.icon } : {}),
    ...(b.iconColor ? { iconColor: b.iconColor } : {}),
    ...(b.background ? { background: b.background } : {}),
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: ITERATIONS, salt },
    cipher: { name: 'AES-GCM', iv },
  })
}
/** Why a base's name, icon and background can't go in an encrypted file's header (over 4,095 bytes), or ''. */
export function headerProblem(b) {
  return utf8.encode(headerLine(b, 'A'.repeat(24), 'A'.repeat(16))).length > HEADER_MAX
    ? 'The name is too long for an encrypted base: with its icon and colors it has to fit the file’s readable header, 4,095 bytes. Make it shorter.'
    : ''
}

// --- Keys, in this tab's memory only ---------------------------------------------------------------------------------
// By file key: the passphrase and the keys derived from it, by salt. A reload forgets them (and asks again); closing
// and opening the base in the same tab doesn't.
const keys = new Map()
/** Keep passphrase (and the key it gave for salt) for the encrypted base at fileKey. */
export function remember(fileKey, passphrase, salt, key) {
  const was = keys.get(fileKey)
  const byS = was?.passphrase === passphrase ? was.bySalt : new Map()
  if (salt && key) byS.set(salt, key)
  keys.set(fileKey, { passphrase, bySalt: byS })
}
/** The key for fileKey's file as encrypted with salt, from the passphrase kept for it; null without one. */
export async function keyFor(fileKey, salt, iterations = ITERATIONS) {
  const k = keys.get(fileKey)
  if (!k) return null
  if (!k.bySalt.has(salt)) k.bySalt.set(salt, await deriveKey(k.passphrase, salt, iterations))
  return k.bySalt.get(salt)
}
export const known = (fileKey) => keys.has(fileKey)
export const forget = (fileKey) => keys.delete(fileKey)
/** A table's id in the content: stays with it through renames, so two tabs' changes to it can be told apart. */
export const newTableId = () => base64(crypto.getRandomValues(new Uint8Array(6))).replace(/[+/=]/g, (c) => ({ '+': 'x', '/': 'y', '=': '' })[c])
