// Recolor PDF objects in place so fonts, text operators and the AcroForm tree survive.
const name = (key) => window.PDFLib.PDFName.of(key);
const number = (value) => window.PDFLib.PDFNumber.of(value);
const gray = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const fromCmyk = ([c, m, y, k]) => gray((1 - c) * (1 - k), (1 - m) * (1 - k), (1 - y) * (1 - k));
const clamp = (value) => Math.max(0, Math.min(1, value));
const binary = (bytes) => {
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return text;
};
const bytes = (text) => Uint8Array.from(text, character => character.charCodeAt(0));

// PDF strings, hex strings, arrays, and dictionaries may contain operator-looking text.
const tokens = /%[^\r\n]*|<<|>>|<[^>]*>|\/[^\s()<>{}\[\]\/%]+|[()[\]{}]|[^\s()[\]{}<>\/%\x00]+/gy;
const white = /[\x00\t\n\f\r ]/;
const isNumber = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;
const deviceSpace = (value) => ({'/DeviceGray': 1, '/DeviceRGB': 3, '/DeviceCMYK': 4})[value];

function recolorOperators(text, unsupported) {
  const replacements = [];
  const operands = [];
  const stack = [];
  let spaces = [1, 1];
  let depth = 0;
  let cursor = 0;
  while (cursor < text.length) {
    if (white.test(text[cursor])) { cursor++; continue; }
    if (text[cursor] === '(') {
      let level = 1;
      const start = cursor++;
      while (level && cursor < text.length) {
        const character = text[cursor++];
        if (character === '\\') cursor++;
        else if (character === '(') level++;
        else if (character === ')') level--;
      }
      if (!depth) operands.push({value: '', start, end: cursor});
      continue;
    }
    tokens.lastIndex = cursor;
    const match = tokens.exec(text);
    if (!match) {
      unsupported.add('content syntax');
      return text;
    }
    const value = match[0], start = cursor;
    cursor = tokens.lastIndex;
    if (value.startsWith('%')) continue;
    if (value === '[' || value === '<<') { depth++; continue; }
    if (value === ']' || value === '>>') { if (--depth === 0) operands.push({value: '', start, end: cursor}); continue; }
    if (depth) continue;
    if (isNumber.test(value) || value.startsWith('/') || value.startsWith('<') || ['true', 'false', 'null'].includes(value)) {
      operands.push({value, start, end: cursor});
      continue;
    }
    if (value === 'BI') {
      unsupported.add('inline images');
      return text;
    }
    const channel = /^[A-Z]/.test(value) ? 1 : 0;
    if (value === 'q') stack.push([...spaces]);
    else if (value === 'Q') spaces = stack.pop() || spaces;
    else if (value === 'cs' || value === 'CS') {
      const operand = operands.at(-1);
      spaces[channel] = deviceSpace(operand?.value) || 0;
      if (spaces[channel] > 1) replacements.push([operand.start, operand.end, '/DeviceGray']);
    } else {
      const direct = ({rg: 3, RG: 3, k: 4, K: 4, g: 1, G: 1})[value];
      if (direct) spaces[channel] = direct;
      const indirect = /^(scn?|SCN?)$/.test(value);
      const count = direct || (indirect ? spaces[channel] : 0);
      const values = operands.slice(-count);
      if (count > 1 && values.length === count && values.every(token => isNumber.test(token.value))) {
        const components = values.map(token => clamp(Number(token.value)));
        const tone = count === 3 ? gray(...components) : fromCmyk(components);
        const operator = direct ? (channel ? 'G' : 'g') : value;
        replacements.push([values[0].start, cursor, Number(tone.toFixed(6)) + ' ' + operator]);
      } else if ((indirect && !count) || value === 'sh') {
        unsupported.add('specialized colors or gradients');
      }
    }
    operands.length = 0;
  }
  for (const [start, end, value] of replacements.reverse()) text = text.slice(0, start) + value + text.slice(end);
  return text;
}

function unfilterRows(raw, width, height, channels, predictor) {
  const stride = width * channels;
  if (predictor <= 1) return raw.length === stride * height ? raw : null;
  const output = new Uint8Array(stride * height);
  if (predictor === 2 && raw.length === output.length) {
    for (let i = 0; i < raw.length; i++) output[i] = raw[i] + (i % stride >= channels ? output[i - channels] : 0);
    return output;
  }
  if (predictor < 10 || predictor > 15 || raw.length !== (stride + 1) * height) return null;
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    if (filter > 4) return null;
    for (let x = 0; x < stride; x++) {
      const i = y * stride + x;
      const a = x >= channels ? output[i - channels] : 0;
      const b = y ? output[i - stride] : 0;
      const c = y && x >= channels ? output[i - stride - channels] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const base = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter];
      output[i] = raw[y * (stride + 1) + x + 1] + base;
    }
  }
  return output;
}

async function recolorImage(stream) {
  const { PDFArray, PDFName, PDFDict, decodePDFRawStream } = window.PDFLib;
  const dict = stream.dict;
  const space = dict.lookup(name('ColorSpace'));
  if (!space || space === name('DeviceGray')) return undefined;
  if (dict.has(name('Mask')) || dict.has(name('Decode'))) return null;
  const width = dict.lookup(name('Width'))?.asNumber();
  const height = dict.lookup(name('Height'))?.asNumber();
  if (!width || !height || width * height > 24_000_000) return null;
  const filter = dict.lookup(name('Filter'));
  const filtered = filter instanceof PDFArray && filter.size() === 1 ? filter.lookup(0) : filter;
  if (filtered === name('DCTDecode')) {
    const bitmap = await createImageBitmap(new Blob([stream.getContents()], {type: 'image/jpeg'}));
    try {
      if (bitmap.width !== width || bitmap.height !== height) return null;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', {willReadFrequently: true});
      ctx.drawImage(bitmap, 0, 0);
      const rgba = ctx.getImageData(0, 0, width, height).data;
      return Uint8Array.from({length: width * height}, (_, i) => Math.round(gray(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2])));
    } finally { bitmap.close(); }
  }
  const model = space instanceof PDFArray ? space.lookup(0) : space;
  let channels = model instanceof PDFName ? deviceSpace(model.asString()) : 0;
  if (model === name('ICCBased')) channels = space.lookup(1)?.dict?.lookup(name('N'))?.asNumber();
  if (channels === 1) return undefined;
  if (![3, 4].includes(channels) || dict.lookup(name('BitsPerComponent'))?.asNumber() !== 8) return null;
  let params = dict.lookup(name('DecodeParms'));
  if (params instanceof PDFArray && params.size() === 1) params = params.lookup(0);
  const predictor = params instanceof PDFDict ? params.lookup(name('Predictor'))?.asNumber() || 1 : 1;
  const columns = params instanceof PDFDict ? params.lookup(name('Columns'))?.asNumber() : undefined;
  const colors = params instanceof PDFDict ? params.lookup(name('Colors'))?.asNumber() : undefined;
  if (predictor > 1 && ((columns || 1) !== width || (colors || 1) !== channels)) return null;
  const raw = unfilterRows(decodePDFRawStream(stream).decode(), width, height, channels, predictor);
  if (!raw) return null;
  const output = new Uint8Array(width * height);
  for (let i = 0; i < output.length; i++) {
    const p = i * channels;
    output[i] = Math.round(channels === 3 ? gray(raw[p], raw[p + 1], raw[p + 2])
      : 255 * fromCmyk([raw[p] / 255, raw[p + 1] / 255, raw[p + 2] / 255, raw[p + 3] / 255]));
  }
  return output;
}

export async function grayscalePdf(document) {
  const { PDFRawStream, PDFDict, PDFArray, PDFString, PDFHexString, decodePDFRawStream } = window.PDFLib;
  const context = document.context;
  const unsupported = new Set();
  const rewritten = new Map();
  const visited = new Set();
  function updateStream(ref, stream, data, image = false) {
    const replacement = context.flateStream(data);
    for (const [key, value] of stream.dict.entries()) {
      if (!['/Filter', '/DecodeParms', '/Length'].includes(key.asString())) replacement.dict.set(key, value);
    }
    if (image) {
      replacement.dict.set(name('ColorSpace'), name('DeviceGray'));
      replacement.dict.set(name('BitsPerComponent'), number(8));
    }
    if (ref) context.assign(ref, replacement);
    return replacement;
  }

  function streamColors(stream, ref) {
    if (!(stream instanceof PDFRawStream)) return stream;
    if (rewritten.has(stream)) return rewritten.get(stream);
    let result = stream;
    try {
      const original = binary(decodePDFRawStream(stream).decode());
      const recolored = recolorOperators(original, unsupported);
      if (recolored !== original) result = updateStream(ref, stream, bytes(recolored));
    } catch {
      unsupported.add('content encoding');
    }
    rewritten.set(stream, result);
    return result;
  }

  function walkDirect(dict) {
    if (!(dict instanceof PDFDict) || visited.has(dict)) return;
    visited.add(dict);
    const appearance = dict.lookup(name('DA'));
    if (appearance instanceof PDFString || appearance instanceof PDFHexString) {
      const content = binary(appearance.asBytes());
      const recolored = recolorOperators(content, unsupported);
      if (recolored !== content) dict.set(name('DA'), PDFString.of(recolored));
    }
    for (const key of ['C', 'IC', 'BG', 'BC']) {
      const color = dict.lookup(name(key));
      if (!(color instanceof PDFArray) || ![3, 4].includes(color.size())) continue;
      const components = color.asArray().map(item => typeof item.asNumber === 'function' ? clamp(item.asNumber()) : NaN);
      if (!components.every(Number.isFinite)) continue;
      // C and IC are annotation colors; BG and BC are appearance characteristics.
      if ((key === 'C' || key === 'IC') && !dict.has(name('Rect'))) continue;
      dict.set(name(key), context.obj([components.length === 3 ? gray(...components) : fromCmyk(components)]));
    }
    for (const [, child] of dict.entries()) {
      if (child instanceof PDFDict) walkDirect(child);
      else if (child instanceof PDFArray) child.asArray().forEach(walkDirect);
    }
  }

  for (const page of document.getPages()) {
    const content = page.node.Contents();
    if (content instanceof PDFArray) {
      // The graphics state can span an array of page streams. Read them as one program.
      const streams = content.asArray().map(item => context.lookup(item));
      if (streams.every(item => item instanceof PDFRawStream)) {
        try {
          const original = streams.map(item => binary(decodePDFRawStream(item).decode())).join('\n');
          const recolored = recolorOperators(original, unsupported);
          if (recolored !== original) page.node.set(name('Contents'), context.register(context.flateStream(bytes(recolored))));
        } catch { unsupported.add('page content encoding'); }
      }
    } else if (content instanceof PDFRawStream) {
      const converted = streamColors(content);
      if (converted !== content) page.node.set(name('Contents'), context.register(converted));
    }
  }
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (object instanceof PDFRawStream) {
      const subtype = object.dict.lookup(name('Subtype'));
      if (subtype === name('Image')) {
        try {
          const pixels = await recolorImage(object);
          if (pixels) updateStream(ref, object, pixels, true);
          else if (pixels === null) unsupported.add('specialized image colors or encoding');
        } catch { unsupported.add('image encoding'); }
      } else if (subtype === name('Form') || object.dict.lookup(name('PatternType'))?.asNumber() === 1) {
        streamColors(object, ref);
      }
      walkDirect(object.dict);
    } else walkDirect(object);
  }
  return unsupported.size > 0;
}
