// Wipe or replace words in HTML, CSV and Excel files. As with PDFs, a new file is written from
// what can be seen. Anything not recognised as visible content is left out instead of searched.
import { byPriority, compileRule, plainText, ruleKey } from './redact.js';
import { strFromU8, strToU8, unzipSync, zipSync } from './vendor/fflate.mjs';

// Phones sometimes report a file without its extension, so its type counts too.
export const isTextFile = (file) => /\.(html?|xhtml|csv|tsv|xlsx|xlsm|xltx|xls)$/i.test(file?.name || '')
  || /^text\/(html|csv|tab-separated-values|comma-separated-values)|spreadsheetml|ms-excel/i.test(file?.type || '');
export class UnsupportedFile extends Error {}
const BAR = '\u2588'.repeat(5);
const CELL = '\t', ROW = '\u0001';
const ROWS_PER_PAGE = 200;
const MAX_BYTES = 40 * 1024 * 1024, MAX_UNZIPPED = 300 * 1024 * 1024;

// ---------------------------------------------------------------- Searching

const ignorable = /[\u00ad\u200b-\u200f\u2060\ufeff]/;
function normalize(text, matchCase) {
  let value = '';
  const positions = [];
  let offset = 0;
  // Accents can be stored as separate characters, so a letter and its accents are read together.
  for (const character of text.match(/[\x00-\x7f](?!\p{M})|\P{M}\p{M}*|\p{M}+/gu) || []) {
    if (!ignorable.test(character[0])) {
      let piece = character < '\u0080' ? character : plainText(character);
      if (!matchCase) piece = piece.toLowerCase();
      for (let i = 0; i < piece.length; i++) positions.push(offset);
      value += piece;
    }
    offset += character.length;
  }
  positions.push(offset);
  return { value, positions };
}

function ranges(text, rule, cache, pattern = compileRule(rule.term, rule)) {
  if (!pattern) return [];
  const key = rule.matchCase ? 'exact' : 'folded';
  const { value, positions } = cache?.[key] || normalize(text, rule.matchCase);
  if (cache) cache[key] ||= { value, positions };
  return Array.from(value.matchAll(pattern), match => [positions[match.index], positions[match.index + match[0].length]]);
}

export function findText(page, rule) {
  const cache = page.found ||= new Map(), name = ruleKey(rule);
  if (!cache.has(name)) cache.set(name, searchPage(page, rule));
  return cache.get(name);
}

function searchPage(page, rule) {
  const pattern = compileRule(rule.term, rule);
  const found = ranges(page.text, rule, page.cache ||= {}, pattern).map(([start, end]) => ({ start, end }));
  // A number can be stored differently from how it is displayed: 4539148803436467 shows as 4.53915E+15.
  for (const segment of page.raws ||= page.segments.filter(({ raw }) => raw !== undefined)) {
    if (!ranges(segment.raw, rule, null, pattern).length) continue;
    if (!found.some(match => match.start < segment.end && match.end > segment.start)) found.push({ start: segment.start, end: segment.end });
  }
  return found.sort((a, b) => a.start - b.start);
}

export function planText(page, rules, skipped = new Set(), pageIndex = 0) {
  const matches = [], claimed = new Uint8Array(page.text.length);
  for (const rule of [...rules].sort(byPriority)) {
    for (const { start, end } of findText(page, rule)) {
      const parts = [];
      for (let i = start; i < end; i++) {
        if (claimed[i]) continue;
        if (parts.length && parts.at(-1)[1] === i) parts.at(-1)[1]++; else parts.push([i, i + 1]);
      }
      if (!parts.length) continue;
      const id = `${pageIndex}:${rule.id}:${start}-${end}`;
      const active = !rule.find && !skipped.has(id);
      if (active) claimed.fill(1, start, end);
      const whole = parts.length === 1 && parts[0][0] === start && parts[0][1] === end;
      matches.push({ id, rule, active, parts, replacement: whole ? rule.replacement : '' });
    }
  }
  return { matches };
}

export function editsOf(plan, style) {
  return plan.matches.filter(match => match.active).flatMap(match => match.parts.map(([start, end], index) => ({
    start, end, insert: index ? '' : match.replacement || (style === 'black' ? BAR : ''),
  }))).sort((a, b) => a.start - b.start);
}

function cut(text, base, edits) {
  const end = base + text.length;
  let output = '', cursor = base;
  for (const edit of edits) {
    if (edit.end <= base || edit.start >= end) continue;
    if (edit.start > cursor) output += text.slice(cursor - base, edit.start - base);
    if (edit.start >= base) output += edit.insert;
    cursor = Math.max(cursor, Math.min(end, edit.end));
  }
  return output + text.slice(cursor - base);
}
const touched = (segment, edits) => edits.some(edit => edit.start < segment.end && edit.end > segment.start);

class PageText {
  constructor(extra) { this.text = ''; this.segments = []; Object.assign(this, extra); }
  add(text, details = {}) {
    const segment = { start: this.text.length, end: this.text.length + text.length, text, ...details };
    this.text += text;
    this.segments.push(segment);
    return segment;
  }
}

const countMatches = (pages, rule) => pages.reduce((sum, page) => sum + findText(page, rule).length, 0);

// ---------------------------------------------------------------- Text and CSV

function decode(bytes, declared) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { /* An older single-byte file. */ }
  if (!declared && globalThis.document?.documentElement.lang.startsWith('zh')) {
    try { return new TextDecoder('gb18030', { fatal: true }).decode(bytes); } catch { /* Not a Chinese file. */ }
  }
  try { return new TextDecoder(declared || 'windows-1252').decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}

function parseCsv(text) {
  const counts = new Map([[',', 0], [';', 0], ['\t', 0], ['|', 0]]);
  let quoted = false, lines = 0;
  for (const character of text) {
    if (character === '"') quoted = !quoted;
    else if (!quoted && character === '\n' && ++lines > 20) break;
    else if (!quoted && counts.has(character)) counts.set(character, counts.get(character) + 1);
  }
  let delimiter = [...counts].sort((a, b) => b[1] - a[1])[0][0];
  const hint = /^sep=(.)\r?\n/i.exec(text);
  if (hint) delimiter = hint[1];
  const rows = [];
  let row = [], i = 0;
  while (i < text.length) {
    let value = '';
    const start = i;
    if (text[i] === '"') {
      i++;
      while (i < text.length) {
        if (text[i] === '"' && text[i + 1] === '"') { value += '"'; i += 2; }
        else if (text[i] === '"') { i++; break; }
        else value += text[i++];
      }
    }
    while (i < text.length && text[i] !== delimiter && text[i] !== '\n' && text[i] !== '\r') value += text[i++];
    const source = text.slice(start, i);
    let ending = '';
    if (text[i] === delimiter) ending = text[i++];
    else if (text[i] === '\r' && text[i + 1] === '\n') { ending = '\r\n'; i += 2; }
    else if (i < text.length) ending = text[i++];
    row.push({ value, source, ending });
    if (ending !== delimiter) { rows.push(row); row = []; }
  }
  if (row.length) rows.push(row);
  return { rows, delimiter };
}

function openCsv(bytes, extension = 'csv') {
  const { rows, delimiter } = parseCsv(decode(bytes));
  const pages = [];
  for (let from = 0; from < rows.length || !from; from += ROWS_PER_PAGE) {
    const page = new PageText({ rows: [], label: { from: from + 1, to: Math.min(rows.length, from + ROWS_PER_PAGE) } });
    rows.slice(from, from + ROWS_PER_PAGE).forEach((fields, index) => {
      const cells = fields.map((field, column) => {
        if (column) page.text += CELL;
        return { column, segment: page.add(field.value, { field }) };
      });
      page.text += ROW;
      page.rows.push({ number: from + index + 1, cells });
    });
    pages.push(page);
  }
  const columns = rows.reduce((most, row) => Math.max(most, row.length), 0);
  return {
    kind: 'table', pages, notes: [], columns, extension, type: extension === 'tsv' ? 'text/tab-separated-values' : 'text/csv',
    build(plans, style) {
      let output = '';
      pages.forEach((page, index) => {
        const edits = editsOf(plans[index], style);
        for (const segment of page.segments) {
          const { field } = segment;
          let value = field.source;
          if (touched(segment, edits)) {
            value = cut(segment.text, segment.start, edits);
            if (/["\r\n]/.test(value) || value.includes(delimiter)) value = `"${value.replace(/"/g, '""')}"`;
          }
          output += value + field.ending;
        }
      });
      // The mark at the start lets Excel read accents correctly.
      return new TextEncoder().encode((/[^\x00-\x7f]/.test(output) ? '\ufeff' : '') + output);
    },
    read: (output) => openCsv(output).pages,
  };
}

// ---------------------------------------------------------------- HTML

const HTML_ATTRIBUTES = new Set(['class', 'id', 'for', 'style', 'colspan', 'rowspan', 'span', 'scope', 'width', 'height', 'align', 'valign', 'border',
  'cellpadding', 'cellspacing', 'bgcolor', 'color', 'face', 'size', 'dir', 'lang', 'type', 'checked', 'selected', 'disabled', 'readonly', 'open',
  'start', 'reversed', 'rows', 'cols', 'nowrap', 'value', 'placeholder', 'label', 'media']);
const REMOVED = 'script,noscript,template,base,link,meta,iframe,frame,frameset,object,embed,applet,param,audio,video,source,track,portal,slot,'
  + 'input[type=hidden],input[type=password],[hidden],svg script,svg foreignObject,svg metadata,svg title,svg desc,svg animate,svg set';
const INLINE = new Set('a abbr acronym b bdi bdo big cite code data del dfn em font i ins kbd label mark q s samp small span strike strong sub sup time tt u var wbr nobr tspan'.split(' '));

const cleanCss = (css) => css.replace(/\/\*[\s\S]*?(\*\/|$)/g, '').replace(/<!--|-->/g, '')
  .replace(/@import[^;]*(;|$)/gi, '').replace(/@namespace[^;]*(;|$)/gi, '')
  .replace(/url\(\s*(?!["']?(?:data:(?:image|font)\/|#))(?:"[^"]*"|'[^']*'|[^)]*)\s*\)/gi, 'none');

function cleanHtml(source) {
  const parsed = new DOMParser().parseFromString(source, 'text/html');
  let linkedPictures = false;
  let tabs = findTabs(parsed);
  for (const { panel } of tabs) panel.removeAttribute('hidden');
  for (const element of parsed.querySelectorAll(REMOVED)) element.remove();
  const walker = parsed.createTreeWalker(parsed, NodeFilter.SHOW_COMMENT | NodeFilter.SHOW_PROCESSING_INSTRUCTION);
  const remarks = [];
  while (walker.nextNode()) remarks.push(walker.currentNode);
  remarks.forEach(node => node.remove());
  for (const element of parsed.querySelectorAll('*')) {
    const drawing = element.namespaceURI === 'http://www.w3.org/2000/svg';
    // A custom element could be named after the person. Its contents are all that is needed.
    if (!drawing && (element.localName.includes('-') || element.localName.includes(':') || element instanceof HTMLUnknownElement)) {
      const plain = parsed.createElement(element.localName.startsWith('o:') ? 'span' : 'div');
      for (const key of ['class', 'id', 'style']) if (element.hasAttribute(key)) plain.setAttribute(key, element.getAttribute(key));
      plain.append(...element.childNodes);
      element.replaceWith(plain);
      tabs = tabs.map(tab => (tab.panel === element ? { ...tab, panel: plain } : tab));
      cleanAttributes(plain, false);
    } else cleanAttributes(element, drawing);
  }
  function cleanAttributes(element, drawing) {
    for (const { name, value } of [...element.attributes]) {
      const key = name.toLowerCase();
      if (key === 'src' && element.localName === 'img') {
        if (/^data:image\/(?!svg)/i.test(value)) continue;
        linkedPictures = true;
      }
      const allowed = drawing ? !/^(on|data|aria)|:|^href$/.test(key) || (key.endsWith('href') && value.startsWith('#')) : HTML_ATTRIBUTES.has(key);
      if (!allowed) element.removeAttribute(name);
      else if (key === 'style' || (drawing && value.includes('url('))) element.setAttribute(name, cleanCss(value));
    }
    if (element.localName === 'img' && !element.getAttribute('src')) element.remove();
  }
  for (const style of parsed.querySelectorAll('style')) style.textContent = cleanCss(style.textContent);
  return { root: parsed.documentElement, linkedPictures, tabs: tabs.filter(({ panel }) => parsed.documentElement.contains(panel)) };
}

// Only one tab of a web page shows at a time. The others are content too, not hidden leftovers.
function findTabs(parsed) {
  const panels = [...parsed.querySelectorAll('[role=tabpanel],.tab-pane,.tab-panel,.tabpanel,.tabcontent')];
  if (panels.length < 2) return [];
  const controls = [...parsed.querySelectorAll('[role=tab],[aria-controls],[data-target],[data-bs-target],a[href^="#"],button[onclick]')];
  return panels.map(panel => {
    const { id } = panel;
    const labelled = parsed.getElementById(panel.getAttribute('aria-labelledby') || '');
    const control = labelled || (id && controls.find(element => element.getAttribute('aria-controls') === id
      || ['href', 'data-target', 'data-bs-target'].some(name => element.getAttribute(name) === '#' + id)
      || /['"]([^'"]+)['"]/.exec(element.getAttribute('onclick') || '')?.[1] === id));
    return { panel, name: (control?.textContent || '').replace(/\s+/g, ' ').trim() };
  });
}

function indexHtml(root) {
  const page = new PageText({ label: {} });
  const visit = (node) => {
    if (node.nodeType === 3) { if (node.data) page.add(node.data, { node }); return; }
    if (node.nodeType !== 1 || node.localName === 'style') return;
    if (node.localName === 'br') { page.text += '\n'; return; }
    const block = !INLINE.has(node.localName);
    if (block) page.text += CELL;
    for (const name of ['value', 'placeholder', 'label']) {
      if (node.hasAttribute(name) && node.getAttribute(name)) { page.add(node.getAttribute(name), { node, attribute: name }); page.text += CELL; }
    }
    node.childNodes.forEach(visit);
    if (block) page.text += CELL;
  };
  visit(root);
  return page;
}

const escapeRegex = (text) => text.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');
// Names in the page's own code can repeat private words, as in class="jane-smith".
function scrubNames(root, rules) {
  const patterns = rules.filter(rule => [...rule.term].length > 2).map((rule, index) =>
    [new RegExp(rule.term.trim().split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(escapeRegex).join('[^\\p{L}\\p{N}]{0,3}') || '$^', 'giu'), `x${index + 1}`]);
  const scrub = (text) => patterns.reduce((value, [pattern, name]) => value.replace(pattern, name), text);
  const unescape = (css) => css.replace(/\\([0-9a-f]{1,6})\s?/gi, (_, code) => {
    const point = parseInt(code, 16);
    return point > 31 && point < 0x110000 ? String.fromCodePoint(point) : '';
  });
  const scrubCss = (css) => {
    const readable = unescape(css);
    const value = scrub(readable) !== readable ? readable : css;
    return value.replace(/[.#][\w\u0080-\uffff-]+|--[\w\u0080-\uffff-]+|"[^"]*"|'[^']*'|@[\w-]+[^{;]*|animation[^;}]*|\[[^\]]*\]/g,
      part => (/^["']?data:/.test(part) ? part : scrub(part)));
  };
  for (const element of [root, ...root.querySelectorAll('*')]) {
    if (element.localName === 'style') element.textContent = scrubCss(element.textContent);
    for (const { name, value } of [...element.attributes]) {
      if (name === 'style') element.setAttribute(name, scrubCss(value));
      else if (!['value', 'placeholder', 'label', 'src'].includes(name)) element.setAttribute(name, scrub(value));
    }
  }
}

function applyHtml(root, page, edits) {
  const copy = root.cloneNode(true);
  const changed = indexHtml(copy);
  page.segments.forEach((segment, index) => {
    if (!touched(segment, edits)) return;
    const { node, attribute } = changed.segments[index];
    const value = cut(segment.text, segment.start, edits);
    if (attribute) node.setAttribute(attribute, value); else node.data = value;
  });
  return copy;
}

const htmlSource = (root) => `<!DOCTYPE html>\n${root.outerHTML.replace(/<head([^>]*)>/i, '<head$1><meta charset="utf-8">')}`;

function openHtml(bytes) {
  const head = strFromU8(bytes.subarray(0, 2048), true);
  const { root, linkedPictures, tabs } = cleanHtml(decode(bytes, /charset\s*=\s*["']?([\w-]+)/i.exec(head)?.[1]));
  const pages = [indexHtml(root)];
  const outer = tabs.filter(({ panel }) => !tabs.some(other => other.panel !== panel && other.panel.contains(panel)));
  const panels = outer.length > 1 ? outer : [];
  const reveal = (element) => {
    for (const [name, value] of [['display', 'block'], ['visibility', 'visible'], ['opacity', '1']]) element.style.setProperty(name, value, 'important');
  };
  // Show one tab at a time, as the original page did.
  const showTab = (copy, tab) => {
    const elements = [...copy.querySelectorAll('*')], order = [...root.querySelectorAll('*')];
    panels.forEach(({ panel }, index) => { if (index !== tab) elements[order.indexOf(panel)].style.setProperty('display', 'none', 'important'); });
  };
  return {
    kind: 'html', root, pages, tabs: panels.map(({ name }) => name), notes: [...(linkedPictures ? ['wipe_note_pictures'] : []), ...(panels.length ? ['wipe_note_tabs'] : [])], extension: 'html', type: 'text/html',
    // Text the page hides would otherwise travel along unseen. The live preview knows what is hidden.
    prune(live) {
      const originals = [root, ...root.querySelectorAll('*')];
      const drawn = [live.documentElement, ...live.documentElement.querySelectorAll('*')].filter(node => node.localName !== 'meta');
      if (originals.length !== drawn.length) throw new Error('The page could not be read safely.');
      for (const { panel } of tabs) { reveal(drawn[originals.indexOf(panel)]); reveal(panel); }
      let hidden = 0;
      const doomed = [];
      drawn.forEach((element, index) => {
        if (element.closest('head') || element.localName === 'html' || element.localName === 'body') return;
        if (['option', 'optgroup', 'datalist', 'wbr', 'defs', 'clippath', 'mask', 'marker', 'pattern', 'symbol', 'lineargradient', 'radialgradient', 'stop', 'filter', 'style']
          .includes(element.localName.toLowerCase()) || element.closest('svg defs, select, datalist')) return;
        const look = live.defaultView.getComputedStyle(element);
        if (look.display === 'none') doomed.push(originals[index]);
        else if (look.visibility !== 'visible' || Number(look.opacity) === 0 || parseFloat(look.fontSize) < 1) {
          for (const node of [...originals[index].childNodes]) if (node.nodeType === 3 && node.data.trim()) doomed.push(node);
        }
      });
      for (const node of doomed) { if (node.textContent.trim()) hidden++; node.remove(); }
      pages[0] = indexHtml(root);
      if (hidden) this.notes.push('wipe_note_hidden_html');
    },
    // Marks are drawn on a copy, so the exported page never contains them.
    preview(plan, style, after, target, tab = 0) {
      const edits = editsOf(plan, style);
      const copy = target.importNode(after ? applyHtml(root, pages[0], edits) : root, true);
      showTab(copy, tab);
      if (after) return copy;
      const marked = indexHtml(copy);
      pages[0].segments.forEach((segment, index) => {
        const { node, attribute } = marked.segments[index];
        if (attribute || node.parentNode.closest('title,textarea,option,svg')) return;
        const parts = piecesOf(segment, plan);
        if (parts.length === 1 && !parts[0].match) return;
        node.replaceWith(...parts.map(({ text, match }) => {
          if (!match) return target.createTextNode(text);
          const mark = target.createElement('mark');
          mark.textContent = text;
          mark.dataset.wipe = match.id;
          const [line, fill] = match.rule.find ? ['#a87900', '#ffd83d'] : match.replacement ? ['#1f62b5', '#a9cdf7'] : ['#c22c22', '#f7aaa4'];
          const marked = match.active || match.rule.find;
          // The page may use light text, so a filled highlight brings its own dark text.
          mark.setAttribute('style', `cursor:pointer;outline:${marked ? '2px solid' : '1px dashed'} ${line};`
            + (marked ? `color:#17211d;background:${fill}` : 'color:inherit;background:none'));
          return mark;
        }));
      });
      return copy;
    },
    // The tab a match is on, or -1 when it is outside the tabs and always visible.
    tabOf: ({ parts }) => {
      const spot = pages[0].segments.find(({ start, end }) => parts.some(([from, to]) => from < end && to > start));
      return panels.findIndex(({ panel }) => panel.contains(spot?.node));
    },
    canShow: ({ parts }) => pages[0].segments.some(({ start, end, node, attribute }) => !attribute
      && !node.parentNode.closest('title,textarea,option,svg') && parts.some(([from, to]) => from < end && to > start)),
    build(plans, style, rules) {
      const output = applyHtml(root, pages[0], editsOf(plans[0], style));
      scrubNames(output, rules);
      return new TextEncoder().encode(htmlSource(output));
    },
    read(output) {
      const parsed = new DOMParser().parseFromString(new TextDecoder().decode(output), 'text/html');
      return [indexHtml(parsed.documentElement)];
    },
  };
}

// ---------------------------------------------------------------- Excel

const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const RELATIONS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const escapeXml = (text) => String(text).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\r/g, '&#13;');
const children = (element, name) => Array.from(element?.children || []).filter(child => !name || child.localName === name);
const child = (element, name) => children(element, name)[0];
const unescapeExcel = (text) => text.replace(/_x([0-9a-f]{4})_/gi, (_, code) => String.fromCharCode(parseInt(code, 16)));
const escapeExcel = (text) => escapeXml(text.replace(/_(?=x[0-9a-f]{4}_)/gi, '_x005F_'));

function parseXml(bytes) {
  const parsed = new DOMParser().parseFromString(strFromU8(bytes).replace(/^\ufeff/, ''), 'application/xml');
  if (parsed.getElementsByTagName('parsererror').length) throw new Error('The workbook is damaged.');
  return parsed.documentElement;
}

// Copy elements of the main vocabulary only. Extensions, links to other parts and identifiers are dropped.
function copyXml(element, skip = new Set(['extLst'])) {
  const own = element.namespaceURI;
  const visit = (node) => {
    if (node.namespaceURI !== own || skip.has(node.localName)) return '';
    const attributes = Array.from(node.attributes).filter(({ name }) => !name.includes(':') && name !== 'xmlns')
      .map(({ name, value }) => ` ${name}="${escapeXml(value)}"`).join('');
    const inner = node.children.length ? children(node).map(visit).join('') : escapeXml(node.textContent);
    return inner ? `<${node.localName}${attributes}>${inner}</${node.localName}>` : `<${node.localName}${attributes}/>`;
  };
  return visit(element);
}

function readRuns(element) {
  if (!element) return [];
  const runs = children(element).filter(node => node.localName === 'r' || node.localName === 't').map(node => ({
    style: node.localName === 'r' && child(node, 'rPr') ? copyXml(child(node, 'rPr')) : '',
    text: unescapeExcel((node.localName === 't' ? node : child(node, 't'))?.textContent || ''),
  }));
  return runs.filter(run => run.text);
}

const columnNumber = (reference) => [...reference.replace(/\d/g, '')].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0);
export const columnName = (number) => {
  let name = '';
  for (let n = number; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + (n - 1) % 26) + name;
  return name;
};

function safeSheetName(name, used) {
  const base = name.replace(/[\\/?*[\]:\u0001]/g, ' ').replace(/^'+|'+$/g, '').trim().slice(0, 31) || 'Sheet';
  let result = base;
  for (let i = 2; used.has(result.toLowerCase()); i++) result = `${base.slice(0, 27)} ${i}`;
  used.add(result.toLowerCase());
  return result;
}

function openWorkbook(bytes) {
  let total = 0;
  const files = unzipSync(bytes, {
    filter: (file) => {
      if (!/\.(xml|rels)$/i.test(file.name)) return false;
      total += file.originalSize;
      if (total > MAX_UNZIPPED) throw new UnsupportedFile('wipe_too_large');
      return true;
    },
  });
  const lookup = new Map(Object.keys(files).map(name => [name.toLowerCase().replace(/^\//, ''), name]));
  const part = (name) => { const key = lookup.get(name.toLowerCase().replace(/^\//, '')); return key && parseXml(files[key]); };
  const resolvePart = (folder, target) => (target.startsWith('/') ? target.slice(1)
    : new URL(target, `http://part/${folder}/`).pathname.slice(1).replace(/%20/g, ' '));
  const root = children(part('_rels/.rels')).find(node => /\/officeDocument$/.test(node.getAttribute('Type')))?.getAttribute('Target') || 'xl/workbook.xml';
  const workbookName = resolvePart('', root);
  const workbook = part(workbookName);
  if (!workbook || workbook.localName !== 'workbook') throw new UnsupportedFile('wipe_not_excel');
  const folder = workbookName.split('/').slice(0, -1).join('/');
  const links = children(part(`${folder}/_rels/${workbookName.split('/').pop()}.rels`));
  const target = (test) => { const link = links.find(test); return link && resolvePart(folder, link.getAttribute('Target')); };
  const typed = (type) => { const name = target(node => node.getAttribute('Type').endsWith('/' + type)); return name && part(name); };
  const date1904 = ['1', 'true'].includes(child(workbook, 'workbookPr')?.getAttribute('date1904'));

  const shared = children(typed('sharedStrings'), 'si').map(readRuns);
  const styles = typed('styles');
  const custom = new Map(children(child(styles, 'numFmts')).map(node => [node.getAttribute('numFmtId'), node.getAttribute('formatCode')]));
  const formats = children(child(styles, 'cellXfs'), 'xf').map(node => node.getAttribute('numFmtId') || '0');
  const show = (value, style) => {
    const id = formats[Number(style) || 0] || '0';
    try { return String(window.SSF.format(custom.get(id) ?? Number(id), Number(value), { date1904 })).trim(); } catch { return value; }
  };

  const notes = new Set();
  const pages = [], sheets = [];
  const others = links.filter(node => !/\/(worksheet|sharedStrings|styles|theme|calcChain)$/.test(node.getAttribute('Type')));
  if (others.some(node => /\/(chartsheet|vbaProject|externalLink|pivotCacheDefinition)$/.test(node.getAttribute('Type')))) notes.add('wipe_note_dropped');
  for (const entry of children(child(workbook, 'sheets'), 'sheet')) {
    const id = Array.from(entry.attributes).find(item => item.localName === 'id' && item.name.includes(':'))?.value;
    const name = target(node => node.getAttribute('Id') === id && node.getAttribute('Type').endsWith('/worksheet'));
    const data = name && part(name);
    if (!data) { notes.add('wipe_note_dropped'); continue; }
    if (children(data).some(node => ['drawing', 'legacyDrawing', 'tableParts', 'conditionalFormatting', 'dataValidations', 'hyperlinks', 'picture', 'oleObjects', 'controls', 'headerFooter', 'autoFilter'].includes(node.localName))) notes.add('wipe_note_dropped');
    const state = entry.getAttribute('state') || 'visible';
    const hiddenColumns = children(child(data, 'cols'), 'col').filter(node => ['1', 'true'].includes(node.getAttribute('hidden')))
      .map(node => [Number(node.getAttribute('min')), Number(node.getAttribute('max'))]);
    const sheet = { data, state, name: entry.getAttribute('name') || '', columns: 0, pages: [] };
    sheets.push(sheet);
    const rows = children(child(data, 'sheetData'), 'row');
    let previousRow = 0;
    for (let from = 0; from < rows.length || !from; from += ROWS_PER_PAGE) {
      const page = new PageText({ rows: [], sheet, label: { sheet: sheet.name, hidden: state !== 'visible' } });
      if (!from) { page.name = page.add(sheet.name); page.text += ROW; }
      for (const row of rows.slice(from, from + ROWS_PER_PAGE)) {
        const number = Number(row.getAttribute('r')) || previousRow + 1;
        previousRow = number;
        const hidden = ['1', 'true'].includes(row.getAttribute('hidden'));
        const cells = [];
        let column = 0;
        for (const cell of children(row, 'c')) {
          column = cell.getAttribute('r') ? columnNumber(cell.getAttribute('r')) : column + 1;
          const type = cell.getAttribute('t') || 'n', value = child(cell, 'v')?.textContent;
          const item = { column, style: cell.getAttribute('s'), type, value, hidden: hidden || hiddenColumns.some(([a, b]) => column >= a && column <= b) };
          if (child(cell, 'f')) {
            notes.add('wipe_note_formulas');
            if (value === undefined && type !== 'str') notes.add('wipe_note_uncalculated');
          }
          let text = '', raw;
          if (type === 's') item.runs = shared[Number(value)] || [];
          else if (type === 'inlineStr') item.runs = readRuns(child(cell, 'is'));
          else if (type === 'str') item.runs = value ? [{ style: '', text: unescapeExcel(value) }] : [];
          else if (value !== undefined) {
            if (type === 'b') text = value === '1' || value === 'true' ? 'TRUE' : 'FALSE';
            else if (type === 'n') {
              text = show(value, item.style);
              const exact = Number.isFinite(Number(value)) && Math.abs(Number(value)) < 1e21 ? String(Number(value)) : value;
              if (text !== value || exact !== value) raw = `${value} ${exact}`;
              if (/E\+\d/.test(text)) text = exact;
              // Formats such as ;;; make a number invisible in Excel. Show it here.
              if (!text) { text = exact; notes.add('wipe_note_hidden_cells'); }
            } else text = value;
          }
          if (item.runs) { text = item.runs.map(run => run.text).join(''); item.type = 's'; }
          if (text && item.hidden) notes.add('wipe_note_hidden_cells');
          if (cells.length) page.text += CELL;
          item.segment = page.add(text, raw === undefined ? {} : { raw });
          cells.push(item);
          sheet.columns = Math.max(sheet.columns, column);
        }
        page.text += ROW;
        page.rows.push({ number, cells, hidden, element: row });
      }
      page.label.from = page.rows[0]?.number || 1;
      page.label.to = page.rows.at(-1)?.number || 1;
      if (state !== 'visible' && rows.length) notes.add('wipe_note_hidden_cells');
      pages.push(page);
      sheet.pages.push(page);
    }
  }
  if (!sheets.length) throw new UnsupportedFile('wipe_not_excel');

  function build(plans, style, rules) {
    const strings = new Map();
    const store = (xml) => { if (!strings.has(xml)) strings.set(xml, strings.size); return strings.get(xml); };
    const text = (value) => `<t xml:space="preserve">${escapeExcel(value)}</t>`;
    const output = {}, used = new Set(), names = [];
    const attributes = (element, allowed) => allowed.filter(name => element.hasAttribute(name)).map(name => ` ${name}="${escapeXml(element.getAttribute(name))}"`).join('');
    sheets.forEach((sheet, sheetIndex) => {
      const body = [];
      for (const page of sheet.pages) {
        const edits = editsOf(plans[pages.indexOf(page)], style);
        if (page.name) names.push(safeSheetName(cut(page.name.text, page.name.start, edits), used));
        for (const row of page.rows) {
          const cells = row.cells.map((cell) => {
            const open = `<c r="${columnName(cell.column)}${row.number}"${cell.style ? ` s="${escapeXml(cell.style)}"` : ''}`;
            const { segment } = cell;
            const changed = touched(segment, edits);
            if (!changed && !cell.runs) {
              if (cell.value === undefined) return `${open}/>`;
              return `${open}${cell.type === 'n' ? '' : ` t="${escapeXml(cell.type)}"`}><v>${escapeXml(cell.value)}</v></c>`;
            }
            let position = segment.start;
            const runs = (cell.runs || [{ style: '', text: segment.text }]).map(run => {
              const result = { style: run.style, text: changed ? cut(run.text, position, edits) : run.text };
              position += run.text.length;
              return result;
            }).filter(run => run.text);
            if (!runs.length) return `${open}/>`;
            const xml = runs.some(run => run.style) ? runs.map(run => `<r>${run.style}${text(run.text)}</r>`).join('') : text(runs.map(run => run.text).join(''));
            return `${open} t="s"><v>${store(`<si>${xml}</si>`)}</v></c>`;
          }).join('');
          body.push(`<row r="${row.number}"${attributes(row.element, ['s', 'customFormat', 'ht', 'hidden', 'customHeight', 'outlineLevel', 'collapsed', 'thickTop', 'thickBot'])}>${cells}</row>`);
        }
      }
      const pieces = children(sheet.data).map((element) => {
        if (element.localName === 'sheetData') return `<sheetData>${body.join('')}</sheetData>`;
        if (element.localName === 'sheetPr') {
          const inner = children(element).filter(node => ['tabColor', 'outlinePr', 'pageSetUpPr'].includes(node.localName)).map(node => copyXml(node)).join('');
          return inner ? `<sheetPr>${inner}</sheetPr>` : '';
        }
        if (['dimension', 'sheetFormatPr', 'cols', 'mergeCells', 'printOptions', 'pageMargins', 'pageSetup', 'rowBreaks', 'colBreaks'].includes(element.localName)) return copyXml(element);
        return element.localName === 'sheetViews' ? copyXml(element, new Set(['extLst', 'pivotSelection'])) : '';
      });
      output[`xl/worksheets/sheet${sheetIndex + 1}.xml`] = `<worksheet xmlns="${MAIN}">${pieces.join('')}</worksheet>`;
    });

    const views = child(child(workbook, 'bookViews'), 'workbookView');
    const visible = Math.max(0, sheets.findIndex(sheet => sheet.state === 'visible'));
    const requested = Number(views?.getAttribute('activeTab')) || 0;
    const active = sheets[requested]?.state === 'visible' ? requested : visible;
    output['xl/workbook.xml'] = `<workbook xmlns="${MAIN}" xmlns:r="${RELATIONS}"><workbookPr${date1904 ? ' date1904="1"' : ''}/><bookViews><workbookView activeTab="${active}"/></bookViews><sheets>`
      + sheets.map((sheet, i) => `<sheet name="${escapeXml(names[i])}" sheetId="${i + 1}"${sheet.state === 'visible' ? '' : ` state="${escapeXml(sheet.state)}"`} r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>';
    output['xl/sharedStrings.xml'] = `<sst xmlns="${MAIN}" uniqueCount="${strings.size}">${[...strings.keys()].join('')}</sst>`;
    const relations = sheets.map((_, i) => ['worksheet', `worksheets/sheet${i + 1}.xml`]);
    relations.push(['sharedStrings', 'sharedStrings.xml']);
    if (styles) {
      const copy = styles.cloneNode(true);
      const matches = (value) => rules.some(rule => ranges(value.replace(/["\\]/g, ''), { ...rule, wholeWords: false }).length);
      // Private words can hide in number formats and in the names of cell styles.
      for (const node of copy.getElementsByTagNameNS('*', 'numFmt')) if (matches(node.getAttribute('formatCode') || '')) node.setAttribute('formatCode', 'General');
      Array.from(copy.getElementsByTagNameNS('*', 'cellStyle')).forEach((node, i) => { if (!node.hasAttribute('builtinId')) node.setAttribute('name', `Style ${i + 1}`); });
      for (const name of ['tableStyles']) child(copy, name)?.remove();
      output['xl/styles.xml'] = copyXml(copy).replace('<styleSheet', `<styleSheet xmlns="${MAIN}"`);
      relations.push(['styles', 'styles.xml']);
    }
    const themeName = target(node => node.getAttribute('Type').endsWith('/theme'));
    const themeKey = themeName && lookup.get(themeName.toLowerCase());
    if (themeKey) {
      const theme = strFromU8(files[themeKey]);
      if (!/r:(embed|link|id)=/.test(theme)) {
        output['xl/theme/theme1.xml'] = theme.replace(/^\ufeff?<\?xml[^>]*\?>\s*/, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<a:extLst>[\s\S]*?<\/a:extLst>|<a:extLst\/>/g, '')
          .replace(/<a:custClrLst>[\s\S]*?<\/a:custClrLst>/g, '').replace(/(<a:(?:theme|clrScheme|fontScheme|fmtScheme)\b[^>]*?\sname=)"[^"]*"/g, '$1"Office"');
        relations.push(['theme', 'theme/theme1.xml']);
      }
    }
    const packageRelations = 'http://schemas.openxmlformats.org/package/2006/relationships';
    output['xl/_rels/workbook.xml.rels'] = `<Relationships xmlns="${packageRelations}">${relations.map(([type, name], i) => `<Relationship Id="rId${i + 1}" Type="${RELATIONS}/${type}" Target="${name}"/>`).join('')}</Relationships>`;
    output['_rels/.rels'] = `<Relationships xmlns="${packageRelations}"><Relationship Id="rId1" Type="${RELATIONS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
    const kinds = { worksheet: 'spreadsheetml.worksheet', sharedStrings: 'spreadsheetml.sharedStrings', styles: 'spreadsheetml.styles', theme: 'theme' };
    output['[Content_Types].xml'] = '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
      + relations.map(([type, name]) => `<Override PartName="/xl/${name}" ContentType="application/vnd.openxmlformats-officedocument.${kinds[type]}+xml"/>`).join('') + '</Types>';
    const order = ['[Content_Types].xml', '_rels/.rels', ...Object.keys(output).filter(name => name.startsWith('xl/'))];
    return zipSync(Object.fromEntries(order.map(name => [name, strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${output[name]}`)])), { level: 6, mtime: new Date('1980-01-02T00:00:00') });
  }

  return {
    kind: 'table', pages, notes: [...notes], build, extension: 'xlsx',
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', letters: true,
    read: (output) => openWorkbook(output).pages,
  };
}

// ---------------------------------------------------------------- Shared

export function piecesOf(segment, plan, edits = null) {
  if (edits) return [{ text: cut(segment.text, segment.start, edits) }];
  const parts = plan.matches.flatMap(match => match.parts.map(([start, end]) => ({ match, start: Math.max(start, segment.start), end: Math.min(end, segment.end) })))
    .filter(part => part.end > part.start).sort((a, b) => a.start - b.start || Number(b.match.active) - Number(a.match.active));
  const output = [];
  let cursor = segment.start;
  for (const { match, start, end } of parts) {
    if (end <= cursor) continue;
    if (start > cursor) output.push({ text: segment.text.slice(cursor - segment.start, start - segment.start) });
    output.push({ text: segment.text.slice(Math.max(start, cursor) - segment.start, end - segment.start), match });
    cursor = end;
  }
  if (cursor < segment.end || !output.length) output.push({ text: segment.text.slice(cursor - segment.start) });
  return output;
}

export async function openTextFile(file) {
  if (file.size > MAX_BYTES) throw new UnsupportedFile('wipe_too_large');
  const bytes = new Uint8Array(await file.arrayBuffer());
  // Banks often send web pages or plain text with an Excel name, so trust the contents over the extension.
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return openWorkbook(bytes);
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new UnsupportedFile('wipe_old_excel');
  if (/\.xl\w+$/i.test(file.name) || /\.x?html?$/i.test(file.name)) {
    const start = decode(bytes.subarray(0, 4096)).trimStart();
    if (/\.x?html?$/i.test(file.name) || /^(<!doctype html|<html|<table|<meta|<head|<style|<!--)/i.test(start)) return openHtml(bytes);
    if (start.startsWith('<') || /[\0\u0002-\u0008]/.test(start)) throw new UnsupportedFile('wipe_not_excel');
  }
  return openCsv(bytes, /\.tsv$/i.test(file.name) ? 'tsv' : 'csv');
}

export const zipFiles = (entries) => zipSync(Object.fromEntries(entries.map(([name, bytes]) => [name, [bytes, { level: /\.(pdf|xlsx)$/.test(name) ? 0 : 6 }]])));

// Build the file, open it again, and refuse it when a wiped word can still be read.
export function buildCleanFile(document, plans, rules, style) {
  const bytes = document.build(plans, style, rules);
  const pages = document.read(bytes);
  for (const rule of rules) {
    const kept = plans.reduce((sum, plan) => sum + plan.matches.filter(match => !match.active && match.rule === rule).length, 0);
    const written = plans.reduce((sum, plan) => sum + plan.matches.filter(match => match.active && match.replacement)
      .reduce((count, match) => count + ranges(match.replacement, { ...rule, wholeWords: false }).length, 0), 0);
    if (countMatches(pages, rule) > kept + written) return { bytes: null, leftover: rule.term };
  }
  return { bytes, leftover: null };
}
