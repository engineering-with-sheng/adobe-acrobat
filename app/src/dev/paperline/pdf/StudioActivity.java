package dev.paperline.pdf;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import org.json.JSONArray;
import org.json.JSONException;

import java.io.*;
import java.util.ArrayList;
import java.util.Collections;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class StudioActivity extends Activity {
    private static final String HOST = "paperline.invalid";
    private static final int PICK = 1, SAVE = 2;
    private static final String PENDING = "pendingExport";
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final SaveBridge bridge = new SaveBridge();
    private WebView editor;
    private ValueCallback<Uri[]> chooser;
    private Uri initialDocument;
    private String documentName;
    private File staging;
    private FileOutputStream export;
    private String exportName;
    private boolean awaitingDestination;

    @Override protected void attachBaseContext(Context base) {
        super.attachBaseContext(MainActivity.localizedContext(base));
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        // Android can close this screen while the save picker is open. Keep the prepared file for its answer.
        String waiting = state == null ? null : state.getString(PENDING);
        if (waiting != null) {
            File prepared = new File(getCacheDir(), waiting);
            if (prepared.isFile()) {
                staging = prepared;
                awaitingDestination = true;
            }
        }
        getWindow().setStatusBarColor(0xff16463c);
        getWindow().setNavigationBarColor(0xff16463c);
        initialDocument = getIntent().getData();
        documentName = initialDocument == null ? null : displayName(initialDocument);
        editor = new WebView(this);
        editor.setBackgroundColor(0xff12231e);
        FrameLayout container = new FrameLayout(this);
        container.setBackgroundColor(0xff12231e);
        container.setOnApplyWindowInsetsListener((view, insets) -> {
            view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        editor.getSettings().setJavaScriptEnabled(true);
        editor.getSettings().setDomStorageEnabled(true);
        editor.getSettings().setAllowFileAccess(false);
        editor.getSettings().setJavaScriptCanOpenWindowsAutomatically(false);
        editor.getSettings().setSupportMultipleWindows(false);
        editor.addJavascriptInterface(bridge, "PaperlineAndroid");
        editor.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return request.isForMainFrame();
            }

            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return resource(request.getUrl());
            }
        });
        editor.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (chooser != null) chooser.onReceiveValue(null);
                chooser = callback;
                boolean images = false;
                for (String accepted : params.getAcceptTypes()) {
                    if ("image/*".equals(accepted)) images = true;
                    if (accepted.contains("pdf")) { images = false; break; }
                }
                Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT).setType(images ? "image/*" : "*/*")
                        .addCategory(Intent.CATEGORY_OPENABLE)
                        .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                if (!images) pick.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/pdf", "image/*",
                        "text/html", "application/xhtml+xml", "text/csv", "text/comma-separated-values", "text/tab-separated-values",
                        "application/vnd.ms-excel", "application/vnd.ms-excel.sheet.macroenabled.12",
                        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                        "application/vnd.openxmlformats-officedocument.spreadsheetml.template"});
                startActivityForResult(pick, PICK);
                return true;
            }
        });
        container.addView(editor, new FrameLayout.LayoutParams(-1, -1));
        setContentView(container);
        String language = getResources().getConfiguration().getLocales().get(0).getLanguage();
        editor.loadUrl("https://" + HOST + "/index.html?platform=android&lang=" + Uri.encode(language)
                + (initialDocument == null ? "" : "&document=1")
                + (getIntent().getBooleanExtra("grayscale", false) ? "&grayscale=1" : ""));
    }

    @Override public void onBackPressed() {
        String closePanel = "(() => {"
                + "const tools = document.getElementById('toolDialog');"
                + "if (tools?.open) { tools.close(); return true; }"
                + "if (document.getElementById('wipeDialog')?.open) {"
                + "document.getElementById('wipeClose').click(); return true; }"
                + "for (const [modal, button] of [['sigModal','sigCancel'], ['editorModal','editorClose']]) {"
                + "if (document.getElementById(modal)?.classList.contains('show')) {"
                + "document.getElementById(button).click(); return true; }}"
                + "return false; })()";
        editor.evaluateJavascript(closePanel, consumed -> {
            if (!Boolean.parseBoolean(consumed)) finish();
        });
    }

    private WebResourceResponse resource(Uri uri) {
        if (!"https".equals(uri.getScheme()) || !HOST.equals(uri.getHost())) return unavailable();
        String path = uri.getPath();
        if (path == null || path.contains("..") || path.indexOf('\\') >= 0) return unavailable();
        try {
            if (path.equals("/document.pdf") && initialDocument != null) {
                InputStream in = getContentResolver().openInputStream(initialDocument);
                if (in == null) return unavailable();
                WebResourceResponse document = new WebResourceResponse("application/pdf", null, in);
                document.setResponseHeaders(Collections.singletonMap("X-Paperline-Filename", Uri.encode(documentName)));
                return document;
            }
            String kind = "application/octet-stream";
            if (path.endsWith(".html")) kind = "text/html";
            else if (path.endsWith(".css")) kind = "text/css";
            else if (path.endsWith(".js") || path.endsWith(".mjs")) kind = "text/javascript";
            else if (path.endsWith(".wasm")) kind = "application/wasm";
            String encoding = kind.startsWith("text/") ? "UTF-8" : null;
            return new WebResourceResponse(kind, encoding, getAssets().open("editor" + path));
        } catch (IOException | SecurityException exception) {
            return unavailable();
        }
    }

    private WebResourceResponse unavailable() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    private String displayName(Uri uri) {
        try (Cursor files = getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (files != null && files.moveToFirst() && files.getString(0) != null) return files.getString(0);
        } catch (RuntimeException ignored) {}
        return "Document.pdf";
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == PICK) {
            ValueCallback<Uri[]> callback = chooser;
            chooser = null;
            if (callback == null) return;
            ArrayList<Uri> files = new ArrayList<>();
            if (result == RESULT_OK && data != null) {
                ClipData selected = data.getClipData();
                if (selected != null) {
                    for (int i = 0; i < selected.getItemCount(); i++) files.add(selected.getItemAt(i).getUri());
                } else if (data.getData() != null) files.add(data.getData());
            }
            callback.onReceiveValue(files.isEmpty() ? null : files.toArray(new Uri[0]));
        } else if (request == SAVE) {
            Uri destination = result == RESULT_OK && data != null ? data.getData() : null;
            finishExport(destination);
        }
    }

    private void finishExport(Uri destination) {
        File pending;
        synchronized (bridge) {
            pending = staging;
            staging = null;
            awaitingDestination = false;
        }
        if (pending == null) {
            if (destination != null) {
                // The picker already made an empty document. Remove it so it is not mistaken for the export.
                try { DocumentsContract.deleteDocument(getContentResolver(), destination); }
                catch (IOException | RuntimeException ignored) {}
                notifyUser(R.string.cannot_save);
            }
            return;
        }
        if (destination == null) {
            pending.delete();
            return;
        }
        worker.execute(() -> {
            try (InputStream in = new FileInputStream(pending);
                 OutputStream out = getContentResolver().openOutputStream(destination, "wt")) {
                if (out == null) throw new IOException("Could not open the destination.");
                MainActivity.copy(in, out);
                runOnUiThread(() -> notifyUser(R.string.copy_saved));
            } catch (IOException | SecurityException problem) {
                runOnUiThread(() -> notifyUser(R.string.cannot_save));
            } finally {
                pending.delete();
            }
        });
    }

    private static String exportType(String name) {
        if (name.endsWith(".html")) return "text/html";
        if (name.endsWith(".csv")) return "text/csv";
        if (name.endsWith(".zip")) return "application/zip";
        if (name.endsWith(".tsv")) return "text/tab-separated-values";
        if (name.endsWith(".xlsx")) return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
        return "application/pdf";
    }

    private void notifyUser(int label) {
        Toast.makeText(this, label, Toast.LENGTH_SHORT).show();
    }

    private final class SaveBridge {
        @JavascriptInterface public void showTools(String title, String actions, int grayscaleIndex) {
            try {
                JSONArray entries = new JSONArray(actions);
                String[] labels = new String[entries.length()];
                for (int i = 0; i < labels.length; i++) labels[i] = entries.getString(i);
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) return;
                    new AlertDialog.Builder(StudioActivity.this).setTitle(title).setItems(labels, (dialog, index) -> {
                        String select = "window.paperlineChooseTool(" + index + ",true)";
                        if (index == grayscaleIndex) {
                            new AlertDialog.Builder(StudioActivity.this).setTitle(R.string.grayscale_copy)
                                    .setMessage(R.string.grayscale_details).setNegativeButton(R.string.cancel, null)
                                    .setPositiveButton(R.string.save_copy_short, (confirm, action) ->
                                            editor.evaluateJavascript(select, null)).show();
                        } else editor.evaluateJavascript(select, null);
                    })
                            .setNegativeButton(R.string.cancel, null).show();
                });
            } catch (JSONException ignored) {}
        }

        @JavascriptInterface public synchronized boolean beginSave(String filename) {
            if (staging != null || filename == null) return false;
            try {
                staging = File.createTempFile("paperline-export-", ".pdf", getCacheDir());
                export = new FileOutputStream(staging);
                exportName = new File(filename).getName().replace('/', '_').replace('\\', '_');
                return true;
            } catch (IOException failure) {
                cancelSave();
                return false;
            }
        }

        @JavascriptInterface public synchronized boolean writeChunk(String chunk) {
            if (export == null || chunk == null) return false;
            try {
                export.write(Base64.decode(chunk, Base64.DEFAULT));
                return true;
            } catch (IOException | IllegalArgumentException failure) {
                cancelSave();
                return false;
            }
        }

        @JavascriptInterface public synchronized boolean finishSave() {
            if (export == null) return false;
            try {
                export.close();
                export = null;
                awaitingDestination = true;
                String name = exportName;
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) return;
                    Intent create = new Intent(Intent.ACTION_CREATE_DOCUMENT).setType(exportType(name))
                            .addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_TITLE, name);
                    startActivityForResult(create, SAVE);
                });
                return true;
            } catch (IOException failure) {
                cancelSave();
                return false;
            }
        }

        @JavascriptInterface public synchronized void cancelSave() {
            if (awaitingDestination) return;
            if (export != null) {
                try { export.close(); } catch (IOException ignored) {}
                export = null;
            }
            if (staging != null) staging.delete();
            staging = null;
        }

        @JavascriptInterface public void closeEditor() {
            runOnUiThread(StudioActivity.this::finish);
        }
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        synchronized (bridge) {
            if (awaitingDestination && staging != null) state.putString(PENDING, staging.getName());
        }
    }

    @Override protected void onDestroy() {
        synchronized (bridge) {
            if (!awaitingDestination || isFinishing()) {
                awaitingDestination = false;
                bridge.cancelSave();
            }
        }
        if (chooser != null) chooser.onReceiveValue(null);
        editor.removeJavascriptInterface("PaperlineAndroid");
        editor.destroy();
        worker.shutdown();
        super.onDestroy();
    }
}
