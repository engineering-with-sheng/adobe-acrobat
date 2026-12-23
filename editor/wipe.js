import { analyzePage, buildCleanPdf, findMatches, LeftoverError, paint, planPage, polygon, renderPage, segments } from './redact.js';
import { buildCleanFile, columnName, editsOf, findText, isTextFile, openTextFile, piecesOf, planText, UnsupportedFile, zipFiles } from './textfiles.js';

const MAX_COLUMNS = 100;
const STORE = 'paperline_wipe_checklist';

function readChecklist() {
  try {
    const list = JSON.parse(localStorage.getItem(STORE) || '[]');
    return Array.isArray(list) ? list.filter(entry => typeof entry?.term === 'string' && entry.term.trim()).map(entry => ({
      term: entry.term, action: ['wipe', 'replace', 'find'].includes(entry.action) ? entry.action : 'wipe',
      draft: typeof entry.draft === 'string' ? entry.draft : '', matchCase: !!entry.matchCase, wholeWords: entry.wholeWords !== false,
    })) : [];
  } catch { return []; }
}

const sameTerm = (a, b) => (a.matchCase || b.matchCase ? a.term === b.term : a.term.toLowerCase() === b.term.toLowerCase());

export const wipeStrings = {
  en: {
    wipe_disclaimer_title: 'Disclaimer', wipe_disclaimer: 'Use this only for lawful purposes. Do not use it to forge or falsify documents, commit fraud, mislead anyone, or hide or destroy records you are required to keep. Paperline and its author are not responsible for misuse or for any harm that results from it. All responsibility rests with you, including if you ignore these warnings.',
    wipe_tool: 'Wipe words', wipe_title: 'Wipe or replace words',
    wipe_intro: 'Permanently remove names, numbers or other private details before you share a file.',
    wipe_term: 'Words, phrases or numbers', wipe_term_hint: 'One per line. Matches are highlighted as you type.',
    wipe_save: 'Save to my check list', wipe_checklist: 'Check list',
    wipe_checklist_note: 'Saved words are looked for in every file you open. The list stays on this device.',
    wipe_checklist_empty: 'No saved words yet. Tick “Save to my check list” when you add words, or use the star beside a word.',
    wipe_checklist_missing: '{n} saved, not in this file',
    wipe_do_wipe: 'Wipe', wipe_do_replace: 'Replace with', wipe_do_find: 'Only highlight',
    wipe_do: 'What to do with “{term}”', wipe_with: 'Replace “{term}” with', wipe_star: 'Keep “{term}” in my check list',
    wipe_show: 'Show the next “{term}”', wipe_unsaved: 'Removed from your check list', wipe_save_failed: 'The check list could not be saved',
    wipe_need_replacement: 'Type a replacement for “{term}”.', wipe_undecided: 'Choose Wipe or Replace for the words in the box, or clear it.',
    wipe_stay: '{n} highlighted will stay', wipe_unseen: '{n} in the title or other places that cannot be highlighted', wipe_replacement: 'Replace with', wipe_case: 'Match capital letters',
    wipe_whole: 'Whole words only', wipe_action: 'Wipe', wipe_replace_action: 'Replace',
    wipe_list: 'Changes', wipe_list_empty: 'Type words above, or select them on the page.',
    wipe_style: 'Wiped words become', wipe_blank: 'Blank space', wipe_black: 'Black bar',
    wipe_result_note: 'The export is a new PDF made from redrawn pages. Remaining text stays searchable. Form fields, links and bookmarks are not kept.',
    wipe_mode_text: 'Select words', wipe_mode_area: 'Cover an area', wipe_after: 'Show result',
    wipe_hint_text: 'Drag across words to put them in the box. Click a marked word to keep it or wipe it again.',
    wipe_hint_area: 'Drag a box over anything to wipe it, including pictures and scans. Click a box to remove it.',
    wipe_previous: 'Previous page', wipe_next: 'Next page',
    wipe_found: '{n} found', wipe_kept: '{n} kept', wipe_inside: '{n} more inside longer words', wipe_missing: 'Not found in this file',
    wipe_wiped: 'wiped', wipe_remove: 'Remove from list', wipe_unmark: 'Remove this box',
    wipe_scanned: 'No readable text on page {pages}. Use “Cover an area” there.',
    wipe_pictures: 'Words inside pictures, logos and handwriting are not found automatically. Check each page before you share it.',
    wipe_reading: 'Reading page {page} of {pages}…', wipe_writing: 'Rebuilding page {page} of {pages}…',
    wipe_summary: '{n} places will change', wipe_no_text: 'There is no text there. Use “Cover an area”.',
    wipe_discard: 'Close without exporting? The words and boxes you marked will be cleared.',
    wipe_done: 'Clean PDF exported', wipe_checked: 'Checked: the wiped words are not in the new file.',
    wipe_leftover: 'Nothing was saved. The check still found:',
    wipe_export: 'Export clean PDF', wipe_export_file: 'Export clean file',
    wipe_done_file: 'Clean file exported',
    wipe_note_html: 'The export is a new web page. Scripts, comments, links, metadata and linked pictures are not kept.',
    wipe_note_csv: 'The export is a new file in the same layout.',
    wipe_note_xlsx: 'The export is a new Excel file with values, layout and cell styles. Comments, charts, pictures, macros, links, filters and document details are not kept.',
    wipe_rows: '{sheet} · rows {from}–{to}', wipe_rows_plain: 'Rows {from}–{to}', wipe_hidden_sheet: 'hidden sheet', wipe_more_columns: 'Only the first {n} columns are shown. Words are changed in every column.',
    wipe_note_pictures: 'Pictures linked from the internet were left out.',
    wipe_note_hidden_html: 'Text that the page hides was left out.',
    wipe_note_dropped: 'This workbook has extras that will be left out, such as charts, pictures, comments, links, filters or macros.',
    wipe_note_formulas: 'Formulas become their last calculated values.',
    wipe_note_uncalculated: 'Some formulas have no saved result and will be blank. Open and save the file in Excel first to keep them.',
    wipe_note_hidden_cells: 'This workbook has hidden rows, columns, sheets or values. They are shown here and stay in the export.',
    wipe_too_large: 'This file is too large to open here.', wipe_old_excel: 'This is an older .xls file or is password-protected. Save it in Excel as .xlsx without a password, then try again.',
    wipe_not_excel: 'This file is not a readable Excel workbook.', wipe_empty_file: 'There is no readable text in this file.',
    wipe_workspace: 'PDF workspace', wipe_add_files: 'Add files', wipe_drop_file: 'Close this file', wipe_goto: 'Page to show',
    wipe_tab: 'Tab {n}', wipe_page_short: 'Page {page}', wipe_unsupported: 'This file type cannot be opened here.',
    wipe_export_files: 'Export {n} clean files', wipe_done_files: '{n} clean files exported in one .zip',
    wipe_note_tabs: 'Each tab is its own page here. In the export, the tabs follow one another.',
    wipe_open_failed: 'The file could not be opened',
  },
  fr: {
    wipe_disclaimer_title: 'Avertissement', wipe_disclaimer: 'À utiliser uniquement à des fins légales. Ne vous en servez pas pour falsifier des documents, commettre une fraude, tromper quelqu’un, ni cacher ou détruire des documents que vous devez conserver. Paperline et son auteur ne sont pas responsables d’une mauvaise utilisation ni des dommages qui en résultent. Toute la responsabilité vous revient, y compris si vous ignorez ces avertissements.',
    wipe_tool: 'Effacer des mots', wipe_title: 'Effacer ou remplacer des mots',
    wipe_intro: 'Supprimez définitivement les noms, numéros et autres détails privés avant de partager un fichier.',
    wipe_term: 'Mots, expressions ou numéros', wipe_term_hint: 'Un par ligne. Les résultats sont surlignés pendant la saisie.',
    wipe_save: 'Enregistrer dans ma liste de contrôle', wipe_checklist: 'Liste de contrôle',
    wipe_checklist_note: 'Les mots enregistrés sont recherchés dans chaque fichier ouvert. La liste reste sur cet appareil.',
    wipe_checklist_empty: 'Aucun mot enregistré. Cochez « Enregistrer dans ma liste de contrôle » en ajoutant des mots, ou utilisez l’étoile à côté d’un mot.',
    wipe_checklist_missing: '{n} enregistrés, absents de ce fichier',
    wipe_do_wipe: 'Effacer', wipe_do_replace: 'Remplacer par', wipe_do_find: 'Surligner seulement',
    wipe_do: 'Que faire de « {term} »', wipe_with: 'Remplacer « {term} » par', wipe_star: 'Garder « {term} » dans ma liste de contrôle',
    wipe_show: 'Afficher le prochain « {term} »', wipe_unsaved: 'Retiré de votre liste de contrôle', wipe_save_failed: 'Impossible d’enregistrer la liste de contrôle',
    wipe_need_replacement: 'Saisissez un remplacement pour « {term} ».', wipe_undecided: 'Choisissez Effacer ou Remplacer pour les mots de la case, ou videz-la.',
    wipe_stay: '{n} surlignés resteront', wipe_unseen: '{n} dans le titre ou à des endroits impossibles à surligner', wipe_replacement: 'Remplacer par', wipe_case: 'Respecter les majuscules',
    wipe_whole: 'Mots entiers seulement', wipe_action: 'Effacer', wipe_replace_action: 'Remplacer',
    wipe_list: 'Modifications', wipe_list_empty: 'Saisissez un mot ci-dessus ou sélectionnez-le sur la page.',
    wipe_style: 'Les mots effacés deviennent', wipe_blank: 'Un espace vide', wipe_black: 'Une barre noire',
    wipe_result_note: 'Le fichier exporté est un nouveau PDF composé de pages redessinées. Le texte restant reste recherchable. Les champs de formulaire, liens et signets ne sont pas conservés.',
    wipe_mode_text: 'Sélectionner des mots', wipe_mode_area: 'Couvrir une zone', wipe_after: 'Voir le résultat',
    wipe_hint_text: 'Glissez sur des mots pour les placer dans la case. Cliquez sur un mot marqué pour le garder ou l’effacer de nouveau.',
    wipe_hint_area: 'Tracez un cadre sur ce que vous voulez effacer, même une image ou un scan. Cliquez sur un cadre pour le retirer.',
    wipe_previous: 'Page précédente', wipe_next: 'Page suivante',
    wipe_found: '{n} trouvés', wipe_kept: '{n} conservés', wipe_inside: '{n} autres dans des mots plus longs', wipe_missing: 'Introuvable dans ce fichier',
    wipe_wiped: 'effacé', wipe_remove: 'Retirer de la liste', wipe_unmark: 'Retirer ce cadre',
    wipe_scanned: 'Aucun texte lisible à la page {pages}. Utilisez « Couvrir une zone ».',
    wipe_pictures: 'Les mots dans les images, logos et écritures manuscrites ne sont pas trouvés automatiquement. Vérifiez chaque page avant de partager.',
    wipe_reading: 'Lecture de la page {page} sur {pages}…', wipe_writing: 'Reconstruction de la page {page} sur {pages}…',
    wipe_summary: '{n} endroits seront modifiés', wipe_no_text: 'Aucun texte ici. Utilisez « Couvrir une zone ».',
    wipe_discard: 'Fermer sans exporter ? Les mots et cadres marqués seront supprimés.',
    wipe_done: 'PDF nettoyé exporté', wipe_checked: 'Vérifié : les mots effacés ne sont pas dans le nouveau fichier.',
    wipe_leftover: 'Rien n’a été enregistré. La vérification a encore trouvé :',
    wipe_export: 'Exporter le PDF nettoyé', wipe_export_file: 'Exporter le fichier nettoyé',
    wipe_done_file: 'Fichier nettoyé exporté',
    wipe_note_html: 'Le fichier exporté est une nouvelle page Web. Les scripts, commentaires, liens, métadonnées et images liées ne sont pas conservés.',
    wipe_note_csv: 'Le fichier exporté est un nouveau fichier avec la même disposition.',
    wipe_note_xlsx: 'Le fichier exporté est un nouveau classeur avec les valeurs, la disposition et les styles. Les commentaires, graphiques, images, macros, liens, filtres et propriétés ne sont pas conservés.',
    wipe_rows: '{sheet} · lignes {from}–{to}', wipe_rows_plain: 'Lignes {from}–{to}', wipe_hidden_sheet: 'feuille masquée', wipe_more_columns: 'Seules les {n} premières colonnes sont affichées. Les mots sont modifiés dans toutes les colonnes.',
    wipe_note_pictures: 'Les images liées depuis Internet ont été retirées.',
    wipe_note_hidden_html: 'Le texte masqué par la page a été retiré.',
    wipe_note_dropped: 'Ce classeur contient des éléments qui seront retirés : graphiques, images, commentaires, liens, filtres ou macros.',
    wipe_note_formulas: 'Les formules deviennent leurs dernières valeurs calculées.',
    wipe_note_uncalculated: 'Certaines formules n’ont pas de résultat enregistré et seront vides. Pour les garder, ouvrez et enregistrez d’abord le fichier dans Excel.',
    wipe_note_hidden_cells: 'Ce classeur contient des lignes, colonnes, feuilles ou valeurs masquées. Elles sont affichées ici et restent dans le fichier exporté.',
    wipe_too_large: 'Ce fichier est trop volumineux.', wipe_old_excel: 'Ce fichier est un ancien .xls ou est protégé par un mot de passe. Enregistrez-le dans Excel au format .xlsx sans mot de passe, puis réessayez.',
    wipe_not_excel: 'Ce fichier n’est pas un classeur Excel lisible.', wipe_empty_file: 'Ce fichier ne contient aucun texte lisible.',
    wipe_workspace: 'Espace PDF', wipe_add_files: 'Ajouter des fichiers', wipe_drop_file: 'Fermer ce fichier', wipe_goto: 'Page à afficher',
    wipe_tab: 'Onglet {n}', wipe_page_short: 'Page {page}', wipe_unsupported: 'Ce type de fichier ne peut pas être ouvert ici.',
    wipe_export_files: 'Exporter {n} fichiers nettoyés', wipe_done_files: '{n} fichiers nettoyés exportés dans un .zip',
    wipe_note_tabs: 'Chaque onglet est une page ici. Dans le fichier exporté, les onglets se suivent.',
    wipe_open_failed: 'Impossible d’ouvrir le fichier',
  },
  zh: {
    wipe_disclaimer_title: '免责声明', wipe_disclaimer: '仅限合法用途。请勿用于伪造或篡改文件、欺诈、误导他人，或隐藏、销毁依法须保留的记录。Paperline 及其作者对滥用行为及由此造成的任何损害概不负责。一切责任由您自行承担，包括无视这些警告的情况。',
    wipe_tool: '清除文字', wipe_title: '清除或替换文字',
    wipe_intro: '分享文件前，永久移除姓名、号码或其他隐私信息。',
    wipe_term: '词语、短语或号码', wipe_term_hint: '每行一个。输入时会高亮显示匹配内容。',
    wipe_save: '保存到我的检查清单', wipe_checklist: '检查清单',
    wipe_checklist_note: '打开每个文件时都会查找已保存的词语。清单仅保存在此设备上。',
    wipe_checklist_empty: '尚无已保存的词语。添加词语时勾选“保存到我的检查清单”，或点击词语旁的星标。',
    wipe_checklist_missing: '已保存 {n} 个，此文件中没有',
    wipe_do_wipe: '清除', wipe_do_replace: '替换为', wipe_do_find: '仅高亮',
    wipe_do: '如何处理“{term}”', wipe_with: '将“{term}”替换为', wipe_star: '将“{term}”保留在检查清单中',
    wipe_show: '显示下一个“{term}”', wipe_unsaved: '已从检查清单移除', wipe_save_failed: '无法保存检查清单',
    wipe_need_replacement: '请输入“{term}”的替换内容。', wipe_undecided: '请为输入框中的词语选择清除或替换，或清空输入框。',
    wipe_stay: '{n} 处高亮内容将保留', wipe_unseen: '{n} 处位于标题或其他无法高亮的位置', wipe_replacement: '替换为', wipe_case: '区分大小写',
    wipe_whole: '仅匹配完整单词', wipe_action: '清除', wipe_replace_action: '替换',
    wipe_list: '更改', wipe_list_empty: '在上方输入文字，或在页面上选择。',
    wipe_style: '清除后显示为', wipe_blank: '空白', wipe_black: '黑条',
    wipe_result_note: '导出的是由重绘页面组成的新 PDF。其余文字仍可搜索，但不保留表单域、链接和书签。',
    wipe_mode_text: '选择文字', wipe_mode_area: '覆盖区域', wipe_after: '显示结果',
    wipe_hint_text: '拖选文字即可填入输入框。点击已标记的文字可保留或再次清除。',
    wipe_hint_area: '在任意内容上拖出方框即可清除，包括图片和扫描件。点击方框可移除。',
    wipe_previous: '上一页', wipe_next: '下一页',
    wipe_found: '找到 {n} 处', wipe_kept: '保留 {n} 处', wipe_inside: '另有 {n} 处位于更长的词中', wipe_missing: '此文件中未找到',
    wipe_wiped: '已清除', wipe_remove: '从列表移除', wipe_unmark: '移除此方框',
    wipe_scanned: '第 {pages} 页没有可读取的文字，请使用“覆盖区域”。',
    wipe_pictures: '图片、标志和手写内容中的文字不会自动找到。分享前请检查每一页。',
    wipe_reading: '正在读取第 {page} 页，共 {pages} 页…', wipe_writing: '正在重建第 {page} 页，共 {pages} 页…',
    wipe_summary: '将更改 {n} 处', wipe_no_text: '此处没有文字，请使用“覆盖区域”。',
    wipe_discard: '不导出就关闭吗？已标记的文字和方框将被清除。',
    wipe_done: '已导出干净的 PDF', wipe_checked: '已检查：新文件中不含被清除的文字。',
    wipe_leftover: '未保存任何文件。检查仍发现：',
    wipe_export: '导出干净的 PDF', wipe_export_file: '导出干净的文件',
    wipe_done_file: '已导出干净的文件',
    wipe_note_html: '导出的是新网页，不保留脚本、注释、链接、元数据和外部图片。',
    wipe_note_csv: '导出的是布局相同的新文件。',
    wipe_note_xlsx: '导出的是新的 Excel 文件，保留数值、布局和单元格样式，不保留批注、图表、图片、宏、链接、筛选和文档信息。',
    wipe_rows: '{sheet} · 第 {from}–{to} 行', wipe_rows_plain: '第 {from}–{to} 行', wipe_hidden_sheet: '隐藏的工作表', wipe_more_columns: '仅显示前 {n} 列，但所有列中的文字都会更改。',
    wipe_note_pictures: '已移除来自网络的图片。',
    wipe_note_hidden_html: '已移除网页中隐藏的文字。',
    wipe_note_dropped: '此工作簿中的图表、图片、批注、链接、筛选或宏等内容将被移除。',
    wipe_note_formulas: '公式将变为上次计算的数值。',
    wipe_note_uncalculated: '部分公式没有保存结果，导出后将为空。如需保留，请先在 Excel 中打开并保存。',
    wipe_note_hidden_cells: '此工作簿含有隐藏的行、列、工作表或数值。它们会显示在这里，并保留在导出文件中。',
    wipe_too_large: '文件过大，无法打开。', wipe_old_excel: '这是旧版 .xls 文件或受密码保护。请在 Excel 中另存为不带密码的 .xlsx 后重试。',
    wipe_not_excel: '无法读取此 Excel 文件。', wipe_empty_file: '此文件中没有可读取的文字。',
    wipe_workspace: 'PDF 工作区', wipe_add_files: '添加文件', wipe_drop_file: '关闭此文件', wipe_goto: '要显示的页面',
    wipe_tab: '标签页 {n}', wipe_page_short: '第 {page} 页', wipe_unsupported: '无法在此打开这种文件。',
    wipe_export_files: '导出 {n} 个干净的文件', wipe_done_files: '已将 {n} 个干净的文件导出到一个 .zip',
    wipe_note_tabs: '每个标签页在此显示为单独的页面。导出后，各标签页内容依次排列。',
    wipe_open_failed: '无法打开文件',
  },
};

export function createWipeTool({ t, showToast, isAndroid, openPdf, downloadFile, workspaceBytes, pdfBytes }) {
  const $ = (id) => document.getElementById(id);
  const dialog = $('wipeDialog'), stage = $('wipeStage'), canvas = $('wipeCanvas'), marks = $('wipeMarks');
  const term = $('wipeTerm'), replacement = $('wipeReplacement');
  const text = (key, values = {}) => t(key).replace(/\{(\w+)\}/g, (_, name) => values[name]);
  const sheet = $('wipeFile');
  // Every open file is a document. A screen is one thing to look at: a PDF page, a sheet, or a web page tab.
  let docs = [], screens = [], at = 0, rules = [], areas = [];
  // The document on screen. A PDF is held in `pdf` and `analyses`, a web page or spreadsheet in `file`.
  let shown = null, file = null, pdf = null, analyses = [], skipped = new Set(), plans = [], frame = null;
  // Words still in the box are highlighted, but nothing happens to them until they are added.
  let typed = [], base = '', lastPick = null, timer = 0;
  let current = 0, nextId = 1, mode = 'text', picked = [], view = 1, busy = false, dirty = false, session = 0, drawing = 0;

  const countFound = (rule) => docs.reduce((sum, doc) => sum + (doc.file ? doc.file.pages.reduce((n, page) => n + findText(page, rule).length, 0)
    : doc.analyses.reduce((n, analysis) => n + findMatches(analysis, rule).length, 0)), 0);
  let everything = [];
  const changeCount = () => everything.filter(({ match }) => match.active).length + areas.length;
  const onScreen = ({ doc, page, tab }, item) => item.doc === doc && item.page === page && (!doc.file?.tabs?.length || [tab, -1].includes(doc.file.tabOf(item.match)));

  function setBusy(value, message = '') {
    busy = value;
    dialog.querySelector('.wipe-main').inert = value;
    $('wipeClose').disabled = value;
    $('wipeStatus').textContent = message;
    $('wipeExport').disabled = value || !changeCount();
  }

  // `replacement` is what the export writes. `draft` is what was typed, kept when the action changes.
  function settle(rule) {
    rule.replacement = rule.action === 'replace' ? rule.draft.trim() : '';
    rule.find = rule.action === 'find' || (rule.action === 'replace' && !rule.replacement);
    return rule;
  }

  function makeRule(options) {
    return measure(settle({ id: nextId++, saved: false, draft: '', ...options }));
  }

  function measure(rule) {
    rule.found = countFound(rule);
    rule.loose = rule.wholeWords ? Math.max(0, countFound({ ...rule, wholeWords: false }) - rule.found) : 0;
    return rule;
  }

  function store(rule) {
    const list = readChecklist().filter(entry => !sameTerm(entry, rule));
    if (rule.saved) list.push({ term: rule.term, action: rule.action, draft: rule.draft.trim(), matchCase: rule.matchCase, wholeWords: rule.wholeWords });
    try { localStorage.setItem(STORE, JSON.stringify(list)); } catch (error) { showToast(t('wipe_save_failed'), error.message, 'danger'); }
  }

  function replan() {
    clearTimeout(timer);
    const all = [...rules, ...typed];
    for (const doc of docs) {
      doc.plans = doc.file ? doc.file.pages.map((page, index) => planText(page, all, doc.skipped, index))
        : doc.analyses.map((analysis, index) => planPage(analysis, all, doc.skipped, index));
    }
    plans = shown?.plans || [];
    everything = docs.flatMap(doc => doc.plans.flatMap((plan, page) => plan.matches.map(match => ({ doc, page, match }))));
  }

  function refresh() {
    replan();
    drawRules();
    redraw();
  }

  function redraw() {
    const count = changeCount();
    const stay = everything.filter(({ match }) => match.rule.find && !match.rule.typed).length;
    $('wipeStatus').textContent = [count && text('wipe_summary', { n: count }), stay && text('wipe_stay', { n: stay })].filter(Boolean).join(' · ');
    $('wipeExport').disabled = busy || !count;
    drawScreens();
    if (file) { drawFile(); return; }
    drawMarks();
    if ($('wipeAfter').checked) void drawPage();
  }

  function screenName({ doc, page, tab }) {
    if (!doc.file) return text('wipe_page_short', { page: page + 1 });
    if (doc.file.tabs) return doc.file.tabs.length ? doc.file.tabs[tab] || text('wipe_tab', { n: tab + 1 }) : doc.name;
    const { label } = doc.file.pages[page];
    const split = label.sheet ? doc.file.pages.filter(other => other.label.sheet === label.sheet).length > 1 : doc.file.pages.length > 1;
    const name = !split ? label.sheet || doc.name : text(label.sheet ? 'wipe_rows' : 'wipe_rows_plain', label);
    return name + (label.hidden ? ` (${t('wipe_hidden_sheet')})` : '');
  }

  function drawScreens() {
    const perPage = new Map(docs.map(doc => [doc, (doc.file?.pages || doc.analyses).map(() => [])]));
    for (const item of everything) perPage.get(item.doc)[item.page].push(item);
    $('wipeGoto').replaceChildren(...docs.map((doc, index) => {
      const group = document.createElement('optgroup');
      group.label = docs.length > 1 ? `${index + 1}. ${doc.name}` : doc.name;
      screens.forEach((screen, position) => {
        if (screen.doc !== doc) return;
        const count = perPage.get(doc)[screen.page].filter(item => onScreen(screen, item)).length;
        group.append(new Option(screenName(screen) + (count ? ` · ${text('wipe_found', { n: count })}` : ''), position, false, position === at));
      });
      return group;
    }));
    $('wipeGoto').hidden = $('wipePages').hidden = screens.length < 2;
    $('wipeRemoveFile').hidden = docs.length < 2;
    $('wipePage').textContent = `${at + 1} / ${screens.length}`;
    $('wipePrev').disabled = at === 0;
    $('wipeNext').disabled = at === screens.length - 1;
    $('wipeExport').textContent = docs.length > 1 ? text('wipe_export_files', { n: docs.length }) : t(docs[0]?.file ? 'wipe_export_file' : 'wipe_export');
  }

  function drawRules() {
    const byRule = new Map(rules.map(rule => [rule, []]));
    for (const item of everything) byRule.get(item.match.rule)?.push(item);
    const row = (rule) => ruleRow(rule, byRule.get(rule));
    // Saved words that are not in this file stay out of the way, but can still be changed.
    const idle = rules.filter(rule => rule.saved && !rule.found && !rule.loose);
    const saved = rules.filter(rule => rule.saved).length;
    $('wipeEmpty').hidden = rules.length > idle.length;
    $('wipeRules').replaceChildren(...rules.filter(rule => !idle.includes(rule)).map(row));
    $('wipeIdle').replaceChildren(...idle.map(row));
    $('wipeIdleBox').hidden = !idle.length;
    $('wipeIdleCount').textContent = text('wipe_checklist_missing', { n: idle.length });
    $('wipeChecklistCount').textContent = saved ? `(${saved})` : '';
    $('wipeChecklistNote').textContent = t(saved ? 'wipe_checklist_note' : 'wipe_checklist_empty');
  }

  function ruleRow(rule, found) {
    const make = (tag, props = {}, label) => {
      const element = Object.assign(document.createElement(tag), props);
      if (label) { element.setAttribute('aria-label', label); element.title = label; }
      return element;
    };
    const named = (key) => text(key, { term: rule.term });
    const matches = found.map(({ match }) => match);
    const kept = rule.find ? 0 : matches.filter(match => !match.active).length;
    const unseen = found.filter(({ doc, match }) => doc.file?.kind === 'html' && !doc.file.canShow(match)).length;
    const item = make('li');
    item.dataset.rule = rule.id;
    item.classList.toggle('missing', !rule.found || rule.loose > 0);

    const name = make('button', { type: 'button', className: 'wipe-word', textContent: rule.term, disabled: !matches.length }, named('wipe_show'));
    name.addEventListener('click', () => void reveal(rule));
    const star = make('button', { type: 'button', className: 'btn wipe-star', textContent: rule.saved ? '★' : '☆' }, named('wipe_star'));
    star.setAttribute('aria-pressed', String(rule.saved));
    star.addEventListener('click', () => {
      rule.saved = !rule.saved;
      store(rule);
      drawRules();
      rowOf(rule)?.querySelector('.wipe-star').focus();
    });
    const remove = make('button', { type: 'button', className: 'btn', textContent: '✕' }, `${t('wipe_remove')}: ${rule.term}`);
    remove.addEventListener('click', () => {
      rules = rules.filter(other => other !== rule);
      if (rule.saved) { rule.saved = false; store(rule); showToast(t('wipe_unsaved'), rule.term); }
      dirty = true;
      refresh();
      term.focus();
    });

    const action = make('select', { className: 'btn' }, named('wipe_do'));
    for (const value of ['wipe', 'replace', 'find']) action.add(new Option(t('wipe_do_' + value), value, false, rule.action === value));
    const substitute = make('input', { type: 'text', value: rule.draft, hidden: rule.action !== 'replace', spellcheck: false, autocomplete: 'off' }, named('wipe_with'));
    const paintRow = () => { item.dataset.look = rule.find ? 'find' : rule.replacement ? 'replace' : 'wipe'; };
    paintRow();
    action.addEventListener('change', () => {
      rule.action = action.value;
      settle(rule);
      if (rule.saved) store(rule);
      dirty = true;
      refresh();
      rowOf(rule)?.querySelector(rule.action === 'replace' ? 'input' : 'select').focus();
    });
    substitute.addEventListener('input', () => {
      rule.draft = substitute.value;
      settle(rule);
      paintRow();
      dirty = true;
      clearTimeout(timer);
      timer = setTimeout(() => { replan(); redraw(); }, 200);
    });
    substitute.addEventListener('change', () => { if (rule.saved) store(rule); });

    const detail = make('small');
    detail.textContent = [rule.found ? text('wipe_found', { n: rule.found }) : t('wipe_missing'), kept && text('wipe_kept', { n: kept }),
      rule.loose > 0 && text('wipe_inside', { n: rule.loose }), unseen && text('wipe_unseen', { n: unseen })].filter(Boolean).join(' · ');
    const head = make('div', { className: 'wipe-row' }), choice = make('div', { className: 'wipe-row' });
    head.append(name, star, remove);
    choice.append(action, substitute);
    item.append(head, detail, choice);
    return item;
  }

  const rowOf = (rule) => dialog.querySelector(`li[data-rule="${rule.id}"]`);
  const marksIn = () => (file?.kind === 'html' ? [...(frame?.contentDocument || sheet).querySelectorAll('[data-wipe]')] : [...(file ? sheet : marks).querySelectorAll('[data-wipe]')]);

  // Step through the places a word was found.
  async function reveal(rule) {
    if ($('wipeAfter').checked) { $('wipeAfter').checked = false; await drawPage(); }
    const places = everything.filter(({ doc, match }) => match.rule === rule && (doc.file?.kind !== 'html' || doc.file.canShow(match)));
    if (!places.length) return;
    rule.at = ((rule.at ?? -1) + 1) % places.length;
    const place = places[rule.at], { id } = place.match;
    if (!onScreen(screens[at], place)) await goTo(screens.findIndex(screen => onScreen(screen, place)));
    const all = marksIn();
    all.forEach(mark => mark.classList.remove('here'));
    const target = all.filter(mark => mark.dataset.wipe === id);
    target.forEach(mark => mark.classList.add('here'));
    if (file?.kind === 'html') {
      all.forEach(mark => { mark.style.boxShadow = target.includes(mark) ? '0 0 0 5px #17211d' : ''; });
    }
    target[0]?.scrollIntoView({ block: 'center', inline: 'nearest' });
  }

  // Highlight the words in the box straight away.
  const lines = () => [...new Set(term.value.split('\n').map(line => line.trim().replace(/\s+/g, ' ')).filter(Boolean))];
  function preview() {
    clearTimeout(timer);
    if (!docs.length) return;
    const options = { matchCase: $('wipeCase').checked, wholeWords: $('wipeWhole').checked };
    const words = lines().filter(word => word.length > 1 || !/^[\x00-\x7f]$/.test(word));
    typed = words.map((word, index) => ({ id: `typed${index}`, term: word, replacement: '', find: true, typed: true, ...options }))
      .filter(rule => !rules.some(other => sameTerm(other, rule)));
    replan();
    redraw();
    const shown = words.slice(0, 8).map(word => {
      const n = countFound({ term: word, ...options });
      return `${words.length > 1 ? word + ': ' : ''}${n ? text('wipe_found', { n }) : t('wipe_missing')}`;
    });
    $('wipeTyped').textContent = words.length ? shown.join(' · ') + (words.length > shown.length ? ' …' : '') : t('wipe_term_hint');
  }

  function clearBox() {
    term.value = replacement.value = '';
    base = ''; lastPick = null; typed = [];
    $('wipeTyped').textContent = t('wipe_term_hint');
  }

  // A selected word joins the words already typed. Selecting again replaces only the last selection.
  function putWord(value) {
    if (lastPick === null || term.value !== base + lastPick) base = term.value.trim() ? term.value.trimEnd() + '\n' : '';
    lastPick = value;
    term.value = base + value;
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

  function markFor(match) {
    const { find, typed: waiting } = match.rule;
    // Words still in the box must not get in the way of selecting text under them.
    const mark = document.createElement(waiting ? 'span' : 'button');
    if (!waiting) mark.type = 'button';
    mark.className = 'wipe-mark' + (find ? ' find' : match.replacement ? ' replace' : '') + (waiting ? ' waiting' : '');
    mark.dataset.wipe = match.id;
    if (!find) mark.setAttribute('aria-pressed', String(match.active));
    return mark;
  }

  function drawMarks() {
    marks.replaceChildren();
    if ($('wipeAfter').checked || !analyses[current]) return;
    for (const match of plans[current].matches) {
      segments(match).forEach((segment, index) => {
        const mark = markFor(match);
        if (!match.rule.typed) {
          mark.setAttribute('aria-label', match.rule.find ? match.rule.term : `${match.rule.term} → ${match.rule.replacement || t('wipe_wiped')}`);
          if (index) mark.tabIndex = -1;
          mark.addEventListener('click', () => press(match.id));
        }
        marks.append(place(mark, boxOf(polygon(segment))));
      });
    }
    for (const area of areas.filter(item => item.doc === shown && item.page === current)) {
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

  // A marked word is kept or changed again. A word that is only highlighted leads to its choices.
  function press(id) {
    const match = !busy && plans[current]?.matches.find(other => other.id === id);
    if (!match || match.rule.typed) return;
    if (match.rule.find) { rowOf(match.rule)?.querySelector('select').focus(); return; }
    if (skipped.has(id)) skipped.delete(id); else skipped.add(id);
    dirty = true;
    refresh();
    if (file?.kind !== 'html') marksIn().find(mark => mark.dataset.wipe === id)?.focus({ preventScroll: true });
  }

  function drawFile() {
    const page = file.pages[current], plan = plans[current], after = $('wipeAfter').checked, style = $('wipeStyle').value;
    if (file.kind === 'html') {
      if (!frame) return;
      const target = frame.contentDocument, top = $('wipeScroll').scrollTop;
      target.documentElement.replaceWith(file.preview(plan, style, after, target, screens[at].tab));
      fitFrame();
      $('wipeScroll').scrollTop = top;
      return;
    }
    const edits = after ? editsOf(plan, style) : null;
    const fill = (parent, segment) => {
      for (const { text: words, match } of piecesOf(segment, plan, edits)) {
        if (!match) { parent.append(words); continue; }
        const mark = markFor(match);
        mark.textContent = words;
        parent.append(mark);
      }
    };
    const table = document.createElement('table');
    if (page.name) fill(table.createCaption(), page.name);
    const total = file.letters ? page.sheet.columns : file.columns, wide = Math.min(total, MAX_COLUMNS);
    const head = table.createTHead().insertRow();
    for (let column = 0; column <= wide; column++) {
      const cell = document.createElement('th');
      if (column) cell.textContent = file.letters ? columnName(column) : column;
      head.append(cell);
    }
    const body = table.createTBody();
    for (const row of page.rows) {
      const line = body.insertRow();
      const number = document.createElement('th');
      number.textContent = row.number;
      line.append(number);
      const cells = Array.from({ length: wide }, () => line.insertCell());
      row.cells.forEach((cell, index) => {
        const box = cells[file.letters ? cell.column - 1 : index];
        if (!box) return;
        fill(box, cell.segment);
        box.classList.toggle('hidden-cell', !!cell.hidden);
      });
    }
    sheet.replaceChildren(table);
    if (total > wide) {
      const more = document.createElement('p');
      more.className = 'wipe-note';
      more.textContent = text('wipe_more_columns', { n: wide });
      sheet.prepend(more);
    }
  }

  function fitFrame() {
    const page = frame?.contentDocument?.documentElement;
    if (!page) return;
    frame.style.height = '300px';
    frame.style.height = Math.min(30000, Math.max(300, page.scrollHeight + 20)) + 'px';
  }

  // The frame cannot run scripts, and the page's own scripts were already removed.
  async function openFrame(page) {
    const element = document.createElement('iframe');
    element.setAttribute('sandbox', 'allow-same-origin');
    element.title = t('wipe_title');
    element.srcdoc = '<!DOCTYPE html><title></title>';
    const loaded = new Promise(done => element.addEventListener('load', done, { once: true }));
    sheet.replaceChildren(element);
    await loaded;
    const target = element.contentDocument;
    if (!target) return null;
    target.documentElement.replaceWith(target.importNode(page.root, true));
    return element;
  }

  // Selecting text puts it in the word box, by mouse or by touch.
  function watch(target) {
    target.addEventListener('selectionchange', () => {
      const selection = target.getSelection();
      if (!file || busy || $('wipeAfter').checked || !selection.rangeCount || selection.isCollapsed) return;
      if (target === document && !sheet.contains(selection.anchorNode)) return;
      const value = selection.toString().replace(/\s+/g, ' ').trim();
      if (value && value.length <= 200) putWord(value);
    });
    target.addEventListener('click', (event) => {
      if (target === document && !sheet.contains(event.target)) return;
      event.preventDefault();
      const selection = target.getSelection();
      const mark = event.target.closest?.('[data-wipe]');
      if (mark) {
        if (!selection.isCollapsed) return;
        const match = plans[current]?.matches.find(other => other.id === mark.dataset.wipe);
        if (!match?.rule.typed) { press(mark.dataset.wipe); return; }
      }
      if (!file || $('wipeAfter').checked || !selection.isCollapsed || !selection.anchorNode?.data?.trim()) return;
      selection.modify('move', 'backward', 'word');
      selection.modify('extend', 'forward', 'word');
    });
  }

  async function drawPage() {
    if (file) { drawFile(); return; }
    const token = ++drawing;
    const analysis = analyses[current], owner = shown;
    const space = stage.parentElement.clientWidth - 24;
    view = Math.min(1.6, Math.max(0.3, space / analysis.width));
    const drawn = await renderPage(await pdf.getPage(current + 1), view * Math.max(1.5, window.devicePixelRatio || 1));
    if (token !== drawing || owner !== shown) return;
    if ($('wipeAfter').checked) {
      paint(drawn.context, drawn.scale, plans[current], areas.filter(area => area.doc === shown && area.page === current), $('wipeStyle').value, analysis.width);
    }
    canvas.width = drawn.canvas.width;
    canvas.height = drawn.canvas.height;
    canvas.style.width = analysis.width * view + 'px';
    canvas.style.height = analysis.height * view + 'px';
    canvas.getContext('2d').drawImage(drawn.canvas, 0, 0);
    drawMarks();
  }

  async function goTo(index) {
    const token = ++drawing;
    const previous = shown;
    at = Math.max(0, Math.min(screens.length - 1, index));
    ({ doc: shown, page: current } = screens[at]);
    ({ file, pdf, analyses, skipped, plans } = shown);
    picked = [];
    stage.hidden = $('wipeModes').hidden = !!file;
    sheet.hidden = !file;
    $('wipeHint').textContent = t(file || mode === 'text' ? 'wipe_hint_text' : 'wipe_hint_area');
    $('wipeNote').textContent = t(shown.note);
    $('wipeWarning').textContent = shown.warning();
    $('wipeWarning').hidden = !$('wipeWarning').textContent;
    $('wipeScroll').scrollTop = 0;
    drawScreens();
    if (previous !== shown || file?.kind !== 'html') frame = null;
    if (!file) {
      sheet.replaceChildren();
      marks.replaceChildren();
      if (previous !== shown) canvas.width = canvas.height = 0;
    } else if (file.kind === 'html' && !frame) {
      const opened = await openFrame(file);
      if (token !== drawing || !opened) return;
      frame = opened;
      watch(frame.contentDocument);
    }
    await drawPage();
  }

  function addRules(action) {
    const words = lines();
    if (!words.length) { term.focus(); return; }
    const draft = replacement.value.trim();
    if (action === 'replace' && !draft && words.length === 1) { replacement.focus(); return; }
    const options = { matchCase: $('wipeCase').checked, wholeWords: $('wipeWhole').checked };
    const added = words.map(word => {
      const previous = rules.find(rule => sameTerm(rule, { term: word, ...options }));
      const rule = makeRule({ term: word, action, draft, saved: $('wipeSave').checked || !!previous?.saved, ...options });
      rules = rules.filter(other => !sameTerm(other, rule));
      rules.push(rule);
      if (rule.saved) store(rule);
      return rule;
    });
    dirty = true;
    picked = [];
    clearBox();
    refresh();
    const first = added.find(rule => rule.found);
    if (first) void reveal(first);
    // Several words can each have their own replacement, typed beside the word.
    const waiting = added.find(rule => rule.action === 'replace' && !rule.replacement);
    if (waiting) rowOf(waiting).querySelector('input').focus();
    else if (!isAndroid) term.focus();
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
    putWord(characters.slice(first, last + 1).join('').replace(/\s+/g, ' ').trim());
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
      if (finished.area && finished.area.w > 3 && finished.area.h > 3) { areas.push({ doc: shown, page: current, ...finished.area }); dirty = true; }
      refresh();
    } else if (!finished.glyph) showToast(t('wipe_no_text'));
    else {
      if (!picked.length) pick(finished.glyph, finished.glyph);
      preview();
      if (event.pointerType === 'mouse') replacement.focus({ preventScroll: true });
      finished.glyph = null;
    }
  });
  stage.addEventListener('pointercancel', () => { drag = null; drawMarks(); });
  stage.addEventListener('pointerdown', () => { if (mode === 'text') picked = []; }, true);

  function reset() {
    session++;
    drawing++;
    clearTimeout(timer);
    // Do not leave private words behind in the page.
    for (const doc of docs) void doc.pdf?.loadingTask?.destroy();
    docs = []; screens = []; everything = []; rules = []; areas = []; analyses = []; plans = []; picked = []; skipped = new Set();
    shown = file = frame = pdf = null;
    current = at = 0; dirty = false;
    clearBox();
    $('wipeAfter').checked = $('wipeSave').checked = false;
    drawRules();
    $('wipeWarning').hidden = true;
    $('wipeNote').textContent = '';
    $('wipePrev').setAttribute('aria-label', t('wipe_previous'));
    $('wipeNext').setAttribute('aria-label', t('wipe_next'));
    $('wipeGoto').setAttribute('aria-label', t('wipe_goto'));
    sheet.replaceChildren();
    marks.replaceChildren();
    canvas.width = canvas.height = 0;
    stage.hidden = sheet.hidden = $('wipeModes').hidden = $('wipePages').hidden = $('wipeGoto').hidden = $('wipeRemoveFile').hidden = true;
    setMode('text');
  }

  async function readFile(source) {
    const opened = await openTextFile(source);
    if (opened.kind === 'html') {
      // Styles are only worked out for a page that is on show, and they tell which text is hidden.
      sheet.hidden = false;
      const live = await openFrame(opened);
      if (!live) throw new Error(t('wipe_open_failed'));
      opened.prune(live.contentDocument);
      frame = null;
    }
    if (!opened.pages.some(page => page.text.trim())) throw new UnsupportedFile('wipe_empty_file');
    return {
      file: opened, note: { html: 'wipe_note_html', xlsx: 'wipe_note_xlsx' }[opened.extension] || 'wipe_note_csv',
      warning: () => [...opened.notes, ...(opened.root?.querySelector('img,svg') ? ['wipe_pictures'] : [])].map(note => t(note)).join(' '),
    };
  }

  async function readPdf(bytes, name) {
    const opened = await openPdf(bytes), pages = [];
    try {
      for (let index = 0; index < opened.numPages; index++) {
        $('wipeStatus').textContent = `${name}: ${text('wipe_reading', { page: index + 1, pages: opened.numPages })}`;
        const page = await opened.getPage(index + 1);
        const analysis = await analyzePage(page);
        analysis.canvas.width = analysis.canvas.height = 0;
        analysis.canvas = null;
        pages.push(analysis);
        page.cleanup();
      }
    } catch (error) { void opened.loadingTask?.destroy(); throw error; }
    const scanned = pages.flatMap((analysis, index) => (analysis.glyphs.some(glyph => !glyph.blank) ? [] : [index + 1]));
    return {
      pdf: opened, analyses: pages, note: 'wipe_result_note',
      warning: () => (scanned.length ? text('wipe_scanned', { pages: scanned.join(', ') }) + ' ' : '') + t('wipe_pictures'),
    };
  }

  function listScreens() {
    screens = docs.flatMap(doc => (doc.file?.tabs?.length ? doc.file.tabs.map((_, tab) => ({ doc, page: 0, tab }))
      : (doc.file?.pages || doc.analyses).map((_, page) => ({ doc, page, tab: 0 }))));
  }

  // Open files together with whatever is in the PDF workspace, or add them to the files already here.
  async function open(files = []) {
    if (busy) return;
    const fresh = !dialog.open;
    if (fresh) { reset(); dialog.showModal(); }
    setBusy(true);
    const token = session, failed = [], added = [];
    // Show the window before reading, since a large file takes a moment.
    await new Promise(done => setTimeout(done, 30));
    const queue = [...files].map(source => ({ name: source.name || t('wipe_page_short'), source }));
    if (fresh) queue.unshift({ name: t('wipe_workspace') });
    for (const { name, source } of queue) {
      $('wipeStatus').textContent = name;
      try {
        let doc;
        if (source && isTextFile(source) && !/\.pdf$/i.test(name)) doc = await readFile(source);
        else {
          const bytes = await (source ? pdfBytes(source) : workspaceBytes());
          if (!bytes && !source) continue;
          if (!bytes) throw new UnsupportedFile('wipe_unsupported');
          doc = await readPdf(bytes, name);
        }
        doc = { file: null, pdf: null, analyses: [], plans: [], skipped: new Set(), name, ...doc };
        if (token !== session) return;
        docs.push(doc);
        if (source) added.push(doc);
      } catch (error) {
        console.error(error);
        failed.push(`${name}: ${error instanceof UnsupportedFile ? t(error.message) : error.message}`);
      }
    }
    if (failed.length) showToast(t('wipe_open_failed'), failed.join(' '), 'danger');
    if (!docs.length) { setBusy(false); close(); return; }
    listScreens();
    if (fresh) rules = readChecklist().map(entry => makeRule({ ...entry, saved: true }));
    else rules.forEach(measure);
    shown = null;
    const first = added[0] || docs[0];
    replan();
    await goTo(fresh || added.length ? screens.findIndex(({ doc }) => doc === first) : at);
    setBusy(false);
    refresh();
    if (!isAndroid) term.focus();
  }

  async function removeFile() {
    if (busy || docs.length < 2) return;
    const gone = shown;
    setBusy(true);
    docs = docs.filter(doc => doc !== gone);
    areas = areas.filter(area => area.doc !== gone);
    void gone.pdf?.loadingTask?.destroy();
    listScreens();
    rules.forEach(measure);
    replan();
    await goTo(Math.min(at, screens.length - 1));
    setBusy(false);
    refresh();
  }

  function close() {
    if (busy || (dirty && changeCount() && !window.confirm(t('wipe_discard')))) return;
    dialog.close();
    reset();
    $('wipeRules').replaceChildren();
    $('wipeIdle').replaceChildren();
  }

  async function exportClean() {
    if (busy) return;
    replan();
    if (!changeCount()) return;
    // Never let a highlighted word slip through because its choice was not finished.
    const unfinished = rules.find(rule => rule.found && rule.action === 'replace' && !rule.replacement);
    if (unfinished) {
      $('wipeStatus').textContent = text('wipe_need_replacement', unfinished);
      rowOf(unfinished).querySelector('input').focus();
      return;
    }
    preview();
    if (typed.some(rule => countFound(rule))) { $('wipeStatus').textContent = t('wipe_undecided'); term.focus(); return; }
    const chosen = rules.filter(rule => !rule.find);
    setBusy(true);
    const stamp = new Date().toISOString().slice(0, 10), style = $('wipeStyle').value, outputs = [];
    try {
      for (const doc of docs) {
        const prefix = docs.length > 1 ? `${doc.name}: ` : '';
        $('wipeStatus').textContent = prefix;
        await new Promise(done => setTimeout(done, 30));
        if (doc.file) {
          const { bytes, leftover } = buildCleanFile(doc.file, doc.plans, chosen, style);
          if (leftover) throw new LeftoverError(prefix + leftover);
          outputs.push({ bytes, extension: doc.file.extension, type: doc.file.type });
          continue;
        }
        const bytes = await buildCleanPdf(doc.pdf, {
          rules: chosen, areas: areas.filter(area => area.doc === doc), skipped: doc.skipped, style, open: openPdf,
          progress: (page, pages) => { $('wipeStatus').textContent = prefix + text('wipe_writing', { page, pages }); },
        }).catch(error => { throw error instanceof LeftoverError ? new LeftoverError(prefix + error.message) : error; });
        outputs.push({ bytes, extension: 'pdf', type: 'application/pdf' });
      }
      // The original names could contain the private words, so the files are numbered in the order shown.
      if (outputs.length > 1) await downloadFile(zipFiles(outputs.map(({ bytes, extension }, index) => [`clean_${index + 1}.${extension}`, bytes])), `clean_${stamp}.zip`, 'application/zip');
      else await downloadFile(outputs[0].bytes, `clean_${stamp}.${outputs[0].extension}`, outputs[0].type);
      dirty = false;
      const done = outputs.length > 1 ? text('wipe_done_files', { n: outputs.length }) : t(docs[0].file ? 'wipe_done_file' : 'wipe_done');
      setBusy(false, `${done}. ${t('wipe_checked')}`);
    } catch (error) {
      console.error(error);
      setBusy(false, error instanceof LeftoverError ? `${t('wipe_leftover')} ${error.message}` : `${t('toast_export_failed')}: ${error.message}`);
    }
  }

  $('wipeAdd').addEventListener('click', () => addRules('wipe'));
  $('wipeReplace').addEventListener('click', () => addRules('replace'));
  $('wipeForm').addEventListener('submit', (event) => event.preventDefault());
  $('wipeForm').addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing) return;
    // In the word box, Enter starts the next word.
    if (event.target !== replacement && !(event.target === term && (event.ctrlKey || event.metaKey))) return;
    event.preventDefault();
    addRules(replacement.value.trim() ? 'replace' : 'wipe');
  });
  term.addEventListener('input', () => { lastPick = null; clearTimeout(timer); timer = setTimeout(preview, 250); });
  $('wipeCase').addEventListener('change', preview);
  $('wipeWhole').addEventListener('change', preview);
  $('wipeModeText').addEventListener('click', () => setMode('text'));
  $('wipeModeArea').addEventListener('click', () => setMode('area'));
  $('wipeAfter').addEventListener('change', () => void drawPage());
  watch(document);
  $('wipeStyle').addEventListener('change', () => { if ($('wipeAfter').checked) void drawPage(); });
  $('wipePrev').addEventListener('click', () => void goTo(at - 1));
  $('wipeNext').addEventListener('click', () => void goTo(at + 1));
  $('wipeGoto').addEventListener('change', () => void goTo(Number($('wipeGoto').value)));
  $('wipeRemoveFile').addEventListener('click', () => void removeFile());
  $('wipeAddFiles').addEventListener('click', () => $('wipeInput').click());
  $('wipeInput').addEventListener('change', async () => {
    const files = [...$('wipeInput').files];
    $('wipeInput').value = '';
    if (files.length) await open(files);
  });
  dialog.addEventListener('dragover', (event) => { event.preventDefault(); event.stopPropagation(); });
  dialog.addEventListener('drop', (event) => {
    event.preventDefault();
    event.stopPropagation();
    const files = [...event.dataTransfer?.files || []];
    if (files.length) void open(files);
  });
  $('wipeExport').addEventListener('click', exportClean);
  $('wipeClose').addEventListener('click', close);
  dialog.addEventListener('cancel', (event) => { event.preventDefault(); close(); });
  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { if (!dialog.open || busy) return;
      if (file) fitFrame(); else if (analyses.length) void drawPage();
    }, 150);
  });

  return { open, isOpen: () => dialog.open };
}
