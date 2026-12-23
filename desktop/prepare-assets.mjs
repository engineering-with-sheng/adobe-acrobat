import { cp, mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'

const destination = resolve(process.argv[2] || 'build/editor')
const vendor = resolve(destination, 'vendor')
await mkdir(vendor, { recursive: true })
const sources = [
  ['editor/index.html', 'index.html'],
  ['editor/editor.js', 'editor.js'],
  ['editor/editor.css', 'editor.css'],
  ['editor/platform.css', 'platform.css'],
  ['editor/platform.js', 'platform.js'],
  ['editor/grayscale.js', 'grayscale.js'],
  ['editor/redact.js', 'redact.js'],
  ['editor/wipe.js', 'wipe.js'],
  ['editor/wipe.css', 'wipe.css'],
  ['editor/textfiles.js', 'textfiles.js'],
  ['node_modules/pdf-lib/dist/pdf-lib.min.js', 'vendor/pdf-lib.min.js'],
  ['node_modules/pdf-lib/LICENSE.md', 'vendor/pdf-lib-license.md'],
  ['node_modules/pako/dist/pako.min.js', 'vendor/pako.min.js'],
  ['node_modules/pako/LICENSE', 'vendor/pako-license.txt'],
  ['node_modules/fflate/esm/browser.js', 'vendor/fflate.mjs'],
  ['node_modules/fflate/LICENSE', 'vendor/fflate-license.txt'],
  ['node_modules/ssf/ssf.js', 'vendor/ssf.js'],
  ['node_modules/ssf/LICENSE', 'vendor/ssf-license.txt'],
  ['node_modules/pdfjs-dist/LICENSE', 'vendor/pdfjs-license.txt'],
  ['node_modules/pdfjs-dist/legacy/build/pdf.mjs', 'vendor/pdf.mjs'],
  ['node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs', 'vendor/pdf.worker.mjs'],
  ['node_modules/pdfjs-dist/cmaps', 'vendor/cmaps'],
  ['node_modules/pdfjs-dist/standard_fonts', 'vendor/standard_fonts'],
  ['node_modules/pdfjs-dist/wasm', 'vendor/wasm'],
  ['node_modules/pdfjs-dist/iccs', 'vendor/iccs'],
]
await Promise.all(sources.map(([source, target]) => cp(source, resolve(destination, target), { recursive: true })))
