// Images made smaller in the browser, with its own decoder and a canvas: thumbnails for S and M cards on csvmax's own
// server and Highland, and photos optimized before Upload… sends them. No codecs are downloaded, except WebP's where
// the canvas can't write WebP (Safari; encode). Drawing an image on a canvas and
// encoding it again leaves its metadata (EXIF, GPS location, camera details) behind; the orientation EXIF gave is
// applied first, so nothing turns.

/** The images a canvas can redraw: not SVG (it scales already), not animated GIF (its frames would be lost). */
export const RASTER = /\.(png|jpe?g|webp|avif|bmp)$/i
export const THUMB_SIZE = 320

async function draw(blob, max) {
  const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' })
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, width, height)
  const resized = scale < 1
  bitmap.close()
  return { canvas, resized, width, height }
}

/**
 * The canvas as type. Safari can't write WebP (it gives PNG instead): there the canvas's pixels go through the WebP
 * encoder Add image uses (@jsquash/webp, its own chunk and .wasm, fetched only then, on this thread), and JPEG if that
 * fails to load or encode.
 */
async function encode(canvas, type, quality) {
  const blob = await canvas.convertToBlob({ type, quality })
  if (blob.type === type || type !== 'image/webp') return blob
  try {
    const { default: webp } = await import('@jsquash/webp/encode.js')
    const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)
    return new Blob([await webp(pixels, { quality: Math.round(quality * 100) })], { type })
  } catch {
    return canvas.convertToBlob({ type: 'image/jpeg', quality })
  }
}

/** A thumbnail of an image: at most THUMB_SIZE px on its longest side, WebP (in Safari too: encode). GIF: its first frame. */
export async function makeThumb(blob) {
  const { canvas } = await draw(blob, THUMB_SIZE)
  return encode(canvas, 'image/webp', 0.7)
}

// --- Optimize before upload ------------------------------------------------------------------------------------------
export const MAX_SIDE = 2560
const QUALITY = 0.85
const TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', png: 'image/png', avif: 'image/avif', bmp: 'image/bmp' }

// A PNG's metadata chunks (EXIF with its location, text, time) cut out, its pixels left as they are.
const PNG_META = new Set(['eXIf', 'tEXt', 'iTXt', 'zTXt', 'tIME'])
function stripPng(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const keep = [bytes.subarray(0, 8)]
  for (let at = 8; at + 12 <= bytes.length; ) {
    const length = view.getUint32(at)
    const end = at + 12 + length
    if (end > bytes.length) return bytes
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8))
    if (!PNG_META.has(type)) keep.push(bytes.subarray(at, end))
    at = end
  }
  const out = new Uint8Array(keep.reduce((n, k) => n + k.length, 0))
  let at = 0
  for (const k of keep) {
    out.set(k, at)
    at += k.length
  }
  return out
}

/**
 * An image as Upload… sends it with Optimize images on: at most MAX_SIDE px on its longest side, JPEG and WebP
 * compressed again at 85%, its metadata (GPS location included) left out. PNG stays lossless: redrawn when it is
 * resized, else only its metadata chunks cut out, whichever is smaller. AVIF and BMP become WebP (JPEG only where no WebP encoder works). Anything
 * else (SVG, GIF, files the browser can't decode) comes back as it is, with optimized false.
 * Resolves to { file, optimized, width, height }.
 */
export async function optimize(file) {
  const ext = file.name.split('.').pop().toLowerCase()
  if (!RASTER.test(file.name)) return { file, optimized: false }
  let drawn
  try {
    drawn = await draw(file, MAX_SIDE)
  } catch {
    return { file, optimized: false }
  }
  const { canvas, resized, width, height } = drawn
  let blob
  if (ext === 'png') {
    const redrawn = await canvas.convertToBlob({ type: 'image/png' })
    const stripped = resized ? null : new Blob([stripPng(new Uint8Array(await file.arrayBuffer()))], { type: 'image/png' })
    blob = stripped && stripped.size <= redrawn.size ? stripped : redrawn
  } else blob = await encode(canvas, TYPES[ext] === 'image/jpeg' ? 'image/jpeg' : 'image/webp', QUALITY)
  // The name keeps its extension unless the format changed (AVIF and BMP, or JPEG where no WebP encoder works).
  const outExt = { 'image/jpeg': ext === 'jpeg' ? 'jpeg' : 'jpg', 'image/webp': 'webp', 'image/png': 'png' }[blob.type]
  const name = outExt === ext || (outExt === 'jpg' && ext === 'jpeg') ? file.name : file.name.replace(/\.[^.]+$/, `.${outExt}`)
  return { file: new File([blob], name, { type: blob.type }), optimized: true, width, height }
}
