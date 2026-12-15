package com.zhul.erp.modules.document.support;

import lombok.extern.slf4j.Slf4j;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.interactive.action.PDActionGoTo;
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.destination.PDPageXYZDestination;

import java.io.ByteArrayOutputStream;
import java.io.IOException;

/** 设置 PDF 打开时的显示比例（从第一页左上角开始）。是否照做由阅读软件决定，浏览器、手机预览可能忽略 */
@Slf4j
final class PdfOpenZoom {

    private PdfOpenZoom() {
    }

    /** zoom：1 为 100%。设置失败不影响文件本身，原样返回 */
    static byte[] apply(byte[] pdf, float zoom) {
        try (PDDocument doc = Loader.loadPDF(pdf)) {
            PDPage first = doc.getPage(0);
            PDPageXYZDestination dest = new PDPageXYZDestination();
            dest.setPage(first);
            dest.setLeft((int) first.getCropBox().getLowerLeftX());
            dest.setTop((int) Math.ceil(first.getCropBox().getUpperRightY()));
            dest.setZoom(zoom);
            PDActionGoTo open = new PDActionGoTo();
            open.setDestination(dest);
            doc.getDocumentCatalog().setOpenAction(open);
            ByteArrayOutputStream out = new ByteArrayOutputStream(pdf.length);
            doc.save(out);
            return out.toByteArray();
        } catch (IOException e) {
            log.warn("设置 PDF 打开比例失败，按原样导出", e);
            return pdf;
        }
    }
}
