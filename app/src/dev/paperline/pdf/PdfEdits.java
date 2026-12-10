package dev.paperline.pdf;

import android.graphics.Color;
import android.graphics.PointF;
import com.tom_roush.pdfbox.pdmodel.PDDocument;
import com.tom_roush.pdfbox.pdmodel.PDPage;
import com.tom_roush.pdfbox.pdmodel.PDPageContentStream;
import com.tom_roush.pdfbox.pdmodel.common.PDRectangle;
import com.tom_roush.pdfbox.pdmodel.font.PDType1Font;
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
                    stream.beginText();
                    stream.setNonStrokingColor(Color.red(mark.color), Color.green(mark.color), Color.blue(mark.color));
                    stream.setFont(PDType1Font.HELVETICA, 12);
                    stream.setTextMatrix(Matrix.getRotateInstance(Math.toRadians(rotation), origin.x, origin.y));
                    stream.showText(mark.text);
                    stream.endText();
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
