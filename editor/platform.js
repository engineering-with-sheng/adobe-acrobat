import * as pdfjs from './vendor/pdf.mjs'

const params = new URLSearchParams(location.search)
export const isAndroid = params.get('platform') === 'android'
export const initialLocale = params.get('lang')
export const grayscaleRequested = params.get('grayscale') === '1'
if (isAndroid) document.documentElement.dataset.platform = 'android'
pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.mjs', import.meta.url).href
window.pdfjsLib = pdfjs

const assetRoot = new URL('./vendor/', import.meta.url).href
export function openPdf(bytes) {
  return pdfjs.getDocument({
    data: bytes.slice(), isEvalSupported: false, cMapPacked: true,
    cMapUrl: assetRoot + 'cmaps/', standardFontDataUrl: assetRoot + 'standard_fonts/',
    wasmUrl: assetRoot + 'wasm/', iccUrl: assetRoot + 'iccs/',
  }).promise
}

export async function initialPdf() {
  if (!isAndroid || params.get('document') !== '1') return null
  const response = await fetch('./document.pdf')
  if (!response.ok) throw new Error('The selected PDF is unavailable.')
  const encoded = response.headers.get('X-Paperline-Filename')
  const name = encoded ? decodeURIComponent(encoded) : 'Document.pdf'
  return new File([await response.blob()], name, { type: 'application/pdf' })
}

export const downloadPdf = (bytes, name) => downloadFile(bytes, name, 'application/pdf')

export async function downloadFile(bytes, name, type) {
  if (isAndroid) {
    const bridge = window.PaperlineAndroid
    if (!bridge?.beginSave(name)) throw new Error('The app could not prepare the export.')
    try {
      const chunkSize = 64 * 1024
      for (let offset = 0; offset < bytes.length; offset += chunkSize) {
        const chunk = bytes.subarray(offset, offset + chunkSize)
        let binary = ''
        for (let i = 0; i < chunk.length; i += 4096) binary += String.fromCharCode(...chunk.subarray(i, i + 4096))
        if (!bridge.writeChunk(btoa(binary))) throw new Error('The app could not write the file.')
        if (offset % (chunkSize * 16) === 0) await new Promise(resolve => setTimeout(resolve, 0))
      }
      if (!bridge.finishSave()) throw new Error('The app could not open the save picker.')
    } catch (error) {
      bridge.cancelSave()
      throw error
    }
    return
  }

  const url = URL.createObjectURL(new Blob([bytes], { type }))
  const link = Object.assign(document.createElement('a'), { href: url, download: name })
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
