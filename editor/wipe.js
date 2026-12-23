import { analyzePage, buildCleanPdf, findMatches, LeftoverError, paint, planPage, polygon, renderPage, segments } from './redact.js';

export const wipeStrings = {
  en: {
    wipe_tool: 'Wipe words', wipe_title: 'Wipe or replace words',
    wipe_intro: 'Permanently remove names, numbers or other private details before you share a PDF.',
    wipe_term: 'Word, phrase or number', wipe_replacement: 'Replace with', wipe_case: 'Match capital letters',
    wipe_whole: 'Whole words only', wipe_action: 'Wipe', wipe_replace_action: 'Replace',
    wipe_list: 'Changes', wipe_list_empty: 'Type a word above, or select it on the page.',
    wipe_style: 'Wiped words become', wipe_blank: 'Blank space', wipe_black: 'Black bar',
    wipe_result_note: 'The export is a new PDF made from redrawn pages. Remaining text stays searchable. Form fields, links and bookmarks are not kept.',
    wipe_mode_text: 'Select words', wipe_mode_area: 'Cover an area', wipe_after: 'Show result',
    wipe_hint_text: 'Drag across words to put them in the box. Click a marked word to keep it or wipe it again.',
    wipe_hint_area: 'Drag a box over anything to wipe it, including pictures and scans. Click a box to remove it.',
    wipe_page: 'Page {page} of {pages}', wipe_previous: 'Previous page', wipe_next: 'Next page',
    wipe_found: '{n} found', wipe_kept: '{n} kept', wipe_inside: '{n} more inside longer words', wipe_missing: 'Not found in this PDF',
    wipe_wiped: 'wiped', wipe_remove: 'Remove from list', wipe_unmark: 'Remove this box',
    wipe_scanned: 'No readable text on page {pages}. Use “Cover an area” there.',
    wipe_pictures: 'Words inside pictures, logos and handwriting are not found automatically. Check each page before you share it.',
    wipe_reading: 'Reading page {page} of {pages}…', wipe_writing: 'Rebuilding page {page} of {pages}…',
    wipe_summary: '{n} places will change', wipe_export: 'Export clean PDF', wipe_no_text: 'There is no text there. Use “Cover an area”.',
    wipe_discard: 'Close without exporting? The words and boxes you marked will be cleared.',
    wipe_done: 'Clean PDF exported', wipe_checked: 'Checked: the wiped words are not in the new file.',
    wipe_leftover: 'Nothing was saved. The check still found:',
  },
  fr: {
    wipe_tool: 'Effacer des mots', wipe_title: 'Effacer ou remplacer des mots',
    wipe_intro: 'Supprimez définitivement les noms, numéros et autres détails privés avant de partager un PDF.',
    wipe_term: 'Mot, expression ou numéro', wipe_replacement: 'Remplacer par', wipe_case: 'Respecter les majuscules',
    wipe_whole: 'Mots entiers seulement', wipe_action: 'Effacer', wipe_replace_action: 'Remplacer',
    wipe_list: 'Modifications', wipe_list_empty: 'Saisissez un mot ci-dessus ou sélectionnez-le sur la page.',
    wipe_style: 'Les mots effacés deviennent', wipe_blank: 'Un espace vide', wipe_black: 'Une barre noire',
    wipe_result_note: 'Le fichier exporté est un nouveau PDF composé de pages redessinées. Le texte restant reste recherchable. Les champs de formulaire, liens et signets ne sont pas conservés.',
    wipe_mode_text: 'Sélectionner des mots', wipe_mode_area: 'Couvrir une zone', wipe_after: 'Voir le résultat',
    wipe_hint_text: 'Glissez sur des mots pour les placer dans la case. Cliquez sur un mot marqué pour le garder ou l’effacer de nouveau.',
    wipe_hint_area: 'Tracez un cadre sur ce que vous voulez effacer, même une image ou un scan. Cliquez sur un cadre pour le retirer.',
    wipe_page: 'Page {page} sur {pages}', wipe_previous: 'Page précédente', wipe_next: 'Page suivante',
    wipe_found: '{n} trouvés', wipe_kept: '{n} conservés', wipe_inside: '{n} autres dans des mots plus longs', wipe_missing: 'Introuvable dans ce PDF',
    wipe_wiped: 'effacé', wipe_remove: 'Retirer de la liste', wipe_unmark: 'Retirer ce cadre',
    wipe_scanned: 'Aucun texte lisible à la page {pages}. Utilisez « Couvrir une zone ».',
    wipe_pictures: 'Les mots dans les images, logos et écritures manuscrites ne sont pas trouvés automatiquement. Vérifiez chaque page avant de partager.',
    wipe_reading: 'Lecture de la page {page} sur {pages}…', wipe_writing: 'Reconstruction de la page {page} sur {pages}…',
    wipe_summary: '{n} endroits seront modifiés', wipe_export: 'Exporter le PDF nettoyé', wipe_no_text: 'Aucun texte ici. Utilisez « Couvrir une zone ».',
    wipe_discard: 'Fermer sans exporter ? Les mots et cadres marqués seront supprimés.',
    wipe_done: 'PDF nettoyé exporté', wipe_checked: 'Vérifié : les mots effacés ne sont pas dans le nouveau fichier.',
    wipe_leftover: 'Rien n’a été enregistré. La vérification a encore trouvé :',
  },
  zh: {
    wipe_tool: '清除文字', wipe_title: '清除或替换文字',
    wipe_intro: '分享 PDF 前，永久移除姓名、号码或其他隐私信息。',
    wipe_term: '词语、短语或号码', wipe_replacement: '替换为', wipe_case: '区分大小写',
    wipe_whole: '仅匹配完整单词', wipe_action: '清除', wipe_replace_action: '替换',
    wipe_list: '更改', wipe_list_empty: '在上方输入文字，或在页面上选择。',
    wipe_style: '清除后显示为', wipe_blank: '空白', wipe_black: '黑条',
    wipe_result_note: '导出的是由重绘页面组成的新 PDF。其余文字仍可搜索，但不保留表单域、链接和书签。',
    wipe_mode_text: '选择文字', wipe_mode_area: '覆盖区域', wipe_after: '显示结果',
    wipe_hint_text: '拖选文字即可填入输入框。点击已标记的文字可保留或再次清除。',
    wipe_hint_area: '在任意内容上拖出方框即可清除，包括图片和扫描件。点击方框可移除。',
    wipe_page: '第 {page} 页，共 {pages} 页', wipe_previous: '上一页', wipe_next: '下一页',
    wipe_found: '找到 {n} 处', wipe_kept: '保留 {n} 处', wipe_inside: '另有 {n} 处位于更长的词中', wipe_missing: '此 PDF 中未找到',
    wipe_wiped: '已清除', wipe_remove: '从列表移除', wipe_unmark: '移除此方框',
    wipe_scanned: '第 {pages} 页没有可读取的文字，请使用“覆盖区域”。',
    wipe_pictures: '图片、标志和手写内容中的文字不会自动找到。分享前请检查每一页。',
    wipe_reading: '正在读取第 {page} 页，共 {pages} 页…', wipe_writing: '正在重建第 {page} 页，共 {pages} 页…',
    wipe_summary: '将更改 {n} 处', wipe_export: '导出干净的 PDF', wipe_no_text: '此处没有文字，请使用“覆盖区域”。',
    wipe_discard: '不导出就关闭吗？已标记的文字和方框将被清除。',
    wipe_done: '已导出干净的 PDF', wipe_checked: '已检查：新文件中不含被清除的文字。',
    wipe_leftover: '未保存任何文件。检查仍发现：',
  },
};

export function createWipeTool({ t, showToast, isAndroid, openPdf, downloadPdf, buildBytes }) {
  const $ = (id) => document.getElementById(id);
  const dialog = $('wipeDialog'), stage = $('wipeStage'), canvas = $('wipeCanvas'), marks = $('wipeMarks');
  const term = $('wipeTerm'), replacement = $('wipeReplacement');
  const text = (key, values = {}) => t(key).replace(/\{(\w+)\}/g, (_, name) => values[name]);
  let pdf = null, analyses = [], rules = [], areas = [], skipped = new Set(), plans = [];
  let current = 0, nextId = 1, mode = 'text', picked = [], view = 1, busy = false, dirty = false, session = 0, drawing = 0;

  const changeCount = () => plans.reduce((sum, plan) => sum + plan.matches.filter(match => match.active).length, 0) + areas.length;

  function setBusy(value, message = '') {
    busy = value;
    dialog.querySelector('.wipe-main').inert = value;
    $('wipeClose').disabled = value;
    $('wipeStatus').textContent = message;
    $('wipeExport').disabled = value || !changeCount();
  }

  function refresh() {
    plans = analyses.map((analysis, index) => planPage(analysis, rules, skipped, index));
    $('wipeEmpty').hidden = rules.length > 0;
    $('wipeRules').replaceChildren(...rules.map(rule => {
      const all = plans.flatMap(plan => plan.matches.filter(match => match.rule === rule));
      const found = analyses.reduce((sum, analysis) => sum + findMatches(analysis, rule).length, 0);
      const kept = all.filter(match => !match.active).length;
      const loose = rule.wholeWords ? analyses.reduce((sum, analysis) => sum + findMatches(analysis, { ...rule, wholeWords: false }).length, 0) - found : 0;
      const item = document.createElement('li');
      item.classList.toggle('missing', !found || loose > 0);
      const label = document.createElement('div');
      label.append(`${rule.term} → ${rule.replacement || t('wipe_wiped')}`);
      const detail = document.createElement('small');
      detail.textContent = [found ? text('wipe_found', { n: found }) : t('wipe_missing'),
        kept && text('wipe_kept', { n: kept }), loose > 0 && text('wipe_inside', { n: loose })].filter(Boolean).join(' · ');
      label.append(detail);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'btn';
      remove.textContent = '✕';
      remove.setAttribute('aria-label', `${t('wipe_remove')}: ${rule.term}`);
      remove.addEventListener('click', () => { rules = rules.filter(other => other !== rule); refresh(); term.focus(); });
      item.append(label, remove);
      return item;
    }));
    const count = changeCount();
    $('wipeStatus').textContent = count ? text('wipe_summary', { n: count }) : '';
    $('wipeExport').disabled = busy || !count;
    drawMarks();
    if ($('wipeAfter').checked) void drawPage();
  }

  function place(element, box) {
    Object.assign(element.style, { left: box.x * view + 'px', top: box.y * view + 'px', width: box.w * view + 'px', height: box.h * view + 'px' });
    return element;
  }

  function boxOf(points) {
    const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
    const x = Math.min(...xs), y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }

  function drawMarks() {
    marks.replaceChildren();
    if ($('wipeAfter').checked || !analyses[current]) return;
    for (const match of plans[current].matches) {
      segments(match).forEach((segment, index) => {
        const mark = document.createElement('button');
        mark.type = 'button';
        mark.className = 'wipe-mark' + (match.replacement ? ' replace' : '');
        mark.dataset.match = match.id;
        mark.setAttribute('aria-pressed', String(match.active));
        mark.setAttribute('aria-label', `${match.rule.term} → ${match.rule.replacement || t('wipe_wiped')}`);
        if (index) mark.tabIndex = -1;
        mark.addEventListener('click', () => {
          if (skipped.has(match.id)) skipped.delete(match.id); else skipped.add(match.id);
          dirty = true;
          refresh();
          [...marks.children].find(other => other.dataset.match === match.id)?.focus({ preventScroll: true });
        });
        marks.append(place(mark, boxOf(polygon(segment))));
      });
    }
    for (const area of areas.filter(item => item.page === current)) {
      const mark = document.createElement('button');
      mark.type = 'button';
      mark.className = 'wipe-mark area';
      mark.setAttribute('aria-label', t('wipe_unmark'));
      mark.addEventListener('click', () => { areas = areas.filter(other => other !== area); refresh(); });
      marks.append(place(mark, area));
    }
    for (const glyph of picked) {
      const mark = document.createElement('div');
      mark.className = 'wipe-picked';
      marks.append(place(mark, boxOf(polygon(glyph))));
    }
  }

  async function drawPage() {
    const token = ++drawing;
    const analysis = analyses[current];
    $('wipePage').textContent = text('wipe_page', { page: current + 1, pages: analyses.length });
    $('wipePrev').disabled = current === 0;
    $('wipeNext').disabled = current === analyses.length - 1;
    const space = stage.parentElement.clientWidth - 24;
    view = Math.min(1.6, Math.max(0.3, space / analysis.width));
    const drawn = await renderPage(await pdf.getPage(current + 1), view * Math.max(1.5, window.devicePixelRatio || 1));
    if (token !== drawing) return;
    if ($('wipeAfter').checked) {
      paint(drawn.context, drawn.scale, plans[current], areas.filter(area => area.page === current), $('wipeStyle').value, analysis.width);
    }
    canvas.width = drawn.canvas.width;
    canvas.height = drawn.canvas.height;
    canvas.style.width = analysis.width * view + 'px';
    canvas.style.height = analysis.height * view + 'px';
    canvas.getContext('2d').drawImage(drawn.canvas, 0, 0);
    drawMarks();
  }

  function goTo(index) {
    current = Math.max(0, Math.min(analyses.length - 1, index));
    picked = [];
    stage.parentElement.scrollTop = 0;
    void drawPage();
  }

  function addRule(withReplacement) {
    const value = term.value.trim().replace(/\s+/g, ' ');
    if (!value) { term.focus(); return; }
    const substitute = replacement.value.trim();
    if (withReplacement && !substitute) { replacement.focus(); return; }
    const options = { matchCase: $('wipeCase').checked, wholeWords: $('wipeWhole').checked };
    const same = (rule) => (options.matchCase || rule.matchCase ? rule.term === value : rule.term.toLowerCase() === value.toLowerCase());
    rules = rules.filter(rule => !same(rule));
    const rule = { id: nextId++, term: value, replacement: withReplacement ? substitute : '', ...options };
    rules.push(rule);
    dirty = true;
    picked = [];
    term.value = replacement.value = '';
    refresh();
    const onPage = (plan) => plan.matches.some(match => match.rule === rule);
    if (!onPage(plans[current])) {
      const page = plans.findIndex(onPage);
      if (page >= 0) goTo(page);
    }
    if (!isAndroid) term.focus();
  }

  function setMode(value) {
    mode = value;
    picked = [];
    stage.dataset.mode = value;
    $('wipeModeText').setAttribute('aria-pressed', String(value === 'text'));
    $('wipeModeArea').setAttribute('aria-pressed', String(value === 'area'));
    $('wipeHint').textContent = t(value === 'text' ? 'wipe_hint_text' : 'wipe_hint_area');
    if (analyses.length) drawMarks();
  }

  const pointAt = (event) => {
    const box = stage.getBoundingClientRect();
    const { width, height } = analyses[current];
    return [Math.max(0, Math.min(width, (event.clientX - box.left) / view)), Math.max(0, Math.min(height, (event.clientY - box.top) / view))];
  };

  function glyphNear([x, y], reach) {
    let best = null, nearest = Infinity;
    for (const glyph of analyses[current].glyphs) {
      if (glyph.blank) continue;
      const box = boxOf(polygon(glyph));
      const dx = Math.max(box.x - x, 0, x - box.x - box.w), dy = Math.max(box.y - y, 0, y - box.y - box.h);
      const distance = dx + dy * 3;
      if (distance < nearest) { nearest = distance; best = glyph; }
    }
    return nearest <= reach ? best : null;
  }

  // Extend a drag to complete words, following visual reading order.
  function pick(from, to) {
    const { characters, owners } = analyses[current].texts[0];
    let first = owners.indexOf(from), last = owners.lastIndexOf(to);
    if (first > last) [first, last] = [owners.indexOf(to), owners.lastIndexOf(from)];
    while (first > 0 && owners[first - 1]) first--;
    while (last < owners.length - 1 && owners[last + 1]) last++;
    // A single word usually should not carry the punctuation beside it.
    while (first < last && /[\s"'“”‘’(\[{,;:]/u.test(characters[first])) first++;
    while (last > first && /[\s"'“”‘’)\]},;:.!?]/u.test(characters[last])) last--;
    picked = [...new Set(owners.slice(first, last + 1).filter(Boolean))];
    term.value = characters.slice(first, last + 1).join('').replace(/\s+/g, ' ').trim();
  }

  let drag = null;
  stage.addEventListener('pointerdown', (event) => {
    if (busy || event.button || $('wipeAfter').checked || event.target.closest('button')) return;
    drag = { start: pointAt(event), id: event.pointerId };
    if (mode === 'area') {
      drag.box = document.createElement('div');
      drag.box.className = 'wipe-mark area';
      marks.append(drag.box);
    } else drag.glyph = glyphNear(drag.start, 6);
    stage.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  stage.addEventListener('pointermove', (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    const [x, y] = pointAt(event);
    if (mode === 'area') {
      drag.area = { x: Math.min(x, drag.start[0]), y: Math.min(y, drag.start[1]), w: Math.abs(x - drag.start[0]), h: Math.abs(y - drag.start[1]) };
      place(drag.box, drag.area);
    } else {
      drag.glyph ||= glyphNear([x, y], 6);
      const end = drag.glyph && glyphNear([x, y], 60);
      if (end) { pick(drag.glyph, end); drawMarks(); }
    }
  });
  stage.addEventListener('pointerup', (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    const finished = drag;
    drag = null;
    if (mode === 'area') {
      if (finished.area && finished.area.w > 3 && finished.area.h > 3) { areas.push({ page: current, ...finished.area }); dirty = true; }
      refresh();
    } else if (!finished.glyph) showToast(t('wipe_no_text'));
    else {
      if (!picked.length) pick(finished.glyph, finished.glyph);
      drawMarks();
      if (event.pointerType === 'mouse') replacement.focus({ preventScroll: true });
      finished.glyph = null;
    }
  });
  stage.addEventListener('pointercancel', () => { drag = null; drawMarks(); });
  stage.addEventListener('pointerdown', () => { if (mode === 'text') picked = []; }, true);

  async function open() {
    if (dialog.open) return;
    const token = ++session;
    rules = []; areas = []; analyses = []; plans = []; picked = []; skipped = new Set();
    current = 0; dirty = false;
    term.value = replacement.value = '';
    $('wipeAfter').checked = false;
    $('wipeRules').replaceChildren();
    $('wipeEmpty').hidden = false;
    $('wipePage').textContent = '';
    $('wipeWarning').hidden = true;
    $('wipePrev').setAttribute('aria-label', t('wipe_previous'));
    $('wipeNext').setAttribute('aria-label', t('wipe_next'));
    marks.replaceChildren();
    canvas.width = canvas.height = 0;
    setMode('text');
    dialog.showModal();
    setBusy(true);
    try {
      pdf = await openPdf(await buildBytes());
      for (let index = 0; index < pdf.numPages; index++) {
        if (token !== session) return;
        $('wipeStatus').textContent = text('wipe_reading', { page: index + 1, pages: pdf.numPages });
        const page = await pdf.getPage(index + 1);
        const analysis = await analyzePage(page);
        analysis.canvas.width = analysis.canvas.height = 0;
        analysis.canvas = null;
        analyses.push(analysis);
        page.cleanup();
      }
      const scanned = analyses.flatMap((analysis, index) => (analysis.glyphs.some(glyph => !glyph.blank) ? [] : [index + 1]));
      $('wipeWarning').textContent = (scanned.length ? text('wipe_scanned', { pages: scanned.join(', ') }) + ' ' : '') + t('wipe_pictures');
      $('wipeWarning').hidden = false;
      setBusy(false);
      refresh();
      await drawPage();
      term.focus();
    } catch (error) {
      console.error(error);
      setBusy(false);
      dirty = false;
      close();
      showToast(t('toast_preview_failed'), error.message, 'danger');
    }
  }

  function close() {
    if (busy || (dirty && changeCount() && !window.confirm(t('wipe_discard')))) return;
    session++;
    drawing++;
    dialog.close();
    // Do not leave private words behind in the page.
    rules = []; areas = []; analyses = []; plans = []; picked = [];
    term.value = replacement.value = '';
    $('wipeRules').replaceChildren();
    marks.replaceChildren();
    canvas.width = canvas.height = 0;
    void pdf?.loadingTask?.destroy();
    pdf = null;
  }

  async function exportClean() {
    if (busy || !changeCount()) return;
    setBusy(true);
    try {
      const bytes = await buildCleanPdf(pdf, {
        rules, areas, skipped, style: $('wipeStyle').value, open: openPdf,
        progress: (page, pages) => { $('wipeStatus').textContent = text('wipe_writing', { page, pages }); },
      });
      await downloadPdf(bytes, `clean_${new Date().toISOString().slice(0, 10)}.pdf`);
      dirty = false;
      setBusy(false, `${t('wipe_done')}. ${t('wipe_checked')}`);
    } catch (error) {
      console.error(error);
      setBusy(false, error instanceof LeftoverError ? `${t('wipe_leftover')} ${error.message}` : `${t('toast_export_failed')}: ${error.message}`);
    }
  }

  $('wipeAdd').addEventListener('click', () => addRule(false));
  $('wipeReplace').addEventListener('click', () => addRule(true));
  $('wipeForm').addEventListener('submit', (event) => event.preventDefault());
  $('wipeForm').addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing || event.target.type !== 'text') return;
    event.preventDefault();
    addRule(!!replacement.value.trim());
  });
  $('wipeModeText').addEventListener('click', () => setMode('text'));
  $('wipeModeArea').addEventListener('click', () => setMode('area'));
  $('wipeAfter').addEventListener('change', () => void drawPage());
  $('wipeStyle').addEventListener('change', () => { if ($('wipeAfter').checked) void drawPage(); });
  $('wipePrev').addEventListener('click', () => goTo(current - 1));
  $('wipeNext').addEventListener('click', () => goTo(current + 1));
  $('wipeExport').addEventListener('click', exportClean);
  $('wipeClose').addEventListener('click', close);
  dialog.addEventListener('cancel', (event) => { event.preventDefault(); close(); });
  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { if (dialog.open && analyses.length && !busy) void drawPage(); }, 150);
  });

  return { open, isOpen: () => dialog.open };
}
