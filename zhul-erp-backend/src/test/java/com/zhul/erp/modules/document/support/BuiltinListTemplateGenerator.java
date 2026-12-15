package com.zhul.erp.modules.document.support;

import org.apache.poi.ss.usermodel.IndexedColors;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xssf.usermodel.XSSFCell;
import org.apache.poi.xssf.usermodel.XSSFCellStyle;
import org.apache.poi.xssf.usermodel.XSSFFont;
import org.apache.poi.xssf.usermodel.XSSFRichTextString;
import org.apache.poi.xssf.usermodel.XSSFRow;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

/**
 * 生成到货清单、发货清单的内置 V1 模板（不带公司抬头，版式与改造前代码画的页头一致）。
 * 改版式时运行：mvn test -Dtest=BuiltinListTemplateGenerator -DregenListTemplates=true，再提交生成的 xlsx。
 */
@EnabledIfSystemProperty(named = "regenListTemplates", matches = "true")
class BuiltinListTemplateGenerator {

    private static final Path DIR = Path.of("src/main/resources/document-template");

    @Test
    void generate() throws IOException {
        write("arrival-list-v1.xlsx", "ORDER STATUS REPORT",
                List.of(new String[]{"Customer", "${customer.name}"}, new String[]{"PI No.", "${pi.no}"}));
        write("shipping-list-v1.xlsx", "PACKING DETAILS",
                List.of(new String[]{"Customer", "${customer.name}"}, new String[]{"PI No.", "${pi.no}"},
                        new String[]{"Ship via", "${ship.via}"}, new String[]{"Tracking No.", "${ship.trackingNo}"},
                        new String[]{"Ship date", "${ship.date}"}));
    }

    private static void write(String file, String title, List<String[]> left) throws IOException {
        List<String[]> right = List.of(new String[]{"Prepared by", "${seller.name}"}, new String[]{"Email", "${seller.email}"},
                new String[]{"Phone", "${seller.phone}"});
        try (XSSFWorkbook wb = new XSSFWorkbook(); OutputStream out = Files.newOutputStream(DIR.resolve(file))) {
            XSSFSheet sh = wb.createSheet(title.equals("PACKING DETAILS") ? "Packing Details" : "Order Status");
            int[] widths = {6, 21, 21, 12, 10, 12, 13, 12};
            for (int i = 0; i < widths.length; i++) {
                sh.setColumnWidth(i, widths[i] * 256);
            }
            sh.setDisplayGridlines(false);
            XSSFFont titleFont = font(wb, 16, true, IndexedColors.BLACK);
            XSSFFont grey = font(wb, 9, false, IndexedColors.GREY_50_PERCENT);
            XSSFFont black = font(wb, 9, false, IndexedColors.BLACK);
            int r = 0;
            XSSFRow t = sh.createRow(r++);
            t.setHeightInPoints(26);
            t.createCell(0).setCellValue(title);
            t.getCell(0).setCellStyle(style(wb, titleFont));
            XSSFRow ref = sh.createRow(r++);
            ref.createCell(0).setCellValue("Ref. ${doc.ref}    Date: ${doc.date}");
            ref.getCell(0).setCellStyle(style(wb, grey));
            sh.createRow(r++).setHeightInPoints(8);
            XSSFCellStyle text = style(wb, black);
            for (int i = 0; i < Math.max(left.size(), right.size()); i++) {
                XSSFRow row = sh.createRow(r++);
                row.setHeightInPoints(15);
                if (i < left.size()) {
                    meta(sh, row, 0, 3, left.get(i), grey, black, text);
                }
                if (i < right.size()) {
                    meta(sh, row, 4, 7, right.get(i), grey, black, text);
                }
            }
            sh.createRow(r++).setHeightInPoints(8);
            XSSFRow body = sh.createRow(r);
            body.createCell(0).setCellValue("${list.body}");
            body.getCell(0).setCellStyle(style(wb, grey));
            sh.getFooter().setRight("Page &P of &N");
            wb.write(out);
        }
    }

    /** 「标签    值」放在一个合并格里：标签灰色、值黑色 */
    private static void meta(XSSFSheet sh, XSSFRow row, int from, int to, String[] kv, XSSFFont grey, XSSFFont black,
                             XSSFCellStyle style) {
        String head = kv[0] + "    ";
        XSSFRichTextString s = new XSSFRichTextString(head + kv[1]);
        s.applyFont(0, head.length(), grey);
        s.applyFont(head.length(), head.length() + kv[1].length(), black);
        XSSFCell c = row.createCell(from);
        c.setCellValue(s);
        c.setCellStyle(style);
        sh.addMergedRegion(new CellRangeAddress(row.getRowNum(), row.getRowNum(), from, to));
    }

    private static XSSFFont font(XSSFWorkbook wb, int size, boolean bold, IndexedColors color) {
        XSSFFont f = wb.createFont();
        f.setFontName("Arial");
        f.setFontHeightInPoints((short) size);
        f.setBold(bold);
        f.setColor(color.getIndex());
        return f;
    }

    private static XSSFCellStyle style(XSSFWorkbook wb, XSSFFont f) {
        XSSFCellStyle s = wb.createCellStyle();
        s.setFont(f);
        s.setVerticalAlignment(org.apache.poi.ss.usermodel.VerticalAlignment.CENTER);
        return s;
    }
}
