# Paperline PDF

A free Android PDF app by Sheng Qi. [Open the download page](https://engineering-with-sheng.github.io/adobe-acrobat/) · [Contact](https://engineering-with-sheng.github.io/cv-portfolio/)

Paperline works on Android 8.0 and later. It has no account, payment, app activation, network permission, or analytics. Android grants file access through the system picker.

- Open PDFs, including password-protected documents, and search selectable text.
- Zoom, navigate by page, reopen recent files, and share PDFs.
- Draw, highlight, add text, fill AcroForm text fields, and draw a visible signature.
- Save marks into a separate PDF copy. Drawn signatures are visual signatures.
- Combine PDFs, convert images to PDF, rotate a page in a copy, or extract the current page.

## Build

Use PowerShell 7 on Windows with JDK 17 or newer, Android SDK Platform 35, and Android SDK Build Tools 36.0.0. Set `JAVA_HOME` to the JDK. Create your own PKCS#12 signing key with the alias `paperline` and supply its password in the local `PAPERLINE_KEY_PASSWORD` environment variable. Keep the key and password outside the checkout.

```powershell
./build.ps1 -AndroidJar <path-to-android.jar> -BuildTools <path-to-build-tools> -Keystore <path-to-signing-key>
```

The script downloads pinned dependencies from Maven Central and verifies the resulting signature. Output is `build/paperline.apk`.

## Source and dependencies

Paperline's original source is dedicated to the public domain through [CC0](COPYING). Bundled [PDFBox-Android](https://github.com/TomRoush/PdfBox-Android) and [Bouncy Castle](https://www.bouncycastle.org/about/license/) components retain their own licenses. See [THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES.md).
