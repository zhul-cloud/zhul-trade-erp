package com.zhul.erp.modules.document;

import com.zhul.erp.modules.document.support.DocumentConverter;
import com.zhul.erp.modules.document.support.Placeholders;
import com.zhul.erp.modules.document.support.RenderModel;
import com.zhul.erp.modules.document.support.SampleData;
import com.zhul.erp.modules.document.support.TemplateProblem;
import com.zhul.erp.modules.document.support.TextTemplateEngine;
import com.zhul.erp.modules.document.support.XlsxRenderer;
import com.zhul.erp.modules.document.support.XlsxTemplateInspector;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellStyle;
import org.apache.poi.ss.usermodel.DataFormatter;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** 模版解析、Excel 展开、文字报价、PDF / 图片压缩 */
class DocumentRenderTest {

    private static final String TEXT_V1 = "{{#items}}\n${item.model} ${item.brand} ${item.qty} ${quotation.currencySymbol}"
            + "${item.unitPriceShort} ${item.leadTimeEn} ${item.conditionEn} ${item.warranty} warranty time\n{{/items}}";

    private static byte[] builtin(String name) throws IOException {
        try (InputStream in = new ClassPathResource("document-template/" + name).getInputStream()) {
            return in.readAllBytes();
        }
    }

    /** audit UI-099：很长的英文描述在列宽上限内放不下时自动换行，并加高这一行，不再压到上下行 */
    @Test
    void longDescription_wrapsAndRaisesRowHeight() throws IOException {
        RenderModel m = SampleData.ci();
        String longText = "Siemens SIMATIC S7-1200, CPU 1214C, compact CPU, AC/DC/relay, onboard I/O: 14 DI 24V DC; 10 DO relay 2A; "
                + "2 AI 0-10V DC, Power supply: AC 85-264 V AC at 47-63 Hz, Program/data memory: 100 KB, with extra long notes";
        m.items().get(0).put("item.description", longText);
        byte[] template = builtin("ci-v1.xlsx");
        float templateHeight;
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(template))) {
            templateHeight = wb.getSheetAt(0).getRow(XlsxTemplateInspector.inspect(wb, com.zhul.erp.modules.document.constants.DocTypes.CI, true)
                    .itemRow()).getHeightInPoints();
        }
        byte[] out = XlsxRenderer.render(template, com.zhul.erp.modules.document.constants.DocTypes.CI, m);
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(out))) {
            Cell desc = null;
            for (Row row : wb.getSheetAt(0)) {
                for (Cell c : row) {
                    if (longText.equals(new DataFormatter().formatCellValue(c))) {
                        desc = c;
                    }
                }
            }
            assertThat(desc).isNotNull();
            assertThat(desc.getCellStyle().getWrapText()).isTrue();
            assertThat(desc.getRow().getHeightInPoints()).isGreaterThan(templateHeight);
        }
    }

    /** audit BUS-135：模版固定了打印区域时，型号展开多少行打印区域就跟着往下多少行，PDF 不再截掉后面的型号和合计 */
    @Test
    void fixedPrintArea_growsWithDetailRows() throws IOException {
        for (int docType : new int[] {com.zhul.erp.modules.document.constants.DocTypes.CI, com.zhul.erp.modules.document.constants.DocTypes.PL}) {
            boolean ci = docType == com.zhul.erp.modules.document.constants.DocTypes.CI;
            RenderModel sample = ci ? SampleData.ci() : SampleData.pl();
            List<Map<String, Object>> items = new ArrayList<>();
            for (int i = 0; i < 40; i++) {
                Map<String, Object> row = new LinkedHashMap<>(sample.items().get(0));
                row.put("item.model", "MODEL-" + i);
                row.put(RenderModel.BOX_GROUP, i);
                items.add(row);
            }
            // 打印区域比最后一行多 3 行空行：与福唯模版一致，这种情况 POI 不会自己往下扩
            int before;
            byte[] template;
            try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(builtin(ci ? "ci-v1.xlsx" : "pl-v1.xlsx")));
                 ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
                before = wb.getSheetAt(0).getLastRowNum();
                wb.setPrintArea(0, 0, 8, 0, before + 3);
                wb.write(bytes);
                template = bytes.toByteArray();
            }
            // 没有费用行时模版的费用行被删掉，打印区域也跟着少一行
            for (List<Map<String, Object>> fees : List.of(sample.fees(), List.<Map<String, Object>>of())) {
                byte[] out = XlsxRenderer.render(template, docType, new RenderModel(sample.header(), items, fees));
                try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(out))) {
                    int last = wb.getSheetAt(0).getLastRowNum();
                    assertThat(last).isGreaterThan(before + 30);
                    assertThat(wb.getPrintArea(0)).endsWith("$A$1:$I$" + (last + 3 + 1));
                }
            }
        }
    }

    @Test
    void builtinQuotationTemplatePassesInspection() throws IOException {
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(builtin("quotation-v1.xlsx")))) {
            assertThat(XlsxTemplateInspector.hasPageNumber(wb)).isTrue();
            XlsxTemplateInspector.Layout layout = XlsxTemplateInspector.inspect(wb, true);
            assertThat(layout.problems()).isEmpty();
            assertThat(layout.itemRow()).isGreaterThan(0);
            assertThat(layout.feeRow()).isGreaterThan(layout.itemRow());
        }
    }

    @Test
    void inspectionReportsUnknownPlaceholderAndMissingItems() throws IOException {
        try (XSSFWorkbook wb = new XSSFWorkbook()) {
            wb.createSheet().createRow(2).createCell(1).setCellValue("${customer.nmae}");
            List<TemplateProblem> problems = XlsxTemplateInspector.inspect(wb, true).problems();
            assertThat(problems).extracting(TemplateProblem::toString)
                    .anyMatch(s -> s.startsWith("B3") && s.contains("${customer.nmae}"))
                    .anyMatch(s -> s.contains("没有找到明细行"));
        }
    }

    @Test
    void itemRowsExpandAndTotalsCoverAllRows() throws IOException {
        byte[] out = XlsxRenderer.render(builtin("quotation-v1.xlsx"), SampleData.quotation());
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(out))) {
            XSSFSheet sheet = wb.getSheetAt(0);
            String all = dump(sheet);
            assertThat(all).doesNotContain("${");
            assertThat(all).contains("6ES7214-1AG40-0XB0", "1756-L83E", "VPSH 61", "Shipping (DHL)", "QT20261004001");
            // 6120 + 268.5×2 + 85.9×4 + 65 = 7065.6
            assertThat(all).contains("7065.6");
            assertThat(sheet.getRepeatingRows()).isNotNull();
        }
    }

    @Test
    void swapSymbol_replacesHardcodedCurrencyInNumberFormats() {
        assertThat(XlsxRenderer.swapSymbol("\\$#,##0.00_);[Red]\\(\\$#,##0.00\\)", "₽"))
                .isEqualTo("\"₽\"#,##0.00_);[Red]\\(\"₽\"#,##0.00\\)");
        assertThat(XlsxRenderer.swapSymbol("[$$-409]#,##0.00", "₽")).isEqualTo("\"₽\"#,##0.00");
        assertThat(XlsxRenderer.swapSymbol("_ \"￥\"* #,##0.00_ ", "$")).isEqualTo("_ \"$\"* #,##0.00_ ");
        assertThat(XlsxRenderer.swapSymbol("#,##0.00_ ;[Red]\\-#,##0.00\\ ", "₽")).isNull();
        assertThat(XlsxRenderer.swapSymbol("General", "₽")).isNull();
        assertThat(XlsxRenderer.swapSymbol("\"$\"#,##0.00", "$")).isNull();
    }

    /** 模版金额格式写死 $（福唯报价/PI/CI 模版即如此）：卢布单据导出后显示 ₽ */
    @Test
    void rubDocumentReplacesDollarFormatFromTemplate() throws IOException {
        byte[] template;
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(builtin("quotation-v1.xlsx")));
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            CellStyle dollar = wb.createCellStyle();
            dollar.setDataFormat(wb.createDataFormat().getFormat("\\$#,##0.00;\\-\\$#,##0.00"));
            Cell cell = wb.getSheetAt(0).createRow(wb.getSheetAt(0).getLastRowNum() + 2).createCell(0);
            cell.setCellValue(12.5);
            cell.setCellStyle(dollar);
            wb.write(out);
            template = out.toByteArray();
        }
        RenderModel sample = SampleData.quotation();
        Map<String, Object> header = new LinkedHashMap<>(sample.header());
        header.put("quotation.currency", "RUB");
        header.put("quotation.currencySymbol", "₽");
        byte[] out = XlsxRenderer.render(template, new RenderModel(header, sample.items(), sample.fees()));
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(out))) {
            XSSFSheet sheet = wb.getSheetAt(0);
            String fmt = sheet.getRow(sheet.getLastRowNum()).getCell(0).getCellStyle().getDataFormatString();
            assertThat(fmt).isEqualTo("\"₽\"#,##0.00;\\-\"₽\"#,##0.00");
            assertThat(new DataFormatter().formatCellValue(sheet.getRow(sheet.getLastRowNum()).getCell(0))).isEqualTo("₽12.50");
        }
    }

    @Test
    void emptyFeesRemovesFeeRowWithoutBreakingTotal() throws IOException {
        RenderModel sample = SampleData.quotation();
        Map<String, Object> header = new LinkedHashMap<>(sample.header());
        header.put("quotation.feeTotal", BigDecimal.ZERO);
        RenderModel noFee = new RenderModel(header, sample.items(), List.of());
        byte[] out = XlsxRenderer.render(builtin("quotation-v1.xlsx"), noFee);
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(out))) {
            String all = dump(wb.getSheetAt(0));
            assertThat(all).doesNotContain("${", "#REF").contains("7000.6");
        }
    }

    @Test
    void textQuoteOneLinePerModelWithTrailingZerosStripped() {
        assertThat(TextTemplateEngine.validate(TEXT_V1)).isEmpty();
        String text = TextTemplateEngine.render(TEXT_V1, SampleData.quotation());
        assertThat(text.split("\n")).containsExactly(
                "6ES7214-1AG40-0XB0 SIEMENS 2 $268.5 In stock New Original 1 year warranty time",
                "1756-L83E Allen-Bradley 1 $6120 1-2 weeks New Sealed 1 year warranty time",
                "VPSH 61 VEGA 4 $85.9 In stock Used 3 months warranty time");
    }

    @Test
    void textTemplateValidation() {
        assertThat(TextTemplateEngine.validate("${item.model}")).extracting(TemplateProblem::message)
                .anyMatch(m -> m.contains("{{#items}}"));
        assertThat(TextTemplateEngine.validate("{{#items}}${item.modle}{{/items}}")).extracting(TemplateProblem::message)
                .anyMatch(m -> m.contains("${item.modle}"));
        assertThat(TextTemplateEngine.validate("{{#items}}${item.model}")).isNotEmpty();
        assertThat(TextTemplateEngine.validate("  ")).isNotEmpty();
        assertThat(Placeholders.known("quotation.total")).isTrue();
    }

    /** 福唯报价模版（公司模版改造的占位符版）渲染 12 行：行数、合计公式、Logo 位置、行内合并、表头每页重复 */
    @Test
    void fouwellTemplateRendersTwelveRows() throws IOException {
        byte[] tpl;
        try (InputStream in = new ClassPathResource("document-template/fouwell-quotation-v2.xlsx").getInputStream()) {
            tpl = in.readAllBytes();
        }
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(tpl))) {
            assertThat(XlsxTemplateInspector.inspect(wb, true).problems()).isEmpty();
            assertThat(XlsxTemplateInspector.hasPageNumber(wb)).isTrue();
        }
        byte[] out = XlsxRenderer.render(tpl, withItems(12));
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(out))) {
            XSSFSheet sheet = wb.getSheetAt(0);
            String all = dump(sheet);
            assertThat(all).doesNotContain("${").contains("Fuzhou Fouwell", "Shipping (DHL)", "QT20261004001");
            // 第 5~16 行为 12 行明细，第 17 行费用，第 18 行合计 = SUM(M5:M17)
            assertThat(sheet.getRow(4).getCell(5).getStringCellValue()).isEqualTo("6ES7214-1AG40-0XB0");
            assertThat(sheet.getRow(15).getCell(1).getNumericCellValue()).isEqualTo(12d);
            assertThat(sheet.getRow(16).getCell(2).getStringCellValue()).isEqualTo("Shipping (DHL)");
            assertThat(sheet.getRow(17).getCell(12).getCellFormula()).isEqualTo("SUM(M5:M17)");
            assertThat(sheet.getRow(15).getCell(12).getCellFormula()).isEqualTo("K16*L16");
            // Logo 在明细行之上，位置不变
            org.apache.poi.xssf.usermodel.XSSFClientAnchor logo = (org.apache.poi.xssf.usermodel.XSSFClientAnchor)
                    sheet.getDrawingPatriarch().getShapes().get(0).getAnchor();
            assertThat(logo.getRow1()).isEqualTo(1);
            // 每行的 C:E 合并都在
            long itemMerges = sheet.getMergedRegions().stream()
                    .filter(m -> m.getFirstColumn() == 2 && m.getLastColumn() == 4 && m.getFirstRow() >= 4 && m.getFirstRow() <= 16).count();
            assertThat(itemMerges).isEqualTo(13);
            assertThat(sheet.getRepeatingRows().formatAsString()).isEqualTo("4:4");
        }
    }

    /** 30 行明细：PDF ≤ 500KB，图片 ≤ 800KB 且宽度 ≤ 2000px；本机没有 LibreOffice 时跳过 */
    @Test
    void pdfAndImageStayWithinSizeLimits() throws IOException {
        DocumentConverter converter = new DocumentConverter("", System.getProperty("java.io.tmpdir") + "/zhul-document-test");
        Assumptions.assumeTrue(converter.available(), "本机未安装 LibreOffice");
        byte[] xlsx = XlsxRenderer.render(builtin("quotation-v1.xlsx"), withItems(30));
        byte[] pdf = converter.toPdf(xlsx);
        assertThat(pdf.length).isLessThanOrEqualTo(500 * 1024);
        byte[] jpg = converter.toJpeg(pdf, 2000);
        assertThat(jpg.length).isLessThanOrEqualTo(800 * 1024);
        java.awt.image.BufferedImage img = javax.imageio.ImageIO.read(new ByteArrayInputStream(jpg));
        assertThat(img.getWidth()).isLessThanOrEqualTo(2000);
        // audit UI-042：裁掉页边与底部空白，图片只留内容（A4 是 1:1.414，30 行内容裁完明显更扁）
        assertThat(img.getWidth()).isGreaterThan(1600);
        assertThat((double) img.getHeight() / img.getWidth()).isLessThan(1.0);
        String dir = System.getProperty("zhul.render.out");
        if (dir != null) {
            java.nio.file.Files.write(java.nio.file.Path.of(dir, "sample.xlsx"), xlsx);
            java.nio.file.Files.write(java.nio.file.Path.of(dir, "sample.pdf"), pdf);
            java.nio.file.Files.write(java.nio.file.Path.of(dir, "sample.jpg"), jpg);
        }
    }

    /** audit UI-042：裁到内容，底部隔着大片空白的页码行去掉；整页空白原样返回 */
    @Test
    void trim_keepsContentDropsFooter() {
        java.awt.image.BufferedImage page = new java.awt.image.BufferedImage(1000, 1414, java.awt.image.BufferedImage.TYPE_INT_RGB);
        java.awt.Graphics2D g = page.createGraphics();
        g.setColor(java.awt.Color.WHITE);
        g.fillRect(0, 0, 1000, 1414);
        g.setColor(java.awt.Color.BLACK);
        g.fillRect(100, 100, 800, 400);
        g.fillRect(480, 1380, 40, 10);
        g.dispose();
        java.awt.image.BufferedImage t = DocumentConverter.trim(page);
        assertThat(t.getWidth()).isEqualTo(800 + 2 * 20);
        assertThat(t.getHeight()).isEqualTo(400 + 2 * 20);

        java.awt.image.BufferedImage blank = new java.awt.image.BufferedImage(10, 10, java.awt.image.BufferedImage.TYPE_INT_RGB);
        java.awt.Graphics2D b = blank.createGraphics();
        b.setColor(java.awt.Color.WHITE);
        b.fillRect(0, 0, 10, 10);
        b.dispose();
        assertThat(DocumentConverter.trim(blank)).isSameAs(blank);
    }

    /** 报价预览与 PDF：每页上下按自己的内容裁，左右取所有页的并集，各页同宽；空白页保留整页 */
    @Test
    void alignedBoxes_sameWidthAcrossPages() {
        java.awt.image.BufferedImage p1 = page(1000, 1414, new java.awt.Rectangle(100, 100, 800, 1200));
        java.awt.image.BufferedImage p2 = page(1000, 1414, new java.awt.Rectangle(300, 100, 400, 200));
        java.awt.image.BufferedImage blank = page(1000, 1414, null);
        java.util.List<java.awt.Rectangle> boxes = DocumentConverter.alignedBoxes(java.util.List.of(p1, p2, blank));
        assertThat(boxes.get(0)).isEqualTo(new java.awt.Rectangle(80, 80, 840, 1240));
        assertThat(boxes.get(1)).isEqualTo(new java.awt.Rectangle(80, 80, 840, 240));
        assertThat(boxes.get(2)).isEqualTo(new java.awt.Rectangle(0, 0, 1000, 1414));
    }

    private static java.awt.image.BufferedImage page(int w, int h, java.awt.Rectangle ink) {
        java.awt.image.BufferedImage img = new java.awt.image.BufferedImage(w, h, java.awt.image.BufferedImage.TYPE_INT_RGB);
        java.awt.Graphics2D g = img.createGraphics();
        g.setColor(java.awt.Color.WHITE);
        g.fillRect(0, 0, w, h);
        if (ink != null) {
            g.setColor(java.awt.Color.BLACK);
            g.fill(ink);
        }
        g.dispose();
        return img;
    }

    /** 报价单 PDF 裁到正文：30 行一页，比 A4 矮、窄，文字不丢；80 行两页同宽 */
    @Test
    void trimmedPdf_keepsOnlyContent() throws IOException {
        DocumentConverter converter = new DocumentConverter("", System.getProperty("java.io.tmpdir") + "/zhul-document-test");
        Assumptions.assumeTrue(converter.available(), "本机未安装 LibreOffice");
        byte[] pdf = converter.toTrimmedPdf(XlsxRenderer.render(builtin("quotation-v1.xlsx"), withItems(30)));
        try (org.apache.pdfbox.pdmodel.PDDocument doc = org.apache.pdfbox.Loader.loadPDF(pdf)) {
            org.apache.pdfbox.pdmodel.common.PDRectangle box = doc.getPage(0).getCropBox();
            assertThat(box.getWidth()).isLessThan(org.apache.pdfbox.pdmodel.common.PDRectangle.A4.getWidth());
            assertThat(box.getHeight() / box.getWidth()).isLessThan(1.0f);
            assertThat(new org.apache.pdfbox.text.PDFTextStripper().getText(doc)).contains("Model", "Brand");
        }
        byte[] two = converter.toTrimmedPdf(XlsxRenderer.render(builtin("quotation-v1.xlsx"), withItems(80)));
        try (org.apache.pdfbox.pdmodel.PDDocument doc = org.apache.pdfbox.Loader.loadPDF(two)) {
            assertThat(doc.getNumberOfPages()).isEqualTo(2);
            assertThat(doc.getPage(1).getCropBox().getWidth()).isEqualTo(doc.getPage(0).getCropBox().getWidth());
        }
        String dir = System.getProperty("zhul.render.out");
        if (dir != null) {
            java.nio.file.Files.write(java.nio.file.Path.of(dir, "trimmed.pdf"), pdf);
        }
    }

    /**
     * 内容超出纸宽（如服务器字体比本机宽、长型号把列撑宽）时不横向切成两页：缩到一页宽（PI20261119001 生产反馈）。
     * 没超宽的单据不受影响，80 行仍按纵向分页（见下一个测试）。
     */
    @Test
    void tooWideSheetStaysOnePageWide() throws IOException {
        DocumentConverter converter = new DocumentConverter("", System.getProperty("java.io.tmpdir") + "/zhul-document-test");
        Assumptions.assumeTrue(converter.available(), "本机未安装 LibreOffice");
        byte[] xlsx = XlsxRenderer.render(builtin("quotation-v1.xlsx"), withItems(5));
        byte[] wide;
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(xlsx))) {
            wb.getSheetAt(0).setColumnWidth(2, 200 * 256);
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            wb.write(out);
            wide = out.toByteArray();
        }
        try (org.apache.pdfbox.pdmodel.PDDocument doc = org.apache.pdfbox.Loader.loadPDF(converter.toPdf(wide))) {
            assertThat(doc.getNumberOfPages()).isEqualTo(1);
            assertThat(new org.apache.pdfbox.text.PDFTextStripper().getText(doc)).contains("Model", "Brand");
        }
    }

    /** 80 行明细分 2 页，第 2 页重复表头，页码为 Page 2 / 2 */
    @Test
    void longQuotationPaginatesWithRepeatedHeader() throws IOException {
        DocumentConverter converter = new DocumentConverter("", System.getProperty("java.io.tmpdir") + "/zhul-document-test");
        Assumptions.assumeTrue(converter.available(), "本机未安装 LibreOffice");
        byte[] pdf = converter.toPdf(XlsxRenderer.render(builtin("quotation-v1.xlsx"), withItems(80)));
        try (org.apache.pdfbox.pdmodel.PDDocument doc = org.apache.pdfbox.Loader.loadPDF(pdf)) {
            assertThat(doc.getNumberOfPages()).isEqualTo(2);
            org.apache.pdfbox.text.PDFTextStripper stripper = new org.apache.pdfbox.text.PDFTextStripper();
            stripper.setStartPage(2);
            stripper.setEndPage(2);
            String page2 = stripper.getText(doc);
            assertThat(page2).contains("Model", "Brand", "Page 2 / 2");
        }
    }

    @Test
    void converterUnavailableGivesFriendlyError() {
        DocumentConverter converter = new DocumentConverter("/nonexistent/soffice", System.getProperty("java.io.tmpdir"));
        assertThat(converter.available()).isFalse();
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> converter.toPdf(new byte[] {1}))
                .isInstanceOf(com.zhul.erp.common.exception.BizException.class)
                .hasMessageContaining("PDF / 图片暂时无法生成")
                .extracting("errorCode").isEqualTo("CONVERTER_UNAVAILABLE");
    }

    private static RenderModel withItems(int n) {
        RenderModel sample = SampleData.quotation();
        List<Map<String, Object>> items = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            Map<String, Object> m = new LinkedHashMap<>(sample.items().get(i % 3));
            m.put("item.no", i + 1);
            items.add(m);
        }
        return new RenderModel(sample.header(), items, sample.fees());
    }

    private static String dump(XSSFSheet sheet) {
        org.apache.poi.ss.usermodel.DataFormatter fmt = new org.apache.poi.ss.usermodel.DataFormatter();
        org.apache.poi.ss.usermodel.FormulaEvaluator ev = sheet.getWorkbook().getCreationHelper().createFormulaEvaluator();
        StringBuilder sb = new StringBuilder();
        for (Row row : sheet) {
            row.forEach(c -> {
                String v = c.getCellType() == org.apache.poi.ss.usermodel.CellType.FORMULA
                        ? String.valueOf(ev.evaluate(c).getNumberValue()) : fmt.formatCellValue(c);
                sb.append(v).append('|');
            });
            sb.append('\n');
        }
        return sb.toString();
    }
}
