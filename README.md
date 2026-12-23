# Paperline PDF

A free PDF app by Sheng Qi for Android, macOS, Linux, and Windows. [Open the download page](https://engineering-with-sheng.github.io/adobe-acrobat/) · [Contact](mailto:thepotentialdropout@gmail.com) · [Donate](https://www.patreon.com/ThePotentialDropout)

Paperline works on Android 8.0 and later. It has no account, payment, app activation, network permission, or analytics. Android grants file access through the system picker.

- Open PDFs, including password-protected documents, and search selectable text.
- Pinch to zoom, swipe left and right to turn pages in Read mode, reopen recent files, and share PDFs.
- Draw, highlight, add text, fill AcroForm text fields, and draw a visible signature. Undo and redo edits while the PDF is open.
- Choose English, French, or Simplified Chinese from the home screen.
- Reorder pages in a PDF or arrange the input files before combining them.
- Save marks into a separate PDF copy. Drawn signatures are visual signatures.
- Combine PDFs, convert images to PDF, rotate a page in a copy, or extract the current page.
- Export a grayscale copy from the viewer or editor’s Tools menu. Exporting a complete PDF keeps existing searchable text and editable AcroForm fields. Common text, vector, image, and form appearance colors are converted in place. Specialized color spaces, gradients, and some image encodings may retain color. For documents with forms, export the complete source PDF without duplicate pages.

### Wipe or replace words

Choose **Wipe words** in the editor to remove private details before sharing a PDF, web page (HTML), CSV file or Excel workbook. Type a word, phrase or number, or select it on the page, then choose **Wipe** or **Replace**. Add many words at once, one per line, and set **Wipe**, **Replace with** or **Only highlight** for each. Every match is highlighted. Star a word to keep it in your check list, which is saved on the device and used on every file you open.

Open several files of different types together. PDF pages, Excel sheets and web page tabs each appear as a page, and one export saves all the clean files, in their own formats, in a .zip. In a PDF, **Cover an area** wipes pictures and scans.

A PDF export is a new PDF built from redrawn pages at 200 DPI, with a new search layer for the text that remains. The original PDF's text, fonts, metadata, form data, comments, attachments and earlier revisions are not copied. Form fields, links and bookmarks are not kept.

Other files keep their format:

- **HTML:** visible text, layout and embedded pictures are kept. Scripts, comments, links, metadata, linked pictures and text the page hides are left out.
- **CSV and TSV:** the same rows and columns, saved as UTF-8.
- **Excel (.xlsx, .xlsm, .xltx):** values, layout and cell styles are kept, saved as .xlsx. Formulas become their last calculated values. Comments, charts, pictures, macros, links, filters, names and document details are left out. Hidden rows, columns and sheets are shown for review and stay in the export. Save older .xls files as .xlsx first.

Paperline reads every finished file back and does not save it if a wiped word is still there.

Words inside pictures and handwriting are not detected, so check every page. A blank space can still hint at the length of the wiped word.

#### Disclaimer

Use Paperline only for lawful purposes. Do not use it to forge or falsify documents, commit fraud, mislead anyone, or hide or destroy records you are required to keep. Keep your original files. Paperline and its author are not responsible for misuse or for any harm that results from it. All responsibility rests with the user, including anyone who ignores these warnings.

Open **Advanced editor** on Android to access the shared desktop editor. It supports thumbnail-based page organization, insert, delete, copy, cut and paste, page previews, ink, text and image overlays, highlighting, cover-up boxes, drawn signatures, experimental replacement of some existing PDF text, and configurable image-to-PDF conversion. A cover-up box only hides content. Use **Wipe words** to remove it permanently.

## Build

Use PowerShell 7 on Windows with Node.js 24, JDK 17 or newer, Android SDK Platform 35, and Android SDK Build Tools 36.0.0. Set `JAVA_HOME` to the JDK. Create your own PKCS#12 signing key with the alias `paperline` and supply its password in the local `PAPERLINE_KEY_PASSWORD` environment variable. Keep the key and password outside the checkout.

```powershell
npm ci
./build.ps1 -AndroidJar <path-to-android.jar> -BuildTools <path-to-build-tools> -Keystore <path-to-signing-key>
```

The script downloads pinned dependencies from Maven Central and verifies the resulting signature. Output is `build/paperline.apk`.

For desktop, run `npm ci` and `npm run desktop` to launch in development, or run `npm run package:desktop` on the target OS. The desktop workflow packages Windows and Linux x64 and macOS Apple silicon and Intel downloads.

## Source and dependencies

Paperline's original source is dedicated to the public domain through [CC0](COPYING). Bundled [PDFBox-Android](https://github.com/TomRoush/PdfBox-Android) and [Bouncy Castle](https://www.bouncycastle.org/about/license/) components retain their own licenses. See [THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES.md).
