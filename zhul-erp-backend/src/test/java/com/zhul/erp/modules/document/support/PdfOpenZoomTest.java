package com.zhul.erp.modules.document.support;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.interactive.action.PDActionGoTo;
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.destination.PDPageXYZDestination;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayOutputStream;
import java.io.IOException;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;

/** PDF 打开时的默认显示比例（openspec feedback-1215） */
class PdfOpenZoomTest {

    @Test
    void opensFirstPageTopAt200Percent() throws IOException {
        ByteArrayOutputStream src = new ByteArrayOutputStream();
        try (PDDocument d = new PDDocument()) {
            d.addPage(new PDPage(PDRectangle.A4));
            d.addPage(new PDPage(PDRectangle.A4));
            d.save(src);
        }
        try (PDDocument d = Loader.loadPDF(PdfOpenZoom.apply(src.toByteArray(), 2f))) {
            assertEquals(2, d.getNumberOfPages());
            PDActionGoTo open = (PDActionGoTo) d.getDocumentCatalog().getOpenAction();
            PDPageXYZDestination dest = (PDPageXYZDestination) open.getDestination();
            assertEquals(2f, dest.getZoom());
            assertEquals(0, dest.retrievePageNumber());
            assertEquals(842, dest.getTop());
        }
    }

    @Test
    void notPdf_returnedAsIs() {
        byte[] raw = {1, 2, 3};
        assertArrayEquals(raw, PdfOpenZoom.apply(raw, 2f));
    }
}
