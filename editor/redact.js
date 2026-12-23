// Permanently wipe or replace words. The source PDF is never patched: every page is redrawn,
// the words are painted out of the pixels, and a new document is written from those pixels plus
// a new invisible text layer. Fonts, form data, metadata, attachments and old revisions stay behind.
const EXPORT_SCALE = 200 / 72;
const ANALYSIS_SCALE = 2;
const MAX_PIXELS = 36_000_000;
const ASCENT = 0.95, DESCENT = -0.27;

const multiply = (m, n) => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const isLetter = (character) => /[\p{L}\p{N}]/u.test(character);

export async function renderPage(page, scale) {
  const base = page.getViewport({ scale: 1 });
  const limit = Math.min(scale, Math.sqrt(MAX_PIXELS / (base.width * base.height)), 16000 / Math.max(base.width, base.height));
  const viewport = page.getViewport({ scale: limit });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const context = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, canvasContext: context, viewport, annotationMode: 1 }).promise;
  return { canvas, context, scale: limit };
}

// Follow the same text state as PDF.js so every glyph has an exact position on the page.
async function readGlyphs(page) {
  const OPS = window.pdfjsLib.OPS;
  const list = await page.getOperatorList({ annotationMode: 1 });
  const base = page.getViewport({ scale: 1 }).transform;
  const glyphs = [];
  const initial = () => ({
    ctm: base, matrix: null, x: 0, y: 0, lineX: 0, lineY: 0, font: null, size: 0, direction: 1,
    charSpacing: 0, wordSpacing: 0, hScale: 1, leading: 0, rise: 0,
  });
  let state = initial();
  const stack = [];
  const save = () => stack.push({ ...state });
  const restore = () => { state = stack.pop() || state; };
  const move = (x, y) => { state.x = state.lineX += x; state.y = state.lineY += y; };
  const setFont = async (name, size) => {
    state.font = await new Promise(done => page.commonObjs.get(name, done));
    state.size = Math.abs(size);
    state.direction = size < 0 ? -1 : 1;
  };

  function show(items) {
    const { font, size, direction } = state;
    if (!font || !size) return;
    const fontMatrix = font.fontMatrix || [0.001, 0, 0, 0.001, 0, 0];
    const unit = size * fontMatrix[0];
    const hScale = state.hScale * direction;
    let ascent = ASCENT, descent = DESCENT;
    if (font.isType3Font && font.bbox) {
      const top = font.bbox[3] * fontMatrix[3], bottom = font.bbox[1] * fontMatrix[3];
      if (top - bottom > 0.2 && top - bottom < 4) { ascent = Math.max(top, bottom) + 0.05; descent = Math.min(top, bottom) - 0.05; }
    }
    let matrix = state.matrix ? multiply(state.ctm, state.matrix) : state.ctm;
    matrix = multiply(matrix, [hScale, 0, 0, direction, state.x, state.y + state.rise]);
    let x = 0;
    for (const glyph of items) {
      if (typeof glyph === 'number') { x += (font.vertical ? 1 : -1) * glyph * size / 1000; continue; }
      const spacing = (glyph.isSpace ? state.wordSpacing : 0) + state.charSpacing;
      let start, end, next;
      if (font.vertical) {
        const [advance, vx, vy] = glyph.vmetric;
        const left = -vx * unit, y = -(x + vy * unit);
        start = apply(matrix, left, y);
        end = apply(matrix, left + (glyph.width || 1000) * unit, y);
        next = end;
        x += -advance * unit - spacing * direction;
      } else {
        const width = glyph.width * unit;
        start = apply(matrix, x, 0);
        end = apply(matrix, x + width, 0);
        x += width + spacing * direction;
        next = apply(matrix, x, 0);
      }
      const origin = apply(matrix, 0, 0), top = apply(matrix, 0, size);
      const up = [top[0] - origin[0], top[1] - origin[1]];
      const text = (glyph.unicode || '').replace(/[\u0000-\u0008\u000e-\u001f\u00ad\u200b-\u200f\ufeff]/g, '')
        .replace(/[\ufb00-\ufb06]/g, ligature => ligature.normalize('NFKC'));
      const height = Math.hypot(...up);
      if (text && height > 0.2 && [...start, ...end].every(Number.isFinite)) {
        glyphs.push({
          text, start, end, next, up, size: height, ascent, descent,
          blank: !text.trim(), bold: !!(font.bold || font.black), italic: !!font.italic, family: font.fallbackName,
        });
      }
    }
    if (font.vertical) state.y -= x;
    else state.x += x * hScale;
  }

  for (let i = 0; i < list.fnArray.length; i++) {
    const args = list.argsArray[i] || [];
    switch (list.fnArray[i]) {
      case OPS.save: case OPS.beginGroup: save(); break;
      case OPS.restore: case OPS.endGroup: case OPS.paintFormXObjectEnd: case OPS.endAnnotation: restore(); break;
      case OPS.transform: state.ctm = multiply(state.ctm, args); break;
      case OPS.paintFormXObjectBegin:
        save();
        if (args[0]) state.ctm = multiply(state.ctm, args[0]);
        break;
      case OPS.beginAnnotation:
        save();
        state = initial();
        if (args[2]) state.ctm = multiply(state.ctm, args[2]);
        if (args[3]) state.ctm = multiply(state.ctm, args[3]);
        break;
      case OPS.beginText: state.matrix = null; state.x = state.y = state.lineX = state.lineY = 0; break;
      case OPS.setTextMatrix:
        state.matrix = Array.from(args.length === 6 ? args : args[0]);
        state.x = state.y = state.lineX = state.lineY = 0;
        break;
      case OPS.setFont: await setFont(args[0], args[1]); break;
      case OPS.setGState:
        for (const [key, value] of args[0] || []) if (key === 'Font') await setFont(value[0], value[1]);
        break;
      case OPS.setCharSpacing: state.charSpacing = args[0]; break;
      case OPS.setWordSpacing: state.wordSpacing = args[0]; break;
      case OPS.setHScale: state.hScale = args[0] / 100; break;
      case OPS.setLeading: state.leading = -args[0]; break;
      case OPS.setTextRise: state.rise = args[0]; break;
      case OPS.moveText: move(args[0], args[1]); break;
      case OPS.setLeadingMoveText: state.leading = args[1]; move(args[0], args[1]); break;
      case OPS.nextLine: move(0, state.leading); break;
      case OPS.showText: show(args[0]); break;
    }
  }
  return glyphs;
}

export function polygon(glyph, scale = 1) {
  const { start, end, up, ascent, descent } = glyph;
  return [[start, descent], [end, descent], [end, ascent], [start, ascent]]
    .map(([point, height]) => [(point[0] + up[0] * height) * scale, (point[1] + up[1] * height) * scale]);
}

function bounds(points, width, height) {
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const x = Math.max(0, Math.floor(Math.min(...xs))), y = Math.max(0, Math.floor(Math.min(...ys)));
  return { x, y, w: Math.min(width, Math.ceil(Math.max(...xs))) - x, h: Math.min(height, Math.ceil(Math.max(...ys))) - y };
}

// Text covered by a box, printed in the paper color, or lying off the page must not reach the new text layer.
function isVisible(glyph, image, scale) {
  const box = bounds(polygon(glyph, scale), image.width, image.height);
  if (box.w <= 0 || box.h <= 0) return false;
  const low = [255, 255, 255], high = [0, 0, 0];
  for (let y = box.y; y < box.y + box.h; y++) {
    for (let x = box.x; x < box.x + box.w; x++) {
      const p = (y * image.width + x) * 4;
      for (let c = 0; c < 3; c++) {
        const value = image.data[p + c];
        if (value < low[c]) low[c] = value;
        if (value > high[c]) high[c] = value;
        if (high[c] - low[c] > 10) return true;
      }
    }
  }
  return false;
}

// Letter-spaced headings have a regular gap between letters. It must not split their words.
function trackingOf(glyphs) {
  const gaps = [];
  for (let i = 1; i < glyphs.length; i++) {
    if (!glyphs[i].blank && !glyphs[i - 1].blank) gaps.push((glyphs[i].from - glyphs[i - 1].nextFrom) / glyphs[i].size);
  }
  const median = gaps.sort((a, b) => a - b)[gaps.length >> 1] || 0;
  return gaps.length > 2 && median < 0.7 ? Math.max(0, median) : 0;
}

// Group glyphs into visual lines, dropping the second strike of fake-bold text.
function layOut(glyphs) {
  const lines = [];
  for (const glyph of glyphs) {
    const dx = glyph.end[0] - glyph.start[0], dy = glyph.end[1] - glyph.start[1];
    const length = Math.hypot(dx, dy);
    const axis = length > 1e-6 ? [dx / length, dy / length] : [-glyph.up[1] / glyph.size, glyph.up[0] / glyph.size];
    glyph.axis = axis;
    let line = null;
    for (let i = lines.length - 1; i >= 0 && !line; i--) {
      const other = lines[i];
      if (other.axis[0] * axis[0] + other.axis[1] * axis[1] < 0.9998) continue;
      const across = Math.abs((glyph.start[1] - other.origin[1]) * other.axis[0] - (glyph.start[0] - other.origin[0]) * other.axis[1]);
      if (across < 0.22 * Math.min(glyph.size, other.size)) line = other;
    }
    if (!line) lines.push(line = { axis, origin: glyph.start, size: glyph.size, glyphs: [] });
    const along = (point) => point[0] * line.axis[0] + point[1] * line.axis[1];
    glyph.line = line;
    glyph.from = along(glyph.start);
    glyph.to = along(glyph.end);
    glyph.nextFrom = Math.max(glyph.to, along(glyph.next));
    line.glyphs.push(glyph);
  }
  for (const line of lines) {
    line.glyphs.sort((a, b) => a.from - b.from);
    const kept = [];
    for (const glyph of line.glyphs) {
      const twin = kept.slice(-4).find(other => other.text === glyph.text && !glyph.blank
        && Math.abs(other.from - glyph.from) < 0.3 * Math.max(0.1 * glyph.size, glyph.to - glyph.from));
      if (twin) { glyph.twin = twin; twin.to = Math.max(twin.to, glyph.to); if (twin.to === glyph.to) twin.end = glyph.end; }
      else kept.push(glyph);
    }
    line.glyphs = kept;
    line.tracking = trackingOf(kept);
  }
  const down = (line) => -line.axis[1] * line.origin[0] + line.axis[0] * line.origin[1];
  return lines.sort((a, b) => down(a) - down(b));
}

const between = (a, b) => {
  if (a.line !== b.line) return '\n';
  const gap = b.from - a.nextFrom;
  if (gap < -0.6 * a.size) return '\n';
  return gap > (0.17 + a.line.tracking * 1.15) * Math.min(a.size, b.size) ? ' ' : '';
};

function flatten(glyphs) {
  const characters = [], owners = [];
  let last = null, blank = false;
  for (const glyph of glyphs) {
    if (glyph.blank) { blank = true; continue; }
    if (last) {
      const separator = between(last, glyph) || (blank ? ' ' : '');
      if (separator) { characters.push(separator); owners.push(null); }
    }
    for (const character of glyph.text) { characters.push(character); owners.push(glyph); }
    last = glyph;
    blank = false;
  }
  return { characters, owners };
}

export async function analyzePage(page, { visibleOnly = true } = {}) {
  let glyphs, canvas = null;
  if (visibleOnly) {
    const drawn = await renderPage(page, ANALYSIS_SCALE);
    const image = drawn.context.getImageData(0, 0, drawn.canvas.width, drawn.canvas.height);
    glyphs = (await readGlyphs(page)).filter(glyph => glyph.blank || isVisible(glyph, image, drawn.scale));
    canvas = drawn.canvas;
  } else glyphs = await readGlyphs(page);
  const { width, height } = page.getViewport({ scale: 1 });
  const lines = layOut(glyphs);
  const ordered = lines.flatMap(line => line.glyphs);
  ordered.forEach((glyph, index) => { glyph.id = index; });
  return {
    width, height, lines, canvas, glyphs: ordered,
    // Columns read correctly in drawing order, tables and split words in visual order. Search both.
    texts: [flatten(ordered), flatten(glyphs.filter(glyph => !glyph.twin))],
  };
}

const plain = (text) => text.normalize('NFKC').replace(/[\u2018\u2019\u02bc]/g, "'").replace(/[\u201c\u201d]/g, '"')
  .replace(/[\u2010-\u2015\u2212]/g, '-').replace(/[^\S\n]/g, ' ');

export const plainText = plain;

export function compileRule(term, { matchCase = false, wholeWords = true } = {}) {
  let text = plain(term).trim().replace(/\s+/g, ' ');
  if (!matchCase) text = text.toLowerCase();
  if (!text) return null;
  const escape = (character) => character.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');
  const digits = text.replace(/[\s-]/g, '');
  let body;
  if (/^\d{7,}$/.test(digits)) {
    // Account, card and ID numbers match however they are grouped.
    body = [...digits].join('[\\s.-]{0,2}');
  } else {
    body = text.split(' ').map(word => [...word].map(escape).join('(?:-?\\n)?')).join('\\s+');
  }
  const characters = [...text];
  if (wholeWords && isLetter(characters[0])) body = '(?<![\\p{L}\\p{N}])' + body;
  if (wholeWords && isLetter(characters.at(-1))) body += '(?![\\p{L}\\p{N}])';
  return new RegExp(body, 'gu');
}

function countIn(text, rule) {
  const value = rule.matchCase ? plain(text) : plain(text).toLowerCase();
  return (value.match(compileRule(rule.term, { ...rule, wholeWords: false })) || []).length;
}

export const ruleKey = ({ term, matchCase, wholeWords }) => JSON.stringify([term, !!matchCase, !!wholeWords]);
// Undecided words are only pointed out, so words that will change take priority.
export const byPriority = (a, b) => Number(!!a.find) - Number(!!b.find) || b.term.length - a.term.length;

function searchable(source, matchCase) {
  source.cache ||= {};
  return source.cache[matchCase ? 'exact' : 'folded'] ||= (() => {
    let text = '';
    const positions = [];
    source.characters.forEach((character, index) => {
      let value = plain(character);
      if (!matchCase) value = value.toLowerCase();
      for (let i = 0; i < value.length; i++) positions.push(index);
      text += value;
    });
    return { text, positions };
  })();
}

export function findMatches(analysis, rule) {
  const cache = analysis.found ||= new Map(), name = ruleKey(rule);
  if (!cache.has(name)) cache.set(name, searchPage(analysis, rule));
  return cache.get(name);
}

function searchPage(analysis, rule) {
  const pattern = compileRule(rule.term, rule);
  const found = new Map();
  if (!pattern) return [];
  for (const source of analysis.texts) {
    const { owners } = source;
    const { text, positions } = searchable(source, rule.matchCase);
    for (const match of text.matchAll(pattern)) {
      const hit = new Set();
      for (let i = match.index; i < match.index + match[0].length; i++) if (owners[positions[i]]) hit.add(owners[positions[i]]);
      const glyphs = [...hit];
      const key = glyphs.map(glyph => glyph.id).sort((a, b) => a - b).join(',');
      if (glyphs.length && !found.has(key)) found.set(key, { key, glyphs });
    }
  }
  return [...found.values()];
}

// Longer entries win where entries overlap, so "Jane Smith" is replaced as a whole before "Smith".
export function planPage(analysis, rules, skipped = new Set(), pageIndex = 0) {
  const claimed = new Set();
  const matches = [];
  for (const rule of [...rules].sort(byPriority)) {
    for (const match of findMatches(analysis, rule)) {
      const id = `${pageIndex}:${rule.id}:${match.key}`;
      const remaining = match.glyphs.filter(glyph => !claimed.has(glyph));
      if (!remaining.length) continue;
      const active = !rule.find && !skipped.has(id);
      if (active) remaining.forEach(glyph => claimed.add(glyph));
      matches.push({ id, rule, active, glyphs: remaining, replacement: remaining.length === match.glyphs.length ? rule.replacement : '' });
    }
  }
  return { matches, claimed };
}

export function segments(match) {
  const runs = [];
  for (const line of new Set(match.glyphs.map(glyph => glyph.line))) {
    let run = null, lastIndex = -2;
    line.glyphs.forEach((glyph, index) => {
      if (!match.glyphs.includes(glyph)) return;
      // Spaces between two wiped words belong to the wiped area.
      const joined = run && line.glyphs.slice(lastIndex + 1, index).every(other => other.blank);
      if (!joined) runs.push(run = { line, glyphs: [], before: line.glyphs[index - 1], after: null });
      run.glyphs.push(glyph);
      run.after = line.glyphs.slice(index + 1).find(other => !other.blank) || null;
      lastIndex = index;
    });
  }
  return runs.map(({ line, glyphs, before, after }) => {
    const first = glyphs[0];
    const last = glyphs.reduce((a, b) => (b.to > a.to ? b : a));
    const size = Math.max(...glyphs.map(glyph => glyph.size));
    const pad = 0.06 * size;
    // Slanted letters lean past their own width. Only a touching letter limits the margin; punctuation has room.
    const left = before && isLetter(before.text) ? Math.min(pad, Math.max(0, (first.from - before.to) / 2)) : pad;
    const right = after && isLetter(after.text) ? Math.min(pad, Math.max(0, (after.from - last.to) / 2)) : pad;
    const shift = (point, distance) => [point[0] + line.axis[0] * distance, point[1] + line.axis[1] * distance];
    return {
      start: shift(first.start, -left), end: shift(last.end, right), up: first.up, size, axis: line.axis,
      ascent: Math.max(...glyphs.map(glyph => glyph.ascent)), descent: Math.min(...glyphs.map(glyph => glyph.descent)),
      baseline: first.start, width: last.to - first.from,
      room: after ? Math.max(0, after.from - last.to - 0.25 * size) : 0, last: !after,
      bold: first.bold, italic: first.italic, family: first.family,
    };
  });
}

function sampleColors(context, points) {
  const { width, height } = context.canvas;
  const box = bounds(points, width, height);
  if (box.w <= 0 || box.h <= 0) return { paper: [255, 255, 255], ink: [0, 0, 0] };
  const x = Math.max(0, box.x - 2), y = Math.max(0, box.y - 2);
  const w = Math.min(width - x, box.w + 4), h = Math.min(height - y, box.h + 4);
  const { data } = context.getImageData(x, y, w, h);
  const tally = (accept) => {
    const counts = new Map();
    let best = null;
    for (let i = 0; i < w * h; i++) {
      const rgb = [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]];
      if (!accept(rgb)) continue;
      const key = (rgb[0] >> 3) << 10 | (rgb[1] >> 3) << 5 | rgb[2] >> 3;
      const entry = counts.get(key) || { count: 0, rgb };
      entry.count++;
      counts.set(key, entry);
      if (!best || entry.count > best.count) best = entry;
    }
    return best?.rgb;
  };
  // The paper is the commonest color around a word; its ink is the commonest color far from the paper.
  const paper = tally(() => true) || [255, 255, 255];
  const distance = (rgb) => Math.abs(rgb[0] - paper[0]) + Math.abs(rgb[1] - paper[1]) + Math.abs(rgb[2] - paper[2]);
  let furthest = 0;
  for (let i = 0; i < w * h; i++) furthest = Math.max(furthest, distance([data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]));
  const ink = furthest > 40 && tally(rgb => distance(rgb) > furthest * 0.75);
  return { paper, ink: ink || (paper[0] + paper[1] + paper[2] > 380 ? [0, 0, 0] : [255, 255, 255]) };
}

const css = (rgb) => `rgb(${rgb.join(',')})`;
const families = { serif: '"Times New Roman","Liberation Serif",serif', monospace: '"Courier New","Liberation Mono",monospace' };

function fillPolygon(context, points, color) {
  context.fillStyle = color;
  context.strokeStyle = color;
  context.lineWidth = 1.5;
  context.beginPath();
  points.forEach(([x, y], i) => (i ? context.lineTo(x, y) : context.moveTo(x, y)));
  context.closePath();
  context.fill();
  context.stroke();
}

export function paint(context, scale, plan, areas, style, pageWidth) {
  const written = [];
  const work = plan.matches.filter(match => match.active).flatMap(match =>
    segments(match).map((segment, index) => ({ segment, text: index === 0 ? match.replacement : '', replaced: !!match.replacement })));
  // Read every color before painting so neighbouring marks cannot affect each other.
  for (const item of work) {
    item.points = polygon(item.segment, scale);
    item.colors = sampleColors(context, item.points);
  }
  for (const { points, colors, replaced } of work) {
    fillPolygon(context, points, style === 'black' && !replaced ? '#000' : css(colors.paper));
  }
  for (const area of areas) {
    const [x, y, w, h] = [area.x, area.y, area.w, area.h].map(value => value * scale);
    const points = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
    fillPolygon(context, points, style === 'black' ? '#000' : css(sampleColors(context, points).paper));
  }
  for (const { segment, text, colors } of work) {
    if (!text) continue;
    const { axis, up, baseline } = segment;
    const upLength = Math.hypot(...up);
    context.save();
    context.setTransform(axis[0] * scale, axis[1] * scale, -up[0] / upLength * scale, -up[1] / upLength * scale, baseline[0] * scale, baseline[1] * scale);
    context.fillStyle = css(colors.ink);
    context.textBaseline = 'alphabetic';
    context.font = `${segment.italic ? 'italic ' : ''}${segment.bold ? 'bold ' : ''}${segment.size}px ${families[segment.family] || 'Arial,"Liberation Sans",sans-serif'}`;
    const natural = context.measureText(text).width;
    const edge = segment.last && axis[0] > 0.99 ? Math.max(0, pageWidth - baseline[0] - segment.width - 18) : segment.room;
    const fit = Math.min(1, (segment.width + edge) / natural);
    context.scale(fit, fit);
    context.fillText(text, 0, 0);
    context.restore();
    written.push({ text, start: baseline, axis, up, width: natural * fit });
  }
  return written;
}

const covered = (glyph, areas) => {
  const points = polygon(glyph);
  const left = Math.min(...points.map(p => p[0])), right = Math.max(...points.map(p => p[0]));
  const top = Math.min(...points.map(p => p[1])), bottom = Math.max(...points.map(p => p[1]));
  return areas.some(area => left < area.x + area.w && right > area.x && top < area.y + area.h && bottom > area.y);
};

function remainingWords(analysis, plan, areas) {
  const words = [];
  for (const line of analysis.lines) {
    let word = null, last = null;
    for (const glyph of line.glyphs) {
      if (glyph.blank || plan.claimed.has(glyph) || covered(glyph, areas)) { word = null; last = null; continue; }
      if (!word || between(last, glyph)) words.push(word = { text: '', start: glyph.start, axis: line.axis, up: glyph.up, from: glyph.from, width: 0 });
      word.text += glyph.text;
      word.width = glyph.to - word.from;
      last = glyph;
    }
  }
  return words;
}

// An invisible font whose glyphs draw nothing. It supports any language without copying source fonts.
class HiddenText {
  constructor(document) { this.document = document; this.codes = new Map(); this.fonts = []; }
  code(character) {
    let entry = this.codes.get(character);
    if (!entry) {
      let font = this.fonts.at(-1);
      if (!font || font.characters.length === 255) this.fonts.push(font = { ref: this.document.context.nextRef(), characters: [] });
      font.characters.push(character);
      this.codes.set(character, entry = { font, index: this.fonts.indexOf(font), code: font.characters.length });
    }
    return entry;
  }
  operators(words, pageHeight) {
    const output = ['BT 3 Tr'];
    const used = new Set();
    const n = (value) => String(Number(value.toFixed(4)));
    for (const { text, start, axis, up, width } of words) {
      const characters = [...text];
      const size = Math.hypot(...up);
      if (!characters.length || !(width > 0) || !(size > 0)) continue;
      output.push(`${[axis[0], -axis[1], up[0] / size, -up[1] / size, start[0], pageHeight - start[1]].map(n).join(' ')} Tm`);
      output.push(`${n(width / (characters.length * size) * 100)} Tz`);
      let active = -1, hex = '';
      const flush = () => { if (hex) output.push(`<${hex}> Tj`); hex = ''; };
      for (const character of characters) {
        const { index, code } = this.code(character);
        if (index !== active) { flush(); output.push(`/H${index} ${n(size)} Tf`); active = index; used.add(index); }
        hex += code.toString(16).padStart(2, '0');
      }
      flush();
    }
    output.push('ET');
    return { content: output.join('\n'), used };
  }
  finish() {
    const { context } = this.document;
    const utf16 = (character) => Array.from({ length: character.length }, (_, i) => character.charCodeAt(i).toString(16).padStart(4, '0')).join('');
    const empty = this.fonts.length && context.register(context.stream('1000 0 d0'));
    for (const { ref, characters } of this.fonts) {
      const maps = [];
      for (let i = 0; i < characters.length; i += 100) {
        const part = characters.slice(i, i + 100);
        maps.push(`${part.length} beginbfchar\n${part.map((character, k) => `<${(i + k + 1).toString(16).padStart(2, '0')}> <${utf16(character)}>`).join('\n')}\nendbfchar`);
      }
      const unicode = context.register(context.flateStream(`/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CMapName /Hidden def\n/CMapType 2 def\n1 begincodespacerange\n<00> <FF>\nendcodespacerange\n${maps.join('\n')}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`));
      context.assign(ref, context.obj({
        Type: 'Font', Subtype: 'Type3', FontBBox: [0, 0, 1000, 1000], FontMatrix: [0.001, 0, 0, 0.001, 0, 0],
        CharProcs: { hidden: empty }, Resources: {}, ToUnicode: unicode,
        Encoding: { Type: 'Encoding', Differences: [1, ...characters.map(() => 'hidden')] },
        FirstChar: 1, LastChar: characters.length, Widths: characters.map(() => 1000),
      }));
    }
  }
}

export class LeftoverError extends Error {}

export async function buildCleanPdf(source, { rules, areas, skipped, style, open, progress = () => {} }) {
  const { PDFDocument, PDFName } = window.PDFLib;
  const output = await PDFDocument.create();
  output.setProducer('Paperline PDF');
  output.setCreator('Paperline PDF');
  const hidden = new HiddenText(output);
  const allowed = [];
  for (let index = 0; index < source.numPages; index++) {
    progress(index + 1, source.numPages);
    const page = await source.getPage(index + 1);
    const analysis = await analyzePage(page);
    const plan = planPage(analysis, rules, skipped, index);
    const pageAreas = areas.filter(area => area.page === index);
    const { canvas, context, scale } = await renderPage(page, EXPORT_SCALE);
    const written = paint(context, scale, plan, pageAreas, style, analysis.width);
    const blob = await new Promise(done => canvas.toBlob(done, 'image/jpeg', 0.93));
    if (!blob) throw new Error('A page could not be redrawn.');
    const image = await output.embedJpg(new Uint8Array(await blob.arrayBuffer()));
    canvas.width = canvas.height = analysis.canvas.width = analysis.canvas.height = 0;
    const target = output.addPage([analysis.width, analysis.height]);
    target.drawImage(image, { x: 0, y: 0, width: analysis.width, height: analysis.height });
    const { content, used } = hidden.operators([...remainingWords(analysis, plan, pageAreas), ...written], analysis.height);
    const stream = output.context.register(output.context.flateStream(content));
    target.node.addContentStream(stream);
    for (const font of used) target.node.setFontDictionary(PDFName.of('H' + font), hidden.fonts[font].ref);
    allowed.push({ kept: plan.matches.filter(match => !match.active), written });
    page.cleanup();
  }
  hidden.finish();
  const bytes = await output.save({ useObjectStreams: true });

  // Read the finished file back. Only occurrences the person chose to keep, or typed as a replacement, may remain.
  const check = await open(bytes);
  try {
    for (let index = 0; index < check.numPages; index++) {
      const analysis = await analyzePage(await check.getPage(index + 1), { visibleOnly: false });
      for (const rule of rules) {
        const { kept, written } = allowed[index];
        const expected = kept.filter(match => match.rule === rule).length
          + written.reduce((sum, { text }) => sum + countIn(text, rule), 0);
        if (findMatches(analysis, rule).length > expected) {
          throw new LeftoverError(`${rule.term} (${index + 1})`);
        }
      }
    }
  } finally { await check.loadingTask?.destroy?.(); }
  return bytes;
}
