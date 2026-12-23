import { grayscalePdf } from './grayscale.js';
import { createWipeTool, wipeStrings } from './wipe.js';
import { isTextFile } from './textfiles.js';
import { downloadFile, downloadPdf, grayscaleRequested, initialLocale, initialPdf, isAndroid, openPdf } from './platform.js';
  (() => {
    "use strict";

    // -------------------------------------------------------------------------
    // Utilities
    // -------------------------------------------------------------------------
    const $ = (sel, el=document) => el.querySelector(sel);
    const $$ = (sel, el=document) => Array.from(el.querySelectorAll(sel));
    const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
    const isMac = () => /Mac|iPhone|iPad|iPod/i.test(navigator.platform);
    const modKeyName = () => (isMac() ? "⌘" : "Ctrl");

    function escapeHtml(str){
      return String(str).replace(/[&<>"']/g, s => ({
        "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
      })[s]);
    }

    function humanBytes(bytes){
      const units = ["B","KB","MB","GB"];
      let n = bytes, u = 0;
      while(n >= 1024 && u < units.length-1){ n/=1024; u++; }
      return (u===0? n : n.toFixed(1)) + " " + units[u];
    }

    function debounce(fn, ms){
      let t = null;
      return (...args) => {
        clearTimeout(t);
        t = setTimeout(()=> fn(...args), ms);
      };
    }

    function uuid(){
      return (crypto?.randomUUID?.() || ("id_" + Math.random().toString(16).slice(2) + "_" + Date.now()));
    }

    function deepClone(obj){
      return obj ? JSON.parse(JSON.stringify(obj)) : obj;
    }

    function cloneEdits(edits, regenIds=false){
      const out = (edits || []).map(e => deepClone(e));
      if(regenIds){
        for(const it of out){
          it.id = uuid();
        }
      }
      return out;
    }

    function clonePageRef(p, regenIds=false){
      const out = {...p};
      out.edits = cloneEdits(p.edits || [], regenIds);
      if(regenIds) out.id = uuid();
      return out;
    }


    // -------------------------------------------------------------------------
    // i18n
    // -------------------------------------------------------------------------
    const I18N = {
      en: {
        // Top / buttons
        brand_sub: "Reorder • Delete • Combine PDFs and images • Export (original quality)",
        import: "Import",
        undo: "Undo",
        redo: "Redo",
        delete: "Delete",
        edit: "Edit",
        export: "Export PDF",
        exporting: "Exporting…",
        select_all: "Select all",
        invert: "Invert",
        clear: "Clear",
        browse: "Browse…",
        preview: "Preview",
        guide: "Guide",
        // Page editor / annotations
        editor_title: "Page editor",
        editor_sub: "Annotate, highlight, sign, and overlay text/images",
        back: "Back",
        zoom: "Zoom",
        fit: "Fit",
        fit_title: "Fit page",
        tool_select: "Select",
        tool_text: "Text",
        tool_native_text: "PDF Text",
        tool_highlight: "Highlight",
        tool_pen: "Pen",
        tool_whiteout: "Whiteout",
        tool_box: "Box",
        tool_image: "Image",
        tool_sign: "Sign",
        prop_color: "Color",
        prop_opacity: "Opacity",
        prop_width: "Width",
        prop_font: "Font",
        prop_size: "Text size",
        delete_item: "Delete item",
        clear_page_edits: "Clear page edits",
        text_placeholder: "Type… (Enter to place • Shift+Enter new line)",
        editor_mini_help_html: ({mod}) => `Tip: Rectangle tools (Highlight/Whiteout/Box/Image/Sign) are <b>click‑drag</b>. Text: <b>click</b>, type, then <b>Enter</b> to place (<b>Shift+Enter</b> new line) or <b>click outside</b>. PDF Text: <b>click</b> existing text to replace <span class="badge">experimental</span>. Select: drag to move, corner handles to resize.<br/><span class="kbd">Esc</span> close • <span class="kbd">Del</span> delete item • <span class="kbd">${mod}</span>+<span class="kbd">Z</span>/<span class="kbd">Y</span> undo/redo`,
        sig_title: "Create signature",
        sig_sub: "Draw with mouse / trackpad / finger",
        sig_hint: "Tip: keep it large and clear. You’ll place it on a page after saving.",
        sig_clear: "Clear",
        sig_use: "Use signature",
        done: "Done",
        cancel: "Cancel",
        edited_badge: "edited",

        auto: "Auto",
        zoom: "Zoom",
        refresh: "Refresh",
        pages_title: "Pages",
        preview_title: "Preview",

        // Insert UI
        insert_label: "Insert after page",
        insert_placeholder: "End",
        insert_of: ({n}) => `of ${n}`,
        insert_hint: "Example: type 5 to insert between pages 5 & 6. Blank = end. 0 = start.",

        // Dropzone
        dz_title: "Drag & drop PDFs or images",
        dz_desc_html: `Set an insertion point → then drop/import PDFs or images. Imported images become PDF pages at the selected image DPI. Drag pages to reorder. Double‑click a page (or press <span class="kbd">E</span>) to edit/annotate/sign/highlight. <span class="kbd">Del</span> deletes pages. <span class="kbd">Ctrl</span>+<span class="kbd">Z</span>/<span class="kbd">Y</span> undo/redo. <span class="kbd">Ctrl</span>+<span class="kbd">C</span>/<span class="kbd">X</span>/<span class="kbd">V</span> copy/cut/paste.`,
        empty_pages_title: "No pages yet.",
        empty_pages_desc: "Drop one or more PDFs or images to combine them, then reorder, delete, copy/paste pages, and export.",

        empty_preview_title: "Nothing to preview.",
        empty_preview_desc: "Import PDFs or images on the left to start editing.",

        // Status bar
        stat_pages: "Pages:",
        stat_selected: "Selected:",
        stat_clipboard: "Clipboard:",
        hint_default: "Drag PDFs and images in • Drag pages to reorder • Export when ready",
        hint_shortcuts: ({mod}) => `Shortcuts: E edit • ${mod}+C/X/V • ${mod}+Z/Y • Del/Backspace`,

        // Meta
        pages_meta_empty: "Drop PDFs and images to start",
        pages_meta: ({pages, selected}) => `${pages} page${pages===1?"":"s"} • ${selected} selected`,
        preview_meta_empty: "Live preview of the edited PDF",
        preview_meta: ({pages}) => `Edited document • ${pages} page${pages===1?"":"s"}`,

        // Thumbs / drag
        rendering: "Rendering…",
        preview_unavailable: "Preview unavailable",
        drag_moving: ({n}) => `Moving ${n} page${n===1?"":"s"}`,

        // Ghost drop text (CSS var)
        drop_here: "Drop here",

        // Preview statuses
        status_ready: "Ready",
        status_building: "Building…",
        status_rendering: "Rendering…",
        status_up_to_date: "Up to date",
        status_failed: "Preview failed",

        // Toasts
        toast_ready_title: "Ready",
        toast_ready_detail: "Drop PDFs or images to begin.",
        toast_lib_missing_title: "Libraries didn't load",
        toast_lib_missing_detail: "Open this file once while online to cache PDF libraries, then it works offline.",
        toast_no_pdfs_title: "No supported files found",
        toast_no_pdfs_detail: "Please drop PDF, image, HTML, CSV or Excel files.",
        toast_import_failed_title: "Couldn't import a file",
        toast_imported_title: ({n}) => `Imported ${n} file${n===1?"":"s"}`,
        toast_imported_detail: ({pages, bytes}) => `${pages} page${pages===1?"":"s"} • ${humanBytes(bytes)}`,
        toast_deleted: ({n}) => `Deleted ${n} page${n===1?"":"s"}`,
        toast_copied: ({n}) => `Copied ${n} page${n===1?"":"s"}`,
        toast_cut: ({n}) => `Cut ${n} page${n===1?"":"s"}`,
        toast_pasted: ({n}) => `Pasted ${n} page${n===1?"":"s"}`,
        toast_reordered: "Reordered pages",
        toast_cleared: "Cleared workspace",
        toast_exported: "Exported PDF",
        toast_export_failed: "Export failed",
        toast_preview_failed: "Preview failed",
        toast_undo: "Undo",
        toast_redo: "Redo",
        toast_inverted: ({n}) => `Inverted selection (${n} selected)`,

        // Help / guide (HTML)
        help_html: ({mod}) => `
          <div class="box">
            <h3>How to use</h3>
            <p style="margin:6px 0 0; color:var(--muted); font-size:13px; line-height:1.45;">
              Everything happens locally in your browser. Tip: on macOS, use <span class="kbd">⌘</span> instead of <span class="kbd">Ctrl</span>.
            </p>
            <div class="grid" style="margin-top:10px;">
              <div class="box" style="background:rgba(255,255,255,.015); border-color:rgba(154,167,184,.16)">
                <h3>Import & insert</h3>
                <ul>
                  <li>Drop PDFs or images (or click <span class="kbd">Browse</span> / <span class="kbd">Import</span>).</li>
                  <li><b>Insert after page</b>: type a page number (e.g. <span class="kbd">5</span> inserts between pages 5 & 6). Blank = end. <span class="kbd">0</span> = start.</li>
                  <li>Imported pages are selected automatically (so you can move/delete right away).</li>
                </ul>
              </div>
              <div class="box" style="background:rgba(255,255,255,.015); border-color:rgba(154,167,184,.16)">
                <h3>Selection</h3>
                <ul>
                  <li>Click: select • <span class="kbd">Shift</span>+Click: range • <span class="kbd">${mod}</span>+Click: toggle</li>
                  <li><span class="kbd">${mod}</span>+<span class="kbd">A</span>: select all • <span class="kbd">Esc</span>: clear selection</li>
                  <li><b>Invert</b> button: swap selected ↔ unselected (great for keeping 1 page out of 1000).</li>
                </ul>
              </div>
              <div class="box" style="background:rgba(255,255,255,.015); border-color:rgba(154,167,184,.16)">
                <h3>Edit</h3>
                <ul>
                  <li>Drag pages to reorder (dragging works with multi‑selection).</li>
                  <li><span class="kbd">Del</span>/<span class="kbd">Backspace</span>: delete selected pages.</li>
                  <li><span class="kbd">${mod}</span>+<span class="kbd">C</span>/<span class="kbd">X</span>/<span class="kbd">V</span>: copy/cut/paste pages (paste inserts after the last selected page).</li>
                  <li><span class="kbd">${mod}</span>+<span class="kbd">Z</span>/<span class="kbd">Y</span>: undo/redo.</li>
                </ul>
              </div>

              <div class="box" style="background:rgba(255,255,255,.015); border-color:rgba(154,167,184,.16)">
                <h3>Annotate / highlight / sign</h3>
                <ul>
                  <li>Open Page Editor: double‑click a page, or select 1 page then press <span class="kbd">E</span> (or click <b>Edit</b>).</li>
                  <li>Tools: <b>Highlight</b>, <b>Pen</b>, <b>Text</b>, <b>Box</b>, <b>Whiteout</b>, <b>Image</b>, <b>Sign</b>.</li>
                  <li><b>Rectangle tools</b> (Highlight/Whiteout/Box/Image/Sign): <b>click‑drag</b> on the page.</li>
                  <li><b>Text</b>: click to place, type, then press <span class="kbd">Enter</span> to place (<span class="kbd">Shift</span>+<span class="kbd">Enter</span> = new line) or click outside.</li>
                  <li><b>PDF Text</b> <span class="badge">experimental</span>: click existing text to replace it (works best on real-text PDFs; scanned/image PDFs won’t work).</li>
                  <li><b>Image</b>: choose an image, then click‑drag to place it. <b>Sign</b>: draw a signature, then click‑drag to place it.</li>
                  <li>“Edit PDF content” is done via overlays: use <b>Whiteout</b> to hide something, then add new text/image on top.</li>
                  <li><b>Select</b>: click an item to select; drag to move; drag corner handles to resize (rect items).</li>
                </ul>
              </div>
              <div class="box" style="background:rgba(255,255,255,.015); border-color:rgba(154,167,184,.16)">
                <h3>Preview & export</h3>
                <ul>
                  <li>Preview renders lazily as you scroll (works for huge PDFs).</li>
                  <li>Export copies original page objects into a new PDF to preserve quality.</li>
                </ul>
              </div>
            </div>
          </div>


        `
      },

      zh: {
        brand_sub: "排序 • 删除 • 合并 PDF 和图片 • 导出（原始质量）",
        import: "导入",
        undo: "撤销",
        redo: "重做",
        delete: "删除",
        edit: "编辑",
        export: "导出 PDF",
        exporting: "正在导出…",
        select_all: "全选",
        invert: "反选",
        clear: "清空",
        browse: "浏览…",
        preview: "预览",
        guide: "指南",
        // 页面编辑 / 批注
        editor_title: "页面编辑",
        editor_sub: "批注、高亮、签名，并覆盖添加文本/图片",
        back: "返回",
        zoom: "缩放",
        fit: "适配",
        fit_title: "适配页面",
        tool_select: "选择",
        tool_text: "文本",
        tool_native_text: "PDF文字",
        tool_highlight: "高亮",
        tool_pen: "画笔",
        tool_whiteout: "遮盖",
        tool_box: "框",
        tool_image: "图片",
        tool_sign: "签名",
        prop_color: "颜色",
        prop_opacity: "透明度",
        prop_width: "线宽",
        prop_font: "字体",
        prop_size: "字号",
        delete_item: "删除对象",
        clear_page_edits: "清空批注",
        text_placeholder: "输入…（回车放置 • Shift+回车换行）",
        editor_mini_help_html: ({mod}) => `提示：矩形工具（高亮/遮盖/方框/图片/签名）用<b>按住拖拽</b>。文本：<b>点击</b>放置，输入后按<b>回车</b>提交（<b>Shift+回车</b>换行）或<b>点击空白处</b>。PDF文字：<b>点击</b>现有文字进行替换 <span class="badge">实验功能</span>。选择：拖动移动，拖角点缩放。<br/><span class="kbd">Esc</span> 关闭 • <span class="kbd">Del</span> 删除对象 • <span class="kbd">${mod}</span>+<span class="kbd">Z</span>/<span class="kbd">Y</span> 撤销/重做`,
        sig_title: "创建签名",
        sig_sub: "用鼠标/触控板/手指绘制",
        sig_hint: "提示：尽量写大写清晰，保存后再放置到页面上。",
        sig_clear: "清除",
        sig_use: "使用签名",
        done: "完成",
        cancel: "取消",
        edited_badge: "已编辑",

        auto: "自动",
        zoom: "缩放",
        refresh: "刷新",
        pages_title: "页面",
        preview_title: "预览",

        insert_label: "插入到第…页之后",
        insert_placeholder: "末尾",
        insert_of: ({n}) => `共 ${n} 页`,
        insert_hint: "例如：输入 5 表示插入在第5页和第6页之间。留空=末尾，0=开头。",

        dz_title: "拖拽 PDF 或图片到这里",
        dz_desc_html: `先设置插入位置 → 再拖入/导入 PDF 或图片。导入图片会按所选 DPI 转换为 PDF 页面。拖动页面可排序。<span class="kbd">Delete</span> 删除。<span class="kbd">Ctrl</span>+<span class="kbd">Z</span>/<span class="kbd">Y</span> 撤销/重做。<span class="kbd">Ctrl</span>+<span class="kbd">C</span>/<span class="kbd">X</span>/<span class="kbd">V</span> 复制/剪切/粘贴。`,
        empty_pages_title: "还没有页面。",
        empty_pages_desc: "拖入一个或多个 PDF 或图片合并，然后排序、删除、复制/粘贴页面并导出。",

        empty_preview_title: "暂无预览。",
        empty_preview_desc: "先在左侧导入 PDF 或图片再开始编辑。",

        stat_pages: "页数：",
        stat_selected: "已选：",
        stat_clipboard: "剪贴板：",
        hint_default: "拖入PDF或图片 • 拖动页面排序 • 完成后导出",
        hint_shortcuts: ({mod}) => `快捷键：${mod}+C/X/V • ${mod}+Z/Y • Delete/Backspace`,

        pages_meta_empty: "拖拽 PDF 或图片开始",
        pages_meta: ({pages, selected}) => `${pages} 页 • 已选 ${selected}`,
        preview_meta_empty: "编辑后文档的实时预览",
        preview_meta: ({pages}) => `编辑后文档 • ${pages} 页`,

        rendering: "渲染中…",
        preview_unavailable: "无法预览",
        drag_moving: ({n}) => `移动 ${n} 页`,

        drop_here: "放到这里",

        status_ready: "就绪",
        status_building: "生成中…",
        status_rendering: "渲染中…",
        status_up_to_date: "已更新",
        status_failed: "预览失败",

        toast_ready_title: "就绪",
        toast_ready_detail: "拖入 PDF 或图片开始编辑。",
        toast_lib_missing_title: "组件未加载",
        toast_lib_missing_detail: "请先联网打开一次以缓存PDF组件，之后即可离线使用。",
        toast_no_pdfs_title: "未发现可支持文件",
        toast_no_pdfs_detail: "请拖入 PDF、图片、HTML、CSV 或 Excel 文件。",
        toast_import_failed_title: "导入文件失败",
        toast_imported_title: ({n}) => `已导入 ${n} 个文件`,
        toast_imported_detail: ({pages, bytes}) => `${pages} 页 • ${humanBytes(bytes)}`,
        toast_deleted: ({n}) => `已删除 ${n} 页`,
        toast_copied: ({n}) => `已复制 ${n} 页`,
        toast_cut: ({n}) => `已剪切 ${n} 页`,
        toast_pasted: ({n}) => `已粘贴 ${n} 页`,
        toast_reordered: "已重新排序",
        toast_cleared: "已清空工作区",
        toast_exported: "已导出PDF",
        toast_export_failed: "导出失败",
        toast_preview_failed: "预览失败",
        toast_undo: "已撤销",
        toast_redo: "已重做",
        toast_inverted: ({n}) => `已反选（已选 ${n} 页）`,

        help_html: ({mod}) => `
          <div class="box">
            <h3>使用说明</h3>
            <p style="margin:6px 0 0; color:var(--muted); font-size:13px; line-height:1.45;">
              所有操作都在浏览器本地完成。提示：macOS 请用 <span class="kbd">⌘</span> 代替 <span class="kbd">Ctrl</span>。
            </p>
            <div class="grid" style="margin-top:10px;">
              <div class="box" style="background:rgba(255,255,255,.015); border-color:rgba(154,167,184,.16)">
                <h3>导入与插入</h3>
                <ul>
                  <li>拖入 PDF 或图片（或点击 <span class="kbd">浏览</span> / <span class="kbd">导入</span>）。</li>
                  <li><b>插入到第…页之后</b>：输入页码（例如 <span class="kbd">5</span> 表示插入在第5页和第6页之间）。留空=末尾，<span class="kbd">0</span>=开头。</li>
                  <li>导入的页面会自动被选中（方便直接移动/删除）。</li>
                </ul>
              </div>
              <div class="box" style="background:rgba(255,255,255,.015); border-color:rgba(154,167,184,.16)">
                <h3>选择</h3>
                <ul>
                  <li>单击：选择 • <span class="kbd">Shift</span>+单击：范围 • <span class="kbd">${mod}</span>+单击：切换</li>
                  <li><span class="kbd">${mod}</span>+<span class="kbd">A</span>：全选 • <span class="kbd">Esc</span>：取消选择</li>
                  <li><b>反选</b>：选中 ↔ 未选中互换（例如只保留1页：选中那一页 → 反选 → 删除）。</li>
                </ul>
              </div>
              <div class="box" style="background:rgba(255,255,255,.015); border-color:rgba(154,167,184,.16)">
                <h3>编辑</h3>
                <ul>
                  <li>拖动页面可重新排序（支持多选拖动）。</li>
                  <li><span class="kbd">Delete</span>/<span class="kbd">Backspace</span>：删除选中页面。</li>
                  <li><span class="kbd">${mod}</span>+<span class="kbd">C</span>/<span class="kbd">X</span>/<span class="kbd">V</span>：复制/剪切/粘贴（粘贴会插入在最后一个选中页之后）。</li>
                  <li><span class="kbd">${mod}</span>+<span class="kbd">Z</span>/<span class="kbd">Y</span>：撤销/重做。</li>
                </ul>
              </div>

              <div class="box" style="background:rgba(255,255,255,.015); border-color:rgba(154,167,184,.16)">
                <h3>批注 / 高亮 / 签名</h3>
                <ul>
                  <li>打开页面编辑：双击页面，或选中 1 页按 <span class="kbd">E</span>（或点击<b>编辑</b>）。</li>
                  <li>工具：<b>高亮</b>、<b>画笔</b>、<b>文本</b>、<b>框</b>、<b>遮盖</b>、<b>图片</b>、<b>签名</b>。</li>
                  <li><b>矩形工具</b>（高亮/遮盖/框/图片/签名）：在页面上<b>按住拖拽</b>。</li>
                  <li><b>文本</b>：点击放置，输入后按 <span class="kbd">回车</span> 提交（<span class="kbd">Shift</span>+<span class="kbd">回车</span> 换行）或点击空白处。</li>
                  <li><b>PDF文字</b> <span class="badge">实验功能</span>：点击现有文字进行替换（适用于“可选中文本”PDF；扫描件/图片PDF无法使用）。</li>
                  <li><b>图片</b>：先选图片文件，再按住拖拽放置。<b>签名</b>：先画签名并保存，再按住拖拽放置。</li>
                  <li>“编辑内容”通过覆盖实现：用<b>遮盖</b>隐藏原内容，再叠加新文本/图片。</li>
                  <li><b>选择</b>：点选对象后可拖动移动；矩形对象可拖角点缩放。</li>
                </ul>
              </div>
              <div class="box" style="background:rgba(255,255,255,.015); border-color:rgba(154,167,184,.16)">
                <h3>预览与导出</h3>
                <ul>
                  <li>预览会随滚动“按需渲染”（适合超大PDF）。</li>
                  <li>导出会复制原始页面对象到新PDF，尽量保持原始质量。</li>
                </ul>
              </div>
            </div>
          </div>


        `
      }
    };

    Object.assign(I18N.en ||= {}, {
  "copy": "Copy",
  "cut": "Cut",
  "paste": "Paste",
  "earlier": "← Earlier",
  "later": "Later →",
  "contact": "Contact",
  "donate": "Donate",
  "language": "Language",
  "offline": "The editor and PDF engines are included and work offline.",
  "pdf_editor": "PDF Editor",
  "image_pdf": "Image → PDF",
  "image_dpi": "Image print DPI",
  "image_dpi_hint": "Imported images become PDF pages at this print resolution.",
  "image_created": "Created image PDF",
  "tools": "Tools",
  "grayscale_export": "Export grayscale copy",
  "grayscale_partial": "Some specialized colors may remain.",
  "grayscale_form_layout": "To keep its form fields editable, export this source PDF with all its pages and no duplicates.",
  "grayscale_confirm": "Create a grayscale copy with searchable text and editable form fields?",
  "command_palette": "Command palette",
  "find_tool": "Find a tool",
  "no_tools": "No matching tools.",
  "close": "Close",
  "workspace_view": "Workspace view",
  "mobile_import": "Add PDFs or images",
  "mobile_import_help": "Choose where to insert new pages, then tap Browse.",
  "mobile_text": "Type text, then tap Done.",
  "mobile_tools": "Tap to add text. Drag to draw, highlight, or place an image or signature. To move or resize a mark, choose Select.",
  "mobile_help": "Tap a page to select or deselect it. Use Earlier and Later to move selected pages, or use Copy, Cut, and Paste. Select one page and tap Edit to mark it up. Tap Export PDF to save a copy.",
  "brand_sub": "By Sheng Qi"
});

    Object.assign(I18N.fr ||= {}, {
  "copy": "Copier",
  "cut": "Couper",
  "paste": "Coller",
  "earlier": "← Avant",
  "later": "Après →",
  "contact": "Contact",
  "donate": "Faire un don",
  "language": "Langue",
  "offline": "L’éditeur et ses moteurs PDF fonctionnent hors ligne.",
  "pdf_editor": "Éditeur PDF",
  "image_pdf": "Images en PDF",
  "image_dpi": "Résolution d’impression",
  "image_dpi_hint": "Les images importées sont converties à cette résolution.",
  "image_created": "PDF d’images créé",
  "tools": "Outils",
  "grayscale_export": "Exporter une copie en niveaux de gris",
  "grayscale_partial": "Certaines couleurs spécialisées peuvent subsister.",
  "grayscale_form_layout": "Pour conserver les champs modifiables, exportez ce PDF source avec toutes ses pages et sans doublons.",
  "grayscale_confirm": "Créer une copie en niveaux de gris avec du texte recherchable et des champs modifiables ?",
  "command_palette": "Palette de commandes",
  "find_tool": "Rechercher un outil",
  "no_tools": "Aucun outil correspondant.",
  "close": "Fermer",
  "workspace_view": "Vue de l’espace de travail",
  "mobile_import": "Ajouter des PDF ou des images",
  "mobile_import_help": "Choisissez où insérer les pages, puis touchez Parcourir.",
  "mobile_text": "Saisissez le texte, puis touchez Terminé.",
  "mobile_tools": "Touchez la page pour ajouter du texte. Glissez pour tracer, surligner ou placer une image ou une signature. Utilisez Sélection pour déplacer ou redimensionner un élément.",
  "mobile_help": "Touchez une page pour la sélectionner ou la désélectionner. Déplacez les pages avec Avant et Après, ou utilisez Copier, Couper et Coller. Sélectionnez une page et touchez Modifier pour l’annoter. Touchez Exporter le PDF pour enregistrer une copie.",
  "brand_sub": "Par Sheng Qi"
});

    Object.assign(I18N.zh ||= {}, {
  "copy": "复制",
  "cut": "剪切",
  "paste": "粘贴",
  "earlier": "← 前移",
  "later": "后移 →",
  "contact": "联系",
  "donate": "捐赠",
  "language": "语言",
  "offline": "编辑器和 PDF 引擎均已内置，可离线使用。",
  "pdf_editor": "PDF 编辑器",
  "image_pdf": "图片转 PDF",
  "image_dpi": "图片打印 DPI",
  "image_dpi_hint": "导入的图片将按此分辨率转换为 PDF 页面。",
  "image_created": "已创建图片 PDF",
  "tools": "工具",
  "grayscale_export": "导出灰度副本",
  "grayscale_partial": "某些特殊颜色可能会保留。",
  "grayscale_form_layout": "如需保留表单编辑功能，请导出包含所有页面且无重复页的原 PDF。",
  "grayscale_confirm": "创建保留文字搜索和表单编辑功能的灰度副本？",
  "command_palette": "命令面板",
  "find_tool": "查找工具",
  "no_tools": "未找到匹配的工具。",
  "close": "关闭",
  "workspace_view": "工作区视图",
  "mobile_import": "添加 PDF 或图片",
  "mobile_import_help": "选择新页面的插入位置，然后点按浏览。",
  "mobile_text": "输入文字，然后点按完成。",
  "mobile_tools": "点按页面添加文字。拖动手指以绘制、高亮或放置图片或签名。要移动或调整标记大小，请使用选择工具。",
  "mobile_help": "点按页面可选中或取消选中。使用前移、后移调整顺序，或使用复制、剪切和粘贴。选中一页并点按编辑即可添加批注。点按导出 PDF 保存副本。",
  "brand_sub": "作者：Sheng Qi"
});

    Object.assign(I18N.fr, {
  "import": "Importer",
  "undo": "Annuler",
  "redo": "Rétablir",
  "delete": "Supprimer",
  "edit": "Modifier",
  "export": "Exporter le PDF",
  "exporting": "Exportation…",
  "select_all": "Tout sélectionner",
  "invert": "Inverser",
  "clear": "Effacer",
  "browse": "Parcourir…",
  "preview": "Aperçu",
  "guide": "Guide",
  "editor_title": "Éditeur de page",
  "editor_sub": "Annoter, surligner, signer ou ajouter du texte et des images",
  "back": "Retour",
  "zoom": "Zoom",
  "fit": "Ajuster",
  "fit_title": "Ajuster la page",
  "tool_select": "Sélection",
  "tool_text": "Texte",
  "tool_native_text": "Texte PDF",
  "tool_highlight": "Surligner",
  "tool_pen": "Stylo",
  "tool_whiteout": "Masquer",
  "tool_box": "Cadre",
  "tool_image": "Image",
  "tool_sign": "Signer",
  "prop_color": "Couleur",
  "prop_opacity": "Opacité",
  "prop_width": "Épaisseur",
  "prop_font": "Police",
  "prop_size": "Taille du texte",
  "delete_item": "Supprimer l’élément",
  "clear_page_edits": "Effacer les modifications",
  "text_placeholder": "Saisissez le texte…",
  "sig_title": "Créer une signature",
  "sig_sub": "Signez avec la souris, le pavé tactile ou votre doigt",
  "sig_hint": "Vous pourrez placer la signature sur une page après l’avoir enregistrée.",
  "sig_clear": "Effacer",
  "sig_use": "Utiliser la signature",
  "done": "Terminé",
  "cancel": "Annuler",
  "edited_badge": "modifiée",
  "auto": "Auto",
  "refresh": "Actualiser",
  "pages_title": "Pages",
  "preview_title": "Aperçu",
  "insert_label": "Insérer après la page",
  "insert_placeholder": "Fin",
  "insert_hint": "Laissez vide pour ajouter à la fin. 0 = début.",
  "dz_title": "Importer des PDF ou des images",
  "dz_desc_html": "Choisissez un point d’insertion, puis importez ou déposez vos fichiers. Sélectionnez une page pour la déplacer, la copier ou la modifier.",
  "empty_pages_title": "Aucune page.",
  "empty_pages_desc": "Importez un PDF ou des images pour commencer.",
  "empty_preview_title": "Aucun aperçu.",
  "empty_preview_desc": "Importez des PDF ou des images pour commencer.",
  "stat_pages": "Pages :",
  "stat_selected": "Sélection :",
  "stat_clipboard": "Presse-papiers :",
  "hint_default": "Importez vos fichiers, organisez les pages, puis exportez.",
  "pages_meta_empty": "Importez des PDF ou des images",
  "preview_meta_empty": "Aperçu du document",
  "rendering": "Affichage…",
  "preview_unavailable": "Aperçu indisponible",
  "drop_here": "Déposer ici",
  "status_ready": "Prêt",
  "status_building": "Création…",
  "status_rendering": "Affichage…",
  "status_up_to_date": "À jour",
  "status_failed": "Échec de l’aperçu",
  "toast_ready_title": "Prêt",
  "toast_ready_detail": "Importez des PDF ou des images.",
  "toast_lib_missing_title": "Chargement des composants impossible",
  "toast_no_pdfs_title": "Aucun fichier pris en charge",
  "toast_no_pdfs_detail": "Importez un PDF, une image ou un fichier HTML, CSV ou Excel.",
  "toast_import_failed_title": "Impossible d’importer le fichier",
  "toast_reordered": "Pages réordonnées",
  "toast_cleared": "Espace effacé",
  "toast_exported": "PDF exporté",
  "toast_export_failed": "Échec de l’exportation",
  "toast_preview_failed": "Échec de l’aperçu",
  "toast_undo": "Modification annulée",
  "toast_redo": "Modification rétablie",
  "help_html": "<div class=\"box\"><h3>Utilisation</h3><p>Importez vos PDF ou images. Utilisez les commandes de page pour sélectionner, déplacer, copier ou supprimer des pages. Modifiez une page pour écrire, surligner, masquer une zone, ajouter une image ou signer. Exportez une copie lorsque vous avez terminé.</p></div>"
});

    Object.assign(I18N.fr, {
      insert_of: ({n}) => `sur ${n}`,
      pages_meta: ({pages, selected}) => `${pages} page(s) · ${selected} sélectionnée(s)`,
      preview_meta: ({pages}) => `Document · ${pages} page(s)`,
      hint_shortcuts: ({mod}) => `E modifier · ${mod}+C/X/V · ${mod}+Z/Y · Suppr`,
      editor_mini_help_html: "Tracez ou déplacez les éléments sur la page. Touchez une zone pour y ajouter du texte.",
      drag_moving: ({n}) => `${n} page(s) déplacée(s)`,
      toast_imported_title: ({n}) => `${n} fichier(s) importé(s)`,
      toast_imported_detail: ({pages,bytes}) => `${pages} page(s) · ${humanBytes(bytes)}`,
      toast_deleted: ({n}) => `${n} page(s) supprimée(s)`,
      toast_copied: ({n}) => `${n} page(s) copiée(s)`,
      toast_cut: ({n}) => `${n} page(s) coupée(s)`,
      toast_pasted: ({n}) => `${n} page(s) collée(s)`,
      toast_inverted: ({n}) => `Sélection inversée (${n})`
    });

    Object.assign(I18N.en, {
  "img_add": "Add images…",
  "img_sort": "Sort by name",
  "img_to_editor": "Add to PDF Editor",
  "img_create": "Create PDF",
  "img_pick": "Add images",
  "img_pick_hint": "One PDF page per image. Set the print resolution in the options.",
  "img_empty": "No images yet.",
  "img_formats": "Add JPEG, PNG, WebP, GIF, BMP, SVG, or another supported image format.",
  "img_target": "Target print DPI",
  "img_resolution": "Resolution mode",
  "img_limit": "Limit to target DPI",
  "img_original": "Keep original pixels",
  "img_size": "Page size",
  "img_match": "Match each image at selected DPI",
  "img_letter": "Letter",
  "img_orientation": "Orientation",
  "img_auto": "Auto from image",
  "img_portrait": "Portrait",
  "img_landscape": "Landscape",
  "img_placement": "Image placement",
  "img_fit": "Fit entire image",
  "img_crop": "Crop to fill page",
  "img_stretch": "Stretch to page",
  "img_margin": "Margin, inches",
  "img_quality": "JPEG quality",
  "img_max": "Max embedded side, px",
  "img_bg": "Background",
  "img_up": "Up",
  "img_down": "Down",
  "img_remove": "Remove",
  "img_creating": "Creating…",
  "img_adding": "Adding…",
  "img_meta": "Choose images, set print DPI, and export a PDF."
});

    Object.assign(I18N.fr, {
  "img_add": "Ajouter des images…",
  "img_sort": "Trier par nom",
  "img_to_editor": "Ajouter à l’éditeur PDF",
  "img_create": "Créer un PDF",
  "img_pick": "Ajouter des images",
  "img_pick_hint": "Une page PDF par image. Réglez la résolution d’impression dans les options.",
  "img_empty": "Aucune image.",
  "img_formats": "Ajoutez des fichiers JPEG, PNG, WebP, GIF, BMP, SVG ou un autre format compatible.",
  "img_target": "Résolution d’impression cible",
  "img_resolution": "Mode de résolution",
  "img_limit": "Limiter à la résolution cible",
  "img_original": "Conserver les pixels d’origine",
  "img_size": "Taille de page",
  "img_match": "Adapter à chaque image selon la résolution",
  "img_letter": "Lettre",
  "img_orientation": "Orientation",
  "img_auto": "Selon l’image",
  "img_portrait": "Portrait",
  "img_landscape": "Paysage",
  "img_placement": "Placement de l’image",
  "img_fit": "Afficher l’image entière",
  "img_crop": "Recadrer pour remplir la page",
  "img_stretch": "Étirer à la taille de la page",
  "img_margin": "Marge, pouces",
  "img_quality": "Qualité JPEG",
  "img_max": "Côté maximal intégré, px",
  "img_bg": "Arrière-plan",
  "img_up": "Monter",
  "img_down": "Descendre",
  "img_remove": "Retirer",
  "img_creating": "Création…",
  "img_adding": "Ajout…",
  "img_meta": "Choisissez des images, réglez la résolution et exportez un PDF."
});

    Object.assign(I18N.zh, {
  "img_add": "添加图片…",
  "img_sort": "按名称排序",
  "img_to_editor": "添加到 PDF 编辑器",
  "img_create": "创建 PDF",
  "img_pick": "添加图片",
  "img_pick_hint": "每张图片生成一页 PDF。可在选项中设置打印分辨率。",
  "img_empty": "暂无图片。",
  "img_formats": "可添加 JPEG、PNG、WebP、GIF、BMP、SVG 或其他受支持的图片。",
  "img_target": "目标打印 DPI",
  "img_resolution": "分辨率模式",
  "img_limit": "限制为目标 DPI",
  "img_original": "保留原始像素",
  "img_size": "页面尺寸",
  "img_match": "按所选 DPI 匹配每张图片",
  "img_letter": "US Letter",
  "img_orientation": "方向",
  "img_auto": "根据图片自动选择",
  "img_portrait": "纵向",
  "img_landscape": "横向",
  "img_placement": "图片放置方式",
  "img_fit": "完整显示图片",
  "img_crop": "裁剪以填满页面",
  "img_stretch": "拉伸至页面大小",
  "img_margin": "边距（英寸）",
  "img_quality": "JPEG 质量",
  "img_max": "嵌入图片的最大边长（像素）",
  "img_bg": "背景",
  "img_up": "上移",
  "img_down": "下移",
  "img_remove": "移除",
  "img_creating": "正在创建…",
  "img_adding": "正在添加…",
  "img_meta": "选择图片并设置打印 DPI，然后导出 PDF。"
});

    for (const [code, strings] of Object.entries(wipeStrings)) Object.assign(I18N[code], strings);

    let lang = (() => {
      const saved = initialLocale || localStorage.getItem("pdf_studio_lang");
      if(["en", "fr", "zh"].includes(saved)) return saved;
      const nav = (navigator.language || "").toLowerCase();
      return nav.startsWith("zh") ? "zh" : nav.startsWith("fr") ? "fr" : "en";
    })();

    function t(key, vars){
      const pack = I18N[lang] || I18N.en;
      const val = pack[key] ?? I18N.en[key] ?? key;
      return (typeof val === "function") ? val(vars || {}) : val;
    }

    function setCssDropHere(){
      const text = t("drop_here");
      // CSS var must include quotes for content: var(--dropHereText)
      document.documentElement.style.setProperty("--dropHereText", `"${text}"`);
    }

    // -------------------------------------------------------------------------
    // Toast
    // -------------------------------------------------------------------------
    let toastTimer = null;
    function showToast(message, detail=null, kind="info"){
      const toast = $("#toast");
      const text = $("#toastText");
      const icon = $("#toastIcon");

      const color = kind === "danger" ? "var(--danger)" : (kind === "ok" ? "var(--ok)" : "var(--accent)");
      icon.style.color = color;
      icon.style.borderColor = kind === "danger" ? "rgba(251,113,133,.25)" : "rgba(125,211,252,.22)";
      icon.style.background = kind === "danger" ? "rgba(251,113,133,.10)" : (kind === "ok" ? "rgba(52,211,153,.10)" : "rgba(125,211,252,.10)");

      text.innerHTML = `${escapeHtml(message)}${detail? `<span class="small">${escapeHtml(detail)}</span>` : ""}`;
      toast.classList.add("show");
      clearTimeout(toastTimer);
      toastTimer = setTimeout(()=> toast.classList.remove("show"), 4200);
    }
    $("#toastClose").addEventListener("click", ()=> $("#toast").classList.remove("show"));

    // -------------------------------------------------------------------------
    // App state
    // -------------------------------------------------------------------------
    /** @typedef {{id:string, type:string, [k:string]:any}} EditItem */
    /** @typedef {{id:string, srcId:string, srcPageIndex:number, label:string, thumbUrl?:string|null, edits?:EditItem[]}} PageRef */
    /** @typedef {{id:string, name:string, bytes:ArrayBuffer, pdfLib:any, pdfjs:any, pageCount:number, pageSizes:{w:number,h:number}[]}} SourceDoc */

    /** @type {Map<string, SourceDoc>} */
    const sources = new Map();

    /** @type {PageRef[]} */
    let pages = [];

    /** @type {Set<number>} */
    let selected = new Set();

    /** @type {number|null} */
    let lastAnchor = null;

    /** @type {PageRef[]} */
    let clipboard = [];

    /** @type {Map<string, {dataUrl:string, mime:string}>} */
    const assets = new Map(); // placed images/signatures

    // V7: app-level workspace switcher
    let activeAppTab = "editor";

    const history = [];
    const future = [];
    const MAX_HISTORY = 200;

    // Drag reorder
    let dragIndices = null; // number[]
    let dragOverIndex = null;

    // Preview cache
    let previewPdfBytes = null;
    let previewPdfjsDoc = null;
    let previewDirty = true;
    let previewRenderToken = 0;

    // Preview lazy render
    let previewObserver = null;
    const renderedPreviewPages = new Set();

    // -------------------------------------------------------------------------
    // DOM
    // -------------------------------------------------------------------------
    const fileInput = $("#fileInput");

    const btnImport = $("#btnImport");
    const btnUndo = $("#btnUndo");
    const btnRedo = $("#btnRedo");
    const btnDelete = $("#btnDelete");
    const btnEdit = $("#btnEdit");
    const btnWipe = $("#btnWipe");
    const btnExport = $("#btnExport");
    const btnClear = $("#btnClear");
    const btnSelectAll = $("#btnSelectAll");
    const btnInvert = $("#btnInvert");
    const btnShortcuts = $("#btnShortcuts");
    const btnLang = $("#btnLang");

    const pagesGrid = $("#pagesGrid");
    const pagesEmpty = $("#pagesEmpty");
    const pagesMeta = $("#pagesMeta");
    const dropzone = $("#dropzone");
    const editorBody = $("#editorBody");

    const insertAfter = $("#insertAfter");
    const insertOf = $("#insertOf");

    const statPages = $("#statPages");
    const statSel = $("#statSel");
    const statClip = $("#statClip");

    const tabPreview = $("#tabPreview");
    const tabHelp = $("#tabHelp");
    const helpPanel = $("#helpPanel");

    const previewControls = $("#previewControls");
    const previewBody = $("#previewBody");
    const previewEmpty = $("#previewEmpty");
    const previewStack = $("#previewStack");
    const previewStatus = $("#previewStatus");
    const btnRefreshPreview = $("#btnRefreshPreview");
    const autoPreview = $("#autoPreview");
    const zoomRange = $("#zoomRange");
    const zoomLabel = $("#zoomLabel");
    const previewMeta = $("#previewMeta");

    // Labels (translation targets)
    const lblBrandSub = $("#lblBrandSub");
    const lblImport = $("#lblImport");
    const lblUndo = $("#lblUndo");
    const lblRedo = $("#lblRedo");
    const lblDelete = $("#lblDelete");
    const lblEdit = $("#lblEdit");
    const lblExport = $("#lblExport");
    const lblSelectAll = $("#lblSelectAll");
    const lblInvert = $("#lblInvert");
    const lblClear = $("#lblClear");
    const lblBrowse = $("#lblBrowse");
    const lblTabPreview = $("#lblTabPreview");
    const lblTabGuide = $("#lblTabGuide");
    const lblPagesTitle = $("#lblPagesTitle");
    const lblPreviewTitle = $("#lblPreviewTitle");
    const dzTitle = $("#dzTitle");
    const dzDesc = $("#dzDesc");
    const insertLabel = $("#insertLabel");
    const insertHint = $("#insertHint");
    const lblPagesEmptyTitle = $("#lblPagesEmptyTitle");
    const lblPagesEmptyDesc = $("#lblPagesEmptyDesc");
    const lblPreviewEmptyTitle = $("#lblPreviewEmptyTitle");
    const lblPreviewEmptyDesc = $("#lblPreviewEmptyDesc");
    const lblPages = $("#lblPages");
    const lblSelected = $("#lblSelected");
    const lblClipboard = $("#lblClipboard");
    const lblAuto = $("#lblAuto");
    const lblZoom = $("#lblZoom");
    const lblRefresh = $("#lblRefresh");
    const hint = $("#hint");

    // V7: app tabs + Image → PDF DOM
    const pdfEditorView = $("#pdfEditorView");
    const imagePdfView = $("#imagePdfView");
    const mainTabEditor = $("#mainTabEditor");
    const mainTabImagePdf = $("#mainTabImagePdf");
    const mainImageDpi = $("#mainImageDpi");
    const mainImageDpiLabel = $("#mainImageDpiLabel");
    const mainImageDpiHint = $("#mainImageDpiHint");

    const imagePdfFileInput = $("#imagePdfFileInput");
    const imagePdfDropzone = $("#imagePdfDropzone");
    const imagePdfBrowseBtn = $("#imagePdfBrowseBtn");
    const imagePdfAddBtn = $("#imagePdfAddBtn");
    const imagePdfSortBtn = $("#imagePdfSortBtn");
    const imagePdfClearBtn = $("#imagePdfClearBtn");
    const imagePdfExportBtn = $("#imagePdfExportBtn");
    const imagePdfAddToEditorBtn = $("#imagePdfAddToEditorBtn");
    const imagePdfGrid = $("#imagePdfGrid");
    const imagePdfEmpty = $("#imagePdfEmpty");
    const imagePdfMeta = $("#imagePdfMeta");
    const imagePdfSummary = $("#imagePdfSummary");
    const imagePdfDpi = $("#imagePdfDpi");
    const imagePdfDpiPresets = $("#imagePdfDpiPresets");
    const imagePdfResolutionMode = $("#imagePdfResolutionMode");
    const imagePdfPageSize = $("#imagePdfPageSize");
    const imagePdfOrientation = $("#imagePdfOrientation");
    const imagePdfFit = $("#imagePdfFit");
    const imagePdfMargin = $("#imagePdfMargin");
    const imagePdfQuality = $("#imagePdfQuality");
    const imagePdfMaxSide = $("#imagePdfMaxSide");
    const imagePdfBg = $("#imagePdfBg");
    const imagePdfItems = [];

    // Page editor DOM
    const editorModal = $("#editorModal");
    const editorBackdrop = $("#editorBackdrop");
    const editorClose = $("#editorClose");
    const lblEditorBack = $("#lblEditorBack");
    const editorTitle = $("#editorTitle");
    const editorSub = $("#editorSub");
    const editorPageMeta = $("#editorPageMeta");
    const editorDirtyBadge = $("#editorDirtyBadge");
    const editPdfCanvas = $("#editPdfCanvas");
    const editOverlayCanvas = $("#editOverlayCanvas");
    const floatingText = $("#floatingText");
    const floatingTextBar = $("#floatingTextBar");
    const floatingTextDone = $("#floatingTextDone");
    const floatingTextCancel = $("#floatingTextCancel");
    const editorZoomRange = $("#editorZoomRange");
    const editorZoomLabel = $("#editorZoomLabel");
    const lblEditorZoom = $("#lblEditorZoom");
    const btnFit = $("#btnFit");

    const toolSelect = $("#toolSelect");
    const toolText = $("#toolText");
    const toolNativeText = $("#toolNativeText");
    const toolHighlight = $("#toolHighlight");
    const toolPen = $("#toolPen");
    const toolWhiteout = $("#toolWhiteout");
    const toolBox = $("#toolBox");
    const toolImage = $("#toolImage");
    const toolSign = $("#toolSign");

    const lblToolSelect = $("#lblToolSelect");
    const lblToolText = $("#lblToolText");
    const lblToolNativeText = $("#lblToolNativeText");
    const lblToolHighlight = $("#lblToolHighlight");
    const lblToolPen = $("#lblToolPen");
    const lblToolWhiteout = $("#lblToolWhiteout");
    const lblToolBox = $("#lblToolBox");
    const lblToolImage = $("#lblToolImage");
    const lblToolSign = $("#lblToolSign");

    const propColor = $("#propColor");
    const propOpacity = $("#propOpacity");
    const propOpacityLabel = $("#propOpacityLabel");
    const propWidth = $("#propWidth");
    const propWidthLabel = $("#propWidthLabel");
    const propFontSize = $("#propFontSize");
    const propFontSizeLabel = $("#propFontSizeLabel");
    const lblPropColor = $("#lblPropColor");
    const lblPropOpacity = $("#lblPropOpacity");
    const lblPropWidth = $("#lblPropWidth");
    const lblPropFont = $("#lblPropFont");
    const lblPropSize = $("#lblPropSize");

    const btnDelItem = $("#btnDelItem");
    const btnClearEdits = $("#btnClearEdits");
    const lblDelItem = $("#lblDelItem");
    const lblClearEdits = $("#lblClearEdits");
    const editorMiniHelp = $("#editorMiniHelp");

    const imgInput = $("#imgInput");

    // Signature modal DOM
    const sigModal = $("#sigModal");
    const sigBackdrop = $("#sigBackdrop");
    const sigCanvas = $("#sigCanvas");
    const sigTitle = $("#sigTitle");
    const sigSub = $("#sigSub");
    const sigHint = $("#sigHint");
    const sigClear = $("#sigClear");
    const sigSave = $("#sigSave");
    const sigCancel = $("#sigCancel");


    function applyLanguageToUi(){
      document.documentElement.lang = lang === "zh" ? "zh-CN" : lang;
      for (const [id, key] of Object.entries({
        btnShortcuts:"tools", toolDialogTitle:isAndroid ? "tools" : "command_palette",
        closeTools:"close", toolSearchLabel:"find_tool", toolEmpty:"no_tools",
        showPagesPane:"pages_title", showPreviewPane:"preview",
      })) $("#" + id).textContent = t(key);
      $(".mobile-panes").setAttribute("aria-label", t("workspace_view"));
      btnShortcuts.setAttribute("aria-label", t("tools"));
      if (!isAndroid) btnShortcuts.title = `${t("command_palette")} (${modKeyName()}+K)`;
      for (const element of $$("[data-i18n]")) element.textContent = t(element.dataset.i18n);
      for (const [id, key] of Object.entries({
        copyPages:"copy", cutPages:"cut", pastePages:"paste",
        moveEarlier:"earlier", moveLater:"later", contactLink:"contact", donateLink:"donate",
      })) $("#" + id).textContent = t(key);
      $("#returnToFiles").setAttribute("aria-label", t("back"));
      $("#editUndo").setAttribute("aria-label", t("undo"));
      $("#editRedo").setAttribute("aria-label", t("redo"));
      btnLang.setAttribute("aria-label", t("language"));
      if (isAndroid) {
        for (const [id, key] of Object.entries({
          btnUndo:"undo", btnRedo:"redo", btnDelete:"delete", btnEdit:"edit",
          btnSelectAll:"select_all", editorClose:"back",
        })) {
          const control = $("#" + id);
          control.setAttribute("aria-label", t(key));
          control.removeAttribute("title");
        }
      }
      document.documentElement.lang = (lang === "zh") ? "zh-CN" : "en";
      setCssDropHere();

      lblBrandSub.textContent = t("brand_sub");

      lblImport.textContent = t("import");
      lblUndo.textContent = t("undo");
      lblRedo.textContent = t("redo");
      lblDelete.textContent = t("delete");
      lblEdit.textContent = t("edit");
      $("#lblWipe").textContent = t("wipe_tool");
      btnWipe.title = t("wipe_title");
      lblExport.textContent = t("export");

      lblSelectAll.textContent = t("select_all");
      lblInvert.textContent = t("invert");
      lblClear.textContent = t("clear");
      lblBrowse.textContent = t("browse");

      lblPagesTitle.textContent = t("pages_title");
      lblPreviewTitle.textContent = t("preview_title");
      lblTabPreview.textContent = t("preview");
      lblTabGuide.textContent = t("guide");

      dzTitle.textContent = t(isAndroid ? "mobile_import" : "dz_title");
      if (isAndroid) dzDesc.textContent = t("mobile_import_help");
      else dzDesc.innerHTML = t("dz_desc_html");

      insertLabel.textContent = t("insert_label");
      insertAfter.placeholder = t("insert_placeholder");
      insertHint.textContent = t("insert_hint");

      lblPagesEmptyTitle.textContent = t("empty_pages_title");
      lblPagesEmptyDesc.textContent = t("empty_pages_desc");

      lblPreviewEmptyTitle.textContent = t("empty_preview_title");
      lblPreviewEmptyDesc.textContent = t("empty_preview_desc");

      lblPages.textContent = t("stat_pages");
      lblSelected.textContent = t("stat_selected");
      lblClipboard.textContent = t("stat_clipboard");

      lblAuto.textContent = t("auto");
      lblZoom.textContent = t("zoom");
      lblRefresh.textContent = t("refresh");

      // Button titles/tooltips
      btnImport.title = (lang==="zh") ? "导入PDF或图片" : "Import PDFs and images";
      btnUndo.title = (lang==="zh") ? `撤销 (${modKeyName()} Z)` : `Undo (${modKeyName()} Z)`;
      btnRedo.title = (lang==="zh") ? `重做 (${modKeyName()} Y 或 ${modKeyName()} Shift Z)` : `Redo (${modKeyName()} Y or ${modKeyName()} Shift Z)`;
      btnDelete.title = (lang==="zh") ? "删除选中页面 (Delete/Backspace)" : "Delete selected pages (Delete/Backspace)";
      btnEdit.title = (lang==="zh") ? "编辑/批注所选页面 (E)" : "Edit/Annotate selected page (E)";
      btnExport.title = (lang==="zh") ? "导出编辑后的PDF" : "Export edited PDF";
      btnSelectAll.title = (lang==="zh") ? `全选 (${modKeyName()} A)` : `Select all (${modKeyName()} A)`;
      btnInvert.title = (lang==="zh") ? "反选（选中↔未选中）" : "Invert selection";
      btnClear.title = (lang==="zh") ? "清空工作区" : "Clear workspace";
      btnRefreshPreview.title = (lang==="zh") ? "刷新预览" : "Refresh preview";
      dropzone.setAttribute("aria-label", (lang==="zh") ? "拖拽PDF或图片到这里或点击导入" : "Drop PDF or image files here or click to import");
      btnShortcuts.title = (lang==="zh") ? "指南/快捷键" : "Guide / shortcuts";
      btnLang.title = (lang==="zh") ? "语言 / Language" : "Language / 语言";


      // Page editor labels
      lblEditorBack.textContent = t("back");
      lblEditorZoom.textContent = t("zoom");
      btnFit.textContent = t("fit");
      btnFit.title = t("fit_title");

      lblToolSelect.textContent = t("tool_select");
      lblToolText.textContent = t("tool_text");
      lblToolNativeText.textContent = t("tool_native_text");
      lblToolHighlight.textContent = t("tool_highlight");
      lblToolPen.textContent = t("tool_pen");
      lblToolWhiteout.textContent = t("tool_whiteout");
      lblToolBox.textContent = t("tool_box");
      lblToolImage.textContent = t("tool_image");
      lblToolSign.textContent = t("tool_sign");

      lblPropColor.textContent = t("prop_color");
      lblPropOpacity.textContent = t("prop_opacity");
      lblPropWidth.textContent = t("prop_width");
      lblPropFont.textContent = t("prop_font");
      lblPropSize.textContent = t("prop_size");

      lblDelItem.textContent = t("delete_item");
      lblClearEdits.textContent = t("clear_page_edits");

      editorTitle.textContent = t("editor_title");
      editorSub.textContent = t("editor_sub");
      editorDirtyBadge.textContent = t("edited_badge");
      if (isAndroid) editorMiniHelp.textContent = t("mobile_tools");
      else editorMiniHelp.innerHTML = t("editor_mini_help_html", {mod: modKeyName()});
      floatingText.placeholder = t(isAndroid ? "mobile_text" : "text_placeholder");

      // Signature modal labels
      sigTitle.textContent = t("sig_title");
      sigSub.textContent = t("sig_sub");
      sigHint.textContent = t("sig_hint");
      sigClear.textContent = t("sig_clear");
      sigSave.textContent = t("sig_use");
      sigCancel.textContent = t("cancel");

      // Floating text buttons
      if(floatingTextDone) floatingTextDone.textContent = t("done");
      if(floatingTextCancel) floatingTextCancel.textContent = t("cancel");

      // V7 labels
      if(mainTabEditor) mainTabEditor.textContent = t("pdf_editor");
      if(mainTabImagePdf) mainTabImagePdf.textContent = t("image_pdf");
      if(mainImageDpiLabel) mainImageDpiLabel.textContent = t("image_dpi");
      if(mainImageDpiHint) mainImageDpiHint.textContent = t("image_dpi_hint");

      // Hint text
      hint.textContent = isAndroid ? "" : pages.length ? t("hint_shortcuts", {mod: modKeyName()}) : t("hint_default");

      // Refresh meta strings, insert label
      updateToolbar();
      renderHelpPanel();
    }

    function changeLanguage(){
      lang = btnLang.value;
      localStorage.setItem("pdf_studio_lang", lang);
      applyLanguageToUi();
      renderImagePdfList();
    }

    function initLanguage(){
      btnLang.value = lang;
      applyLanguageToUi();
    }

    // -------------------------------------------------------------------------
    // History
    // -------------------------------------------------------------------------
    function snapshot(){
      return {
        pages: pages.map(p => clonePageRef(p, false)),
        selected: Array.from(selected),
        lastAnchor,
        clipboard: clipboard.map(p => clonePageRef(p, false))
      };
    }

    function restore(snap){
      pages = (snap.pages || []).map(p => {
        const cp = clonePageRef(p, false);
        if(!Array.isArray(cp.edits)) cp.edits = [];
        return cp;
      });
      selected = new Set((snap.selected || []).filter(i => i >= 0 && i < pages.length));
      lastAnchor = (typeof snap.lastAnchor === "number") ? snap.lastAnchor : null;
      clipboard = (snap.clipboard || []).map(p => {
        const cp = clonePageRef(p, false);
        if(!Array.isArray(cp.edits)) cp.edits = [];
        return cp;
      });

      dragIndices = null; dragOverIndex = null;
      previewDirty = true;

      renderAll();
      schedulePreviewMaybe(true);
    }

    function commitHistory(reason="edit"){
      const snap = snapshot();
      history.push(JSON.stringify(snap));
      if(history.length > MAX_HISTORY) history.shift();
      future.length = 0;
      updateToolbar();
      // mark preview dirty for any workspace-changing operation
      if(["import","delete","move","paste","clear","annotate"].includes(reason)){
        previewDirty = true;
      }
    }

    function initHistory(){
      history.length = 0;
      future.length = 0;
      commitHistory("init");
    }

    function undo(){
      if(history.length <= 1) return;
      const cur = history.pop();
      future.push(cur);
      const prev = JSON.parse(history[history.length-1]);
      restore(prev);
      showToast(t("toast_undo"), null, "info");
      updateToolbar();
    }

    function redo(){
      if(future.length === 0) return;
      const next = future.pop();
      history.push(next);
      const snap = JSON.parse(next);
      restore(snap);
      showToast(t("toast_redo"), null, "info");
      updateToolbar();
    }

    // -------------------------------------------------------------------------
    // Rendering
    // -------------------------------------------------------------------------
    function updateToolbar(){
      btnUndo.disabled = history.length <= 1;
      btnRedo.disabled = future.length === 0;
      $("#editUndo").disabled = btnUndo.disabled;
      $("#editRedo").disabled = btnRedo.disabled;
      $("#copyPages").disabled = $("#cutPages").disabled = !selected.size;
      $("#pastePages").disabled = !clipboard.length;
      $("#moveEarlier").disabled = !Array.from(selected).some(i => i > 0 && !selected.has(i-1));
      $("#moveLater").disabled = !Array.from(selected).some(i => i < pages.length-1 && !selected.has(i+1));
      btnDelete.disabled = selected.size === 0;
      btnEdit.disabled = selected.size !== 1;
      btnExport.disabled = pages.length === 0;
      btnWipe.disabled = false;
      btnClear.disabled = pages.length === 0;
      btnSelectAll.disabled = pages.length === 0;
      btnInvert.disabled = pages.length === 0;

      statPages.textContent = String(pages.length);
      statSel.textContent = String(selected.size);
      statClip.textContent = String(clipboard.length);

      pagesEmpty.style.display = pages.length ? "none" : "block";
      previewEmpty.style.display = pages.length ? "none" : "block";

      // Pages meta
      pagesMeta.textContent = pages.length
        ? t("pages_meta", {pages: pages.length, selected: selected.size})
        : t("pages_meta_empty");

      // Preview meta
      previewMeta.textContent = pages.length
        ? t("preview_meta", {pages: pages.length})
        : t("preview_meta_empty");

      // Insert "of N" + max
      insertOf.textContent = t("insert_of", {n: pages.length});
      insertAfter.max = String(pages.length);

      // Hint
      hint.textContent = isAndroid ? "" : pages.length ? t("hint_shortcuts", {mod: modKeyName()}) : t("hint_default");

      if(activeAppTab === "imagePdf") updateImagePdfToolbar();
    }

    function updateTabUi(){
      const previewOn = tabPreview.classList.contains("active");
      helpPanel.style.display = previewOn ? "none" : "flex";
      previewControls.style.display = previewOn ? "flex" : "none";
      previewStack.style.display = previewOn ? "flex" : "none";
      previewEmpty.style.display = (previewOn && pages.length === 0) ? "block" : "none";
    }

    function setTab(which){
      const isPreview = which === "preview";
      tabPreview.classList.toggle("active", isPreview);
      tabHelp.classList.toggle("active", !isPreview);
      tabPreview.setAttribute("aria-selected", String(isPreview));
      tabHelp.setAttribute("aria-selected", String(!isPreview));
      updateTabUi();
      if(isPreview) schedulePreviewMaybe(true);
    }

    function setMobilePane(pane) {
      document.documentElement.dataset.pane = pane;
      $("#showPagesPane").setAttribute("aria-pressed", String(pane === "pages"));
      $("#showPreviewPane").setAttribute("aria-pressed", String(pane === "preview"));
      if (pane === "preview") setTab("preview");
    }

    const toolDialog = $("#toolDialog");
    const toolSearch = $("#toolSearch");
    const toolResults = $("#toolResults");
    let toolTrigger;

    function searchKey(text) {
      return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase();
    }

    function showGuide() {
      if (isImagePdfMode()) setAppTab("editor");
      if (isAndroid) setMobilePane("preview");
      setTab("help");
      tabHelp.focus({preventScroll: true});
    }

    function availableTools() {
      const mod = modKeyName();
      const commands = isImagePdfMode()
        ? [[imagePdfAddBtn, "img_add"], [imagePdfSortBtn, "img_sort"],
           [imagePdfAddToEditorBtn, "img_to_editor"], [imagePdfExportBtn, "img_create"]]
        : [[btnImport, "import", mod + "+O"], [btnExport, "export", mod + "+Shift+S"],
           [btnEdit, "edit", "E"], [btnWipe, "wipe_title"], [btnUndo, "undo", mod + "+Z"], [btnRedo, "redo", mod + "+Shift+Z"],
           [$("#copyPages"), "copy", mod + "+C"], [$("#cutPages"), "cut", mod + "+X"],
           [$("#pastePages"), "paste", mod + "+V"], [$("#moveEarlier"), "earlier"],
           [$("#moveLater"), "later"], [btnDelete, "delete"], [btnSelectAll, "select_all"]];
      if (pages.length && !isImagePdfMode()) commands.push([null, "grayscale_export", "", exportGrayscale]);
      commands.push([null, "guide", "", showGuide]);
      return commands.filter(([control]) => !control?.disabled);
    }

    function invokeTool([control, , , run]) {
      if (run) run();
      else control.click();
    }

    function renderTools() {
      const query = searchKey(toolSearch.value.trim());
      const matches = availableTools().filter(([, key]) => searchKey(t(key)).includes(query));
      toolResults.replaceChildren();
      $("#toolEmpty").hidden = matches.length !== 0;
      for (const command of matches) {
        const [, key, shortcut] = command;
        const item = document.createElement("li");
        const action = document.createElement("button");
        action.type = "button";
        action.className = "btn command-item";
        action.textContent = t(key);
        if (!isAndroid && shortcut) {
          const hint = document.createElement("kbd");
          hint.textContent = shortcut;
          action.append(hint);
        }
        action.addEventListener("click", () => {
          toolDialog.close();
          resetTouchTools();
          invokeTool(command);
        });
        item.append(action);
        toolResults.append(item);
      }
    }

    function openTools() {
      if (toolDialog.open || isEditorOpen()) return;
      if (isAndroid && window.PaperlineAndroid?.showTools) {
        const commands = availableTools().filter(([, key]) => key !== "import" && key !== "img_add");
        const grayIndex = commands.findIndex(([, key]) => key === "grayscale_export");
        window.paperlineChooseTool = (index, confirmed) => {
          if (index === grayIndex && confirmed) exportGrayscale(true);
          else if (commands[index]) invokeTool(commands[index]);
        };
        window.PaperlineAndroid.showTools(t("tools"), JSON.stringify(commands.map(([, key]) => t(key))), grayIndex);
        return;
      }
      toolTrigger = document.activeElement;
      toolSearch.value = "";
      renderTools();
      if (isAndroid) {
        toolDialog.show();
        document.documentElement.setAttribute("data-tools-open", "");
        $("#app").inert = true;
        $("#closeTools").focus({preventScroll: true});
      } else {
        toolDialog.showModal();
        toolSearch.focus();
      }
    }

    toolSearch.addEventListener("input", renderTools);
    $("#closeTools").addEventListener("click", () => toolDialog.close());
    function resetTouchTools() {
      if (!isAndroid || !document.documentElement.hasAttribute("data-tools-open")) return;
      document.documentElement.removeAttribute("data-tools-open");
      $("#app").inert = false;
      if (toolTrigger?.isConnected) toolTrigger.focus({preventScroll: true});
    }
    toolDialog.addEventListener("close", resetTouchTools);
    $("#showPagesPane").addEventListener("click", () => setMobilePane("pages"));
    $("#showPreviewPane").addEventListener("click", () => setMobilePane("preview"));
    toolDialog.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        toolDialog.close();
        resetTouchTools();
        return;
      }
      if (isAndroid && trapDialogFocus(event, toolDialog)) return;
      const actions = $$(".command-item", toolResults);
      if (!actions.length) return;
      const active = actions.indexOf(document.activeElement);
      if (event.key === "Enter" && document.activeElement === toolSearch) {
        event.preventDefault();
        actions[0].click();
      } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const destination = active < 0 ? 0 : (active + (event.key === "ArrowDown" ? 1 : -1) + actions.length) % actions.length;
        actions[destination].focus();
      }
    });

    function renderAll(){
      renderPagesGrid();
      updateToolbar();
      updateTabUi();
    }

    function updateSelectionClasses(){
      $$(".page-card", pagesGrid).forEach(card=>{
        const i = Number(card.dataset.index);
        card.classList.toggle("selected", selected.has(i));
        card.setAttribute("aria-pressed", String(selected.has(i)));
      });
    }

    // -------------------------------------------------------------------------
    // Pages grid
    // -------------------------------------------------------------------------
    function renderPagesGrid(){
      pagesGrid.innerHTML = "";
      dragOverIndex = null;
      if(!pages.length) return;

      const frag = document.createDocumentFragment();
      pages.forEach((p, idx) => {
        const card = document.createElement("div");
        card.className = "page-card" + (selected.has(idx) ? " selected" : "");
        card.setAttribute("draggable","true");
        card.dataset.index = String(idx);
        card.dataset.pageId = p.id;
        card.tabIndex = 0;
        card.setAttribute("role","button");
        card.setAttribute("aria-pressed", String(selected.has(idx)));
        const aria = (lang==="zh")
          ? `第${idx+1}页。${p.label}`
          : `Page ${idx+1}. ${p.label}`;
        card.setAttribute("aria-label", aria);

        const thumb = document.createElement("div");
        thumb.className = "thumb";

        if(p.thumbUrl){
          const img = document.createElement("img");
          img.alt = (lang==="zh") ? `缩略图 第${idx+1}页` : `Thumbnail page ${idx+1}`;
          img.src = p.thumbUrl;
          thumb.appendChild(img);
        }else{
          const loading = document.createElement("div");
          loading.className = "thumb-loading";
          loading.textContent = t("rendering");
          thumb.appendChild(loading);
          queueThumbRender(p, idx, thumb);
        }

        const footer = document.createElement("div");
        footer.className = "card-footer";
        footer.innerHTML = `
          <span class="pnum">#${idx+1}</span>
          <span class="badge" title="${escapeHtml(p.label)}">${escapeHtml(p.label)}</span>
        `;

        card.appendChild(thumb);

        // Edited indicator (annotations / highlights / signatures / overlays)
        const hasEdits = !!(p.edits && p.edits.length);
        if(hasEdits){
          const dot = document.createElement("div");
          dot.className = "edit-dot";
          dot.textContent = "✎";
          dot.title = (lang==="zh") ? "该页有批注/签名/高亮/覆盖编辑" : "This page has edits/annotations";
          card.appendChild(dot);
        }

        card.appendChild(footer);

        // Selection
        card.addEventListener("click", (e)=> onCardClick(e, idx));
        card.addEventListener("dblclick", (e)=>{ e.preventDefault(); openEditor(idx); });
        card.addEventListener("keydown", (e)=>{
          if(e.key === "Enter" || e.key === " "){
            e.preventDefault();
            onCardClick(e, idx, e.key === " ");
          }
        });

        // Drag
        card.addEventListener("dragstart", (e)=> onDragStart(e, idx));
        card.addEventListener("dragover", (e)=> onDragOver(e, idx));
        card.addEventListener("dragleave", ()=> onDragLeave(idx));
        card.addEventListener("drop", (e)=> onDrop(e, idx));
        card.addEventListener("dragend", ()=> onDragEnd());

        frag.appendChild(card);
      });

      pagesGrid.appendChild(frag);

      // Enable dropping at end of grid
      pagesGrid.addEventListener("dragover", onGridDragOver);
      pagesGrid.addEventListener("drop", onGridDrop);
    }

    // -------------------------------------------------------------------------
    // Thumbnail rendering (lazy)
    // -------------------------------------------------------------------------
    const thumbObserver = ("IntersectionObserver" in window)
      ? new IntersectionObserver((entries)=>{
          for(const entry of entries){
            if(entry.isIntersecting){
              const el = entry.target;
              thumbObserver.unobserve(el);
              const pageId = el.dataset.pageId;
              const idx = Number(el.dataset.index);
              const pageRef = pages[idx];
              if(!pageRef || pageRef.id !== pageId) continue;
              renderThumbnailForIndex(idx, el);
            }
          }
        }, {root: editorBody, threshold: 0.10})
      : null;

    function queueThumbRender(pageRef, idx, thumbEl){
      thumbEl.dataset.pageId = pageRef.id;
      thumbEl.dataset.index = String(idx);
      if(thumbObserver) thumbObserver.observe(thumbEl);
      else renderThumbnailForIndex(idx, thumbEl); // fallback
    }

    async function renderThumbnailForIndex(idx, thumbEl){
      const p = pages[idx];
      if(!p || p.thumbUrl) return;
      const src = sources.get(p.srcId);
      if(!src?.pdfjs) return;

      try{
        const page = await src.pdfjs.getPage(p.srcPageIndex + 1);
        const desiredWidth = 260;
        const viewport = page.getViewport({scale: 1});
        const scale = desiredWidth / viewport.width;
        const vp = page.getViewport({scale});
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d", {alpha:false});
        canvas.width = Math.floor(vp.width);
        canvas.height = Math.floor(vp.height);
        await page.render({canvasContext: ctx, viewport: vp}).promise;
        const url = canvas.toDataURL("image/jpeg", 0.75);
        p.thumbUrl = url;

        if(thumbEl && thumbEl.dataset.pageId === p.id){
          thumbEl.innerHTML = "";
          const img = document.createElement("img");
          img.alt = (lang==="zh") ? `缩略图 第${idx+1}页` : `Thumbnail page ${idx+1}`;
          img.src = url;
          thumbEl.appendChild(img);
        }
      }catch(err){
        console.warn("Thumbnail render failed:", err);
        if(thumbEl && thumbEl.dataset.pageId === p.id){
          thumbEl.innerHTML = `<div class="thumb-loading">${escapeHtml(t("preview_unavailable"))}</div>`;
        }
      }
    }

    // -------------------------------------------------------------------------
    // Selection
    // -------------------------------------------------------------------------
    function onCardClick(e, idx, toggleWithKey = false){
      const toggle = toggleWithKey || e.ctrlKey || e.metaKey || matchMedia("(pointer: coarse)").matches;
      const range = e.shiftKey;

      if(range && lastAnchor !== null){
        const a = lastAnchor;
        const [lo, hi] = a < idx ? [a, idx] : [idx, a];
        selected.clear();
        for(let i=lo; i<=hi; i++) selected.add(i);
      } else if(toggle){
        if(selected.has(idx)) selected.delete(idx);
        else selected.add(idx);
        lastAnchor = idx;
      } else {
        selected.clear();
        selected.add(idx);
        lastAnchor = idx;
      }

      updateSelectionClasses();
      updateToolbar();
    }

    function clearSelection(){
      selected.clear();
      lastAnchor = null;
      updateSelectionClasses();
      updateToolbar();
    }

    function selectAll(){
      selected.clear();
      for(let i=0;i<pages.length;i++) selected.add(i);
      lastAnchor = pages.length ? 0 : null;
      updateSelectionClasses();
      updateToolbar();
    }

    function invertSelection(){
      if(!pages.length) return;
      const next = new Set();
      for(let i=0;i<pages.length;i++){
        if(!selected.has(i)) next.add(i);
      }
      selected = next;
      lastAnchor = selected.size ? Math.min(...selected) : null;
      updateSelectionClasses();
      updateToolbar();
      showToast(t("toast_inverted", {n: selected.size}), null, "info");
    }

    // -------------------------------------------------------------------------
    // Drag reorder
    // -------------------------------------------------------------------------
    function makeDragGhost(count){
      const el = document.createElement("div");
      el.style.position = "absolute";
      el.style.top = "-9999px";
      el.style.left = "-9999px";
      el.style.padding = "8px 10px";
      el.style.borderRadius = "12px";
      el.style.background = "rgba(18,23,35,.95)";
      el.style.border = "1px solid rgba(125,211,252,.28)";
      el.style.color = "white";
      el.style.fontSize = "12px";
      el.style.boxShadow = "0 12px 30px rgba(0,0,0,.35)";
      el.textContent = t("drag_moving", {n: count});
      document.body.appendChild(el);
      setTimeout(()=> el.remove(), 0);
      return el;
    }

    function onDragStart(e, idx){
      if(!selected.has(idx)){
        selected.clear();
        selected.add(idx);
        lastAnchor = idx;
        updateSelectionClasses();
        updateToolbar();
      }

      dragIndices = Array.from(selected).sort((a,b)=>a-b);
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", "pages"); // required for Firefox
      e.dataTransfer.setDragImage(makeDragGhost(dragIndices.length), 20, 20);
    }

    function onDragOver(e, idx){
      e.preventDefault();
      if(!dragIndices) return;
      e.dataTransfer.dropEffect = "move";
      setDragOverIndex(idx);
    }

    function onDragLeave(_idx){ /* keep marker */ }

    function onDrop(e, idx){
      e.preventDefault();
      if(!dragIndices) return;
      moveDraggedToIndex(idx);
      dragIndices = null;
      dragOverIndex = null;
      renderAll();
      commitHistory("move");
      showToast(t("toast_reordered"), null, "ok");
    }

    function onDragEnd(){
      dragIndices = null;
      dragOverIndex = null;
      clearDragMarkers();
    }

    function onGridDragOver(e){
      if(!dragIndices) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      if(e.target === pagesGrid){
        setDragOverIndex(pages.length);
      }
    }

    function onGridDrop(e){
      if(!dragIndices) return;
      e.preventDefault();
      const idx = (typeof dragOverIndex === "number") ? dragOverIndex : pages.length;
      moveDraggedToIndex(idx);
      dragIndices = null;
      dragOverIndex = null;
      renderAll();
      commitHistory("move");
      showToast(t("toast_reordered"), null, "ok");
    }

    function clearDragMarkers(){
      $$(".ghost-drop", pagesGrid).forEach(el=> el.remove());
    }

    function setDragOverIndex(idx){
      const newIdx = clamp(idx, 0, pages.length);
      if(dragOverIndex === newIdx) return;
      dragOverIndex = newIdx;
      clearDragMarkers();

      const cards = $$(".page-card", pagesGrid);
      const ghost = document.createElement("div");
      ghost.className = "ghost-drop";
      ghost.dataset.ghost = "1";

      if(newIdx >= cards.length){
        pagesGrid.appendChild(ghost);
      }else{
        pagesGrid.insertBefore(ghost, cards[newIdx]);
      }
    }

    function moveDraggedToIndex(targetIndex){
      const moving = (dragIndices || []).slice().sort((a,b)=>a-b);
      if(!moving.length) return;

      const min = moving[0], max = moving[moving.length-1];
      if(targetIndex >= min && targetIndex <= max+1) return;

      const movedItems = moving.map(i => pages[i]);
      const remaining = pages.filter((_, i) => !moving.includes(i));

      const numBefore = moving.filter(i => i < targetIndex).length;
      const insertIndex = clamp(targetIndex - numBefore, 0, remaining.length);

      remaining.splice(insertIndex, 0, ...movedItems);
      pages = remaining;

      selected.clear();
      for(let i=insertIndex; i<insertIndex+movedItems.length; i++) selected.add(i);
      lastAnchor = insertIndex;
    }

    // -------------------------------------------------------------------------
    // Edit operations
    // -------------------------------------------------------------------------
    function moveSelection(offset){
      const ids = new Set(Array.from(selected, index => pages[index].id));
      const indices = Array.from(selected).sort((a,b) => offset < 0 ? a-b : b-a);
      let moved = false;
      for (const from of indices) {
        const to = from + offset;
        if (to < 0 || to >= pages.length || ids.has(pages[to].id)) continue;
        [pages[from], pages[to]] = [pages[to], pages[from]];
        moved = true;
      }
      if (!moved) return;
      selected = new Set(pages.flatMap((page, index) => ids.has(page.id) ? [index] : []));
      lastAnchor = Math.min(...selected);
      commitHistory("reorder");
      renderAll();
      schedulePreviewMaybe();
    }

    function deleteSelected(){
      if(selected.size === 0) return;
      const count = selected.size;
      pages = pages.filter((_,i)=> !selected.has(i));
      selected.clear();
      lastAnchor = null;
      renderAll();
      commitHistory("delete");
      showToast(t("toast_deleted", {n: count}), null, "ok");
    }

    function copySelected(){
      if(selected.size === 0) return;
      const idxs = Array.from(selected).sort((a,b)=>a-b);
      clipboard = idxs.map(i => clonePageRef(pages[i], true));
      updateToolbar();
      showToast(t("toast_copied", {n: clipboard.length}), null, "info");
    }

    function cutSelected(){
      if(selected.size === 0) return;
      copySelected();
      deleteSelected(); // already commits
      showToast(t("toast_cut", {n: clipboard.length}), null, "info");
    }

    function pasteAfterSelection(){
      if(clipboard.length === 0) return;
      const idxs = Array.from(selected).sort((a,b)=>a-b);
      const insertAt = idxs.length ? (idxs[idxs.length-1] + 1) : pages.length;

      const newItems = clipboard.map(p => clonePageRef(p, true));
      pages.splice(insertAt, 0, ...newItems);

      selected.clear();
      for(let i=insertAt; i<insertAt+newItems.length; i++) selected.add(i);
      lastAnchor = insertAt;

      renderAll();
      commitHistory("paste");
      showToast(t("toast_pasted", {n: newItems.length}), null, "ok");
    }

    function clearWorkspace(){
      pages = [];
      selected.clear();
      lastAnchor = null;
      clipboard = [];
      assets.clear();
      previewPdfBytes = null;
      previewPdfjsDoc = null;
      previewDirty = true;
      renderedPreviewPages.clear();
      previewStack.innerHTML = "";
      renderAll();
      initHistory();
      showToast(t("toast_cleared"), null, "info");
    }

    // -------------------------------------------------------------------------
    // Import (with insertion point)
    // -------------------------------------------------------------------------
    function getInsertIndex(){
      const raw = (insertAfter.value || "").trim();
      if(raw === "") return pages.length; // end
      const n = Number.parseInt(raw, 10);
      if(Number.isNaN(n)) return pages.length;
      return clamp(n, 0, pages.length);
    }

    function normalizeInsertBox(){
      const raw = (insertAfter.value || "").trim();
      if(raw === "") return;
      let n = Number.parseInt(raw, 10);
      if(Number.isNaN(n)) { insertAfter.value = ""; return; }
      n = clamp(n, 0, pages.length);
      insertAfter.value = String(n);
    }

    function isPdfFile(file){
      return !!file && ((file.type || "").toLowerCase() === "application/pdf" || /\.pdf$/i.test(file.name || ""));
    }

    function isImageFile(file){
      return !!file && ((file.type || "").toLowerCase().startsWith("image/") || /\.(jpe?g|png|webp|gif|bmp|svg|tiff?|avif|heic|heif)$/i.test(file.name || ""));
    }

    function isSupportedImportFile(file){
      return isPdfFile(file) || isImageFile(file) || isTextFile(file);
    }

    function baseName(name, fallback="file"){
      return String(name || fallback).replace(/\.[^.]+$/,"") || fallback;
    }

    function uint8FromArrayBuffer(buf){
      return buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    }

    async function readFileAsDataUrl(file){
      return await new Promise((resolve, reject)=>{
        const r = new FileReader();
        r.onload = () => resolve(String(r.result));
        r.onerror = () => reject(r.error || new Error("File read failed"));
        r.readAsDataURL(file);
      });
    }

    function dataUrlToUint8(dataUrl){
      const m = /^data:([^;]+);base64,(.*)$/i.exec(String(dataUrl || ""));
      if(!m) throw new Error("Invalid image data URL");
      const mime = m[1];
      const bin = atob(m[2]);
      const bytes = new Uint8Array(bin.length);
      for(let i=0;i<bin.length;i++) bytes[i] = bin.charCodeAt(i);
      return {mime, bytes};
    }

    async function loadImageFromDataUrl(dataUrl){
      return await new Promise((resolve, reject)=>{
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error("Image format is not supported by this browser."));
        img.src = dataUrl;
      });
    }

    function pageDpiValue(el, fallback=300){
      const n = Number(el?.value || fallback);
      return clamp(Number.isFinite(n) ? n : fallback, 30, 1200);
    }

    function hexToRgbTriplet(hex){
      const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "#ffffff"));
      const n = m ? parseInt(m[1], 16) : 0xffffff;
      return {r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255};
    }

    function drawCanvasBackground(ctx, w, h, hex){
      const c = hexToRgbTriplet(hex || "#ffffff");
      ctx.fillStyle = `rgb(${c.r},${c.g},${c.b})`;
      ctx.fillRect(0,0,w,h);
    }

    async function rasterizeImageToJpeg(dataUrl, targetW, targetH, mode="stretch", quality=0.95, bg="#ffffff"){
      const img = await loadImageFromDataUrl(dataUrl);
      const w = Math.max(1, Math.round(targetW));
      const h = Math.max(1, Math.round(targetH));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d", {alpha:false});
      drawCanvasBackground(ctx, w, h, bg);

      if(mode === "cover"){
        const srcAspect = img.naturalWidth / Math.max(1, img.naturalHeight);
        const dstAspect = w / Math.max(1, h);
        let sx = 0, sy = 0, sw = img.naturalWidth, sh = img.naturalHeight;
        if(srcAspect > dstAspect){
          sw = img.naturalHeight * dstAspect;
          sx = (img.naturalWidth - sw) / 2;
        }else{
          sh = img.naturalWidth / dstAspect;
          sy = (img.naturalHeight - sh) / 2;
        }
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
      }else{
        ctx.drawImage(img, 0, 0, w, h);
      }

      return dataUrlToUint8(canvas.toDataURL("image/jpeg", clamp(Number(quality || 0.95), 0.1, 1)));
    }

    async function makeSourceFromPdfBytes(pdfBytes, name, labelOverride=null){
      const bytes = uint8FromArrayBuffer(pdfBytes);
      const id = uuid();
      const pdfLibDoc = await window.PDFLib.PDFDocument.load(bytes, {ignoreEncryption:false});
      const pdfjsDoc = await openPdf(bytes);
      const pageCount = pdfjsDoc.numPages;
      const label = labelOverride || baseName(name, "document");
      const pageSizes = pdfLibDoc.getPages().map(pg => ({w: pg.getWidth(), h: pg.getHeight()}));
      const src = {id, name, bytes, pdfLib: pdfLibDoc, pdfjs: pdfjsDoc, pageCount, pageSizes};
      const newRefs = [];
      for(let i=0;i<pageCount;i++){
        newRefs.push({id: uuid(), srcId:id, srcPageIndex:i, label, edits: []});
      }
      return {src, refs:newRefs, pageCount, size: bytes.byteLength};
    }

    async function createSingleImagePdfBytes(file, options={}){
      const { PDFDocument, rgb } = window.PDFLib;
      const dpi = clamp(Number(options.dpi || 300), 30, 1200);
      const quality = clamp(Number(options.quality || 0.95), 0.1, 1);
      const bg = options.bg || "#ffffff";
      const fileBytes = new Uint8Array(await file.arrayBuffer());
      const dataUrl = await readFileAsDataUrl(file);
      const img = await loadImageFromDataUrl(dataUrl);
      const wPx = Math.max(1, img.naturalWidth || img.width || 1);
      const hPx = Math.max(1, img.naturalHeight || img.height || 1);
      const pageW = Math.max(1, (wPx / dpi) * 72);
      const pageH = Math.max(1, (hPx / dpi) * 72);

      const pdfDoc = await PDFDocument.create();
      const page = pdfDoc.addPage([pageW, pageH]);
      const c = hexToRgbTriplet(bg);
      page.drawRectangle({x:0, y:0, width:pageW, height:pageH, color: rgb(c.r/255, c.g/255, c.b/255)});

      const mime = (file.type || "").toLowerCase();
      const lowerName = (file.name || "").toLowerCase();
      let embedded;
      if(mime.includes("jpeg") || mime.includes("jpg") || /\.jpe?g$/i.test(lowerName)){
        embedded = await pdfDoc.embedJpg(fileBytes);
      }else if(mime.includes("png") || /\.png$/i.test(lowerName)){
        embedded = await pdfDoc.embedPng(fileBytes);
      }else{
        const rast = await rasterizeImageToJpeg(dataUrl, wPx, hPx, "stretch", quality, bg);
        embedded = await pdfDoc.embedJpg(rast.bytes);
      }

      page.drawImage(embedded, {x:0, y:0, width:pageW, height:pageH});
      pdfDoc.setCreator("Sheng Qi PDF Editor V7 (image import)");
      return await pdfDoc.save({useObjectStreams:true});
    }

    let wipeAfterImport = false;
    async function importFiles(fileList, insertIndex){
      const files = Array.from(fileList || []).filter(isSupportedImportFile);
      const openWipe = wipeAfterImport;
      wipeAfterImport = false;
      // Web pages and spreadsheets have no PDF pages. A batch with any of them opens in the wipe window,
      // where every file keeps its own format.
      if(files.length && (openWipe || files.some(file => isTextFile(file) && !isPdfFile(file) && !isImageFile(file)))){
        await wipeTool.open(files);
        return;
      }
      if(files.length === 0){
        showToast(t("toast_no_pdfs_title"), t("toast_no_pdfs_detail"), "danger");
        return;
      }

      if(!(window.PDFLib && window.pdfjsLib)){
        showToast(t("toast_lib_missing_title"), t("offline"), "danger");
        return;
      }

      const startInsert = clamp(typeof insertIndex === "number" ? insertIndex : pages.length, 0, pages.length);
      let insertAt = startInsert;

      const imported = [];
      let totalInsertedPages = 0;

      for(const file of files){
        try{
          const name = file.name || (isImageFile(file) ? "image" : "document.pdf");
          let bundle;

          if(isPdfFile(file)){
            const bytes = new Uint8Array(await file.arrayBuffer());
            bundle = await makeSourceFromPdfBytes(bytes, name, baseName(name, "document"));
          }else{
            const dpi = pageDpiValue(mainImageDpi, 300);
            const imgPdfBytes = await createSingleImagePdfBytes(file, {dpi, quality:0.98, bg:"#ffffff"});
            bundle = await makeSourceFromPdfBytes(imgPdfBytes, `${baseName(name, "image")}.pdf`, baseName(name, "image"));
          }

          sources.set(bundle.src.id, bundle.src);
          pages.splice(insertAt, 0, ...bundle.refs);
          insertAt += bundle.refs.length;
          totalInsertedPages += bundle.refs.length;
          imported.push({name, pageCount: bundle.pageCount, size: file.size || bundle.size});
        }catch(err){
          console.error("Import failed:", err);
          const msg = (err && err.message) ? err.message : String(err);
          showToast(t("toast_import_failed_title"), `${file.name}: ${msg}`, "danger");
        }
      }

      if(totalInsertedPages){
        selected.clear();
        for(let i=startInsert; i<startInsert+totalInsertedPages; i++) selected.add(i);
        lastAnchor = startInsert;

        renderAll();
        commitHistory("import");
        schedulePreviewMaybe(true);

        const totalPages = imported.reduce((a,b)=>a + b.pageCount, 0);
        const totalBytes = imported.reduce((a,b)=>a + b.size, 0);
        showToast(
          t("toast_imported_title", {n: imported.length}),
          t("toast_imported_detail", {pages: totalPages, bytes: totalBytes}),
          "ok"
        );
      }
    }

    // -------------------------------------------------------------------------
    // Export (original quality)
    // -------------------------------------------------------------------------
    async function buildEditedPdfBytes(preserveStructure = false){
      const { PDFDocument, PDFName, PDFArray, PDFDict, rgb, StandardFonts } = window.PDFLib;
      const source = sources.get(pages[0]?.srcId);
      const fullSource = preserveStructure && source && pages.length === source.pageCount
        && pages.every(page => page.srcId === source.id)
        && new Set(pages.map(page => page.srcPageIndex)).size === source.pageCount;
      if (preserveStructure && !fullSource) {
        for (const id of new Set(pages.map(page => page.srcId))) {
          const form = sources.get(id)?.pdfLib.catalog.lookupMaybe(PDFName.of("AcroForm"), PDFDict);
          if (form?.lookupMaybe(PDFName.of("Fields"), PDFArray)?.size() || form?.has(PDFName.of("XFA"))) {
            throw new Error(t("grayscale_form_layout"));
          }
        }
      }
      const outDoc = fullSource ? await PDFDocument.load(source.bytes, {updateMetadata:false}) : await PDFDocument.create();

      // Standard font for overlays (annotations)
      const font = await outDoc.embedFont(StandardFonts.Helvetica);

      const imageCache = new Map(); // assetId -> embedded image

      // Rasterized text fallback cache (for CJK/emoji or unsupported glyphs in StandardFonts)
      const textRasterCache = new Map(); // key -> {img, w, h} where w/h are in PDF points

      async function embedTextRaster(text, size, colorHex){
        const safeText = String(text || "");
        const safeSize = clamp(Number(size || 16), 6, 300);
        const safeColor = String(colorHex || "#111827");

        const key = `${safeSize}|${safeColor}|${safeText}`;
        if(textRasterCache.has(key)) return textRasterCache.get(key);

        const scale = 4; // higher = sharper (still selectable text is preferred when possible)
        const lines = safeText.replace(/\r\n/g, "\n").split("\n");

        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");

        const fontPx = safeSize * scale;
        const fontStack = "Helvetica, Arial, 'Noto Sans CJK SC', 'PingFang SC', 'Microsoft YaHei', sans-serif";
        ctx.font = `${fontPx}px ${fontStack}`;
        ctx.textBaseline = "top";

        let maxW = 1;
        for(const line of lines){
          maxW = Math.max(maxW, Math.ceil(ctx.measureText(line).width));
        }
        const lineH = fontPx * 1.2;
        const hPx = Math.max(1, Math.ceil(lines.length * lineH));

        canvas.width = Math.max(1, maxW);
        canvas.height = hPx;

        const ctx2 = canvas.getContext("2d");
        ctx2.clearRect(0,0,canvas.width,canvas.height);
        ctx2.font = `${fontPx}px ${fontStack}`;
        ctx2.textBaseline = "top";

        const {r,g,b} = hexToRgb01(safeColor);
        ctx2.fillStyle = `rgb(${Math.round(r*255)},${Math.round(g*255)},${Math.round(b*255)})`;

        for(let i=0;i<lines.length;i++){
          ctx2.fillText(lines[i], 0, i * lineH);
        }

        const dataUrl = canvas.toDataURL("image/png");
        const {bytes} = dataUrlToBytes(dataUrl);
        const img = await outDoc.embedPng(bytes);

        const info = {img, w: canvas.width / scale, h: canvas.height / scale};
        textRasterCache.set(key, info);
        return info;
      }

      function hexToRgb01(hex){
        const m = /^#?([0-9a-f]{6})$/i.exec(String(hex||"").trim());
        if(!m) return {r:0, g:0, b:0};
        const n = parseInt(m[1], 16);
        return {r: ((n>>16)&255)/255, g: ((n>>8)&255)/255, b: (n&255)/255};
      }

      function parsePdfColor(hex, fallback="#000000"){
        const c = hexToRgb01(hex || fallback);
        return rgb(c.r, c.g, c.b);
      }

      function dataUrlToBytes(dataUrl){
        const m = /^data:([^;]+);base64,(.*)$/i.exec(String(dataUrl||""));
        if(!m) throw new Error("Invalid data URL");
        const mime = m[1];
        const b64 = m[2];
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for(let i=0;i<bin.length;i++) bytes[i] = bin.charCodeAt(i);
        return {mime, bytes};
      }

      async function embedAsset(assetId){
        if(imageCache.has(assetId)) return imageCache.get(assetId);
        const asset = assets.get(assetId);
        if(!asset?.dataUrl) throw new Error("Missing image asset.");
        const {mime, bytes} = dataUrlToBytes(asset.dataUrl);
        let img;
        if(mime.toLowerCase().includes("png")) img = await outDoc.embedPng(bytes);
        else img = await outDoc.embedJpg(bytes);
        imageCache.set(assetId, img);
        return img;
      }

      function rectToPdf(it, pageW, pageH){
        const x = clamp(it.x ?? 0, 0, 1) * pageW;
        const yTop = clamp(it.y ?? 0, 0, 1) * pageH;
        const w = clamp(it.w ?? 0, 0, 1) * pageW;
        const h = clamp(it.h ?? 0, 0, 1) * pageH;
        const y = pageH - (yTop + h);
        return {x,y,w,h};
      }


      // ---------------------------------------------------------------------
      // Native PDF Text Replace (experimental)
      // Best-effort: works for many "simple" PDFs where text is stored as literal
      // strings in content streams. If patching fails, we fall back to overlay.
      // ---------------------------------------------------------------------
      function latin1Decode(bytes){
        try{
          return new TextDecoder("latin1").decode(bytes);
        }catch(_){
          let out = "";
          const CHUNK = 0x8000;
          for(let i=0;i<bytes.length;i+=CHUNK){
            out += String.fromCharCode.apply(null, bytes.subarray(i, i+CHUNK));
          }
          return out;
        }
      }

      function latin1Encode(str){
        const bytes = new Uint8Array(str.length);
        for(let i=0;i<str.length;i++){
          bytes[i] = str.charCodeAt(i) & 0xff;
        }
        return bytes;
      }

      function pdfUnescapeLiteral(inner){
        // inner is WITHOUT outer parentheses
        let out = "";
        for(let i=0;i<inner.length;i++){
          const ch = inner[i];
          if(ch !== "\\"){
            out += ch;
            continue;
          }
          if(i === inner.length - 1) break;
          const nxt = inner[++i];

          if(nxt === "n") out += "\n";
          else if(nxt === "r") out += "\r";
          else if(nxt === "t") out += "\t";
          else if(nxt === "b") out += "\b";
          else if(nxt === "f") out += "\f";
          else if(nxt === "\\") out += "\\";
          else if(nxt === "(") out += "(";
          else if(nxt === ")") out += ")";
          else if(/[0-7]/.test(nxt)){
            // Octal escape up to 3 digits
            let oct = nxt;
            if(i+1 < inner.length && /[0-7]/.test(inner[i+1])) oct += inner[++i];
            if(i+1 < inner.length && /[0-7]/.test(inner[i+1])) oct += inner[++i];
            out += String.fromCharCode(parseInt(oct, 8) & 0xff);
          }else{
            // Any other escaped char is taken literally
            out += nxt;
          }
        }
        return out;
      }

      function pdfEscapeLiteral(str){
        return String(str)
          .replace(/\\/g, "\\\\")
          .replace(/\(/g, "\\(")
          .replace(/\)/g, "\\)")
          .replace(/\r/g, "\\r")
          .replace(/\n/g, "\\n")
          .replace(/\t/g, "\\t");
      }

      function scanDisplayStrings(streamStr){
        // Returns list of literal-string tokens used by Tj/TJ, in stream order.
        // Each item: {start,end,decoded}
        const out = [];
        const len = streamStr.length;
        let i = 0;
        let prevTok = null;

        const isWS = (c) => c === " " || c === "\n" || c === "\r" || c === "\t" || c === "\f" || c === "\0";
        const isDelim = (c) => c === "[" || c === "]" || c === "(" || c === ")" || c === "<" || c === ">" || c === "{" || c === "}" || c === "/" || c === "%";

        const skipWS = ()=>{
          while(i < len){
            const c = streamStr[i];
            if(isWS(c)){ i++; continue; }
            if(c === "%"){
              // comment until EOL
              while(i < len && streamStr[i] !== "\n" && streamStr[i] !== "\r") i++;
              continue;
            }
            break;
          }
        };

        const parseWord = ()=>{
          const start = i;
          while(i < len && !isWS(streamStr[i]) && !isDelim(streamStr[i])) i++;
          const value = streamStr.slice(start, i);
          return {type:"word", value};
        };

        const parseLiteralString = ()=>{
          const start = i;
          i++; // skip '('
          let depth = 1;
          while(i < len){
            const c = streamStr[i];
            if(c === "\\"){ i += 2; continue; }
            if(c === "("){ depth++; i++; continue; }
            if(c === ")"){
              depth--;
              i++;
              if(depth === 0) break;
              continue;
            }
            i++;
          }
          const end = i - 1; // index of ')'
          const rawInner = streamStr.slice(start+1, end);
          const decoded = pdfUnescapeLiteral(rawInner);
          return {type:"string", start, end, decoded};
        };

        const skipDict = ()=>{
          // crude: skip from '<<' to '>>'
          i += 2;
          while(i < len){
            if(streamStr[i] === ">" && streamStr[i+1] === ">"){ i += 2; break; }
            if(streamStr[i] === "("){
              // skip literal string inside dict
              parseLiteralString();
              continue;
            }
            i++;
          }
        };

        const skipHexString = ()=>{
          i++; // '<'
          while(i < len){
            if(streamStr[i] === ">"){ i++; break; }
            i++;
          }
        };

        const parseArray = ()=>{
          const start = i;
          i++; // '['
          const strings = [];
          while(i < len){
            skipWS();
            if(i >= len) break;
            const c = streamStr[i];
            if(c === "]"){ i++; break; }
            if(c === "("){
              const st = parseLiteralString();
              strings.push(st);
              continue;
            }
            if(c === "["){
              // nested array - skip
              parseArray();
              continue;
            }
            if(c === "<" && streamStr[i+1] === "<"){
              skipDict();
              continue;
            }
            if(c === "<"){
              skipHexString();
              continue;
            }
            // consume a word/number/name
            if(c === "/"){
              // name
              i++;
              while(i < len && !isWS(streamStr[i]) && !isDelim(streamStr[i])) i++;
              continue;
            }
            parseWord();
          }
          const end = i - 1;
          return {type:"array", start, end, strings};
        };

        while(i < len){
          skipWS();
          if(i >= len) break;
          const c = streamStr[i];

          let tok = null;

          if(c === "("){
            tok = parseLiteralString();
          }else if(c === "["){
            tok = parseArray();
          }else if(c === "<" && streamStr[i+1] === "<"){
            skipDict();
            prevTok = {type:"dict"};
            continue;
          }else if(c === "<"){
            skipHexString();
            prevTok = {type:"hex"};
            continue;
          }else if(c === "/"){
            // name token
            i++;
            while(i < len && !isWS(streamStr[i]) && !isDelim(streamStr[i])) i++;
            prevTok = {type:"name"};
            continue;
          }else{
            tok = parseWord();
          }

          if(tok.type === "word"){
            const op = tok.value;
            if(op === "Tj" && prevTok && prevTok.type === "string"){
              out.push(prevTok);
            }else if(op === "TJ" && prevTok && prevTok.type === "array"){
              for(const st of (prevTok.strings || [])) out.push(st);
            }
          }

          prevTok = tok;
        }

        return out;
      }

      function getStreamBytes(stream){
        try{
          if(stream && typeof stream.getContents === "function") return stream.getContents();
          if(stream && stream.contents) return stream.contents;
          if(stream && stream.content) return stream.content;
        }catch(_){}
        return null;
      }

      function pdfNameString(n){
        if(!n) return "";
        try{
          if(typeof n.asString === "function") return n.asString();
          if(typeof n.decodeText === "function") return n.decodeText();
        }catch(_){}
        return String(n);
      }

      function decodeContentStreamToString(stream){
        try{
          const { PDFName, PDFArray, PDFRef } = window.PDFLib;
          const ctx = outDoc.context;
          const bytes = getStreamBytes(stream);
          if(!bytes) return null;

          // Get Filter(s)
          let filter = stream?.dict?.get?.(PDFName.of("Filter"));
          if(PDFRef && filter instanceof PDFRef) filter = ctx.lookup(filter);

          let filters = [];
          if(filter){
            if(PDFName && filter instanceof PDFName){
              filters = [pdfNameString(filter)];
            }else if(PDFArray && filter instanceof PDFArray){
              for(let i=0;i<filter.size();i++){
                let f = filter.get(i);
                if(PDFRef && f instanceof PDFRef) f = ctx.lookup(f);
                filters.push(pdfNameString(f));
              }
            }else{
              filters = [String(filter)];
            }
          }

          const norm = filters.map(f => f.replace(/^\//,""));

          if(!norm.length){
            return latin1Decode(bytes);
          }

          // Only support FlateDecode here (common for page content streams)
          const onlyFlate = norm.every(f => f === "FlateDecode");
          if(!onlyFlate) return null;

          const inflated = window.pako.inflate(bytes);
          return latin1Decode(inflated);
        }catch(err){
          console.warn("decodeContentStreamToString failed:", err?.message || err);
          return null;
        }
      }

      function replaceNativeTextInStreamString(streamStr, nativeEdits){
        // nativeEdits: [{id,orig,occ,newText}]
        const display = scanDisplayStrings(streamStr);
        const ok = new Set();
        if(!display.length) return {patched: streamStr, ok};

        const replacements = [];

        for(const ne of nativeEdits){
          const id = ne?.id;
          const orig = String(ne?.orig ?? "");
          const occ = Number(ne?.occ ?? 1) || 1;
          const newText = String(ne?.newText ?? "");
          if(!orig || !newText.trim()) continue;

          // Keep this "true" mode ASCII/Latin-only. If the replacement contains higher Unicode,
          // we won't patch bytes safely; we'll let overlay fallback handle it.
          if(/[^\u0000-\u00ff]/.test(newText)) continue;

          let count = 0;
          let found = null;
          for(const tok of display){
            if(tok.decoded === orig){
              count++;
              if(count === occ){
                found = tok;
                break;
              }
            }
          }
          if(!found) continue;

          const newRaw = "(" + pdfEscapeLiteral(newText) + ")";
          replacements.push({start: found.start, end: found.end, newRaw, id});
        }

        if(!replacements.length) return {patched: streamStr, ok};

        // Apply from end to start
        replacements.sort((a,b)=>b.start-a.start);
        let patched = streamStr;
        for(const r of replacements){
          patched = patched.slice(0, r.start) + r.newRaw + patched.slice(r.end+1);
          ok.add(r.id);
        }

        return {patched, ok};
      }

      function patchNativeTextOnPage(outPage, nativeEdits){
        const ok = new Set();
        try{
          const { PDFName, PDFArray, PDFRef } = window.PDFLib;
          if(!PDFName || !outPage?.node) return ok;

          const ctx = outDoc.context;
          const contentsKey = PDFName.of("Contents");
          const contentsObj = outPage.node.get(contentsKey);
          if(!contentsObj) return ok;

          // Collect content stream refs in order
          const refs = [];
          const streams = [];

          const collect = (obj)=>{
            if(!obj) return;
            if(PDFRef && obj instanceof PDFRef){
              const looked = ctx.lookup(obj);
              if(PDFArray && looked instanceof PDFArray){
                for(let i=0;i<looked.size();i++) collect(looked.get(i));
              }else{
                refs.push(obj);
                streams.push(looked);
              }
              return;
            }
            if(PDFArray && obj instanceof PDFArray){
              for(let i=0;i<obj.size();i++) collect(obj.get(i));
              return;
            }
            // Direct stream object (rare in parsed PDFs) — register it so we can reference it
            const ref = ctx.register(obj);
            refs.push(ref);
            streams.push(obj);
          };

          collect(contentsObj);
          if(!streams.length) return ok;

          // Decode each stream (best-effort)
          const decoded = streams.map(st => decodeContentStreamToString(st));
          const displayByStream = decoded.map(str => (typeof str === "string" ? scanDisplayStrings(str) : []));
          const globalTokens = [];
          for(let si=0; si<displayByStream.length; si++){
            for(const tok of displayByStream[si]){
              globalTokens.push({si, tok});
            }
          }

          // Decide which exact token each edit refers to (by orig + occurrence)
          const repsByStream = new Map();
          for(const ne of nativeEdits){
            const id = ne?.id;
            const orig = String(ne?.orig ?? "");
            const occ = Number(ne?.occ ?? 1) || 1;
            const newText = String(ne?.newText ?? "");
            if(!id || !orig || !newText.trim()) continue;
            if(/[^\u0000-\u00ff]/.test(newText)) continue; // only latin1 safe

            let count = 0;
            let chosen = null;
            for(const g of globalTokens){
              if(g.tok.decoded === orig){
                count++;
                if(count === occ){ chosen = g; break; }
              }
            }
            if(!chosen) continue;

            const entry = {start: chosen.tok.start, end: chosen.tok.end, newRaw: "(" + pdfEscapeLiteral(newText) + ")", id};
            const arr = repsByStream.get(chosen.si) || [];
            arr.push(entry);
            repsByStream.set(chosen.si, arr);
          }

          if(!repsByStream.size) return ok;

          // Apply replacements within each stream and rebuild Contents array
          const newRefs = [];
          for(let si=0; si<streams.length; si++){
            const r = refs[si];
            const str = decoded[si];
            const reps = repsByStream.get(si);

            if(!reps || typeof str !== "string"){
              newRefs.push(r);
              continue;
            }

            reps.sort((a,b)=>b.start-a.start);
            let patched = str;
            for(const rep of reps){
              patched = patched.slice(0, rep.start) + rep.newRaw + patched.slice(rep.end+1);
              ok.add(rep.id);
            }

            const bytes = latin1Encode(patched);
            const newStream = outDoc.context.flateStream(bytes);
            const newRef = outDoc.context.register(newStream);
            newRefs.push(newRef);
          }

          if(newRefs.length === 1){
            outPage.node.set(contentsKey, newRefs[0]);
          }else{
            outPage.node.set(contentsKey, outDoc.context.obj(newRefs));
          }
        }catch(err){
          console.warn("patchNativeTextOnPage failed:", err?.message || err);
        }
        return ok;
      }


      async function applyEdits(outPage, pageRef){
        const edits = pageRef.edits || [];
        if(!edits.length) return;

        // 1) Try native text replacement first (experimental)
        const nativeEdits = edits.filter(e => e && e.type === "nativeText");
        const nativeOkIds = nativeEdits.length ? patchNativeTextOnPage(outPage, nativeEdits) : new Set();

        const { width: pageW, height: pageH } = outPage.getSize();

        for(const it of edits){
          if(!it || !it.type) continue;

          const type = String(it.type);

          if(type === "highlight"){
            const {x,y,w,h} = rectToPdf(it, pageW, pageH);
            outPage.drawRectangle({
              x, y, width: w, height: h,
              color: parsePdfColor(it.color, "#ffeb3b"),
              opacity: clamp(Number(it.opacity ?? 0.35), 0, 1),
              borderWidth: 0
            });
            continue;
          }

          if(type === "whiteout"){
            const {x,y,w,h} = rectToPdf(it, pageW, pageH);
            outPage.drawRectangle({
              x, y, width: w, height: h,
              color: rgb(1,1,1),
              opacity: clamp(Number(it.opacity ?? 1), 0, 1),
              borderWidth: 0
            });
            continue;
          }

          if(type === "box"){
            const {x,y,w,h} = rectToPdf(it, pageW, pageH);
            outPage.drawRectangle({
              x, y, width: w, height: h,
              borderColor: parsePdfColor(it.color, "#7dd3fc"),
              borderWidth: clamp(Number(it.width ?? 2), 0.2, 64),
              borderOpacity: clamp(Number(it.opacity ?? 1), 0, 1),
              opacity: clamp(Number(it.opacity ?? 1), 0, 1)
            });
            continue;
          }

          if(type === "pen"){
            const pts = Array.isArray(it.points) ? it.points : [];
            if(pts.length < 2) continue;
            const col = parsePdfColor(it.color, "#7dd3fc");
            const thick = clamp(Number(it.width ?? 2), 0.2, 64);
            const op = clamp(Number(it.opacity ?? 1), 0, 1);
            for(let i=1;i<pts.length;i++){
              const a = pts[i-1], b = pts[i];
              const ax = clamp(a.x ?? 0, 0, 1) * pageW;
              const ay = pageH - clamp(a.y ?? 0, 0, 1) * pageH;
              const bx = clamp(b.x ?? 0, 0, 1) * pageW;
              const by = pageH - clamp(b.y ?? 0, 0, 1) * pageH;
              outPage.drawLine({ start:{x:ax,y:ay}, end:{x:bx,y:by}, thickness: thick, color: col, opacity: op });
            }
            continue;
          }

          if(type === "text"){
            const x = clamp(it.x ?? 0, 0, 1) * pageW;
            const yTop = clamp(it.y ?? 0, 0, 1) * pageH;
            const size = clamp(Number(it.size ?? 16), 6, 300);
            const op = clamp(Number(it.opacity ?? 1), 0, 1);
            const rawText = String(it.text ?? "");
            if(!rawText.trim()) continue;

            const lines = rawText.replace(/\r\n/g,"\n").split("\n");
            const lineH = size * 1.2;

            // Heuristic: if the text includes non-Latin-1 chars, rasterize so CJK/emoji render correctly offline.
            const needsRaster = /[^\u0000-\u00ff]/.test(rawText);

            if(!needsRaster){
              const color = parsePdfColor(it.color, "#111827");
              let y = pageH - yTop - size; // baseline-ish
              try{
                for(const line of lines){
                  outPage.drawText(line, { x, y, size, font, color, opacity: op });
                  y -= lineH;
                }
                continue;
              }catch(err){
                // Fall back to raster (unsupported glyphs/encoding in StandardFonts)
                console.warn("Text drawText failed, using raster fallback:", err?.message || err);
              }
            }

            // Raster fallback via canvas -> PNG -> embedPng (supports CJK/emoji using system fonts)
            try{
              const {img, w, h} = await embedTextRaster(rawText, size, it.color || "#111827");
              const y = clamp(pageH - yTop - h, 0, pageH - h);
              outPage.drawImage(img, { x, y, width: w, height: h, opacity: op });
            }catch(err){
              console.warn("Text raster fallback failed:", err?.message || err);
            }
            continue;
          }

          if(type === "image" || type === "signature"){
            const assetId = it.assetId;
            if(!assetId) continue;
            const img = await embedAsset(assetId);
            const {x,y,w,h} = rectToPdf(it, pageW, pageH);
            const op = clamp(Number(it.opacity ?? 1), 0, 1);
            outPage.drawImage(img, { x, y, width: w, height: h, opacity: op });
            continue;
          }
        }
      }

      if (fullSource) {
        const originals = outDoc.getPages();
        const ordered = pages.map(page => originals[page.srcPageIndex]);
        if (ordered.some((page, index) => page !== originals[index])) {
          const rootRef = outDoc.catalog.get(PDFName.of("Pages"));
          const root = outDoc.catalog.Pages();
          for (const page of ordered) {
            for (const key of ["Resources", "MediaBox", "CropBox", "Rotate"]) {
              const entry = PDFName.of(key);
              const inherited = page.node.getInheritableAttribute(entry);
              if (inherited) page.node.set(entry, inherited);
            }
          }
          for (const page of ordered) page.node.setParent(rootRef);
          root.set(PDFName.of("Kids"), outDoc.context.obj(ordered.map(page => page.ref)));
          root.set(PDFName.of("Count"), outDoc.context.obj(ordered.length));
        }
        for (let index = 0; index < ordered.length; index++) await applyEdits(ordered[index], pages[index]);
        return outDoc.save({useObjectStreams:true, updateFieldAppearances:false});
      }

      for(let i=0; i<pages.length; ){
        const srcId = pages[i].srcId;
        const src = sources.get(srcId);
        if(!src) throw new Error("Missing source document for a page.");

        let j = i;
        const idxs = [];
        while(j < pages.length && pages[j].srcId === srcId){
          idxs.push(pages[j].srcPageIndex);
          j++;
        }

        const copied = await outDoc.copyPages(src.pdfLib, idxs);
        for(let k=0; k<copied.length; k++){
          const outPage = copied[k];
          outDoc.addPage(outPage);
          await applyEdits(outPage, pages[i + k]);
        }

        i = j;
      }

      outDoc.setCreator("Sheng Qi PDF Editor V7 (pdf-lib)");
      return await outDoc.save({useObjectStreams:true});
    }


    async function exportPdf(){
      if(!pages.length) return;
      if(!(window.PDFLib && window.pdfjsLib)){
        showToast(t("toast_lib_missing_title"), t("offline"), "danger");
        return;
      }

      btnExport.disabled = true;
      const oldLabel = lblExport.textContent;
      lblExport.textContent = t("exporting");

      try{
        const pdfBytes = await buildEditedPdfBytes();
        const name = `edited_${new Date().toISOString().slice(0,10)}.pdf`;
        await downloadPdf(pdfBytes, name);
        if (!isAndroid) showToast(t("toast_exported"), name, "ok");
      }catch(err){
        console.error(err);
        showToast(t("toast_export_failed"), (err && err.message) ? err.message : String(err), "danger");
      }finally{
        lblExport.textContent = oldLabel;
        btnExport.disabled = pages.length === 0;
      }
    }

    const wipeTool = createWipeTool({ t, showToast, isAndroid, openPdf, downloadFile,
      workspaceBytes: () => pages.length ? buildEditedPdfBytes() : null,
      pdfBytes: async (file) => isPdfFile(file) ? new Uint8Array(await file.arrayBuffer())
        : isImageFile(file) ? createSingleImagePdfBytes(file, {dpi:pageDpiValue(mainImageDpi, 300), quality:0.98, bg:"#ffffff"}) : null,
    });

    let grayscaleBusy = false;

    async function exportGrayscale(confirmed = false) {
      if (!pages.length || grayscaleBusy || (!confirmed && !window.confirm(t("grayscale_confirm")))) return;
      grayscaleBusy = true;
      $("#app").inert = true;
      const previous = lblExport.textContent;
      btnExport.disabled = true;
      lblExport.textContent = t("exporting");
      try {
        const pdf = await window.PDFLib.PDFDocument.load(await buildEditedPdfBytes(true), {updateMetadata:false});
        const partial = await grayscalePdf(pdf);
        const name = `grayscale_${new Date().toISOString().slice(0, 10)}.pdf`;
        await downloadPdf(await pdf.save({updateFieldAppearances:false}), name);
        if (partial || !isAndroid) showToast(t("toast_exported"), partial ? t("grayscale_partial") : name, partial ? "info" : "ok");
      } catch (error) {
        showToast(t("toast_export_failed"), error.message, "danger");
      } finally {
        grayscaleBusy = false;
        $("#app").inert = false;
        lblExport.textContent = previous;
        btnExport.disabled = !pages.length;
      }
    }

    // -------------------------------------------------------------------------
    // Preview (lazy render; avoids re-building PDF on zoom changes)
    // -------------------------------------------------------------------------
    const schedulePreviewUpdate = debounce(async () => {
      if(!pages.length) return;
      if(!tabPreview.classList.contains("active")) return;
      if(!(window.PDFLib && window.pdfjsLib)) return;

      const token = ++previewRenderToken;

      try{
        if(previewDirty || !previewPdfBytes || !previewPdfjsDoc){
          previewStatus.textContent = t("status_building");
          previewPdfBytes = await buildEditedPdfBytes();
          if(token !== previewRenderToken) return;

          previewStatus.textContent = t("status_rendering");
          if(previewPdfjsDoc?.destroy) { try{ await previewPdfjsDoc.destroy(); }catch(_){ } }
          previewPdfjsDoc = await openPdf(previewPdfBytes);
          if(token !== previewRenderToken) return;

          previewDirty = false;
        }else{
          previewStatus.textContent = t("status_rendering");
        }

        await renderPreviewPdfLazy(previewPdfjsDoc, token);
        if(token !== previewRenderToken) return;

        previewStatus.textContent = t("status_up_to_date");
      }catch(err){
        console.error(err);
        previewStatus.textContent = t("status_failed");
        showToast(t("toast_preview_failed"), (err && err.message) ? err.message : String(err), "danger");
      }
    }, 300);

    function schedulePreviewMaybe(force=false){
      if(!pages.length) return;
      if(!tabPreview.classList.contains("active")) return;
      if(!autoPreview.checked && !force) return;
      schedulePreviewUpdate();
    }

    function resetPreviewObserver(){
      if(previewObserver){
        try{ previewObserver.disconnect(); }catch(_){ }
      }
      renderedPreviewPages.clear();

      if(!("IntersectionObserver" in window)){
        previewObserver = null;
        return;
      }

      previewObserver = new IntersectionObserver((entries)=>{
        for(const entry of entries){
          if(entry.isIntersecting){
            const el = entry.target;
            const pageNum = Number(el.dataset.pageNum);
            if(!pageNum || renderedPreviewPages.has(pageNum)) continue;
            renderedPreviewPages.add(pageNum);
            renderOnePreviewPage(pageNum, el).catch(()=>{});
          }
        }
      }, {root: previewBody, threshold: 0.10});
    }

    async function renderPreviewPdfLazy(pdfDoc, token){
      previewStack.innerHTML = "";
      resetPreviewObserver();

      const total = pdfDoc.numPages;
      const zoom = Number(zoomRange.value) / 100;

      // Create placeholders
      const frag = document.createDocumentFragment();
      for(let pageNum=1; pageNum<=total; pageNum++){
        if(token !== previewRenderToken) return;

        const wrap = document.createElement("div");
        wrap.className = "preview-page";
        wrap.dataset.pageNum = String(pageNum);

        const canvas = document.createElement("canvas");
        canvas.dataset.canvasFor = String(pageNum);
        wrap.appendChild(canvas);

        const head = document.createElement("div");
        head.className = "phead";
        head.innerHTML = (lang==="zh")
          ? `<span>第 ${pageNum} / ${total} 页</span><span style="font-family:var(--mono);">缩放 ${Math.round(zoom*100)}%</span>`
          : `<span>Page ${pageNum} / ${total}</span><span style="font-family:var(--mono);">zoom ${Math.round(zoom*100)}%</span>`;
        wrap.appendChild(head);

        frag.appendChild(wrap);
      }
      previewStack.appendChild(frag);

      // Observe & render visible ones
      if(previewObserver){
        $$(".preview-page", previewStack).forEach(el => previewObserver.observe(el));
      }else{
        // Fallback: render first few synchronously
        const first = Math.min(6, total);
        for(let p=1; p<=first; p++){
          const el = $(`.preview-page[data-page-num="${p}"]`, previewStack);
          if(el) await renderOnePreviewPage(p, el);
        }
      }
    }

    async function renderOnePreviewPage(pageNum, wrapEl){
      const token = previewRenderToken;
      const pdfDoc = previewPdfjsDoc;
      if(!pdfDoc) return;
      if(token !== previewRenderToken) return;

      const canvas = $("canvas", wrapEl);
      if(!canvas) return;

      try{
        const page = await pdfDoc.getPage(pageNum);
        if(token !== previewRenderToken) return;

        const zoom = Number(zoomRange.value) / 100;
        const maxWidth = Math.min(720, previewBody.clientWidth - 28);

        const viewport = page.getViewport({scale: 1});
        const scale = (maxWidth / viewport.width) * zoom;
        const vp = page.getViewport({scale});

        const ctx = canvas.getContext("2d", {alpha:false});
        canvas.width = Math.floor(vp.width);
        canvas.height = Math.floor(vp.height);

        await page.render({canvasContext: ctx, viewport: vp}).promise;
      }catch(err){
        console.warn("Preview render failed for page", pageNum, err);
      }
    }


    // -------------------------------------------------------------------------
    // Page editor (annotations / highlights / signatures / overlay edits)
    // -------------------------------------------------------------------------
    let editorOpen = false;
    let editorIndex = null;      // index in `pages`
    let editorPageId = null;     // stable id to survive undo/redo
    let editorPdfjsPage = null;  // PDF.js page proxy
    let editorViewport = null;   // PDF.js viewport at current editor scale
    let editorTextItems = [];   // extracted text items for native text replace
    let editorTextBuildToken = 0;
    let editorFitScale = 1;
    let editorScale = 1;
    let editorOutputScale = 1;

    let editorTool = "select"; // select | text | highlight | pen | whiteout | box | image | sign

    // Tool-specific property memory (prevents e.g. "Whiteout" color carrying into Text)
    const editorToolPrefs = {
      text:     { color:"#111827", opacity:100, width:4, fontSize:16 },
      nativeText:{ color:"#111827", opacity:100, width:4, fontSize:16 },
      highlight:{ color:"#ffeb3b", opacity:35,  width:4, fontSize:16 },
      pen:      { color:"#7dd3fc", opacity:100, width:4, fontSize:16 },
      box:      { color:"#7dd3fc", opacity:100, width:4, fontSize:16 },
      whiteout: { color:"#ffffff", opacity:100, width:4, fontSize:16 },
    };
    let tempRect = null;       // {tool, x0,y0,x1,y1} in normalized coords (top-left origin)
    let penStroke = null;      // {points: [{x,y}...]} normalized
    let editorSelectedId = null;
    let dragState = null;      // {mode:"move"|"resize", handle, startX,startY, orig:{...}}
    let pendingAsset = null;   // {type:"image"|"signature", assetId, aspect}
    let skipTextClickOnce = false;
    let textTap = null; // {tool, x,y,xN,yN, pointerId}

    const HANDLE_SIZE = 8;     // px (CSS pixels)

    const editorCanvasScroll = $("#editorCanvasScroll");
    const editorStage = $("#editorStage");

    function isEditorOpen(){ return editorOpen && editorModal.classList.contains("show"); }

    function getCurrentPageRef(){
      if(editorIndex == null) return null;
      return pages[editorIndex] || null;
    }

    function ensureEditsArray(pageRef){
      if(!pageRef) return [];
      if(!Array.isArray(pageRef.edits)) pageRef.edits = [];
      return pageRef.edits;
    }

    function openEditorForSelection(){
      if(selected.size !== 1){
        showToast((lang==="zh") ? "请选择 1 页再编辑" : "Select exactly 1 page to edit", null, "info");
        return;
      }
      const idx = Array.from(selected)[0];
      openEditor(idx);
    }

    let editorTrigger, signatureTrigger;

    function trapDialogFocus(event, modal) {
      if (event.key !== "Tab") return false;
      const stops = $$("button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), a[href]", modal)
        .filter(element => element.getClientRects().length);
      if (!stops.length) return false;
      const first = stops[0], last = stops[stops.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
      return true;
    }

    async function openEditor(idx){
      if(!(window.PDFLib && window.pdfjsLib)){
        showToast(t("toast_lib_missing_title"), t("offline"), "danger");
        return;
      }
      if(idx == null || idx < 0 || idx >= pages.length) return;

      editorTrigger = document.activeElement;
      editorOpen = true;
      editorIndex = idx;
      editorPageId = pages[idx].id;

      // Reset transient state
      editorSelectedId = null;
      dragState = null;
      tempRect = null;
      penStroke = null;
      pendingAsset = pendingAsset && pendingAsset.type === "signature" ? pendingAsset : null; // keep signature if any
      hideFloatingText(true);

      // Show modal
      editorModal.classList.add("show");
      editorModal.setAttribute("aria-hidden","false");
      $("#app").inert = true;
      editorClose.focus({preventScroll: true});

      // Prevent background scrolling
      document.body.style.overflow = "hidden";

      // Default tool
      setEditorTool("select");

      await renderEditorPage();
      updateEditorUi();
    }

    function closeEditor(){
      if(!isEditorOpen()) return;
      if (sigModal.classList.contains("show")) closeSigModal();
      hideFloatingText(true);
      editorModal.classList.remove("show");
      editorModal.setAttribute("aria-hidden","true");
      $("#app").inert = false;
      document.body.style.overflow = "";
      editorOpen = false;
      editorIndex = null;
      editorPageId = null;
      editorPdfjsPage = null;
      editorViewport = null;
      editorSelectedId = null;
      dragState = null;
      tempRect = null;
      penStroke = null;
      // Refresh grid so edit-dot state is accurate
      renderAll();
      const card = editorTrigger?.dataset.pageId;
      const focus = card ? $$(".page-card", pagesGrid).find(element => element.dataset.pageId === card) : editorTrigger;
      if (focus?.isConnected && !focus.disabled) focus.focus({preventScroll: true});
      else btnImport.focus({preventScroll: true});
    }

    function syncEditorAfterHistory(){
      if(!isEditorOpen()) return;
      const idx = pages.findIndex(p => p.id === editorPageId);
      if(idx < 0){
        closeEditor();
        return;
      }
      editorIndex = idx;
      renderEditorPage().then(()=> updateEditorUi());
    }

    function setEditorTool(tool){
      // Save current sliders for the previous tool (prevents Text inheriting Whiteout's white color, etc.)
      try{
        if(editorTool && editorTool !== tool){
          const st = editorToolPrefs[editorTool] || (editorToolPrefs[editorTool] = {});
          st.color = propColor.value;
          st.opacity = Number(propOpacity.value);
          st.width = Number(propWidth.value);
          st.fontSize = Number(propFontSize.value);
        }
      }catch(_){}

      editorTool = tool;

      const tools = [
        ["select", toolSelect],
        ["text", toolText],
        ["nativeText", toolNativeText],
        ["highlight", toolHighlight],
        ["pen", toolPen],
        ["whiteout", toolWhiteout],
        ["box", toolBox],
        ["image", toolImage],
        ["sign", toolSign],
      ];
      for(const [name, el] of tools){
        el.classList.toggle("active", name === tool);
      }

      // Restore saved prefs for this tool (if any)
      const pref = editorToolPrefs[tool];
      if(pref){
        if(pref.color) propColor.value = pref.color;
        if(Number.isFinite(pref.opacity)) propOpacity.value = String(pref.opacity);
        if(Number.isFinite(pref.width)) propWidth.value = String(pref.width);
        if(Number.isFinite(pref.fontSize)) propFontSize.value = String(pref.fontSize);
      }

      // Cursor hint
      editOverlayCanvas.style.cursor = (tool === "select") ? "default" : "crosshair";

      updatePropLabels();
      scheduleEditorOverlayDraw();
    }

    function updatePropLabels(){
      propOpacityLabel.textContent = `${propOpacity.value}%`;
      propWidthLabel.textContent = `${propWidth.value}`;
      propFontSizeLabel.textContent = `${propFontSize.value}`;
    }

    function showSigModal(){
      signatureTrigger = document.activeElement;
      sigModal.classList.add("show");
      sigModal.setAttribute("aria-hidden","false");
      editorModal.inert = true;
      sigClear.focus({preventScroll: true});
      // Reset signature pad
      resizeSigCanvas();
      clearSigCanvas();
    }

    function closeSigModal(){
      sigModal.classList.remove("show");
      sigModal.setAttribute("aria-hidden","true");
      editorModal.inert = false;
      signatureTrigger?.focus({preventScroll: true});
    }

    let sigDrawing = false;
    let sigHasInk = false;
    let sigLast = null;

    function resizeSigCanvas(){
      // Fit canvas to its displayed size for crisp lines
      const rect = sigCanvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      sigCanvas.width = Math.max(1, Math.floor(rect.width * dpr));
      sigCanvas.height = Math.max(1, Math.floor(rect.height * dpr));
      const ctx = sigCanvas.getContext("2d");
      ctx.setTransform(dpr,0,0,dpr,0,0);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(231,236,243,.95)";
      ctx.fillStyle = "rgba(0,0,0,0)";
    }

    function clearSigCanvas(){
      const ctx = sigCanvas.getContext("2d");
      const rect = sigCanvas.getBoundingClientRect();
      ctx.clearRect(0,0,rect.width,rect.height);
      sigHasInk = false;
      sigLast = null;
    }

    function sigPointFromEvent(e){
      const rect = sigCanvas.getBoundingClientRect();
      const x = (e.clientX - rect.left);
      const y = (e.clientY - rect.top);
      return {x, y};
    }

    sigCanvas.addEventListener("pointerdown", (e)=>{
      if(!sigModal.classList.contains("show")) return;
      sigCanvas.setPointerCapture(e.pointerId);
      sigDrawing = true;
      const p = sigPointFromEvent(e);
      sigLast = p;
      sigHasInk = true;
    });
    sigCanvas.addEventListener("pointermove", (e)=>{
      if(!sigDrawing) return;
      const ctx = sigCanvas.getContext("2d");
      const p = sigPointFromEvent(e);
      if(sigLast){
        ctx.beginPath();
        ctx.moveTo(sigLast.x, sigLast.y);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
      sigLast = p;
    });
    ["pointerup","pointercancel","pointerout","pointerleave"].forEach(type=>{
      sigCanvas.addEventListener(type, ()=>{
        sigDrawing = false;
        sigLast = null;
      });
    });

    sigClear.addEventListener("click", clearSigCanvas);
    sigCancel.addEventListener("click", ()=>{
      closeSigModal();
    });
    sigBackdrop.addEventListener("click", closeSigModal);

    sigSave.addEventListener("click", ()=>{
      if(!sigHasInk){
        showToast((lang==="zh") ? "请先签名" : "Draw a signature first", null, "info");
        return;
      }
      const dataUrl = sigCanvas.toDataURL("image/png");
      const assetId = uuid();
      assets.set(assetId, {dataUrl, mime:"image/png"});
      // default aspect from the canvas display
      const rect = sigCanvas.getBoundingClientRect();
      const aspect = rect.width / Math.max(1, rect.height);
      pendingAsset = {type:"signature", assetId, aspect: (Number.isFinite(aspect) && aspect>0) ? aspect : 3.0};
      closeSigModal();
      setEditorTool("sign");
      showToast((lang==="zh") ? "已保存签名：在页面上拖拽放置" : "Signature saved: drag on the page to place", null, "ok");
    });

    function updateEditorUi(){
      const pageRef = getCurrentPageRef();
      if(!pageRef) return;

      const n = pages.length;
      const pageNum = editorIndex + 1;

      editorPageMeta.textContent = (lang==="zh")
        ? `第 ${pageNum} 页 / 共 ${n} 页`
        : `Page ${pageNum} / ${n}`;

      // Show badge if this page has edits
      const edits = ensureEditsArray(pageRef);
      editorDirtyBadge.style.display = edits.length ? "inline-flex" : "none";

      btnClearEdits.disabled = edits.length === 0;
      btnDelItem.disabled = !editorSelectedId;

      // Help text is localized via i18n
      updatePropLabels();
    }



    // Build text items for "PDF Text" (native replace) tool
    async function buildEditorTextItems(){
      editorTextItems = [];
      if(!editorPdfjsPage || !editorViewport || !window.pdfjsLib) return;
      const token = ++editorTextBuildToken;
      try{
        const tc = await editorPdfjsPage.getTextContent({disableCombineTextItems:false});
        if(token !== editorTextBuildToken) return;
        const vp = editorViewport;
        const W = vp.width || 1;
        const H = vp.height || 1;
        const counts = new Map();
        const Util = window.pdfjsLib.Util;
        for(const item of (tc.items || [])){
          if(!item || !item.str) continue;
          const str = String(item.str);
          if(!str.trim()) continue;
          // transform into viewport (CSS px) space
          let tx;
          try{
            tx = Util.transform(vp.transform, item.transform);
          }catch(_){
            tx = item.transform;
          }
          const x = tx[4];
          const y = tx[5];
          // Estimate font height from transform
          const fontHeight = Math.max(1, Math.hypot(tx[2], tx[3]));
          const height = fontHeight;
          const width = Math.max(1, (item.width || 0) * vp.scale);
          const top = y - height;

          const xN = clamp(x / W, 0, 1);
          const yN = clamp(top / H, 0, 1);
          const wN = clamp(width / W, 0, 1);
          const hN = clamp(height / H, 0, 1);

          const occ = (counts.get(str) || 0) + 1;
          counts.set(str, occ);

          editorTextItems.push({
            str,
            occ,
            x: xN,
            y: yN,
            w: wN,
            h: hN,
            // store px too for quick use
            px: x,
            py: top,
            pw: width,
            ph: height
          });
        }
      }catch(err){
        console.warn("buildEditorTextItems failed:", err?.message || err);
        editorTextItems = [];
      }
    }

    function hitTestTextItem(px, py){
      // px/py are CSS pixels in the overlay canvas coordinate space
      if(!editorViewport) return null;
      const W = editorViewport.width || 1;
      const H = editorViewport.height || 1;
      const xN = clamp(px / W, 0, 1);
      const yN = clamp(py / H, 0, 1);

      // Find the smallest bbox that contains the point (more precise)
      let best = null;
      let bestArea = Infinity;
      for(const it of editorTextItems){
        const x0 = it.x, y0 = it.y, x1 = it.x + it.w, y1 = it.y + it.h;
        if(xN >= x0 && xN <= x1 && yN >= y0 && yN <= y1){
          const area = (it.w * it.h) || 1e9;
          if(area < bestArea){
            bestArea = area;
            best = it;
          }
        }
      }
      return best;
    }

    function showNativeTextEditorAtPoint(p, existing=null){
      // p from canvasPoint()
      if(!editorTextItems.length){
        showToast((lang==="zh") ? "未检测到可编辑文字（该PDF可能是扫描件/图片）" : "No selectable text detected (may be a scanned/image PDF).", null, "info");
        return;
      }

      const hit = hitTestTextItem(p.x, p.y);
      if(!hit){
        showToast((lang==="zh") ? "这里没有检测到文字" : "No text detected here.", null, "info");
        return;
      }

      const W = editorViewport?.width || 1;
      const H = editorViewport?.height || 1;

      // Use bbox top-left as anchor for the editor
      const xPx = hit.x * W;
      const yPx = hit.y * H;

      // Prefill with existing edit or original string
      const existingObj = existing
        ? { id: existing.id, text: existing.newText || "", color: existing.color, size: existing.size, opacity: existing.opacity }
        : { text: hit.str };

      showFloatingTextAt(xPx, yPx, hit.x, hit.y, existingObj);

      // Mark as native mode + store metadata for export patching
      floatingText.dataset.native = "1";
      floatingText.dataset.orig = hit.str;
      floatingText.dataset.occ = String(hit.occ || 1);
      floatingText.dataset.bx = String(hit.x);
      floatingText.dataset.by = String(hit.y);
      floatingText.dataset.bw = String(hit.w);
      floatingText.dataset.bh = String(hit.h);

      // Make it obvious this is a replace action
      floatingText.placeholder = (lang==="zh") ? "替换为…" : "Replace with…";
    }

    // Render base PDF page into editPdfCanvas
    async function renderEditorPage(){
      const pageRef = getCurrentPageRef();
      if(!pageRef) return;

      const src = sources.get(pageRef.srcId);
      if(!src?.pdfjs) return;

      const token = Date.now();
      editorRenderToken = token;

      editorPdfjsPage = await src.pdfjs.getPage(pageRef.srcPageIndex + 1);

      // Fit scale based on visible area
      const baseVp = editorPdfjsPage.getViewport({scale: 1});
      const pad = 40;
      const maxW = Math.max(260, (editorCanvasScroll?.clientWidth || 900) - pad);
      const maxH = Math.max(260, (editorCanvasScroll?.clientHeight || 700) - pad);
      editorFitScale = Math.min(maxW / baseVp.width, maxH / baseVp.height);

      const zoom = Number(editorZoomRange.value || 110) / 100;
      editorScale = editorFitScale * zoom;

      editorViewport = editorPdfjsPage.getViewport({scale: editorScale});
      editorOutputScale = window.devicePixelRatio || 1;

      const canvas = editPdfCanvas;
      const ctx = canvas.getContext("2d", {alpha:false});

      canvas.width = Math.floor(editorViewport.width * editorOutputScale);
      canvas.height = Math.floor(editorViewport.height * editorOutputScale);
      canvas.style.width = `${Math.floor(editorViewport.width)}px`;
      canvas.style.height = `${Math.floor(editorViewport.height)}px`;

      const transform = editorOutputScale !== 1 ? [editorOutputScale,0,0,editorOutputScale,0,0] : null;

      // Render PDF
      await editorPdfjsPage.render({canvasContext: ctx, viewport: editorViewport, transform}).promise;

      // Match overlay canvas to base canvas
      editOverlayCanvas.width = canvas.width;
      editOverlayCanvas.height = canvas.height;
      editOverlayCanvas.style.width = canvas.style.width;
      editOverlayCanvas.style.height = canvas.style.height;

      // Floating text positioning needs stage dimensions
      editorStage.style.width = canvas.style.width;
      editorStage.style.height = canvas.style.height;

      // Build text hit-map for native PDF text replacement (best-effort)
      try{ await buildEditorTextItems(); }catch(err){ console.warn("Text map build failed", err); editorTextItems = []; }


      // Update zoom label
      editorZoomLabel.textContent = `${editorZoomRange.value}%`;

      scheduleEditorOverlayDraw();
    }

    let editorOverlayQueued = false;
    let editorRenderToken = 0;

    function scheduleEditorOverlayDraw(){
      if(editorOverlayQueued) return;
      editorOverlayQueued = true;
      requestAnimationFrame(()=>{
        editorOverlayQueued = false;
        drawEditorOverlay();
      });
    }

    function clearOverlay(){
      const ctx = editOverlayCanvas.getContext("2d");
      ctx.setTransform(editorOutputScale,0,0,editorOutputScale,0,0);
      ctx.clearRect(0,0, editorViewport?.width || 0, editorViewport?.height || 0);
    }

    function normToPx(xNorm, yNorm){
      return {
        x: (xNorm || 0) * (editorViewport?.width || 1),
        y: (yNorm || 0) * (editorViewport?.height || 1),
      };
    }

    function editBoundsPx(it){
      const W = editorViewport?.width || 1;
      const H = editorViewport?.height || 1;

      if(["highlight","whiteout","box","image","signature","nativeText"].includes(it.type)){
        return {
          x: (it.x||0)*W,
          y: (it.y||0)*H,
          w: (it.w||0)*W,
          h: (it.h||0)*H
        };
      }

      if(it.type === "pen"){
        const pts = Array.isArray(it.points) ? it.points : [];
        let minX=1e9, minY=1e9, maxX=-1e9, maxY=-1e9;
        for(const p of pts){
          const x = (p.x||0)*W, y=(p.y||0)*H;
          minX = Math.min(minX,x); minY = Math.min(minY,y);
          maxX = Math.max(maxX,x); maxY = Math.max(maxY,y);
        }
        if(!pts.length) return {x:0,y:0,w:0,h:0};
        return {x:minX,y:minY,w:maxX-minX,h:maxY-minY};
      }

      if(it.type === "text"){
        const ctx = editOverlayCanvas.getContext("2d");
        const sizePt = Number(it.size || 16);
        const sizePx = sizePt * editorScale;
        ctx.setTransform(editorOutputScale,0,0,editorOutputScale,0,0);
        ctx.font = `${Math.max(6, sizePx)}px Helvetica, Arial, sans-serif`;
        const text = String(it.text || "");
        const lines = text.split("\n");
        let w = 0;
        for(const line of lines){
          w = Math.max(w, ctx.measureText(line).width);
        }
        const h = lines.length * sizePx * 1.2;
        return {x:(it.x||0)*W, y:(it.y||0)*H, w, h};
      }

      return {x:0,y:0,w:0,h:0};
    }

    function hitTestEdit(px, py){
      const pageRef = getCurrentPageRef();
      if(!pageRef) return null;
      const edits = ensureEditsArray(pageRef);

      for(let i=edits.length-1; i>=0; i--){
        const it = edits[i];
        const b = editBoundsPx(it);
        const pad = (it.type === "pen") ? 8 : 2;
        if(px >= b.x-pad && px <= b.x+b.w+pad && py >= b.y-pad && py <= b.y+b.h+pad){
          return it.id;
        }
      }
      return null;
    }

    function handleAtForRectBounds(b, px, py){
      const hs = HANDLE_SIZE;
      const corners = [
        ["nw", b.x, b.y],
        ["ne", b.x + b.w, b.y],
        ["sw", b.x, b.y + b.h],
        ["se", b.x + b.w, b.y + b.h],
      ];
      for(const [name, cx, cy] of corners){
        if(Math.abs(px - cx) <= hs && Math.abs(py - cy) <= hs) return name;
      }
      return null;
    }

    function drawSelection(b){
      const ctx = editOverlayCanvas.getContext("2d");
      ctx.setTransform(editorOutputScale,0,0,editorOutputScale,0,0);
      ctx.save();
      ctx.strokeStyle = "rgba(125,211,252,.95)";
      ctx.setLineDash([6,4]);
      ctx.lineWidth = 1.5;
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.setLineDash([]);

      // Handles (corners)
      ctx.fillStyle = "rgba(125,211,252,.95)";
      const hs = HANDLE_SIZE;
      const pts = [
        [b.x, b.y],
        [b.x+b.w, b.y],
        [b.x, b.y+b.h],
        [b.x+b.w, b.y+b.h],
      ];
      for(const [x,y] of pts){
        ctx.fillRect(x - hs/2, y - hs/2, hs, hs);
      }
      ctx.restore();
    }

    function drawEditorOverlay(){
      if(!isEditorOpen()) return;
      if(!editorViewport) return;
      const pageRef = getCurrentPageRef();
      if(!pageRef) return;

      const W = editorViewport.width;
      const H = editorViewport.height;
      const ctx = editOverlayCanvas.getContext("2d");
      ctx.setTransform(editorOutputScale,0,0,editorOutputScale,0,0);
      ctx.clearRect(0,0,W,H);

      const edits = ensureEditsArray(pageRef);

      // Draw edits in order
      for(const it of edits){
        if(!it || !it.type) continue;

        if(it.type === "highlight"){
          ctx.save();
          ctx.globalAlpha = clamp(Number(it.opacity ?? 0.35), 0, 1);
          ctx.fillStyle = it.color || "#ffeb3b";
          ctx.fillRect((it.x||0)*W, (it.y||0)*H, (it.w||0)*W, (it.h||0)*H);
          ctx.restore();
          continue;
        }

        if(it.type === "whiteout"){
          ctx.save();
          ctx.globalAlpha = clamp(Number(it.opacity ?? 1), 0, 1);
          ctx.fillStyle = "#ffffff";
          ctx.fillRect((it.x||0)*W, (it.y||0)*H, (it.w||0)*W, (it.h||0)*H);
          ctx.restore();
          continue;
        }

        if(it.type === "box"){
          ctx.save();
          ctx.globalAlpha = clamp(Number(it.opacity ?? 1), 0, 1);
          ctx.strokeStyle = it.color || "#7dd3fc";
          ctx.lineWidth = clamp(Number(it.width ?? 2), 0.5, 64) * editorScale;
          ctx.strokeRect((it.x||0)*W, (it.y||0)*H, (it.w||0)*W, (it.h||0)*H);
          ctx.restore();
          continue;
        }

        if(it.type === "pen"){
          const pts = Array.isArray(it.points) ? it.points : [];
          if(pts.length < 2) continue;
          ctx.save();
          ctx.globalAlpha = clamp(Number(it.opacity ?? 1), 0, 1);
          ctx.strokeStyle = it.color || "#7dd3fc";
          ctx.lineWidth = clamp(Number(it.width ?? 2), 0.5, 64) * editorScale;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.beginPath();
          ctx.moveTo((pts[0].x||0)*W, (pts[0].y||0)*H);
          for(let i=1;i<pts.length;i++){
            ctx.lineTo((pts[i].x||0)*W, (pts[i].y||0)*H);
          }
          ctx.stroke();
          ctx.restore();
          continue;
        }

        if(it.type === "text"){
          ctx.save();
          ctx.globalAlpha = clamp(Number(it.opacity ?? 1), 0, 1);
          ctx.fillStyle = it.color || "#111827";
          const sizePx = clamp(Number(it.size ?? 16), 6, 300) * editorScale;
          ctx.font = `${sizePx}px Helvetica, Arial, sans-serif`;
          ctx.textBaseline = "top";
          const x = (it.x||0)*W;
          const y = (it.y||0)*H;
          const lines = String(it.text||"").split("\n");
          const lh = sizePx * 1.2;
          for(let i=0;i<lines.length;i++){
            ctx.fillText(lines[i], x, y + i*lh);
          }
          ctx.restore();
          continue;
        }



        if(it.type === "nativeText"){
          ctx.save();
          const x = (it.x||0)*W;
          const y = (it.y||0)*H;
          const w = (it.w||0)*W;
          const h = (it.h||0)*H;

          // Light mask + dashed outline to indicate a replacement region
          ctx.globalAlpha = 0.18;
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(x, y, w, h);

          ctx.globalAlpha = 0.95;
          ctx.setLineDash([6*editorScale, 4*editorScale]);
          ctx.strokeStyle = "rgba(125,211,252,.95)";
          ctx.lineWidth = 1.2 * editorScale;
          ctx.strokeRect(x, y, w, h);
          ctx.setLineDash([]);

          const sizePt = clamp(Number(it.size ?? 16), 6, 300);
          const sizePx = sizePt * editorScale;
          ctx.globalAlpha = clamp(Number(it.opacity ?? 1), 0, 1);
          ctx.fillStyle = it.color || "#111827";
          ctx.font = `${sizePx}px Helvetica, Arial, sans-serif`;
          ctx.textBaseline = "top";
          ctx.fillText(String(it.newText || ""), x, y);

          ctx.restore();
          continue;
        }

        if(it.type === "image" || it.type === "signature"){
          const asset = assets.get(it.assetId);
          if(!asset?.dataUrl) continue;
          const img = new Image();
          img.src = asset.dataUrl;
          // draw immediately if already loaded; else schedule redraw
          if(img.complete){
            ctx.save();
            ctx.globalAlpha = clamp(Number(it.opacity ?? 1), 0, 1);
            ctx.drawImage(img, (it.x||0)*W, (it.y||0)*H, (it.w||0)*W, (it.h||0)*H);
            ctx.restore();
          }else{
            img.onload = ()=> scheduleEditorOverlayDraw();
          }
          continue;
        }
      }

      // Draw temp rect (creation)
      if(tempRect){
        const x = Math.min(tempRect.x0, tempRect.x1);
        const y = Math.min(tempRect.y0, tempRect.y1);
        const w = Math.abs(tempRect.x1 - tempRect.x0);
        const h = Math.abs(tempRect.y1 - tempRect.y0);
        ctx.save();
        ctx.globalAlpha = 0.9;
        ctx.setLineDash([6,4]);
        ctx.strokeStyle = "rgba(231,236,243,.85)";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x*W, y*H, w*W, h*H);
        ctx.restore();
      }

      // Selection outline
      if(editorSelectedId){
        const sel = edits.find(e => e.id === editorSelectedId);
        if(sel){
          const b = editBoundsPx(sel);
          drawSelection(b);
        }
      }
    }

    function canvasPoint(e){
      const rect = editOverlayCanvas.getBoundingClientRect();
      const x = (e.clientX - rect.left);
      const y = (e.clientY - rect.top);
      const xN = rect.width ? clamp(x / rect.width, 0, 1) : 0;
      const yN = rect.height ? clamp(y / rect.height, 0, 1) : 0;
      return {x, y, xN, yN, rect};
    }

    function addEditItem(it){
      const pageRef = getCurrentPageRef();
      if(!pageRef) return;
      const edits = ensureEditsArray(pageRef);
      edits.push(it);
      editorSelectedId = it.id;
      commitHistory("annotate");
      schedulePreviewMaybe(true);
      updateEditorUi();
      scheduleEditorOverlayDraw();
    }

    function deleteSelectedEdit(){
      const pageRef = getCurrentPageRef();
      if(!pageRef) return;
      const edits = ensureEditsArray(pageRef);
      const idx = edits.findIndex(e => e.id === editorSelectedId);
      if(idx >= 0){
        edits.splice(idx, 1);
        editorSelectedId = null;
        commitHistory("annotate");
        schedulePreviewMaybe(true);
        updateEditorUi();
        scheduleEditorOverlayDraw();
      }
    }

    function clearPageEdits(){
      const pageRef = getCurrentPageRef();
      if(!pageRef) return;
      pageRef.edits = [];
      editorSelectedId = null;
      commitHistory("annotate");
      schedulePreviewMaybe(true);
      updateEditorUi();
      scheduleEditorOverlayDraw();
    }

    function positionFloatingTextBar(){
      if(!floatingTextBar || !floatingText) return;
      if(floatingText.style.display === "none"){
        floatingTextBar.style.display = "none";
        return;
      }
      const left = parseFloat(floatingText.style.left || "0");
      const top = parseFloat(floatingText.style.top || "0");
      const h = floatingText.offsetHeight || 44;
      floatingTextBar.style.left = `${left}px`;
      floatingTextBar.style.top = `${top + h + 6}px`;
    }

    function hideFloatingText(cancel=false){
      if(!floatingText) return;

      // Always hide the bar together with the textbox
      const visible = (floatingText.style.display !== "none");
      if(!visible){
        if(floatingTextBar) floatingTextBar.style.display = "none";
        return;
      }

      const editingId = String(floatingText.dataset.editId || "");
      const nativeMode = (String(floatingText.dataset.native || "") === "1");
      const nativeOrig = String(floatingText.dataset.orig || "");
      const nativeOcc = Number(floatingText.dataset.occ || "1") || 1;
      const nbx = Number(floatingText.dataset.bx || "0");
      const nby = Number(floatingText.dataset.by || "0");
      const nbw = Number(floatingText.dataset.bw || "0");
      const nbh = Number(floatingText.dataset.bh || "0");

      if(cancel){
        floatingText.value = "";
        floatingText.dataset.editId = "";
        floatingText.dataset.native = "";
        floatingText.dataset.orig = "";
        floatingText.dataset.occ = "";
        floatingText.dataset.bx = "";
        floatingText.dataset.by = "";
        floatingText.dataset.bw = "";
        floatingText.dataset.bh = "";
      floatingText.placeholder = t(isAndroid ? "mobile_text" : "text_placeholder");
        floatingText.style.display = "none";
        if(floatingTextBar) floatingTextBar.style.display = "none";
        return;
      }

      // Commit on hide if it has content
      const text = String(floatingText.value || "");
      const xN = Number(floatingText.dataset.xN || "0");
      const yN = Number(floatingText.dataset.yN || "0");

      floatingText.value = "";
      floatingText.dataset.editId = "";
      floatingText.dataset.native = "";
      floatingText.dataset.orig = "";
      floatingText.dataset.occ = "";
      floatingText.dataset.bx = "";
      floatingText.dataset.by = "";
      floatingText.dataset.bw = "";
      floatingText.dataset.bh = "";
      floatingText.style.display = "none";
      if(floatingTextBar) floatingTextBar.style.display = "none";

      if(!text.trim()){
        scheduleEditorOverlayDraw();
        return;
      }

      const pageRef = getCurrentPageRef();
      if(!pageRef) return;

      const newColor = propColor.value || "#111827";
      const newSize = Number(propFontSize.value || 16);
      const newOpacity = clamp(Number(propOpacity.value)/100, 0, 1);


      // Native PDF text replace (experimental) — stores metadata for export patching
      if(nativeMode){
        const pageEdits = ensureEditsArray(pageRef);

        // If we are editing an existing native text item
        if(editingId){
          const it = pageEdits.find(e => e.id === editingId);
          if(it && it.type === "nativeText"){
            it.newText = text;
            it.color = newColor;
            it.size = newSize;
            it.opacity = newOpacity;
            editorSelectedId = it.id;

            commitHistory("annotate");
            schedulePreviewMaybe(true);
            updateEditorUi();
            scheduleEditorOverlayDraw();
            return;
          }
        }

        // New native text edit
        if(!nativeOrig){
          showToast((lang==="zh") ? "无法替换：缺少原文字" : "Cannot replace: missing original text.", null, "danger");
          scheduleEditorOverlayDraw();
          return;
        }

        addEditItem({
          id: uuid(),
          type: "nativeText",
          orig: nativeOrig,
          occ: nativeOcc,
          newText: text,
          x: clamp(nbx,0,1),
          y: clamp(nby,0,1),
          w: clamp(nbw,0,1),
          h: clamp(nbh,0,1),
          color: newColor,
          size: newSize,
          opacity: newOpacity
        });
        return;
      }


      // Editing an existing text item?
      if(editingId){
        const edits = ensureEditsArray(pageRef);
        const it = edits.find(e => e.id === editingId);
        if(it && it.type === "text"){
          it.text = text;
          it.color = newColor;
          it.size = newSize;
          it.opacity = newOpacity;
          editorSelectedId = it.id;

          commitHistory("annotate");
          schedulePreviewMaybe(true);
          updateEditorUi();
          scheduleEditorOverlayDraw();
          return;
        }
      }

      // New text item
      addEditItem({
        id: uuid(),
        type: "text",
        x: clamp(xN,0,1),
        y: clamp(yN,0,1),
        text,
        color: newColor,
        size: newSize,
        opacity: newOpacity
      });
    }

    function showFloatingTextAt(xPx, yPx, xN, yN, existing=null){
      floatingText.style.display = "block";
      // reset mode flags
      floatingText.dataset.native = "";
      floatingText.dataset.orig = "";
      floatingText.dataset.occ = "";
      floatingText.dataset.bx = "";
      floatingText.dataset.by = "";
      floatingText.dataset.bw = "";
      floatingText.dataset.bh = "";
      floatingText.style.left = `${xPx}px`;
      floatingText.style.top = `${yPx}px`;
      floatingText.dataset.xN = String(clamp(xN,0,1));
      floatingText.dataset.yN = String(clamp(yN,0,1));
      floatingText.dataset.editId = (existing && existing.id) ? String(existing.id) : "";
      floatingText.value = existing ? String(existing.text || "") : "";

      // If editing an existing item, load its styling into the properties panel
      if(existing){
        if(existing.color) propColor.value = existing.color;
        if(Number.isFinite(existing.opacity)) propOpacity.value = String(Math.round(clamp(existing.opacity,0,1) * 100));
        if(Number.isFinite(existing.size)) propFontSize.value = String(existing.size);
        updatePropLabels();
      }

      if(floatingTextBar){
        floatingTextBar.style.display = "flex";
        positionFloatingTextBar();
      }

      try{
        floatingText.focus({preventScroll:true});
      }catch(_){
        try{ floatingText.focus(); }catch(__){}
      }
      floatingText.select?.();

      requestAnimationFrame(()=> positionFloatingTextBar());
    }

    // Textbox interactions
    floatingText.addEventListener("keydown", (e)=>{
      if(e.key === "Escape"){
        e.preventDefault();
        hideFloatingText(true);
        scheduleEditorOverlayDraw();
        return;
      }

      // Avoid interfering with IME composition (Chinese/Japanese/etc.)
      if(e.isComposing) return;

      // Enter places the text. Shift+Enter makes a new line.
      if(e.key === "Enter"){
        if(e.shiftKey) return; // newline
        e.preventDefault();
        hideFloatingText(false);
        scheduleEditorOverlayDraw();
        return;
      }
    });

    floatingText.addEventListener("input", ()=> positionFloatingTextBar());

    floatingText.addEventListener("blur", ()=>{
      // Commit on blur (clicking outside)
      if(isEditorOpen()) hideFloatingText(false);
    });

    if(floatingTextDone){
      floatingTextDone.addEventListener("click", ()=>{
        hideFloatingText(false);
        scheduleEditorOverlayDraw();
      });
    }
    if(floatingTextCancel){
      floatingTextCancel.addEventListener("click", ()=>{
        hideFloatingText(true);
        scheduleEditorOverlayDraw();
      });
    }

    if("ResizeObserver" in window){
      try{
        const ro = new ResizeObserver(()=> positionFloatingTextBar());
        ro.observe(floatingText);
      }catch(_){}
    }


    // Overlay pointer events
    editOverlayCanvas.addEventListener("pointerdown", async (e)=>{
      if(!isEditorOpen()) return;

      const wasTyping = (floatingText.style.display !== "none");

      // Text tool: open the textbox on CLICK (more reliable focus on mobile).
      // If a textbox is already open, a click on the page commits it, but should NOT create a new one.
      if(editorTool === "text" || editorTool === "nativeText"){
        const p = canvasPoint(e);
        editOverlayCanvas.setPointerCapture(e.pointerId);

        if(wasTyping){
          hideFloatingText(false);
          skipTextClickOnce = true;
          scheduleEditorOverlayDraw();
          textTap = null;
        }else{
          textTap = {tool: editorTool, x: p.x, y: p.y, xN: p.xN, yN: p.yN, pointerId: e.pointerId};
        }
        return;
      }

      // Non-text tools: commit current textbox before drawing/selecting
      if(wasTyping){
        hideFloatingText(false);
      }

      const p = canvasPoint(e);

      editOverlayCanvas.setPointerCapture(e.pointerId);

      const pageRef = getCurrentPageRef();
      if(!pageRef) return;
      const edits = ensureEditsArray(pageRef);

      // Tools that create rectangles
      const rectTool = (editorTool === "highlight" || editorTool === "whiteout" || editorTool === "box" || editorTool === "image" || editorTool === "sign");

      if(editorTool === "pen"){
        penStroke = {points:[{x:p.xN, y:p.yN}]};
        scheduleEditorOverlayDraw();
        return;
      }

      if(rectTool){
        // Ensure asset for image/sign
        if(editorTool === "image"){
          if(!pendingAsset || pendingAsset.type !== "image"){
            // ask for image
            imgInput.click();
            return;
          }
        }
        if(editorTool === "sign"){
          if(!pendingAsset || pendingAsset.type !== "signature"){
            showSigModal();
            return;
          }
        }

        tempRect = {tool: editorTool, x0:p.xN, y0:p.yN, x1:p.xN, y1:p.yN};
        scheduleEditorOverlayDraw();
        return;
      }

      // Select tool
      const hitId = hitTestEdit(p.x, p.y);
      if(hitId){
        editorSelectedId = hitId;
        const it = edits.find(x => x.id === hitId);

        // Native text replacement items are "anchored" to the underlying PDF text.
        // We allow selecting + deleting them, but we do not allow moving/resizing.
        if(it && it.type === "nativeText"){
          dragState = null;
        }else{
          const b = editBoundsPx(it);
          const h = (it && ["highlight","whiteout","box","image","signature"].includes(it.type))
            ? handleAtForRectBounds(b, p.x, p.y)
            : null;

          dragState = {
            mode: h ? "resize" : "move",
            handle: h,
            startX: p.xN,
            startY: p.yN,
            orig: deepClone(it)
          };
        }
      }else{
        editorSelectedId = null;
        dragState = null;
      }

      updateEditorUi();
      scheduleEditorOverlayDraw();
    });

    // Text tool placement on click (focus-friendly)
    editOverlayCanvas.addEventListener("click", (e)=>{
      if(!isEditorOpen()) return;
      if(editorTool !== "text" && editorTool !== "nativeText") return;

      if(skipTextClickOnce){
        skipTextClickOnce = false;
        return;
      }

      // If textbox is already open, ignore (blur/Enter will commit)
      if(floatingText.style.display !== "none") return;

      const p = canvasPoint(e);
      if(editorTool === "text"){
        showFloatingTextAt(p.x, p.y, p.xN, p.yN);
      }else{
        showNativeTextEditorAtPoint(p);
      }
    });

    // Double-click a text item to edit its content
    editOverlayCanvas.addEventListener("dblclick", (e)=>{
      if(!isEditorOpen()) return;
      const p = canvasPoint(e);
      const pageRef = getCurrentPageRef();
      if(!pageRef) return;
      const edits = ensureEditsArray(pageRef);

      const hitId = hitTestEdit(p.x, p.y);
      if(!hitId) return;

      const it = edits.find(x => x.id === hitId);
      if(it && it.type === "text"){
        editorSelectedId = hitId;
        setEditorTool("text");

        const W = editorViewport?.width || 1;
        const H = editorViewport?.height || 1;
        showFloatingTextAt((it.x||0)*W, (it.y||0)*H, (it.x||0), (it.y||0), it);
      }else if(it && it.type === "nativeText"){
        editorSelectedId = hitId;
        setEditorTool("nativeText");

        const W = editorViewport?.width || 1;
        const H = editorViewport?.height || 1;
        const xN = (it.x||0), yN = (it.y||0);
        showFloatingTextAt(xN*W, yN*H, xN, yN, {id: it.id, text: it.newText || "", color: it.color, size: it.size, opacity: it.opacity});

        floatingText.dataset.native = "1";
        floatingText.dataset.orig = String(it.orig || "");
        floatingText.dataset.occ = String(it.occ || 1);
        floatingText.dataset.bx = String(it.x||0);
        floatingText.dataset.by = String(it.y||0);
        floatingText.dataset.bw = String(it.w||0);
        floatingText.dataset.bh = String(it.h||0);
        floatingText.placeholder = (lang==="zh") ? "替换为…" : "Replace with…";
      }
    });

    editOverlayCanvas.addEventListener("pointermove", (e)=>{
      if(!isEditorOpen()) return;
      const p = canvasPoint(e);

      const pageRef = getCurrentPageRef();
      if(!pageRef) return;
      const edits = ensureEditsArray(pageRef);

      if(penStroke){
        const pts = penStroke.points;
        const last = pts[pts.length-1];
        const dx = Math.abs(p.xN - last.x);
        const dy = Math.abs(p.yN - last.y);
        // reduce point count
        if(dx + dy > 0.0015){
          pts.push({x:p.xN, y:p.yN});
          scheduleEditorOverlayDraw();
        }
        return;
      }

      if(tempRect){
        tempRect.x1 = p.xN;
        tempRect.y1 = p.yN;
        scheduleEditorOverlayDraw();
        return;
      }

      if(dragState && editorSelectedId){
        const idx = edits.findIndex(it => it.id === editorSelectedId);
        if(idx < 0) return;
        const it = edits[idx];
        const o = dragState.orig;

        const dx = p.xN - dragState.startX;
        const dy = p.yN - dragState.startY;

        if(dragState.mode === "move"){
          it.x = clamp((o.x || 0) + dx, 0, 1);
          it.y = clamp((o.y || 0) + dy, 0, 1);
        }else if(dragState.mode === "resize" && dragState.handle){
          // resize from corner handles
          const x0 = o.x || 0, y0 = o.y || 0, w0 = o.w || 0, h0 = o.h || 0;
          let x1 = x0 + w0;
          let y1 = y0 + h0;
          let nx0 = x0, ny0 = y0, nx1 = x1, ny1 = y1;

          if(dragState.handle.includes("n")) ny0 = clamp(y0 + dy, 0, 1);
          if(dragState.handle.includes("w")) nx0 = clamp(x0 + dx, 0, 1);
          if(dragState.handle.includes("s")) ny1 = clamp(y1 + dy, 0, 1);
          if(dragState.handle.includes("e")) nx1 = clamp(x1 + dx, 0, 1);

          // corners only (nw/ne/sw/se)
          if(dragState.handle === "nw"){ nx0 = clamp(x0 + dx,0,1); ny0 = clamp(y0 + dy,0,1); }
          if(dragState.handle === "ne"){ nx1 = clamp(x1 + dx,0,1); ny0 = clamp(y0 + dy,0,1); }
          if(dragState.handle === "sw"){ nx0 = clamp(x0 + dx,0,1); ny1 = clamp(y1 + dy,0,1); }
          if(dragState.handle === "se"){ nx1 = clamp(x1 + dx,0,1); ny1 = clamp(y1 + dy,0,1); }

          const nx = Math.min(nx0, nx1);
          const ny = Math.min(ny0, ny1);
          const nw = Math.abs(nx1 - nx0);
          const nh = Math.abs(ny1 - ny0);

          it.x = clamp(nx,0,1);
          it.y = clamp(ny,0,1);
          it.w = clamp(nw,0,1);
          it.h = clamp(nh,0,1);

          // keep minimum size
          if(it.w < 0.002) it.w = 0.002;
          if(it.h < 0.002) it.h = 0.002;
        }

        scheduleEditorOverlayDraw();
        return;
      }
    });

    function finalizeRectToItem(){
      if(!tempRect) return null;

      // FIX: capture the tool BEFORE clearing tempRect
      const tool = tempRect.tool;

      const x = Math.min(tempRect.x0, tempRect.x1);
      const y = Math.min(tempRect.y0, tempRect.y1);
      const w = Math.abs(tempRect.x1 - tempRect.x0);
      const h = Math.abs(tempRect.y1 - tempRect.y0);

      // Clear transient state now that we captured it
      tempRect = null;

      // Ignore tiny clicks / accidental drags
      if(w < 0.002 && h < 0.002) return null;

      if(tool === "highlight"){
        return {
          id: uuid(),
          type: "highlight",
          x, y, w, h,
          color: propColor.value || "#ffeb3b",
          opacity: clamp(Number(propOpacity.value)/100, 0, 1)
        };
      }

      if(tool === "whiteout"){
        return {
          id: uuid(),
          type: "whiteout",
          x, y, w, h,
          opacity: 1
        };
      }

      if(tool === "box"){
        return {
          id: uuid(),
          type: "box",
          x, y, w, h,
          color: propColor.value || "#7dd3fc",
          width: Number(propWidth.value || 2),
          opacity: clamp(Number(propOpacity.value)/100, 0, 1)
        };
      }

      if(tool === "image" && pendingAsset?.assetId){
        return {
          id: uuid(),
          type: "image",
          assetId: pendingAsset.assetId,
          x, y, w, h,
          opacity: 1
        };
      }

      if(tool === "sign" && pendingAsset?.assetId){
        return {
          id: uuid(),
          type: "signature",
          assetId: pendingAsset.assetId,
          x, y, w, h,
          opacity: 1
        };
      }

      return null;
    }


    editOverlayCanvas.addEventListener("pointerup", (e)=>{
      if(!isEditorOpen()) return;

      // Tap-to-place fallback for Text / PDF Text tools (some browsers suppress click after slight movement)
      if(textTap && (editorTool === "text" || editorTool === "nativeText") && textTap.pointerId === e.pointerId){
        const pUp = canvasPoint(e);
        const dx = Math.abs(pUp.x - textTap.x);
        const dy = Math.abs(pUp.y - textTap.y);
        const moved = (dx + dy) > 6;

        const canOpen = !moved && (floatingText.style.display === "none") && !skipTextClickOnce;
        const tap = textTap;
        textTap = null;

        if(canOpen){
          if(editorTool === "text"){
            showFloatingTextAt(tap.x, tap.y, tap.xN, tap.yN);
          }else{
            showNativeTextEditorAtPoint(tap);
          }
          // prevent click handler from opening twice
          skipTextClickOnce = true;
        }
      }

      const pageRef = getCurrentPageRef();
      if(!pageRef) return;

      if(penStroke){
        const pts = penStroke.points;
        penStroke = null;
        if(pts.length >= 2){
          addEditItem({
            id: uuid(),
            type: "pen",
            points: pts,
            color: propColor.value || "#7dd3fc",
            width: Number(propWidth.value || 2),
            opacity: clamp(Number(propOpacity.value)/100, 0, 1)
          });
        }else{
          scheduleEditorOverlayDraw();
        }
        return;
      }

      if(tempRect){
        try{
          const item = finalizeRectToItem();
          if(item) addEditItem(item);
          else scheduleEditorOverlayDraw();
        }catch(err){
          console.error("Finalize rect failed:", err);
          tempRect = null;
          showToast((lang==="zh") ? "添加标注失败" : "Failed to add annotation", (err && err.message) ? err.message : String(err), "danger");
          scheduleEditorOverlayDraw();
        }
        return;
      }

      if(dragState){
        dragState = null;
        commitHistory("annotate");
        schedulePreviewMaybe(true);
        updateEditorUi();
        scheduleEditorOverlayDraw();
        return;
      }
    });

    editOverlayCanvas.addEventListener("pointercancel", ()=>{
      penStroke = null;
      tempRect = null;
      dragState = null;
      scheduleEditorOverlayDraw();
    });

    // Tool buttons
    toolSelect.addEventListener("click", ()=> setEditorTool("select"));
    toolText.addEventListener("click", ()=> setEditorTool("text"));
    toolNativeText.addEventListener("click", ()=> setEditorTool("nativeText"));
    toolHighlight.addEventListener("click", ()=> setEditorTool("highlight"));
    toolPen.addEventListener("click", ()=> setEditorTool("pen"));
    toolWhiteout.addEventListener("click", ()=> setEditorTool("whiteout"));
    toolBox.addEventListener("click", ()=> setEditorTool("box"));
    toolImage.addEventListener("click", ()=>{
      setEditorTool("image");
      if(!pendingAsset || pendingAsset.type !== "image"){
        imgInput.click();
      }
    });
    toolSign.addEventListener("click", ()=>{
      setEditorTool("sign");
      if(!pendingAsset || pendingAsset.type !== "signature"){
        showSigModal();
      }
    });

    // Properties
    [propColor, propOpacity, propWidth, propFontSize].forEach(el=>{
      el.addEventListener("input", ()=>{
        updatePropLabels();
        scheduleEditorOverlayDraw();
      });
    });

    // Actions
    btnDelItem.addEventListener("click", deleteSelectedEdit);
    btnClearEdits.addEventListener("click", clearPageEdits);

    // Zoom in editor
    editorZoomRange.addEventListener("input", ()=>{
      editorZoomLabel.textContent = `${editorZoomRange.value}%`;
      if(isEditorOpen()) renderEditorPage();
    });
    btnFit.addEventListener("click", ()=>{
      editorZoomRange.value = "100";
      editorZoomLabel.textContent = "100%";
      if(isEditorOpen()) renderEditorPage();
    });

    // Close interactions
    editorClose.addEventListener("click", closeEditor);
    editorBackdrop.addEventListener("click", closeEditor);

    // Image import (for placing on a page)
    imgInput.addEventListener("change", async ()=>{
      const file = imgInput.files && imgInput.files[0];
      imgInput.value = "";
      if(!file) return;

      try{
        const dataUrl = await new Promise((resolve, reject)=>{
          const r = new FileReader();
          r.onload = ()=> resolve(String(r.result));
          r.onerror = ()=> reject(r.error || new Error("File read failed"));
          r.readAsDataURL(file);
        });

        const assetId = uuid();
        assets.set(assetId, {dataUrl, mime: file.type || "image/png"});

        // Determine aspect ratio
        const aspect = await new Promise((resolve)=>{
          const im = new Image();
          im.onload = ()=> resolve(im.naturalWidth / Math.max(1, im.naturalHeight));
          im.onerror = ()=> resolve(1.0);
          im.src = dataUrl;
        });

        pendingAsset = {type:"image", assetId, aspect: (Number.isFinite(aspect) && aspect>0) ? aspect : 1.0};
        setEditorTool("image");
        showToast((lang==="zh") ? "图片已就绪：在页面上拖拽放置" : "Image ready: drag on the page to place", null, "ok");
      }catch(err){
        showToast((lang==="zh") ? "读取图片失败" : "Failed to load image", (err && err.message) ? err.message : String(err), "danger");
      }
    });

    // Editor keyboard handler (called from global keydown)
    function handleEditorKeydown(e){
      // Let typing behave normally unless it's Esc / Delete
      const tag = e.target?.tagName?.toLowerCase();
      const typing = tag === "input" || tag === "textarea" || tag === "select" || e.target?.isContentEditable;

      const key = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;

      // Escape closes signature modal > closes text box > closes editor
      if(key === "escape"){
        e.preventDefault();
        if(sigModal.classList.contains("show")){
          closeSigModal();
          return;
        }
        if(floatingText.style.display !== "none"){
          hideFloatingText(true);
          scheduleEditorOverlayDraw();
          return;
        }
        closeEditor();
        return;
      }

      // Undo/redo within editor uses global history
      if(mod && key === "z"){
        e.preventDefault();
        if(e.shiftKey) redo();
        else undo();
        syncEditorAfterHistory();
        return;
      }
      if(mod && key === "y"){
        e.preventDefault();
        redo();
        syncEditorAfterHistory();
        return;
      }

      if(typing) return;

      // Delete selected annotation item
      if(key === "delete" || key === "backspace"){
        if(editorSelectedId){
          e.preventDefault();
          deleteSelectedEdit();
        }
        return;
      }

      // Tool hotkeys
      if(key === "s"){ setEditorTool("select"); return; }
      if(key === "t"){ setEditorTool("text"); return; }
      if(key === "h"){ setEditorTool("highlight"); return; }
      if(key === "p"){ setEditorTool("pen"); return; }
      if(key === "w"){ setEditorTool("whiteout"); return; }
      if(key === "b"){ setEditorTool("box"); return; }
      if(key === "i"){ setEditorTool("image"); if(!pendingAsset || pendingAsset.type!=="image") imgInput.click(); return; }
      if(key === "g"){ setEditorTool("sign"); if(!pendingAsset || pendingAsset.type!=="signature") showSigModal(); return; }
    }


    // -------------------------------------------------------------------------
    // Keyboard shortcuts
    // -------------------------------------------------------------------------
    function shouldIgnoreKeyEvents(){
      const el = document.activeElement;
      if(!el) return false;
      const tag = el.tagName?.toLowerCase();
      return tag === "input" || tag === "textarea" || tag === "select" || el.isContentEditable;
    }

    window.addEventListener("keydown", (e)=>{
      if (toolDialog.open || wipeTool.isOpen()) return;
      if (sigModal.classList.contains("show")) {
        if (e.key === "Escape") {
          e.preventDefault();
          closeSigModal();
        } else trapDialogFocus(e, sigModal);
        return;
      }
      // Route shortcuts to the page editor when it is open.
      if(isEditorOpen()){
        if (!trapDialogFocus(e, editorModal)) handleEditorKeydown(e);
        return;
      }
      if (!isAndroid && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openTools();
        return;
      }

      if(shouldIgnoreKeyEvents()) return;

      const key = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;

      if(isImagePdfMode()){
        // Let the paste event import clipboard images; other editor shortcuts stay scoped to the PDF editor tab.
        return;
      }

      // Open page editor
      if(key === "e"){
        if(selected.size === 1){
          e.preventDefault();
          openEditorForSelection();
        }
        return;
      }

      if(key === "escape"){
        clearSelection();
        return;
      }
      if(mod && key === "a"){
        e.preventDefault();
        if(pages.length) selectAll();
        return;
      }
      if(mod && key === "z"){
        e.preventDefault();
        if(e.shiftKey) redo();
        else undo();
        return;
      }
      if(mod && key === "y"){
        e.preventDefault();
        redo();
        return;
      }
      if(mod && key === "c"){
        e.preventDefault();
        copySelected();
        return;
      }
      if(mod && key === "x"){
        e.preventDefault();
        cutSelected();
        return;
      }
      if(mod && key === "v"){
        if(clipboard.length){
          e.preventDefault();
          pasteAfterSelection();
        }
        return;
      }
      if(key === "delete" || key === "backspace"){
        if(selected.size){
          e.preventDefault();
          deleteSelected();
        }
      }
    });


    // -------------------------------------------------------------------------
    // V7: app-level tabs + dedicated Image → PDF workspace
    // -------------------------------------------------------------------------
    function isImagePdfMode(){
      return activeAppTab === "imagePdf";
    }

    function setAppTab(tab){
      activeAppTab = (tab === "imagePdf") ? "imagePdf" : "editor";
      document.documentElement.dataset.workspace = activeAppTab;
      const imageMode = activeAppTab === "imagePdf";

      if(pdfEditorView) pdfEditorView.classList.toggle("tab-hidden", imageMode);
      if(imagePdfView) imagePdfView.classList.toggle("active", imageMode);

      if(mainTabEditor){
        mainTabEditor.classList.toggle("active", !imageMode);
        mainTabEditor.setAttribute("aria-selected", String(!imageMode));
      }
      if(mainTabImagePdf){
        mainTabImagePdf.classList.toggle("active", imageMode);
        mainTabImagePdf.setAttribute("aria-selected", String(imageMode));
      }

      if(imageMode){
        updateImagePdfToolbar();
      }else{
        applyLanguageToUi();
        updateToolbar();
        schedulePreviewMaybe(true);
      }
    }

    function updateImagePdfToolbar(){
      const count = imagePdfItems.length;
      const isZh = lang === "zh";
      if(lblImport) lblImport.textContent = isZh ? "添加图片" : "Add images";
      if(lblExport) lblExport.textContent = isZh ? "创建 PDF" : "Create PDF";
      btnUndo.disabled = true;
      btnRedo.disabled = true;
      btnDelete.disabled = true;
      btnEdit.disabled = true;
      btnWipe.disabled = true;
      btnSelectAll.disabled = true;
      btnInvert.disabled = true;
      btnClear.disabled = count === 0;
      btnExport.disabled = count === 0;

      lblPages.textContent = isZh ? "图片：" : "Images:";
      statPages.textContent = String(count);
      lblSelected.textContent = "DPI:";
      statSel.textContent = String(pageDpiValue(imagePdfDpi, 300));
      lblClipboard.textContent = isZh ? "模式：" : "Mode:";
      statClip.textContent = imagePdfResolutionMode?.value === "original" ? (isZh ? "原始" : "Original") : (isZh ? "限制" : "Limit");
      hint.textContent = isZh ? "图片 → PDF：选择 DPI、页面大小和放置方式，然后创建 PDF" : "Image → PDF: choose DPI, page size, placement, then create PDF";
      if(imagePdfMeta) imagePdfMeta.textContent = count ? (isZh ? `${count} 张图片已载入` : `${count} image${count===1?"":"s"} loaded`) : t("img_meta");
    }

    function updateDpiPresetButtons(){
      const val = String(Math.round(pageDpiValue(imagePdfDpi, 300)));
      $$(".dpi-preset", imagePdfDpiPresets).forEach(btn => btn.classList.toggle("active", btn.dataset.dpi === val));
    }

    function imagePdfOptions(){
      return {
        dpi: pageDpiValue(imagePdfDpi, 300),
        resolutionMode: imagePdfResolutionMode?.value || "limit",
        pageSize: imagePdfPageSize?.value || "match",
        orientation: imagePdfOrientation?.value || "auto",
        fit: imagePdfFit?.value || "contain",
        marginPt: clamp(Number(imagePdfMargin?.value || 0), 0, 2) * 72,
        quality: clamp(Number(imagePdfQuality?.value || 0.95), 0.1, 1),
        maxSide: Math.max(0, Number(imagePdfMaxSide?.value || 0) || 0),
        bg: imagePdfBg?.value || "#ffffff"
      };
    }

    function fixedPageSizePts(kind, orientation, item){
      let size = kind === "letter" ? [612, 792] : [595.2756, 841.8898];
      let [w,h] = size;
      let orient = orientation;
      if(orient === "auto") orient = (item.width > item.height) ? "landscape" : "portrait";
      if(orient === "landscape" && h > w) [w,h] = [h,w];
      if(orient === "portrait" && w > h) [w,h] = [h,w];
      return [w,h];
    }

    function computeImagePlacement(item, opts){
      let pageW, pageH;
      if(opts.pageSize === "match"){
        pageW = Math.max(1, (item.width / opts.dpi) * 72 + opts.marginPt * 2);
        pageH = Math.max(1, (item.height / opts.dpi) * 72 + opts.marginPt * 2);
      }else{
        [pageW, pageH] = fixedPageSizePts(opts.pageSize, opts.orientation, item);
      }

      const contentX = opts.marginPt;
      const contentY = opts.marginPt;
      const contentW = Math.max(1, pageW - opts.marginPt * 2);
      const contentH = Math.max(1, pageH - opts.marginPt * 2);
      const imgAspect = item.width / Math.max(1, item.height);
      const boxAspect = contentW / Math.max(1, contentH);
      let drawW = contentW, drawH = contentH;

      if(opts.fit === "contain"){
        if(imgAspect > boxAspect){ drawW = contentW; drawH = contentW / imgAspect; }
        else { drawH = contentH; drawW = contentH * imgAspect; }
      }else if(opts.fit === "cover" || opts.fit === "stretch"){
        drawW = contentW;
        drawH = contentH;
      }

      const drawX = contentX + (contentW - drawW) / 2;
      const drawY = contentY + (contentH - drawH) / 2;
      return {pageW, pageH, contentW, contentH, drawX, drawY, drawW, drawH};
    }

    async function prepareEmbeddedImageBytes(item, placement, opts){
      const originalMime = String(item.mime || "").toLowerCase();
      const isJpg = originalMime.includes("jpeg") || originalMime.includes("jpg") || /\.jpe?g$/i.test(item.name || "");
      const isPng = originalMime.includes("png") || /\.png$/i.test(item.name || "");
      const needsCrop = opts.fit === "cover";
      const needsBrowserConversion = !(isJpg || isPng);

      let targetW = item.width;
      let targetH = item.height;

      if(opts.resolutionMode !== "original"){
        targetW = Math.max(1, Math.ceil((placement.drawW / 72) * opts.dpi));
        targetH = Math.max(1, Math.ceil((placement.drawH / 72) * opts.dpi));
        if(opts.fit === "contain"){
          const scale = Math.min(targetW / item.width, targetH / item.height, 1);
          targetW = Math.max(1, Math.round(item.width * scale));
          targetH = Math.max(1, Math.round(item.height * scale));
        }else{
          // cover/stretch target is the visible rectangle's print resolution
          targetW = Math.min(targetW, item.width);
          targetH = Math.min(targetH, item.height);
        }
      }

      if(opts.maxSide > 0){
        const s = Math.min(1, opts.maxSide / Math.max(targetW, targetH));
        targetW = Math.max(1, Math.round(targetW * s));
        targetH = Math.max(1, Math.round(targetH * s));
      }

      const shouldDownsample = targetW < item.width || targetH < item.height;
      if(!needsCrop && !needsBrowserConversion && !shouldDownsample){
        return {mime: isPng ? "image/png" : "image/jpeg", bytes: item.bytes, pxW:item.width, pxH:item.height};
      }

      const rasterMode = needsCrop ? "cover" : "stretch";
      const rast = await rasterizeImageToJpeg(item.dataUrl, targetW, targetH, rasterMode, opts.quality, opts.bg);
      return {mime:"image/jpeg", bytes:rast.bytes, pxW:targetW, pxH:targetH};
    }

    async function buildImagePdfBytesFromItems(items=imagePdfItems){
      if(!items.length) throw new Error("No images loaded.");
      if(!window.PDFLib) throw new Error("PDF library is not loaded.");

      const opts = imagePdfOptions();
      const { PDFDocument, rgb } = window.PDFLib;
      const doc = await PDFDocument.create();
      const bg = hexToRgbTriplet(opts.bg);
      let minEffectiveDpi = Infinity;

      for(const item of items){
        const p = computeImagePlacement(item, opts);
        const page = doc.addPage([p.pageW, p.pageH]);
        page.drawRectangle({x:0, y:0, width:p.pageW, height:p.pageH, color: rgb(bg.r/255, bg.g/255, bg.b/255)});

        const prepared = await prepareEmbeddedImageBytes(item, p, opts);
        const embedded = prepared.mime.includes("png")
          ? await doc.embedPng(prepared.bytes)
          : await doc.embedJpg(prepared.bytes);

        page.drawImage(embedded, {x:p.drawX, y:p.drawY, width:p.drawW, height:p.drawH});
        const effX = prepared.pxW / Math.max(0.0001, p.drawW / 72);
        const effY = prepared.pxH / Math.max(0.0001, p.drawH / 72);
        minEffectiveDpi = Math.min(minEffectiveDpi, effX, effY);
      }

      doc.setCreator("Sheng Qi PDF Editor V7 — Image to PDF");
      const bytes = await doc.save({useObjectStreams:true});
      return {bytes, minEffectiveDpi: Number.isFinite(minEffectiveDpi) ? minEffectiveDpi : 0};
    }

    async function addImagePdfFiles(fileList){
      const files = Array.from(fileList || []).filter(isImageFile);
      if(!files.length){
        showToast("No images found", "Please add image files.", "danger");
        return;
      }

      for(const file of files){
        try{
          const dataUrl = await readFileAsDataUrl(file);
          const img = await loadImageFromDataUrl(dataUrl);
          const bytes = new Uint8Array(await file.arrayBuffer());
          imagePdfItems.push({
            id: uuid(),
            name: file.name || "image",
            mime: file.type || (dataUrl.slice(5, dataUrl.indexOf(";")) || "image/jpeg"),
            size: file.size || bytes.byteLength,
            bytes,
            dataUrl,
            width: Math.max(1, img.naturalWidth || img.width || 1),
            height: Math.max(1, img.naturalHeight || img.height || 1)
          });
        }catch(err){
          showToast("Image import failed", `${file.name}: ${(err && err.message) ? err.message : String(err)}`, "danger");
        }
      }

      renderImagePdfList();
      updateImagePdfToolbar();
    }

    function renderImagePdfList(){
      imagePdfGrid.innerHTML = "";
      imagePdfEmpty.style.display = imagePdfItems.length ? "none" : "block";

      const frag = document.createDocumentFragment();
      imagePdfItems.forEach((it, idx)=>{
        const card = document.createElement("div");
        card.className = "imgpdf-card";
        card.innerHTML = `
          <div class="imgpdf-thumb"><img alt="${escapeHtml(it.name)}" src="${it.dataUrl}"></div>
          <div class="imgpdf-footer">
            <div class="imgpdf-name" title="${escapeHtml(it.name)}">#${idx+1} ${escapeHtml(it.name)}</div>
            <div class="imgpdf-meta">${it.width}×${it.height}px • ${humanBytes(it.size)}</div>
            <div class="imgpdf-actions">
              <button class="mini-action" type="button" data-act="up">${t("img_up")}</button>
              <button class="mini-action" type="button" data-act="down">${t("img_down")}</button>
              <button class="mini-action danger" type="button" data-act="remove">${t("img_remove")}</button>
            </div>
          </div>`;
        card.querySelector('[data-act="up"]').disabled = idx === 0;
        card.querySelector('[data-act="down"]').disabled = idx === imagePdfItems.length - 1;
        card.querySelector('[data-act="up"]').addEventListener("click", ()=> moveImagePdfItem(idx, idx-1));
        card.querySelector('[data-act="down"]').addEventListener("click", ()=> moveImagePdfItem(idx, idx+1));
        card.querySelector('[data-act="remove"]').addEventListener("click", ()=> removeImagePdfItem(idx));
        frag.appendChild(card);
      });
      imagePdfGrid.appendChild(frag);
      updateImagePdfSummary();
    }

    function moveImagePdfItem(from, to){
      if(to < 0 || to >= imagePdfItems.length) return;
      const [it] = imagePdfItems.splice(from, 1);
      imagePdfItems.splice(to, 0, it);
      renderImagePdfList();
      updateImagePdfToolbar();
    }

    function removeImagePdfItem(idx){
      imagePdfItems.splice(idx, 1);
      renderImagePdfList();
      updateImagePdfToolbar();
    }

    function clearImagePdfItems(){
      imagePdfItems.length = 0;
      renderImagePdfList();
      updateImagePdfToolbar();
    }

    function updateImagePdfSummary(){
      if(!imagePdfSummary) return;
      if(!imagePdfItems.length){
        imagePdfSummary.textContent = t("img_empty");
        return;
      }
      const totalBytes = imagePdfItems.reduce((a,b)=>a + (b.size || 0), 0);
      const dpi = pageDpiValue(imagePdfDpi, 300);
      imagePdfSummary.textContent = `${imagePdfItems.length} image${imagePdfItems.length===1?"":"s"} • ${humanBytes(totalBytes)} source size • target ${dpi} DPI`;
    }

    async function exportImagePdf(){
      if(!imagePdfItems.length) return;
      imagePdfExportBtn.disabled = true;
      btnExport.disabled = true;
      const oldBody = imagePdfExportBtn.textContent;
      const oldHeader = lblExport.textContent;
      imagePdfExportBtn.textContent = t("img_creating");
      lblExport.textContent = t("img_creating");
      try{
        const result = await buildImagePdfBytesFromItems(imagePdfItems);
        await downloadPdf(result.bytes, `images_${new Date().toISOString().slice(0,10)}.pdf`);
        const dpiText = result.minEffectiveDpi ? `lowest effective image DPI: ${Math.round(result.minEffectiveDpi)}` : null;
        if (!isAndroid) showToast(t("image_created"), dpiText, "ok");
      }catch(err){
        showToast("Image PDF export failed", (err && err.message) ? err.message : String(err), "danger");
      }finally{
        imagePdfExportBtn.textContent = oldBody;
        lblExport.textContent = oldHeader;
        updateImagePdfToolbar();
      }
    }

    async function addImagePdfToEditor(){
      if(!imagePdfItems.length) return;
      imagePdfAddToEditorBtn.disabled = true;
      const old = imagePdfAddToEditorBtn.textContent;
      imagePdfAddToEditorBtn.textContent = t("img_adding");
      try{
        const result = await buildImagePdfBytesFromItems(imagePdfItems);
        const bundle = await makeSourceFromPdfBytes(result.bytes, "image_pages.pdf", "image pages");
        sources.set(bundle.src.id, bundle.src);
        const startInsert = pages.length;
        pages.splice(startInsert, 0, ...bundle.refs);
        selected.clear();
        for(let i=startInsert; i<startInsert+bundle.refs.length; i++) selected.add(i);
        lastAnchor = startInsert;
        renderAll();
        commitHistory("import");
        setAppTab("editor");
        showToast("Added image PDF pages to editor", `${bundle.pageCount} page${bundle.pageCount===1?"":"s"}`, "ok");
      }catch(err){
        showToast("Could not add to editor", (err && err.message) ? err.message : String(err), "danger");
      }finally{
        imagePdfAddToEditorBtn.textContent = old;
        updateImagePdfToolbar();
      }
    }

    // -------------------------------------------------------------------------
    // Events
    // -------------------------------------------------------------------------
    btnImport.addEventListener("click", ()=> isImagePdfMode() ? imagePdfFileInput.click() : fileInput.click());
    $("#btnBrowse").addEventListener("click", (e)=>{ e.stopPropagation(); fileInput.click(); });

    // Only open file picker if the click isn't on an interactive element (input/button/label)
    dropzone.addEventListener("click", (e)=>{
      const target = e.target;
      if(target && target.closest && target.closest("input, button, label")) return;
      fileInput.click();
    });

    dropzone.addEventListener("keydown", (e)=>{
      if(e.key === "Enter" || e.key === " "){
        e.preventDefault();
        fileInput.click();
      }
    });

    fileInput.addEventListener("change", async ()=>{
      if(fileInput.files?.length){
        normalizeInsertBox();
        await importFiles(fileInput.files, getInsertIndex());
      }
      fileInput.value = "";
    });

    insertAfter.addEventListener("blur", normalizeInsertBox);

    // Drag and drop files
    ["dragenter","dragover"].forEach(type => {
      window.addEventListener(type, (e)=>{ e.preventDefault(); });
    });
    ["drop"].forEach(type => {
      window.addEventListener(type, (e)=>{ e.preventDefault(); });
    });

    dropzone.addEventListener("dragover", (e)=>{
      e.preventDefault();
      dropzone.classList.add("dragover");
    });
    dropzone.addEventListener("dragleave", ()=> dropzone.classList.remove("dragover"));
    dropzone.addEventListener("drop", async (e)=>{
      e.preventDefault();
      e.stopPropagation();
      dropzone.classList.remove("dragover");
      const dt = e.dataTransfer;
      if(dt?.files?.length){
        normalizeInsertBox();
        await importFiles(dt.files, getInsertIndex());
      }
    });

    // V7: files can also be dropped anywhere in the PDF editor workspace.
    editorBody.addEventListener("dragover", (e)=>{
      if(e.dataTransfer?.files?.length){
        e.preventDefault();
        dropzone.classList.add("dragover");
      }
    });
    editorBody.addEventListener("dragleave", ()=> dropzone.classList.remove("dragover"));
    editorBody.addEventListener("drop", async (e)=>{
      if(e.target?.closest?.("#dropzone")) return;
      const dt = e.dataTransfer;
      if(dt?.files?.length){
        e.preventDefault();
        dropzone.classList.remove("dragover");
        normalizeInsertBox();
        await importFiles(dt.files, getInsertIndex());
      }
    });

    // V7: app tabs
    mainTabEditor.addEventListener("click", ()=> setAppTab("editor"));
    mainTabImagePdf.addEventListener("click", ()=> setAppTab("imagePdf"));

    // V7: dedicated Image → PDF events
    imagePdfAddBtn.addEventListener("click", ()=> imagePdfFileInput.click());
    imagePdfBrowseBtn.addEventListener("click", (e)=>{ e.stopPropagation(); imagePdfFileInput.click(); });
    imagePdfDropzone.addEventListener("click", (e)=>{
      if(e.target && e.target.closest && e.target.closest("button")) return;
      imagePdfFileInput.click();
    });
    imagePdfDropzone.addEventListener("keydown", (e)=>{
      if(e.key === "Enter" || e.key === " "){
        e.preventDefault();
        imagePdfFileInput.click();
      }
    });
    imagePdfFileInput.addEventListener("change", async ()=>{
      if(imagePdfFileInput.files?.length) await addImagePdfFiles(imagePdfFileInput.files);
      imagePdfFileInput.value = "";
    });
    imagePdfDropzone.addEventListener("dragover", (e)=>{
      e.preventDefault();
      imagePdfDropzone.classList.add("dragover");
    });
    imagePdfDropzone.addEventListener("dragleave", ()=> imagePdfDropzone.classList.remove("dragover"));
    imagePdfDropzone.addEventListener("drop", async (e)=>{
      e.preventDefault();
      imagePdfDropzone.classList.remove("dragover");
      if(e.dataTransfer?.files?.length) await addImagePdfFiles(e.dataTransfer.files);
    });
    imagePdfSortBtn.addEventListener("click", ()=>{
      imagePdfItems.sort((a,b)=>String(a.name).localeCompare(String(b.name), undefined, {numeric:true, sensitivity:"base"}));
      renderImagePdfList();
      updateImagePdfToolbar();
    });
    imagePdfClearBtn.addEventListener("click", clearImagePdfItems);
    imagePdfExportBtn.addEventListener("click", exportImagePdf);
    imagePdfAddToEditorBtn.addEventListener("click", addImagePdfToEditor);
    imagePdfDpiPresets.addEventListener("click", (e)=>{
      const btn = e.target?.closest?.(".dpi-preset");
      if(!btn) return;
      imagePdfDpi.value = btn.dataset.dpi || "300";
      updateDpiPresetButtons();
      updateImagePdfSummary();
      if(isImagePdfMode()) updateImagePdfToolbar();
    });
    [imagePdfDpi, imagePdfResolutionMode, imagePdfPageSize, imagePdfOrientation, imagePdfFit, imagePdfMargin, imagePdfQuality, imagePdfMaxSide, imagePdfBg].forEach(el=>{
      el.addEventListener("input", ()=>{ updateDpiPresetButtons(); updateImagePdfSummary(); if(isImagePdfMode()) updateImagePdfToolbar(); });
      el.addEventListener("change", ()=>{ updateDpiPresetButtons(); updateImagePdfSummary(); if(isImagePdfMode()) updateImagePdfToolbar(); });
    });

    // V7: paste images/files into the active workspace.
    window.addEventListener("paste", async (e)=>{
      if(isEditorOpen() || wipeTool.isOpen()) return;
      const target = e.target;
      if(target && target.closest && target.closest("input, textarea, select, [contenteditable='true']")) return;
      const items = Array.from(e.clipboardData?.items || []);
      const files = [];
      for(const item of items){
        if(item.kind === "file"){
          const f = item.getAsFile();
          if(f && (isImagePdfMode() ? isImageFile(f) : isSupportedImportFile(f))) files.push(f);
        }
      }
      if(!files.length && e.clipboardData?.files?.length){
        for(const f of Array.from(e.clipboardData.files)){
          if(f && (isImagePdfMode() ? isImageFile(f) : isSupportedImportFile(f))) files.push(f);
        }
      }
      if(!files.length) return;
      e.preventDefault();
      if(isImagePdfMode()) await addImagePdfFiles(files);
      else {
        normalizeInsertBox();
        await importFiles(files, getInsertIndex());
      }
    });

    btnUndo.addEventListener("click", undo);
    btnRedo.addEventListener("click", redo);
    btnDelete.addEventListener("click", deleteSelected);
    btnEdit.addEventListener("click", openEditorForSelection);
    btnWipe.addEventListener("click", () => {
      if(pages.length) { wipeTool.open(); return; }
      wipeAfterImport = true;
      fileInput.click();
    });
    fileInput.addEventListener("cancel", () => { wipeAfterImport = false; });
    btnExport.addEventListener("click", ()=> isImagePdfMode() ? exportImagePdf() : exportPdf());
    btnClear.addEventListener("click", ()=> isImagePdfMode() ? clearImagePdfItems() : clearWorkspace());
    btnSelectAll.addEventListener("click", selectAll);
    btnInvert.addEventListener("click", invertSelection);

    tabPreview.addEventListener("click", ()=> setTab("preview"));
    tabHelp.addEventListener("click", ()=> setTab("help"));
    btnShortcuts.addEventListener("click", openTools);

    btnRefreshPreview.addEventListener("click", ()=> schedulePreviewMaybe(true));
    autoPreview.addEventListener("change", ()=> schedulePreviewMaybe(true));
    zoomRange.addEventListener("input", ()=>{
      zoomLabel.textContent = `${zoomRange.value}%`;
      // Zoom changes don't require rebuilding bytes
      schedulePreviewMaybe(true);
    });
    zoomLabel.textContent = `${zoomRange.value}%`;

    const onResize = debounce(()=> schedulePreviewMaybe(true), 200);
    window.addEventListener("resize", onResize);

    btnLang.addEventListener("change", changeLanguage);
    $("#returnToFiles").addEventListener("click", () => window.PaperlineAndroid?.closeEditor());
    $("#copyPages").addEventListener("click", copySelected);
    $("#cutPages").addEventListener("click", cutSelected);
    $("#pastePages").addEventListener("click", pasteAfterSelection);
    $("#moveEarlier").addEventListener("click", () => moveSelection(-1));
    $("#moveLater").addEventListener("click", () => moveSelection(1));
    $("#editUndo").addEventListener("click", undo);
    $("#editRedo").addEventListener("click", redo);

    // -------------------------------------------------------------------------
    // Help panel rendering + offline controls
    // -------------------------------------------------------------------------
    function renderHelpPanel(){
      if (isAndroid) {
        const guide = document.createElement("p");
        guide.textContent = t("mobile_help");
        helpPanel.replaceChildren(guide);
        return;
      }
      helpPanel.innerHTML = t("help_html", {mod: modKeyName()});
      for (const id of ["btnCacheOffline", "btnClearOffline"]) {
        $("#" + id, helpPanel)?.closest(".box")?.remove();
      }
      const note = document.createElement("p");
      note.textContent = t("offline");
      helpPanel.append(note);
    }

    // Boot
    // -------------------------------------------------------------------------
    async function boot(){
      initLanguage();
      setTab("preview");
      setAppTab("editor");
      renderImagePdfList();
      previewStatus.textContent = t("status_ready");

      initHistory();
      renderAll();
      try {
        const document = await initialPdf();
        if (document) {
          await importFiles([document], 0);
          if (grayscaleRequested) await exportGrayscale(true);
        }
      } catch (error) {
        showToast(t("toast_import_failed_title"), error.message, "danger");
      }
    }

    boot();
  })();
