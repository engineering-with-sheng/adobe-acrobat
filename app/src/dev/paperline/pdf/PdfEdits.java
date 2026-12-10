package dev.paperline.pdf;

import android.graphics.Color;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.PointF;
import com.tom_roush.pdfbox.pdmodel.PDDocument;
import com.tom_roush.pdfbox.pdmodel.PDPage;
import com.tom_roush.pdfbox.pdmodel.PDPageContentStream;
import com.tom_roush.pdfbox.pdmodel.common.PDRectangle;
import com.tom_roush.pdfbox.pdmodel.font.PDType1Font;
import com.tom_roush.pdfbox.pdmodel.graphics.image.LosslessFactory;
import com.tom_roush.pdfbox.pdmodel.graphics.state.PDExtendedGraphicsState;
import com.tom_roush.pdfbox.util.Matrix;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

final class PdfEdits {
    static final int INK = 0xff20674e;
    static final int SIGN = 0xff232f68;
    static final int HIGHLIGHT = 0x66ffc933;
    static final int TEXT = 0xff242d29;

    static final class Mark {
        final int page, color;
        final String text;
        final List<PointF> points = new ArrayList<>();

        Mark(int page, int color, String text, PointF start) {
            this.page = page;
            this.color = color;
            this.text = text;
            points.add(start);
        }
    }

    static void apply(PDDocument pdf, List<Mark> marks) throws IOException {
        for (Mark mark : marks) {
            PDPage page = pdf.getPage(mark.page);
            PDRectangle box = page.getCropBox();
            int rotation = page.getRotation();
            PointF origin = map(box, rotation, mark.points.get(0));
            try (PDPageContentStream stream = new PDPageContentStream(
                    pdf, page, PDPageContentStream.AppendMode.APPEND, true, true)) {
                if (mark.text != null) {
                    writeText(pdf, stream, mark, origin, rotation);
                    continue;
                }
                if (mark.color == HIGHLIGHT) {
                    PDExtendedGraphicsState alpha = new PDExtendedGraphicsState();
                    alpha.setStrokingAlphaConstant(0.42f);
                    stream.setGraphicsStateParameters(alpha);
                }
                stream.setStrokingColor(Color.red(mark.color), Color.green(mark.color), Color.blue(mark.color));
                stream.setLineWidth(mark.color == HIGHLIGHT ? 11 : mark.color == SIGN ? 2 : 2.6f);
                stream.setLineCapStyle(1);
                stream.setLineJoinStyle(1);
                stream.moveTo(origin.x, origin.y);
                if (mark.points.size() == 1) stream.lineTo(origin.x + 0.05f, origin.y);
                for (int i = 1; i < mark.points.size(); i++) {
                    PointF point = map(box, rotation, mark.points.get(i));
                    stream.lineTo(point.x, point.y);
                }
                stream.stroke();
            }
        }
    }

    static void reorderPages(PDDocument pdf, List<Integer> order) {
        List<PDPage> pages = new ArrayList<>(order.size());
        for (PDPage page : pdf.getPages()) {
            // Reparenting pages to the root would otherwise drop inherited properties.
            page.setResources(page.getResources());
            page.setMediaBox(page.getMediaBox());
            page.setCropBox(page.getCropBox());
            page.setRotation(page.getRotation());
            pages.add(page);
        }
        for (int i = pages.size() - 1; i >= 0; i--) pdf.removePage(i);
        for (int index : order) pdf.addPage(pages.get(index));
    }

    private static void writeText(PDDocument pdf, PDPageContentStream stream, Mark mark,
                                  PointF origin, int rotation) throws IOException {
        Matrix position = Matrix.getRotateInstance(Math.toRadians(rotation), origin.x, origin.y);
        try {
            PDType1Font.HELVETICA.encode(mark.text);
        } catch (IllegalArgumentException unsupportedGlyph) {
            Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
            paint.setColor(mark.color);
            paint.setTextSize(36);
            Paint.FontMetrics metrics = paint.getFontMetrics();
            float width = Math.max(1, paint.measureText(mark.text) + 4);
            float height = metrics.bottom - metrics.top;
            float scale = Math.min(1f, 4096f / width);
            Bitmap text = Bitmap.createBitmap(Math.max(1, (int) Math.ceil(width * scale)),
                    Math.max(1, (int) Math.ceil(height * scale)), Bitmap.Config.ARGB_8888);
            try {
                Canvas canvas = new Canvas(text);
                canvas.scale(scale, scale);
                canvas.drawText(mark.text, 1, -metrics.top, paint);
                stream.transform(position);
                stream.drawImage(LosslessFactory.createFromImage(pdf, text),
                        -1f / 3f, -metrics.bottom / 3f, width / 3f, height / 3f);
            } finally {
                text.recycle();
            }
            return;
        }
        stream.beginText();
        stream.setNonStrokingColor(Color.red(mark.color), Color.green(mark.color), Color.blue(mark.color));
        stream.setFont(PDType1Font.HELVETICA, 12);
        stream.setTextMatrix(position);
        stream.showText(mark.text);
        stream.endText();
    }

    private static PointF map(PDRectangle box, int rotation, PointF visual) {
        float x = visual.x;
        float y = visual.y;
        switch (rotation) {
            case 90: x = visual.y; y = visual.x; break;
            case 180: x = 1 - visual.x; y = visual.y; break;
            case 270: x = 1 - visual.y; y = 1 - visual.x; break;
            default: y = 1 - visual.y; break;
        }
        return new PointF(box.getLowerLeftX() + x * box.getWidth(),
                box.getLowerLeftY() + y * box.getHeight());
    }
}
