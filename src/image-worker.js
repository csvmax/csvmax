// Server files' Add image window (ImageDialog), its codecs, run off the main thread: Highland's image-worker.js.
// Squoosh's codecs compiled to WebAssembly (the @jsquash packages: MozJPEG, WebP, OxiPNG and its resizer) and
// libimagequant for PNG color quantization. Each is fetched the first time it's needed; the window warms them up when
// it opens. Nothing here is in the main bundle: Vite emits this worker, its glue and the .wasm files as their own files
// in /app/assets/.
//
// The image is decoded by the browser into plain pixels and encoded again from them, so EXIF, GPS and every other
// piece of metadata is left behind (the orientation is applied first, so nothing turns). Thumbnails aren't made here:
// csvmax makes them with the browser's own encoder (images.js makeThumb), as for any upload; where it can't write
// WebP (Safari), images.js loads this WebP encoder itself, on the page's thread.

const codecs = {
  // init() starts fetching each codec's .wasm; the encoders wait for it themselves.
  jpeg: () => import('@jsquash/jpeg/encode.js').then(async (m) => (await m.init(), m.default)),
  webp: () => import('@jsquash/webp/encode.js').then(async (m) => (await m.init(), m.default)),
  oxipng: () => import('@jsquash/oxipng/optimise.js').then(async (m) => (await m.init(), m.default)),
  resize: () => import('@jsquash/resize').then(async (m) => (await m.initResize(), m.default)),
  imagequant: () =>
    import('libimagequant-wasm/wasm/libimagequant_wasm.js').then(async (m) => {
      await m.default()
      return m
    }),
}
const loaded = {}
const load = (name) => (loaded[name] ??= codecs[name]())

async function decode(blob) {
  const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' })
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
  const ctx = canvas.getContext('2d')
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close()
  return ctx.getImageData(0, 0, canvas.width, canvas.height)
}

/** A palette PNG made with libimagequant (as pngquant and TinyPNG do), then squeezed by OxiPNG. */
async function encodePng(image, quality) {
  const [iq, optimize] = await Promise.all([load('imagequant'), load('oxipng')])
  const quantizer = new iq.ImageQuantizer()
  let png
  try {
    quantizer.setQuality(0, quality)
    quantizer.setSpeed(3)
    const result = quantizer.quantizeImage(image.data, image.width, image.height)
    result.setDithering(1)
    const indices = result.getPaletteIndices(image.data, image.width, image.height)
    png = iq.encode_palette_to_png(indices, result.getPalette(), image.width, image.height)
    result.free()
  } finally {
    quantizer.free()
  }
  return optimize(png.buffer, { level: 3, interlace: false, optimiseAlpha: true })
}

async function process({ blob, format, width, height, quality }) {
  let image = await decode(blob)
  if (width !== image.width || height !== image.height) {
    const resize = await load('resize')
    image = await resize(image, { width, height, method: 'lanczos3', fitMethod: 'stretch', premultiply: true, linearRGB: true })
  }
  let bytes
  if (format === 'jpeg') bytes = await (await load('jpeg'))(image, { quality })
  else if (format === 'webp') bytes = await (await load('webp'))(image, { quality })
  else bytes = await encodePng(image, quality)
  return { bytes, width: image.width, height: image.height }
}

self.onmessage = async ({ data }) => {
  try {
    if (data.op === 'warm') {
      await Promise.all(Object.keys(codecs).map(load))
      self.postMessage({ id: data.id, ok: true })
      return
    }
    const result = await process(data)
    self.postMessage({ id: data.id, ok: true, ...result }, [result.bytes])
  } catch (e) {
    self.postMessage({ id: data.id, ok: false, error: e instanceof Error ? e.message : String(e) })
  }
}
