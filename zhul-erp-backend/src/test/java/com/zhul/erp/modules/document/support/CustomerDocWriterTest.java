package com.zhul.erp.modules.document.support;

import com.zhul.erp.modules.document.constants.DocTypes;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xssf.usermodel.XSSFCell;
import org.apache.poi.xssf.usermodel.XSSFClientAnchor;
import org.apache.poi.xssf.usermodel.XSSFDrawing;
import org.apache.poi.xssf.usermodel.XSSFFont;
import org.apache.poi.xssf.usermodel.XSSFRichTextString;
import org.apache.poi.xssf.usermodel.XSSFRow;
import org.apache.poi.xssf.usermodel.XSSFPicture;
import org.apache.poi.xssf.usermodel.XSSFShape;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 客户清单套模板（spec document/document-template「客户清单模版」） */
class CustomerDocWriterTest {

    private static byte[] builtin(String name) throws IOException {
        try (InputStream in = new ClassPathResource("document-template/" + name).getInputStream()) {
            return in.readAllBytes();
        }
    }

    private static List<String> texts(XSSFSheet sh) {
        List<String> out = new ArrayList<>();
        for (Row row : sh) {
            row.forEach(c -> {
                if (c.getCellType() == CellType.STRING && !c.getStringCellValue().isBlank()) {
                    out.add(c.getStringCellValue());
                }
            });
        }
        return out;
    }

    @Test
    void builtinTemplatesPassUploadCheck() throws IOException {
        for (Object[] x : new Object[][]{{"arrival-list-v1.xlsx", DocTypes.ARRIVAL_LIST}, {"shipping-list-v1.xlsx", DocTypes.SHIPPING_LIST}}) {
            try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(builtin((String) x[0])))) {
                assertEquals(List.of(), ListTemplate.inspect(wb.getSheetAt(0), (int) x[1]), (String) x[0]);
            }
        }
        // 发货清单模板当到货清单上传：出运字段不认识
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(builtin("shipping-list-v1.xlsx")))) {
            assertEquals(3, ListTemplate.inspect(wb.getSheetAt(0), DocTypes.ARRIVAL_LIST).size());
        }
    }

    @Test
    void builtinArrival_fillsHeaderAndKeepsLabelColors() throws IOException {
        byte[] out = CustomerDocWriter.arrival(SampleData.arrivalList(), builtin("arrival-list-v1.xlsx"), id -> null);
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(out))) {
            XSSFSheet sh = wb.getSheetAt(0);
            List<String> t = texts(sh);
            assertEquals("ORDER STATUS REPORT", t.get(0));
            assertTrue(t.get(1).startsWith("Ref. SO20261004001    Date: "), t.get(1));
            assertTrue(t.contains("Customer    Sample Trading LLC"), t.toString());
            assertTrue(t.contains("Prepared by    Sales Rep"), t.toString());
            assertTrue(t.contains("RECEIVED AT OUR WAREHOUSE"), t.toString());
            assertTrue(t.contains("6ES7214-1AG40-0XB0\nSiemens  ·  Your P/N CPU1214C"), "型号在上，客户型号不同时写在第二行：" + t);
            assertTrue(t.contains("E3Z-D61\nOmron"), "客户型号与型号相同时不重复写：" + t);
            assertFalse(String.join("|", t).contains("${"), t.toString());
            XSSFCell customer = sh.getRow(3).getCell(0);
            assertEquals(2, customer.getRichStringCellValue().numFormattingRuns(), "标签与值仍是两段字体");
            assertTrue(customer.getRichStringCellValue().getFontOfFormattingRun(0).getColor()
                    != customer.getRichStringCellValue().getFontOfFormattingRun(1).getColor(), "标签灰、值黑");
            assertEquals(6 * 256, sh.getColumnWidth(0));
            assertEquals("Page &P of &N", sh.getFooter().getRight());
        }
    }

    @Test
    void builtinShipping_fillsShipInfo() throws IOException {
        byte[] out = CustomerDocWriter.shipping(SampleData.shippingList(), builtin("shipping-list-v1.xlsx"), id -> null);
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(out))) {
            List<String> t = texts(wb.getSheetAt(0));
            assertTrue(t.contains("Ship via    DHL Express"), t.toString());
            assertTrue(t.contains("Tracking No.    1234567890"), t.toString());
            assertTrue(t.contains("ITEM SUMMARY"), t.toString());
            assertFalse(String.join("|", t).contains("${"), t.toString());
        }
    }

    /** 型号汇总附的商品图在 Item Summary 后单列一段：型号大字标题 + 品牌、客户料号、数量，两列大图，最多 4 张 */
    @Test
    void shipping_productPhotosAfterItemSummary() throws IOException {
        CustomerDocWriter.ShippingDoc s = SampleData.shippingList();
        CustomerDocWriter.ShippingDoc d = new CustomerDocWriter.ShippingDoc(s.header(), s.summary(), s.cartons(), s.items(), List.of(),
                List.of(new CustomerDocWriter.PhotoRow(1, "CPU1214C", "6ES7214-1AG40-0XB0", "Siemens", "This shipment 10 pcs",
                        List.of("m1", "m2", "m3", "p4", "m5", "m6"))));
        byte[] img = png();
        List<String> asked = new ArrayList<>();
        byte[] out = CustomerDocWriter.shipping(d, builtin("shipping-list-v1.xlsx"), id -> {
            asked.add(id);
            return img;
        });
        assertEquals(List.of("m1", "m2", "m3", "p4"), asked, "以前选过 6 张的只用前 4 张");
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(out))) {
            List<String> t = texts(wb.getSheetAt(0));
            assertTrue(t.indexOf("PRODUCT PHOTOS") > t.indexOf("ITEM SUMMARY"), t.toString());
            assertTrue(t.contains("6ES7214-1AG40-0XB0"), t.toString());
            assertTrue(t.contains("Siemens  ·  Your P/N CPU1214C  ·  This shipment 10 pcs"), t.toString());
            assertTrue(t.contains("No. 1"), t.toString());
            assertEquals(1, wb.getAllPictures().size(), "一个型号的照片拼成一张图");
        }
    }

    /** 模板默认字体是宋体时列会变宽、整页缩得更小：统一成 Arial 10，各模板打印字号一致 */
    @Test
    void templateDefaultFontNormalized() throws IOException {
        byte[] tpl;
        try (XSSFWorkbook wb = new XSSFWorkbook(); ByteArrayOutputStream o = new ByteArrayOutputStream()) {
            wb.getFontAt(0).setFontName("宋体");
            wb.createSheet().createRow(0).createCell(0).setCellValue("${list.body}");
            wb.write(o);
            tpl = o.toByteArray();
        }
        byte[] out = CustomerDocWriter.arrival(SampleData.arrivalList(), tpl, id -> null);
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(out))) {
            XSSFFont f = wb.getFontAt((int) wb.getStylesSource().getCellStyleXfAt(0).getFontId());
            assertEquals("Arial", f.getFontName());
            assertEquals(10, f.getFontHeightInPoints());
        }
    }

    /** 整批合照的段落标题和第一张图在同一页 */
    @Test
    void shipping_groupPhotoHeadingStaysWithPhoto() throws IOException {
        CustomerDocWriter.ShippingDoc s = SampleData.shippingList();
        CustomerDocWriter.ShippingDoc d = new CustomerDocWriter.ShippingDoc(s.header(), s.summary(), s.cartons(), s.items(),
                List.of("a1", "a2", "a3", "a4"), List.of());
        byte[] img = png();
        byte[] out = CustomerDocWriter.shipping(d, builtin("shipping-list-v1.xlsx"), id -> img);
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(out))) {
            XSSFSheet sh = wb.getSheetAt(0);
            assertEquals(1, sh.getRowBreaks().length);
            assertEquals("ALL CARTONS", sh.getRow(sh.getRowBreaks()[0] + 2).getCell(0).getStringCellValue());
        }
    }

    /** 每个型号一块，放不下当前页剩余空间就从新的一页开始，标题不和照片分开 */
    @Test
    void arrival_photoBlocksNotSplitAcrossPages() throws IOException {
        CustomerDocWriter.ArrivalDoc a = SampleData.arrivalList();
        List<CustomerDocWriter.PhotoRow> photos = new java.util.ArrayList<>();
        for (int i = 1; i <= 3; i++) {
            photos.add(new CustomerDocWriter.PhotoRow(i, "P" + i, "M" + i, "Omron", "Received 10 pcs", List.of("m1", "m2", "m3", "m4")));
        }
        CustomerDocWriter.ArrivalDoc d = new CustomerDocWriter.ArrivalDoc(a.header(), a.summary(), a.received(), a.pending(), photos);
        byte[] img = png();
        byte[] out = CustomerDocWriter.arrival(d, builtin("arrival-list-v1.xlsx"), id -> img);
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(out))) {
            XSSFSheet sh = wb.getSheetAt(0);
            int[] breaks = sh.getRowBreaks();
            assertTrue(breaks.length >= 1, "三块四宫格放不进一页，要分页");
            for (int b : breaks) {
                XSSFRow title = sh.getRow(b + 2);
                String v = title == null || title.getCell(0) == null ? "" : title.getCell(0).getStringCellValue();
                assertTrue(v.startsWith("M") || v.equals("PHOTOS OF RECEIVED GOODS"),
                        "分页后紧接着是段落标题或一个型号块的标题，行 " + (b + 2) + "：" + v);
            }
        }
    }

    /** 租户模板：公司抬头 + Logo 在上，${list.body} 下面还有旧内容（文字、合并格、图片）要被清掉 */
    @Test
    void letterheadTemplate_keepsHeaderAndClearsBelowBody() throws IOException {
        byte[] tpl;
        try (XSSFWorkbook wb = new XSSFWorkbook(); ByteArrayOutputStream o = new ByteArrayOutputStream()) {
            XSSFSheet sh = wb.createSheet("Mine");
            wb.createSheet("Notes").createRow(0).createCell(0).setCellValue("内部备注");
            sh.createRow(0).createCell(1).setCellValue("FOUWELL TECHNOLOGY CO., LTD.");
            sh.createRow(1).createCell(0).setCellValue("PACKING DETAILS · ${doc.ref} · ${ship.trackingNo}");
            sh.createRow(3).createCell(0).setCellValue("${list.body}");
            sh.createRow(4).createCell(0).setCellValue("旧的明细行");
            sh.addMergedRegion(new CellRangeAddress(4, 4, 0, 3));
            XSSFDrawing d = sh.createDrawingPatriarch();
            int pic = wb.addPicture(png(), XSSFWorkbook.PICTURE_TYPE_PNG);
            d.createPicture(new XSSFClientAnchor(0, 0, 0, 0, 0, 0, 1, 1), pic);
            d.createPicture(new XSSFClientAnchor(0, 0, 0, 0, 0, 5, 1, 6), pic);
            wb.write(o);
            tpl = o.toByteArray();
        }
        byte[] out = CustomerDocWriter.shipping(SampleData.shippingList(), tpl, id -> null);
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(out))) {
            assertEquals(1, wb.getNumberOfSheets(), "只保留第一个工作表");
            XSSFSheet sh = wb.getSheetAt(0);
            List<String> t = texts(sh);
            assertEquals("FOUWELL TECHNOLOGY CO., LTD.", t.get(0));
            assertEquals("PACKING DETAILS · OB20261004001 · 1234567890", t.get(1));
            assertTrue(t.get(2).startsWith("2 cartons"), "正文从 ${list.body} 那一行写起：" + t);
            assertEquals(3, sh.getRow(3).getRowNum());
            assertFalse(t.contains("旧的明细行"));
            assertTrue(sh.getMergedRegions().stream().noneMatch(m -> m.getFirstRow() == 4 && m.getLastColumn() == 3));
            List<XSSFShape> shapes = sh.getDrawingPatriarch().getShapes();
            assertEquals(1, shapes.size(), "只剩页头的 Logo");
            assertEquals(0, ((XSSFPicture) shapes.get(0)).getClientAnchor().getRow1());
        }
    }

    /** 复审补充的边界：打印区域、数组公式、跨格式段的占位符、单段字体、隐藏的首表、页眉里的占位符 */
    @Test
    void templateEdgeCases() throws IOException {
        byte[] tpl;
        try (XSSFWorkbook wb = new XSSFWorkbook(); ByteArrayOutputStream o = new ByteArrayOutputStream()) {
            XSSFSheet sh = wb.createSheet("Mine");
            wb.createSheet("Other");
            wb.setPrintArea(0, "$A$1:$H$3");
            var name = wb.createName();
            name.setNameName("Foo");
            name.setRefersToFormula("Other!$A$1");
            XSSFFont bold = wb.createFont();
            bold.setBold(true);
            XSSFFont red = wb.createFont();
            red.setColor(org.apache.poi.ss.usermodel.IndexedColors.RED.getIndex());
            XSSFRichTextString split = new XSSFRichTextString("Cust ${customer.name}");
            split.applyFont(0, 9, bold);
            split.applyFont(9, split.length(), red);
            sh.createRow(0).createCell(0).setCellValue(split);
            XSSFRichTextString whole = new XSSFRichTextString("${pi.no}");
            whole.applyFont(0, whole.length(), red);
            sh.createRow(1).createCell(0).setCellValue(whole);
            sh.createRow(2).createCell(0).setCellValue("${list.body}");
            sh.createRow(5).createCell(0).setCellValue(1);
            sh.setArrayFormula("A6*2", CellRangeAddress.valueOf("B6:C6"));
            sh.setRowBreak(6);
            wb.setSheetHidden(0, true);
            wb.setActiveSheet(1);
            wb.write(o);
            tpl = o.toByteArray();
        }
        byte[] out = CustomerDocWriter.arrival(SampleData.arrivalList(), tpl, id -> null);
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(out))) {
            XSSFSheet sh = wb.getSheetAt(0);
            assertEquals(null, wb.getPrintArea(0), "打印区域去掉，正文能打印");
            assertEquals(null, wb.getName("Foo"), "引用已删工作表的名称去掉");
            assertFalse(wb.isSheetHidden(0));
            assertEquals("Cust Sample Trading LLC", sh.getRow(0).getCell(0).getStringCellValue());
            XSSFRichTextString pi = sh.getRow(1).getCell(0).getRichStringCellValue();
            assertEquals("PI20261004001", pi.getString());
            assertEquals(1, pi.numFormattingRuns(), "整格设的字体保留");
            assertEquals(0, sh.getRowBreaks().length);
        }
        try (XSSFWorkbook wb = new XSSFWorkbook()) {
            XSSFSheet sh = wb.createSheet();
            sh.getHeader().setCenter("${doc.ref}");
            sh.createRow(0).createCell(0).setCellValue("${list.body}");
            assertEquals(1, ListTemplate.inspect(sh, DocTypes.ARRIVAL_LIST).size());
        }
    }

    private static byte[] png() throws IOException {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(4, 4, BufferedImage.TYPE_INT_RGB), "png", o);
        return o.toByteArray();
    }
}
