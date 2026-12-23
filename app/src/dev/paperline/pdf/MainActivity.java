package dev.paperline.pdf;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.database.Cursor;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.graphics.drawable.StateListDrawable;
import android.graphics.pdf.LoadParams;
import android.graphics.pdf.PdfRenderer;
import android.graphics.pdf.RenderParams;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;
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
import java.util.function.Consumer;
import java.util.function.IntFunction;
import org.json.JSONArray;

public final class MainActivity extends Activity {
    private static final String CONTACT = "thepotentialdropout@gmail.com";
    private static final String DONATE = "https://www.patreon.com/ThePotentialDropout";
    private static final int GREEN = 0xff16463c, INK = 0xff192e28, PAPER = 0xfff7f6ef, MUTED = 0xff4d635a;
    private static final int OPEN = 1, SAVE = 2, MERGE = 3, IMAGES = 4;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final List<PdfEdits.Mark> marks = new ArrayList<>();
    private final Map<String, String> fields = new LinkedHashMap<>();
    private final Deque<Edit> undo = new ArrayDeque<>();
    private final Deque<Edit> redo = new ArrayDeque<>();
    private List<Integer> pageOrder = Collections.emptyList();
    private LinearLayout root;
    private PageView pageView;
    private TextView pageLabel, hint;
    private Button undoButton, redoButton;
    private Button[] viewerTools;
    private Uri source, lastExport;
    private int page, pageCount, mode, copies, generation, renderVersion;
    private String name;
    private boolean busy;
    private Bitmap bitmap;

    private static final class Edit {
        final Runnable apply, revert;
        final boolean refreshPage;

        Edit(Runnable apply, Runnable revert, boolean refreshPage) {
            this.apply = apply;
            this.revert = revert;
            this.refreshPage = refreshPage;
        }
    }

    private static final class RenderedPage {
        final int pageCount;
        final Bitmap bitmap;

        RenderedPage(int pageCount, Bitmap bitmap) {
            this.pageCount = pageCount;
            this.bitmap = bitmap;
        }
    }

    private static String languageTag(Context context) {
        return context.getSharedPreferences("settings", MODE_PRIVATE).getString("language", "");
    }

    @Override protected void attachBaseContext(Context base) {
        super.attachBaseContext(localizedContext(base));
    }

    static Context localizedContext(Context base) {
        String tag = languageTag(base);
        if (tag.isEmpty()) return base;
        Configuration configuration = new Configuration();
        configuration.setLocale(Locale.forLanguageTag(tag));
        return base.createConfigurationContext(configuration);
    }

    @Override protected void onDestroy() {
        worker.shutdownNow();
        super.onDestroy();
    }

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
        if (!hasEdits()) action.run();
        else new AlertDialog.Builder(this).setTitle(getString(R.string.leave_pdf))
                .setMessage(getString(R.string.save_before_leaving))
                .setNegativeButton(getString(R.string.keep_editing), null)
                .setNeutralButton(getString(R.string.save_copy_short), (d, w) -> { copies = 0; save(); })
                .setPositiveButton(getString(R.string.discard_changes), (d, w) -> action.run()).show();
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
        undo.clear();
        redo.clear();
        pageOrder = Collections.emptyList();
        lastExport = null;
        base();
        LinearLayout top = row();
        TextView brand = label("Paperline PDF", 21, GREEN);
        brand.setPadding(dp(20), dp(10), 0, dp(10));
        brand.setTypeface(null, Typeface.BOLD);
        top.addView(brand, new LinearLayout.LayoutParams(0, -2, 1));
        top.addView(button(getString(R.string.language), this::chooseLanguage));
        top.addView(button(getString(R.string.contact), this::contact));
        ScrollView scroll = new ScrollView(this);
        root.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));
        LinearLayout list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        list.setPadding(dp(20), dp(22), dp(20), dp(22));
        scroll.addView(list);
        TextView title = label(getString(R.string.your_pdfs), 38, INK);
        title.setTypeface(Typeface.create("serif", Typeface.NORMAL));
        list.addView(title);
        list.addView(label(getString(R.string.credit), 15, MUTED));
        Button open = button(getString(R.string.open_pdf), () -> pick(OPEN, "application/pdf", false));
        open.setBackgroundTintList(ColorStateList.valueOf(GREEN));
        open.setBackground(shape(GREEN, 12));
        open.setTextColor(Color.WHITE);
        LinearLayout.LayoutParams openSize = new LinearLayout.LayoutParams(-1, dp(52));
        openSize.setMargins(0, dp(24), 0, dp(12));
        list.addView(open, openSize);
        list.addView(button(getString(R.string.combine_pdfs), () -> pick(MERGE, "application/pdf", true)));
        list.addView(button(getString(R.string.images_to_pdf), () -> pick(IMAGES, "image/*", true)));
        list.addView(button(getString(R.string.advanced_editor), () -> openStudio(false)));
        list.addView(button(getString(R.string.donate), this::donate));
        TextView recent = label(getString(R.string.recent), 23, INK);
        recent.setPadding(0, dp(23), 0, dp(8));
        list.addView(recent);
        JSONArray items = recent();
        if (items.length() == 0) list.addView(label(getString(R.string.no_recent), 15, MUTED));
        for (int i = 0; i < items.length(); i++) {
            Uri uri = Uri.parse(items.optString(i));
            Button entry = button(displayName(uri), () -> open(uri, ""));
            entry.setGravity(Gravity.CENTER_VERTICAL | Gravity.LEFT);
            list.addView(entry, new LinearLayout.LayoutParams(-1, dp(55)));
        }
    }

    private void chooseLanguage() {
        if (busy) return;
        String[] tags = {"", "en", "fr", "zh-CN"};
        String[] options = {getString(R.string.system_language), "English", "Français", "简体中文"};
        String current = languageTag(this);
        int selected = Arrays.asList(tags).indexOf(current);
        new AlertDialog.Builder(this).setTitle(R.string.language)
                .setSingleChoiceItems(options, selected, (dialog, index) -> {
                    dialog.dismiss();
                    if (tags[index].equals(current)) return;
                    getSharedPreferences("settings", MODE_PRIVATE).edit().putString("language", tags[index]).apply();
                    setIntent(new Intent(this, MainActivity.class));
                    recreate();
                }).setNegativeButton(R.string.cancel, null).show();
    }

    private void openStudio(boolean withDocument) {
        openStudio(withDocument, false);
    }

    private void openStudio(boolean withDocument, boolean grayscale) {
        if (busy) return;
        Intent studio = new Intent(this, StudioActivity.class);
        if (withDocument) {
            if (hasEdits() && lastExport == null) {
                message(getString(R.string.save_before_advanced));
                return;
            }
            studio.setData(lastExport == null ? source : lastExport);
        }
        if (grayscale) {
            studio.putExtra("grayscale", true);
            new AlertDialog.Builder(this).setTitle(R.string.grayscale_copy).setMessage(R.string.grayscale_details)
                    .setNegativeButton(R.string.cancel, null)
                    .setPositiveButton(R.string.save_copy_short, (dialog, action) -> startActivity(studio)).show();
        } else startActivity(studio);
    }

    private GradientDrawable shape(int color, int corner) {
        GradientDrawable background = new GradientDrawable();
        background.setColor(color);
        background.setCornerRadius(dp(corner));
        return background;
    }
    private void contact() {
        try { startActivity(new Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:" + CONTACT))); }
        catch (android.content.ActivityNotFoundException e) { message(CONTACT); }
    }
    private void donate() {
        try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(DONATE))); }
        catch (android.content.ActivityNotFoundException e) { message(DONATE); }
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
                message(getString(R.string.select_two));
                return;
            }
            if (request == MERGE) {
                List<String> filenames = new ArrayList<>();
                for (Uri item : documents) filenames.add(displayName(item));
                showOrder(R.string.reorder_files, originalOrder(documents.size()), filenames::get, ordered -> {
                    List<Uri> arranged = new ArrayList<>();
                    for (int index : ordered) arranged.add(documents.get(index));
                    createDestination(request, arranged);
                });
            } else {
                createDestination(request, documents);
            }
        }
    }
    private void createDestination(int request, List<Uri> documents) {
        pendingInputs = documents;
        pendingType = request;
        destination(request == MERGE ? "Combined.pdf" : "Images.pdf", 5);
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
        message(getString(R.string.opening_pdf));
        worker.execute(() -> {
            try {
                RenderedPage first = render(uri, key, 0, Collections.emptyMap());
                runOnUiThread(() -> {
                    busy = false;
                    generation++;
                    source = uri;
                    password = key;
                    name = displayName(uri);
                    page = mode = copies = 0;
                    pageCount = first.pageCount;
                    pageOrder = originalOrder(pageCount);
                    bitmap = first.bitmap;
                    marks.clear();
                    fields.clear();
                    undo.clear();
                    redo.clear();
                    lastExport = null;
                    remember(uri);
                    viewer();
                });
            } catch (com.tom_roush.pdfbox.pdmodel.encryption.InvalidPasswordException e) {
                runOnUiThread(() -> {
                    busy = false;
                    EditText value = new EditText(this);
                    value.setInputType(129);
                    new AlertDialog.Builder(this).setTitle(getString(R.string.pdf_password)).setView(value)
                            .setNegativeButton(getString(R.string.cancel), null)
                            .setPositiveButton(getString(R.string.open), (d, w) -> open(uri, value.getText().toString())).show();
                });
            } catch (Exception e) { failure(getString(R.string.cannot_open)); }
        });
    }
    private RenderedPage render(Uri uri, String key, int index, Map<String, String> values) throws IOException {
        if (values.isEmpty()) {
            try {
                return renderOriginal(uri, key, index);
            } catch (IOException | SecurityException | IllegalArgumentException ignored) {
                // The secondary parser can handle some documents the platform cannot open.
            }
        }
        try (PDDocument pdf = load(uri, key)) {
            int count = pdf.getNumberOfPages();
            if (count < 1) throw new IOException("PDF has no pages.");
            applyFields(pdf, values);
            if (!values.isEmpty() || !key.isEmpty()) {
                File preview = File.createTempFile("paperline-preview-", ".pdf", getCacheDir());
                try {
                    pdf.setAllSecurityToBeRemoved(true);
                    pdf.save(preview);
                    try (ParcelFileDescriptor descriptor = ParcelFileDescriptor.open(preview, ParcelFileDescriptor.MODE_READ_ONLY)) {
                        return renderPlatform(descriptor, "", index);
                    }
                } catch (IOException | SecurityException | IllegalArgumentException ignored) {
                    // PDFBox can still render the edited document in memory.
                } finally {
                    preview.delete();
                }
            }
            var box = pdf.getPage(index).getCropBox();
            float scale = renderScale(box.getWidth(), box.getHeight());
            return new RenderedPage(count, new PDFRenderer(pdf).renderImage(index, scale));
        }
    }

    private RenderedPage renderOriginal(Uri uri, String key, int index) throws IOException {
        try (ParcelFileDescriptor descriptor = getContentResolver().openFileDescriptor(uri, "r")) {
            if (descriptor == null) throw new IOException("File is unavailable.");
            return renderPlatform(descriptor, key, index);
        } catch (IllegalArgumentException notSeekable) {
            File local = File.createTempFile("paperline-source-", ".pdf", getCacheDir());
            try {
                try (InputStream in = input(uri); OutputStream out = new FileOutputStream(local)) {
                    copy(in, out);
                }
                try (ParcelFileDescriptor descriptor = ParcelFileDescriptor.open(local, ParcelFileDescriptor.MODE_READ_ONLY)) {
                    return renderPlatform(descriptor, key, index);
                }
            } finally {
                local.delete();
            }
        }
    }

    private RenderedPage renderPlatform(ParcelFileDescriptor descriptor, String key, int index) throws IOException {
        PdfRenderer engine = Build.VERSION.SDK_INT >= 35
                ? new PdfRenderer(descriptor, new LoadParams.Builder().setPassword(key).build())
                : new PdfRenderer(descriptor);
        try (PdfRenderer renderer = engine) {
            int count = renderer.getPageCount();
            if (count < 1) throw new IOException("PDF has no pages.");
            try (PdfRenderer.Page pdfPage = renderer.openPage(index)) {
                float scale = renderScale(pdfPage.getWidth(), pdfPage.getHeight());
                Bitmap image = Bitmap.createBitmap(Math.max(1, Math.round(pdfPage.getWidth() * scale)),
                        Math.max(1, Math.round(pdfPage.getHeight() * scale)), Bitmap.Config.ARGB_8888);
                image.eraseColor(Color.WHITE);
                Matrix transform = new Matrix();
                transform.setScale(scale, scale);
                if (Build.VERSION.SDK_INT >= 35) {
                    RenderParams params = new RenderParams.Builder(PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                            .setRenderFlags(RenderParams.FLAG_RENDER_HIGHLIGHT_ANNOTATIONS
                                    | RenderParams.FLAG_RENDER_TEXT_ANNOTATIONS)
                            .build();
                    pdfPage.render(image, null, transform, params);
                } else {
                    pdfPage.render(image, null, transform, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
                }
                return new RenderedPage(count, image);
            }
        }
    }

    private static float renderScale(float width, float height) {
        return Math.min(2.5f, 1900f / Math.max(width, height));
    }
    private void viewer() {
        base();
        LinearLayout top = row();
        top.addView(button(getString(R.string.files), () -> leave(this::showHome)));
        TextView filename = label(name, 16, INK);
        filename.setSingleLine();
        filename.setEllipsize(android.text.TextUtils.TruncateAt.MIDDLE);
        top.addView(filename, new LinearLayout.LayoutParams(0, -2, 1));
        top.addView(button(getString(R.string.find), this::search));
        top.addView(button(getString(R.string.more), this::more));
        pageView = new PageView();
        root.addView(pageView, new LinearLayout.LayoutParams(-1, 0, 1));
        LinearLayout nav = row();
        nav.addView(button(getString(R.string.previous), () -> go(page - 1)));
        pageLabel = label("", 15, MUTED);
        pageLabel.setGravity(Gravity.CENTER);
        pageLabel.setContentDescription(getString(R.string.go_to_page));
        pageLabel.setOnClickListener(v -> jump());
        nav.addView(pageLabel, new LinearLayout.LayoutParams(0, dp(42), 1));
        undoButton = historyButton("↶", R.string.undo, () -> moveEdit(undo, redo, false));
        redoButton = historyButton("↷", R.string.redo, () -> moveEdit(redo, undo, true));
        nav.addView(undoButton, new LinearLayout.LayoutParams(dp(48), dp(48)));
        nav.addView(redoButton, new LinearLayout.LayoutParams(dp(48), dp(48)));
        nav.addView(button(getString(R.string.next), () -> go(page + 1)));
        hint = label("", 13, MUTED);
        hint.setGravity(Gravity.CENTER);
        root.addView(hint, new LinearLayout.LayoutParams(-1, dp(24)));
        LinearLayout tools = row();
        String[] names = {getString(R.string.read), getString(R.string.ink), getString(R.string.highlight), getString(R.string.text), getString(R.string.sign)};
        viewerTools = new Button[names.length];
        for (int i = 0; i < names.length; i++) {
            int selected = i;
            Button tool = button(names[i], () -> {
                mode = selected;
                update();
            });
            tool.setTextSize(12);
            tool.setMinWidth(0);
            tool.setMinimumWidth(0);
            StateListDrawable state = new StateListDrawable();
            state.addState(new int[]{android.R.attr.state_selected}, shape(0xffd7e7d5, 12));
            state.addState(new int[0], shape(Color.TRANSPARENT, 12));
            tool.setBackground(new RippleDrawable(ColorStateList.valueOf(0x3016463c), state, shape(Color.WHITE, 12)));
            viewerTools[i] = tool;
            LinearLayout.LayoutParams size = new LinearLayout.LayoutParams(0, dp(48), 1);
            size.setMargins(dp(2), dp(2), dp(2), dp(2));
            tools.addView(tool, size);
        }
        update();
    }
    private void update() {
        for (int i = 0; i < viewerTools.length; i++) viewerTools[i].setSelected(i == mode);
        undoButton.setEnabled(!undo.isEmpty());
        redoButton.setEnabled(!redo.isEmpty());
        undoButton.setAlpha(undo.isEmpty() ? 0.4f : 1f);
        redoButton.setAlpha(redo.isEmpty() ? 0.4f : 1f);
        pageLabel.setText((page + 1) + " / " + pageCount);
        String[] instructions = {getString(R.string.read_hint), getString(R.string.ink_hint),
                getString(R.string.highlight_hint), getString(R.string.text_hint), getString(R.string.sign_hint)};
        hint.setText(bitmap == null ? getString(R.string.rendering) : instructions[mode]);
        pageView.invalidate();
    }

    private Button historyButton(String arrow, int description, Runnable action) {
        Button control = button(arrow, action);
        control.setTextSize(24);
        control.setContentDescription(getString(description));
        control.setTooltipText(getString(description));
        return control;
    }

    private void recordEdit(Edit edit) {
        edit.apply.run();
        undo.push(edit);
        redo.clear();
        editChanged(edit);
    }

    private void moveEdit(Deque<Edit> from, Deque<Edit> to, boolean reapply) {
        if (busy || from.isEmpty()) return;
        Edit edit = from.pop();
        if (reapply) edit.apply.run();
        else edit.revert.run();
        to.push(edit);
        editChanged(edit);
    }

    private void editChanged(Edit edit) {
        lastExport = null;
        if (edit.refreshPage) refresh();
        else update();
    }

    private void addMark(PdfEdits.Mark mark) {
        recordEdit(new Edit(() -> marks.add(mark), () -> marks.remove(mark), false));
    }

    private static List<Integer> originalOrder(int count) {
        List<Integer> order = new ArrayList<>(count);
        for (int i = 0; i < count; i++) order.add(i);
        return order;
    }

    private static boolean isOriginalOrder(List<Integer> order) {
        for (int i = 0; i < order.size(); i++) if (order.get(i) != i) return false;
        return true;
    }

    private int sourcePage() { return pageOrder.get(page); }

    private boolean hasEdits() {
        return !marks.isEmpty() || !fields.isEmpty() || !isOriginalOrder(pageOrder);
    }

    private void reorderPages() {
        if (pageCount < 2) {
            message(getString(R.string.reorder_needs_pages));
            return;
        }
        List<Integer> previous = pageOrder;
        showOrder(R.string.reorder_pages, previous, index -> getString(R.string.page_number, index + 1), arranged -> {
            if (arranged.equals(previous)) return;
            recordEdit(new Edit(() -> setPageOrder(arranged), () -> setPageOrder(previous), false));
        });
    }

    private void setPageOrder(List<Integer> order) {
        int current = sourcePage();
        pageOrder = order;
        page = order.indexOf(current);
    }

    private void showOrder(int title, List<Integer> original, IntFunction<String> itemLabel,
                           Consumer<List<Integer>> apply) {
        List<Integer> order = new ArrayList<>(original);
        List<String> labels = new ArrayList<>(order.size());
        for (int item : order) labels.add(itemLabel.apply(item));
        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        ListView list = new ListView(this);
        ArrayAdapter<String> adapter = new ArrayAdapter<>(this, android.R.layout.simple_list_item_single_choice, labels);
        list.setAdapter(adapter);
        list.setChoiceMode(ListView.CHOICE_MODE_SINGLE);
        list.setItemChecked(0, true);
        int maxHeight = getResources().getDisplayMetrics().heightPixels / 2;
        content.addView(list, new LinearLayout.LayoutParams(-1, Math.min(maxHeight, dp(48) * order.size())));

        LinearLayout controls = new LinearLayout(this);
        controls.setGravity(Gravity.CENTER);
        controls.addView(button(getString(R.string.move_up), () -> moveOrderItem(order, labels, adapter, list, -1)));
        controls.addView(button(getString(R.string.move_down), () -> moveOrderItem(order, labels, adapter, list, 1)));
        content.addView(controls);
        new AlertDialog.Builder(this).setTitle(title).setView(content).setNegativeButton(R.string.cancel, null)
                .setPositiveButton(R.string.apply, (dialog, button) -> apply.accept(order)).show();
    }

    private void moveOrderItem(List<Integer> order, List<String> labels, ArrayAdapter<String> adapter,
                               ListView list, int offset) {
        int from = list.getCheckedItemPosition();
        int to = from + offset;
        if (from < 0 || to < 0 || to >= order.size()) return;
        Collections.swap(order, from, to);
        Collections.swap(labels, from, to);
        adapter.notifyDataSetChanged();
        list.setItemChecked(to, true);
        list.smoothScrollToPosition(to);
    }

    private void go(int index) {
        if (busy || index < 0 || index >= pageCount || index == page) return;
        page = index;
        refresh();
    }
    private void refresh() {
        int version = ++renderVersion, ticket = generation, index = sourcePage();
        Uri file = source;
        String key = password;
        Map<String, String> values = new LinkedHashMap<>(fields);
        bitmap = null;
        pageView.reset();
        update();
        worker.execute(() -> {
            try {
                Bitmap rendered = render(file, key, index, values).bitmap;
                runOnUiThread(() -> {
                    if (ticket != generation || version != renderVersion) return;
                    bitmap = rendered;
                    update();
                });
            } catch (Exception ex) {
                runOnUiThread(() -> {
                    if (ticket == generation && version == renderVersion) message(getString(R.string.cannot_render));
                });
            }
        });
    }
    private void jump() {
        EditText number = new EditText(this);
        number.setInputType(2);
        new AlertDialog.Builder(this).setTitle(getString(R.string.go_to_page)).setView(number).setNegativeButton(getString(R.string.cancel), null)
                .setPositiveButton(getString(R.string.go), (d, w) -> {
                    try {
                        int index = Integer.parseInt(number.getText().toString());
                        if (index < 1 || index > pageCount) message(getString(R.string.page_range, pageCount));
                        else go(index - 1);
                    } catch (NumberFormatException e) { message(getString(R.string.invalid_page)); }
                }).show();
    }
    private void more() {
        if (busy) return;
        String[] actions = {getString(R.string.save_copy), getString(R.string.share_pdf), getString(R.string.fill_fields),
                getString(R.string.reorder_pages), getString(R.string.rotate_page), getString(R.string.extract_page),
                getString(R.string.grayscale_copy), getString(R.string.advanced_editor), getString(R.string.contact_sheng), getString(R.string.donate)};
        new AlertDialog.Builder(this).setTitle(getString(R.string.pdf_tools)).setItems(actions, (d, i) -> {
            switch (i) {
                case 0: copies = 0; save(); break;
                case 1: share(); break;
                case 2: form(); break;
                case 3: reorderPages(); break;
                case 4: copies = 1; destination("Rotated.pdf", SAVE); break;
                case 5: copies = 2; destination("Extracted page.pdf", SAVE); break;
                case 6: openStudio(true, true); break;
                case 7: openStudio(true); break;
                case 8: contact(); break;
                case 9: donate(); break;
            }
        }).show();
    }
    private void share() {
        if (lastExport == null && hasEdits()) {
            message(getString(R.string.save_before_share));
            return;
        }
        Uri uri = lastExport == null ? source : lastExport;
        Intent send = new Intent(Intent.ACTION_SEND).setType("application/pdf").putExtra(Intent.EXTRA_STREAM, uri)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        send.setClipData(ClipData.newRawUri("PDF", uri));
        startActivity(Intent.createChooser(send, getString(R.string.share_pdf)));
    }
    private void search() {
        if (busy) return;
        EditText box = new EditText(this);
        box.setSingleLine();
        new AlertDialog.Builder(this).setTitle(getString(R.string.find_in_pdf)).setView(box)
                .setNegativeButton(getString(R.string.cancel), null).setPositiveButton(getString(R.string.find), (d, w) -> {
                    String query = box.getText().toString().trim().toLowerCase(Locale.ROOT);
                    if (query.isEmpty()) return;
                    Uri file = source;
                    String key = password;
                    busy = true;
                    message(getString(R.string.searching));
                    worker.execute(() -> {
                        try (PDDocument pdf = load(file, key)) {
                            PDFTextStripper stripper = new PDFTextStripper();
                            Set<Integer> matches = new HashSet<>();
                            for (int i = 1; i <= pdf.getNumberOfPages(); i++) {
                                stripper.setStartPage(i);
                                stripper.setEndPage(i);
                                if (stripper.getText(pdf).toLowerCase(Locale.ROOT).contains(query)) matches.add(i - 1);
                            }
                            runOnUiThread(() -> {
                                busy = false;
                                if (matches.isEmpty()) { message(getString(R.string.no_matches)); return; }
                                List<Integer> matchPositions = new ArrayList<>();
                                List<String> labels = new ArrayList<>();
                                for (int i = 0; i < pageOrder.size(); i++) {
                                    if (matches.contains(pageOrder.get(i))) {
                                        matchPositions.add(i);
                                        labels.add(getString(R.string.page_number, i + 1));
                                    }
                                }
                                new AlertDialog.Builder(this).setTitle(getString(R.string.matching_pages))
                                        .setItems(labels.toArray(new String[0]), (dialog, i) -> go(matchPositions.get(i))).show();
                            });
                        } catch (Exception e) { failure(getString(R.string.cannot_search)); }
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
                    if (available.isEmpty()) { message(getString(R.string.no_fields)); return; }
                    String[] names = available.keySet().toArray(new String[0]);
                    new AlertDialog.Builder(this).setTitle(getString(R.string.fill_text_field)).setItems(names, (d, i) -> {
                        String field = names[i];
                        EditText value = new EditText(this);
                        value.setText(fields.getOrDefault(field, available.get(field)));
                        new AlertDialog.Builder(this).setTitle(field).setView(value).setNegativeButton(getString(R.string.cancel), null)
                                .setPositiveButton(getString(R.string.apply), (dialog, index) -> {
                                    String before = fields.get(field);
                                    String after = value.getText().toString();
                                    if (after.equals(fields.getOrDefault(field, available.get(field)))) return;
                                    recordEdit(new Edit(() -> fields.put(field, after), () -> {
                                        if (before == null) fields.remove(field);
                                        else fields.put(field, before);
                                    }, true));
                                }).show();
                    }).show();
                });
            } catch (Exception e) { failure(getString(R.string.cannot_read_fields)); }
        });
    }
    private void applyFields(PDDocument pdf, Map<String, String> values) throws IOException {
        if (values.isEmpty()) return;
        PDAcroForm form = pdf.getDocumentCatalog().getAcroForm();
        for (Map.Entry<String, String> value : values.entrySet()) form.getField(value.getKey()).setValue(value.getValue());
    }
    private void export(Uri destination) {
        if (!password.isEmpty()) {
            new AlertDialog.Builder(this).setTitle(getString(R.string.save_unencrypted))
                    .setMessage(getString(R.string.password_removed))
                    .setNegativeButton(getString(R.string.cancel), (d, w) -> copies = 0)
                    .setPositiveButton(getString(R.string.save_copy_short), (d, w) -> writeCopy(destination)).show();
            return;
        }
        writeCopy(destination);
    }
    private void writeCopy(Uri destination) {
        Uri file = source;
        String key = password;
        int operation = copies, index = sourcePage();
        List<Integer> order = pageOrder;
        boolean reordered = !isOriginalOrder(order);
        copies = 0;
        List<PdfEdits.Mark> edits = new ArrayList<>(marks);
        Map<String, String> values = new LinkedHashMap<>(fields);
        busy = true;
        worker.execute(() -> {
            try (PDDocument pdf = load(file, key)) {
                if (((!edits.isEmpty() || !values.isEmpty() || operation != 0)
                        && !pdf.getCurrentAccessPermission().canModify())
                        || (reordered && operation != 2 && !pdf.getCurrentAccessPermission().canAssembleDocument())) {
                    failure(getString(R.string.modifications_restricted));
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
                if (reordered && operation != 2) PdfEdits.reorderPages(pdf, order);
                pdf.setAllSecurityToBeRemoved(true);
                writePdf(pdf, destination);
                runOnUiThread(() -> {
                    busy = false;
                    if (operation == 0) lastExport = destination;
                    message(getString(R.string.copy_saved));
                });
            } catch (Exception e) { failure(getString(R.string.cannot_save)); }
        });
    }
    private void writePdf(PDDocument pdf, Uri uri) throws IOException {
        File staged = File.createTempFile("paperline-", ".pdf", getCacheDir());
        try {
            pdf.save(staged);
            try (InputStream in = new FileInputStream(staged);
                    OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                if (out == null) throw new IOException("Cannot write the selected file.");
                copy(in, out);
            }
        } finally { staged.delete(); }
    }
    static void copy(InputStream in, OutputStream out) throws IOException {
        byte[] buffer = new byte[64 * 1024];
        int length;
        while ((length = in.read(buffer)) != -1) out.write(buffer, 0, length);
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
            } catch (Exception e) { failure(getString(R.string.cannot_create)); }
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
        private float zoom = 1, panX, panY, downX, downY, lastX, lastY;
        private boolean pinched;

        PageView() {
            super(MainActivity.this);
            setContentDescription(getString(R.string.pdf_page));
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
            int current = sourcePage();
            for (PdfEdits.Mark mark : marks) if (mark.page == current) drawMark(canvas, mark);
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
                downX = lastX = x;
                downY = lastY = y;
                pinched = false;
                if (sheet.contains(x, y) && (mode == 1 || mode == 2 || mode == 4)) {
                    int color = mode == 1 ? PdfEdits.INK : mode == 2 ? PdfEdits.HIGHLIGHT : PdfEdits.SIGN;
                    stroke = new PdfEdits.Mark(sourcePage(), color, null, point(x, y));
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
                    PdfEdits.Mark completed = stroke;
                    stroke = null;
                    addMark(completed);
                } else if (!pinched && mode == 3 && sheet.contains(x, y)) {
                    addText(point(x, y));
                } else if (!pinched && mode == 0 && zoom == 1) {
                    float horizontal = x - downX, vertical = y - downY;
                    if (Math.abs(horizontal) >= dp(48) && Math.abs(horizontal) > 1.5f * Math.abs(vertical)) {
                        go(page + (horizontal < 0 ? 1 : -1));
                    }
                }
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
        new AlertDialog.Builder(this).setTitle(getString(R.string.add_text)).setView(value).setNegativeButton(getString(R.string.cancel), null)
                .setPositiveButton(getString(R.string.add), (d, w) -> {
                    String text = value.getText().toString().trim();
                    if (text.isEmpty()) return;
                    addMark(new PdfEdits.Mark(sourcePage(), PdfEdits.TEXT, text, at));
                }).show();
    }
}
