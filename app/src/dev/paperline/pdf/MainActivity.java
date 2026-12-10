package dev.paperline.pdf;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.database.Cursor;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.view.*;
import android.widget.*;
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader;
import com.tom_roush.pdfbox.multipdf.PDFMergerUtility;
import com.tom_roush.pdfbox.pdmodel.PDDocument;
import com.tom_roush.pdfbox.pdmodel.interactive.form.*;
import com.tom_roush.pdfbox.rendering.PDFRenderer;
import com.tom_roush.pdfbox.text.PDFTextStripper;
import java.io.*;
import java.util.*;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;
import org.json.JSONArray;

public final class MainActivity extends Activity {
    private static final String CONTACT = "https://engineering-with-sheng.github.io/cv-portfolio/";
    private static final int GREEN = 0xff16463c, INK = 0xff192e28, PAPER = 0xfff7f6ef, MUTED = 0xff4d635a;
    private static final int OPEN = 1, SAVE = 2, MERGE = 3, IMAGES = 4;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final List<PdfEdits.Mark> marks = new ArrayList<>();
    private final Map<String, String> fields = new LinkedHashMap<>();
    private LinearLayout root;
    private PageView pageView;
    private TextView pageLabel, hint;
    private Uri source, lastExport;
    private int page, pageCount, mode, copies, generation, renderVersion;
    private String name;
    private boolean busy;
    private Bitmap bitmap;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        PDFBoxResourceLoader.init(getApplicationContext());
        getWindow().setStatusBarColor(GREEN);
        getWindow().setNavigationBarColor(GREEN);
        showHome();
        if (getIntent().getData() != null) open(getIntent().getData(), "");
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent.getData() != null) leave(() -> open(intent.getData(), ""));
    }

    @Override public void onBackPressed() {
        if (source == null) super.onBackPressed();
        else leave(this::showHome);
    }

    private void leave(Runnable action) {
        if (busy) return;
        if (marks.isEmpty() && fields.isEmpty()) action.run();
        else new AlertDialog.Builder(this).setTitle("Leave this PDF?")
                .setMessage("Save a copy to keep your unsaved changes.")
                .setNegativeButton("Keep editing", null)
                .setNeutralButton("Save copy", (d, w) -> { copies = 0; save(); })
                .setPositiveButton("Discard changes", (d, w) -> action.run()).show();
    }

    private int dp(float n) { return Math.round(n * getResources().getDisplayMetrics().density); }
    private void base() {
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(PAPER);
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        setContentView(root);
    }
    private TextView label(String value, int size, int color) {
        TextView view = new TextView(this);
        view.setText(value);
        view.setTextSize(size);
        view.setTextColor(color);
        return view;
    }
    private Button button(String value, Runnable click) {
        Button b = new Button(this, null, android.R.attr.borderlessButtonStyle);
        b.setAllCaps(false);
        b.setMinWidth(dp(48));
        b.setPadding(dp(7), 0, dp(7), 0);
        b.setText(value);
        b.setTextColor(GREEN);
        b.setOnClickListener(v -> click.run());
        return b;
    }
    private LinearLayout row() {
        LinearLayout line = new LinearLayout(this);
        line.setGravity(Gravity.CENTER_VERTICAL);
        root.addView(line, new LinearLayout.LayoutParams(-1, -2));
        return line;
    }
    private void showHome() {
        generation++;
        source = null;
        bitmap = null;
        marks.clear();
        fields.clear();
        lastExport = null;
        base();
        LinearLayout top = row();
        TextView brand = label("Paperline PDF", 21, GREEN);
        brand.setPadding(dp(20), dp(10), 0, dp(10));
        brand.setTypeface(null, Typeface.BOLD);
        top.addView(brand, new LinearLayout.LayoutParams(0, -2, 1));
        top.addView(button("Contact", this::contact));
        ScrollView scroll = new ScrollView(this);
        root.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));
        LinearLayout list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        list.setPadding(dp(20), dp(22), dp(20), dp(22));
        scroll.addView(list);
        TextView title = label("Your PDFs", 38, INK);
        title.setTypeface(Typeface.create("serif", Typeface.NORMAL));
        list.addView(title);
        list.addView(label("By Sheng Qi", 15, MUTED));
        Button open = button("Open a PDF", () -> pick(OPEN, "application/pdf", false));
        open.setBackgroundTintList(ColorStateList.valueOf(GREEN));
        open.setBackground(shape(GREEN, 12));
        open.setTextColor(Color.WHITE);
        LinearLayout.LayoutParams openSize = new LinearLayout.LayoutParams(-1, dp(52));
        openSize.setMargins(0, dp(24), 0, dp(12));
        list.addView(open, openSize);
        list.addView(button("Combine PDFs", () -> pick(MERGE, "application/pdf", true)));
        list.addView(button("Images to PDF", () -> pick(IMAGES, "image/*", true)));
        TextView recent = label("Recent", 23, INK);
        recent.setPadding(0, dp(23), 0, dp(8));
        list.addView(recent);
        JSONArray items = recent();
        if (items.length() == 0) list.addView(label("PDFs you open will appear here.", 15, MUTED));
        for (int i = 0; i < items.length(); i++) {
            Uri uri = Uri.parse(items.optString(i));
            Button entry = button(displayName(uri), () -> open(uri, ""));
            entry.setGravity(Gravity.CENTER_VERTICAL | Gravity.LEFT);
            list.addView(entry, new LinearLayout.LayoutParams(-1, dp(55)));
        }
    }

    private GradientDrawable shape(int color, int corner) {
        GradientDrawable background = new GradientDrawable();
        background.setColor(color);
        background.setCornerRadius(dp(corner));
        return background;
    }
    private void contact() {
        try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(CONTACT))); }
        catch (android.content.ActivityNotFoundException e) { message(CONTACT); }
    }
    private JSONArray recent() {
        try { return new JSONArray(getPreferences(0).getString("recent", "[]")); }
        catch (Exception e) { return new JSONArray(); }
    }
    private void remember(Uri uri) {
        JSONArray list = recent(), updated = new JSONArray();
        updated.put(uri.toString());
        for (int i = 0; i < list.length() && updated.length() < 12; i++) {
            String previous = list.optString(i);
            if (!previous.equals(uri.toString())) updated.put(previous);
        }
        getPreferences(0).edit().putString("recent", updated.toString()).apply();
    }
    private String displayName(Uri uri) {
        try (Cursor c = getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0);
        } catch (RuntimeException ignored) {}
        return "Document.pdf";
    }
    private InputStream input(Uri uri) throws IOException {
        InputStream in = getContentResolver().openInputStream(uri);
        if (in == null) throw new IOException("File is unavailable.");
        return in;
    }
    private void pick(int code, String mime, boolean multi) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).setType(mime)
                .addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multi);
        startActivityForResult(intent, code);
    }
    private void save() { destination(name.replaceFirst("(?i)\\.pdf$", "") + "-paperline.pdf", SAVE); }
    private void destination(String filename, int code) {
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("application/pdf")
                .addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_TITLE, filename);
        startActivityForResult(intent, code);
    }
    private List<Uri> pendingInputs;
    private int pendingType;
    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (result != RESULT_OK || data == null) return;
        Uri uri = data.getData();
        if (request == OPEN && uri != null) {
            persist(uri);
            open(uri, "");
        } else if (request == SAVE && uri != null) {
            persist(uri);
            export(uri);
        } else if (request == 5 && uri != null && pendingInputs != null) {
            persist(uri);
            createPdf(uri, pendingInputs, pendingType);
            pendingInputs = null;
        } else if (request == MERGE || request == IMAGES) {
            ArrayList<Uri> documents = new ArrayList<>();
            ClipData selected = data.getClipData();
            if (selected != null) {
                for (int i = 0; i < selected.getItemCount(); i++) documents.add(selected.getItemAt(i).getUri());
            } else if (uri != null) documents.add(uri);
            if (documents.isEmpty() || request == MERGE && documents.size() < 2) {
                message("Select at least two PDFs to combine.");
                return;
            }
            pendingInputs = documents;
            pendingType = request;
            destination(request == MERGE ? "Combined.pdf" : "Images.pdf", 5);
        }
    }
    private void persist(Uri uri) {
        try { getContentResolver().takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION); }
        catch (SecurityException ignored) {}
    }
    private PDDocument load(Uri uri, String password) throws IOException {
        try (InputStream in = input(uri)) {
            return PDDocument.load(in, password, com.tom_roush.pdfbox.io.MemoryUsageSetting.setupMixed(16 * 1024 * 1024));
        }
    }
    private String password = "";
    private void open(Uri uri, String key) {
        if (busy) return;
        busy = true;
        message("Opening PDF…");
        worker.execute(() -> {
            try (PDDocument pdf = load(uri, key)) {
                int count = pdf.getNumberOfPages();
                if (count < 1) throw new IOException("PDF has no pages.");
                Bitmap first = render(pdf, 0);
                runOnUiThread(() -> {
                    busy = false;
                    generation++;
                    source = uri;
                    password = key;
                    name = displayName(uri);
                    page = mode = copies = 0;
                    pageCount = count;
                    bitmap = first;
                    marks.clear();
                    fields.clear();
                    lastExport = null;
                    remember(uri);
                    viewer();
                });
            } catch (com.tom_roush.pdfbox.pdmodel.encryption.InvalidPasswordException e) {
                runOnUiThread(() -> {
                    busy = false;
                    EditText value = new EditText(this);
                    value.setInputType(129);
                    new AlertDialog.Builder(this).setTitle("PDF password").setView(value)
                            .setNegativeButton("Cancel", null)
                            .setPositiveButton("Open", (d, w) -> open(uri, value.getText().toString())).show();
                });
            } catch (Exception e) { failure("Could not open this PDF."); }
        });
    }
    private Bitmap render(PDDocument pdf, int index) throws IOException {
        var box = pdf.getPage(index).getCropBox();
        float scale = Math.min(2.5f, 1900f / Math.max(box.getWidth(), box.getHeight()));
        return new PDFRenderer(pdf).renderImage(index, scale);
    }
    private void viewer() {
        base();
        LinearLayout top = row();
        top.addView(button("Files", () -> leave(this::showHome)));
        TextView filename = label(name, 16, INK);
        filename.setSingleLine();
        filename.setEllipsize(android.text.TextUtils.TruncateAt.MIDDLE);
        top.addView(filename, new LinearLayout.LayoutParams(0, -2, 1));
        top.addView(button("Find", this::search));
        top.addView(button("More", this::more));
        pageView = new PageView();
        root.addView(pageView, new LinearLayout.LayoutParams(-1, 0, 1));
        LinearLayout nav = row();
        nav.addView(button("Previous", () -> go(page - 1)));
        pageLabel = label("", 15, MUTED);
        pageLabel.setGravity(Gravity.CENTER);
        pageLabel.setOnClickListener(v -> jump());
        nav.addView(pageLabel, new LinearLayout.LayoutParams(0, dp(42), 1));
        nav.addView(button("Next", () -> go(page + 1)));
        hint = label("", 13, MUTED);
        hint.setGravity(Gravity.CENTER);
        root.addView(hint, new LinearLayout.LayoutParams(-1, dp(24)));
        LinearLayout tools = row();
        String[] names = {"Read", "Ink", "Highlight", "Text", "Sign"};
        for (int i = 0; i < names.length; i++) {
            int selected = i;
            Button tool = button(names[i], () -> {
                mode = selected;
                update();
            });
            tool.setTextSize(12);
            tool.setMinWidth(0);
            tool.setMinimumWidth(0);
            tools.addView(tool, new LinearLayout.LayoutParams(0, dp(52), 1));
        }
        update();
    }
    private void update() {
        pageLabel.setText((page + 1) + " / " + pageCount);
        String[] instructions = {"Pinch to zoom · Tap page number to jump", "Draw on the page",
                "Drag across the text to highlight", "Tap the page to place text", "Draw your signature on the page"};
        hint.setText(bitmap == null ? "Rendering page…" : instructions[mode]);
        pageView.invalidate();
    }
    private void go(int index) {
        if (busy || index < 0 || index >= pageCount || index == page) return;
        page = index;
        refresh();
    }
    private void refresh() {
        int version = ++renderVersion, ticket = generation, index = page;
        Uri file = source;
        String key = password;
        Map<String, String> values = new LinkedHashMap<>(fields);
        bitmap = null;
        pageView.reset();
        update();
        worker.execute(() -> {
            try (PDDocument pdf = load(file, key)) {
                applyFields(pdf, values);
                Bitmap rendered = render(pdf, index);
                runOnUiThread(() -> {
                    if (ticket != generation || version != renderVersion) return;
                    bitmap = rendered;
                    update();
                });
            } catch (Exception ex) {
                runOnUiThread(() -> {
                    if (ticket == generation && version == renderVersion) message("Could not render this page.");
                });
            }
        });
    }
    private void jump() {
        EditText number = new EditText(this);
        number.setInputType(2);
        new AlertDialog.Builder(this).setTitle("Go to page").setView(number).setNegativeButton("Cancel", null)
                .setPositiveButton("Go", (d, w) -> {
                    try {
                        int index = Integer.parseInt(number.getText().toString());
                        if (index < 1 || index > pageCount) message("Enter a page from 1 to " + pageCount + ".");
                        else go(index - 1);
                    } catch (NumberFormatException e) { message("Enter a valid page number."); }
                }).show();
    }
    private void more() {
        if (busy) return;
        String[] actions = {"Save a copy", "Share PDF", "Undo last mark", "Fill form fields",
                "Rotate current page in a copy", "Extract current page", "Contact Sheng Qi"};
        new AlertDialog.Builder(this).setTitle("PDF tools").setItems(actions, (d, i) -> {
            switch (i) {
                case 0: copies = 0; save(); break;
                case 1: share(); break;
                case 2:
                    if (!marks.isEmpty()) marks.remove(marks.size() - 1);
                    pageView.invalidate();
                    break;
                case 3: form(); break;
                case 4: copies = 1; destination("Rotated.pdf", SAVE); break;
                case 5: copies = 2; destination("Extracted page.pdf", SAVE); break;
                case 6: contact(); break;
            }
        }).show();
    }
    private void share() {
        if (lastExport == null && (!marks.isEmpty() || !fields.isEmpty())) {
            message("Save a copy before sharing your changes.");
            return;
        }
        Uri uri = lastExport == null ? source : lastExport;
        Intent send = new Intent(Intent.ACTION_SEND).setType("application/pdf").putExtra(Intent.EXTRA_STREAM, uri)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        send.setClipData(ClipData.newRawUri("PDF", uri));
        startActivity(Intent.createChooser(send, "Share PDF"));
    }
    private void search() {
        if (busy) return;
        EditText box = new EditText(this);
        box.setSingleLine();
        new AlertDialog.Builder(this).setTitle("Find in PDF").setView(box)
                .setNegativeButton("Cancel", null).setPositiveButton("Find", (d, w) -> {
                    String query = box.getText().toString().trim().toLowerCase(Locale.ROOT);
                    if (query.isEmpty()) return;
                    Uri file = source;
                    String key = password;
                    busy = true;
                    message("Searching…");
                    worker.execute(() -> {
                        try (PDDocument pdf = load(file, key)) {
                            PDFTextStripper stripper = new PDFTextStripper();
                            ArrayList<Integer> matches = new ArrayList<>();
                            for (int i = 1; i <= pdf.getNumberOfPages(); i++) {
                                stripper.setStartPage(i);
                                stripper.setEndPage(i);
                                if (stripper.getText(pdf).toLowerCase(Locale.ROOT).contains(query)) matches.add(i);
                            }
                            runOnUiThread(() -> {
                                busy = false;
                                if (matches.isEmpty()) { message("No matching text found."); return; }
                                String[] labels = new String[matches.size()];
                                for (int i = 0; i < labels.length; i++) labels[i] = "Page " + matches.get(i);
                                new AlertDialog.Builder(this).setTitle("Matching pages")
                                        .setItems(labels, (dialog, i) -> go(matches.get(i) - 1)).show();
                            });
                        } catch (Exception e) { failure("Could not search this PDF."); }
                    });
                }).show();
    }
    private void form() {
        Uri file = source;
        String key = password;
        busy = true;
        worker.execute(() -> {
            try (PDDocument pdf = load(file, key)) {
                PDAcroForm form = pdf.getDocumentCatalog().getAcroForm();
                Map<String, String> available = new LinkedHashMap<>();
                if (form != null) for (PDField f : form.getFieldTree()) {
                    if (f instanceof PDTextField && !f.isReadOnly()) {
                        available.put(f.getFullyQualifiedName(), f.getValueAsString());
                    }
                }
                runOnUiThread(() -> {
                    busy = false;
                    if (available.isEmpty()) { message("No editable text fields found."); return; }
                    String[] names = available.keySet().toArray(new String[0]);
                    new AlertDialog.Builder(this).setTitle("Fill a text field").setItems(names, (d, i) -> {
                        String field = names[i];
                        EditText value = new EditText(this);
                        value.setText(fields.getOrDefault(field, available.get(field)));
                        new AlertDialog.Builder(this).setTitle(field).setView(value).setNegativeButton("Cancel", null)
                                .setPositiveButton("Apply", (dialog, index) -> {
                                    fields.put(field, value.getText().toString());
                                    lastExport = null;
                                    refresh();
                                }).show();
                    }).show();
                });
            } catch (Exception e) { failure("Could not read form fields."); }
        });
    }
    private void applyFields(PDDocument pdf, Map<String, String> values) throws IOException {
        if (values.isEmpty()) return;
        PDAcroForm form = pdf.getDocumentCatalog().getAcroForm();
        for (Map.Entry<String, String> value : values.entrySet()) form.getField(value.getKey()).setValue(value.getValue());
    }
    private void export(Uri destination) {
        if (!password.isEmpty()) {
            new AlertDialog.Builder(this).setTitle("Save an unencrypted copy?")
                    .setMessage("The exported PDF will open without the original password.")
                    .setNegativeButton("Cancel", (d, w) -> copies = 0)
                    .setPositiveButton("Save copy", (d, w) -> writeCopy(destination)).show();
            return;
        }
        writeCopy(destination);
    }
    private void writeCopy(Uri destination) {
        Uri file = source;
        String key = password;
        int operation = copies, index = page;
        copies = 0;
        List<PdfEdits.Mark> edits = new ArrayList<>(marks);
        Map<String, String> values = new LinkedHashMap<>(fields);
        busy = true;
        worker.execute(() -> {
            try (PDDocument pdf = load(file, key)) {
                if ((!edits.isEmpty() || !values.isEmpty() || operation != 0)
                        && !pdf.getCurrentAccessPermission().canModify()) {
                    failure("This PDF restricts modifications.");
                    return;
                }
                applyFields(pdf, values);
                PdfEdits.apply(pdf, edits);
                if (operation == 1) {
                    var selected = pdf.getPage(index);
                    selected.setRotation((selected.getRotation() + 90) % 360);
                } else if (operation == 2) {
                    for (int i = pdf.getNumberOfPages() - 1; i >= 0; i--) if (i != index) pdf.removePage(i);
                }
                pdf.setAllSecurityToBeRemoved(true);
                writePdf(pdf, destination);
                runOnUiThread(() -> {
                    busy = false;
                    if (operation == 0) lastExport = destination;
                    message("PDF copy saved.");
                });
            } catch (Exception e) { failure("Could not save the PDF copy."); }
        });
    }
    private void writePdf(PDDocument pdf, Uri uri) throws IOException {
        File staged = File.createTempFile("paperline-", ".pdf", getCacheDir());
        try {
            pdf.save(staged);
            try (InputStream in = new FileInputStream(staged);
                    OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                if (out == null) throw new IOException("Cannot write the selected file.");
                byte[] buffer = new byte[64 * 1024];
                int length;
                while ((length = in.read(buffer)) != -1) out.write(buffer, 0, length);
            }
        } finally { staged.delete(); }
    }
    private void createPdf(Uri output, List<Uri> inputs, int type) {
        busy = true;
        worker.execute(() -> {
            try (PDDocument result = new PDDocument()) {
                PDFMergerUtility merger = new PDFMergerUtility();
                for (Uri uri : inputs) {
                    if (type == MERGE) {
                        try (PDDocument part = load(uri, "")) {
                            if (!part.getCurrentAccessPermission().canAssembleDocument()) {
                                throw new IOException("PDF assembly is restricted.");
                            }
                            merger.appendDocument(result, part);
                        }
                    } else appendImage(result, uri);
                }
                writePdf(result, output);
                runOnUiThread(() -> {
                    busy = false;
                    open(output, "");
                });
            } catch (Exception e) { failure("Could not create the PDF. Check that the selected files can be opened."); }
        });
    }
    private void appendImage(PDDocument pdf, Uri uri) throws IOException {
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inJustDecodeBounds = true;
        try (InputStream in = input(uri)) { BitmapFactory.decodeStream(in, null, options); }
        options.inSampleSize = 1;
        while (Math.max(options.outWidth, options.outHeight) / options.inSampleSize > 2600) options.inSampleSize *= 2;
        options.inJustDecodeBounds = false;
        Bitmap image;
        try (InputStream in = input(uri)) { image = BitmapFactory.decodeStream(in, null, options); }
        if (image == null) throw new IOException("Unsupported image.");
        try {
            float scale = Math.min(595f / image.getWidth(), 842f / image.getHeight());
            float width = image.getWidth() * scale, height = image.getHeight() * scale;
            var page = new com.tom_roush.pdfbox.pdmodel.PDPage(
                    new com.tom_roush.pdfbox.pdmodel.common.PDRectangle(width, height));
            pdf.addPage(page);
            try (var stream = new com.tom_roush.pdfbox.pdmodel.PDPageContentStream(pdf, page)) {
                stream.drawImage(com.tom_roush.pdfbox.pdmodel.graphics.image.JPEGFactory.createFromImage(pdf, image),
                        0, 0, width, height);
            }
        } finally { image.recycle(); }
    }
    private void failure(String text) { runOnUiThread(() -> { busy = false; message(text); }); }
    private void message(String text) { Toast.makeText(this, text, Toast.LENGTH_SHORT).show(); }

    private final class PageView extends View {
        private final Paint brush = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        private final RectF sheet = new RectF();
        private final ScaleGestureDetector scaler;
        private PdfEdits.Mark stroke;
        private float zoom = 1, panX, panY, lastX, lastY;
        private boolean pinched;

        PageView() {
            super(MainActivity.this);
            setContentDescription("PDF page");
            setBackgroundColor(0xffdbe6dd);
            scaler = new ScaleGestureDetector(MainActivity.this, new ScaleGestureDetector.SimpleOnScaleGestureListener() {
                @Override public boolean onScale(ScaleGestureDetector d) {
                    float next = Math.max(1, Math.min(5, zoom * d.getScaleFactor()));
                    float ratio = next / zoom;
                    panX = (panX + getWidth() / 2f - d.getFocusX()) * ratio + d.getFocusX() - getWidth() / 2f;
                    panY = (panY + getHeight() / 2f - d.getFocusY()) * ratio + d.getFocusY() - getHeight() / 2f;
                    zoom = next;
                    clamp();
                    invalidate();
                    return true;
                }
            });
        }
        void reset() { zoom = 1; panX = panY = 0; stroke = null; }
        private float fit() {
            return Math.max(0.01f, Math.min((getWidth() - dp(24f)) / (float) bitmap.getWidth(),
                    (getHeight() - dp(24f)) / (float) bitmap.getHeight()));
        }
        private void clamp() {
            float maxX = Math.max(0, (bitmap.getWidth() * fit() * zoom - getWidth()) / 2f);
            float maxY = Math.max(0, (bitmap.getHeight() * fit() * zoom - getHeight()) / 2f);
            panX = Math.max(-maxX, Math.min(maxX, panX));
            panY = Math.max(-maxY, Math.min(maxY, panY));
        }
        @Override protected void onDraw(Canvas canvas) {
            if (bitmap == null) return;
            clamp();
            float scale = fit() * zoom;
            float w = bitmap.getWidth() * scale, h = bitmap.getHeight() * scale;
            float x = (getWidth() - w) / 2 + panX, y = (getHeight() - h) / 2 + panY;
            sheet.set(x, y, x + w, y + h);
            brush.setColor(Color.WHITE);
            canvas.drawBitmap(bitmap, null, sheet, brush);
            canvas.save();
            canvas.clipRect(sheet);
            for (PdfEdits.Mark mark : marks) if (mark.page == page) drawMark(canvas, mark);
            if (stroke != null) drawMark(canvas, stroke);
            canvas.restore();
        }
        private void drawMark(Canvas canvas, PdfEdits.Mark mark) {
            PointF first = mark.points.get(0);
            float x = sheet.left + first.x * sheet.width(), y = sheet.top + first.y * sheet.height();
            brush.setColor(mark.color);
            if (mark.text != null) {
                brush.setTextSize(Math.max(dp(10), sheet.width() / 48));
                canvas.drawText(mark.text, x, y, brush);
                return;
            }
            float width = Math.max(dp(2), sheet.width() / (mark.color == PdfEdits.HIGHLIGHT ? 54 : 245));
            brush.setStrokeWidth(width);
            brush.setStrokeCap(Paint.Cap.ROUND);
            brush.setStrokeJoin(Paint.Join.ROUND);
            if (mark.points.size() == 1) { canvas.drawCircle(x, y, width / 2, brush); return; }
            Path path = new Path();
            path.moveTo(x, y);
            for (int i = 1; i < mark.points.size(); i++) {
                PointF next = mark.points.get(i);
                path.lineTo(sheet.left + next.x * sheet.width(), sheet.top + next.y * sheet.height());
            }
            brush.setStyle(Paint.Style.STROKE);
            canvas.drawPath(path, brush);
            brush.setStyle(Paint.Style.FILL);
        }
        private PointF point(float x, float y) {
            return new PointF(unit((x - sheet.left) / sheet.width()), unit((y - sheet.top) / sheet.height()));
        }
        private float unit(float value) { return Math.max(0, Math.min(1, value)); }
        @Override public boolean onTouchEvent(android.view.MotionEvent event) {
            if (bitmap == null || busy) return true;
            int action = event.getActionMasked();
            float x = event.getX(), y = event.getY();
            scaler.onTouchEvent(event);
            if (action == MotionEvent.ACTION_DOWN) {
                lastX = x;
                lastY = y;
                pinched = false;
                if (sheet.contains(x, y) && (mode == 1 || mode == 2 || mode == 4)) {
                    int color = mode == 1 ? PdfEdits.INK : mode == 2 ? PdfEdits.HIGHLIGHT : PdfEdits.SIGN;
                    stroke = new PdfEdits.Mark(page, color, null, point(x, y));
                }
            } else if (action == MotionEvent.ACTION_POINTER_DOWN) {
                pinched = true;
                stroke = null;
            } else if (action == MotionEvent.ACTION_MOVE && !pinched) {
                if (stroke != null) stroke.points.add(point(x, y));
                else if (mode == 0 && zoom > 1) {
                    panX += x - lastX;
                    panY += y - lastY;
                    clamp();
                }
                lastX = x;
                lastY = y;
            } else if (action == MotionEvent.ACTION_UP) {
                if (stroke != null) {
                    stroke.points.add(point(x, y));
                    marks.add(stroke);
                    lastExport = null;
                } else if (!pinched && mode == 3 && sheet.contains(x, y)) addText(point(x, y));
                stroke = null;
                performClick();
            } else if (action == MotionEvent.ACTION_CANCEL) stroke = null;
            invalidate();
            return true;
        }
        @Override public boolean performClick() { return super.performClick(); }
    }
    private void addText(PointF at) {
        EditText value = new EditText(this);
        value.setSingleLine();
        new AlertDialog.Builder(this).setTitle("Add text").setView(value).setNegativeButton("Cancel", null)
                .setPositiveButton("Add", (d, w) -> {
                    String text = value.getText().toString().trim();
                    if (text.isEmpty()) return;
                    try {
                        com.tom_roush.pdfbox.pdmodel.font.PDType1Font.HELVETICA.encode(text);
                        marks.add(new PdfEdits.Mark(page, PdfEdits.TEXT, text, at));
                        lastExport = null;
                        pageView.invalidate();
                    } catch (Exception e) { message("Some characters are unsupported by the annotation font."); }
                }).show();
    }
}
