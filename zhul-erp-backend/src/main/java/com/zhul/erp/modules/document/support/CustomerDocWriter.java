package com.zhul.erp.modules.document.support;

import com.zhul.erp.framework.storage.ImageCompressor;
import org.apache.poi.ss.usermodel.BorderStyle;
import org.apache.poi.ss.usermodel.ClientAnchor;
import org.apache.poi.ss.usermodel.FillPatternType;
import org.apache.poi.ss.usermodel.HorizontalAlignment;
import org.apache.poi.ss.usermodel.IndexedColors;
import org.apache.poi.ss.usermodel.PrintSetup;
import org.apache.poi.ss.usermodel.VerticalAlignment;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.util.Units;
import org.apache.poi.xssf.usermodel.XSSFCell;
import org.apache.poi.xssf.usermodel.XSSFCellStyle;
import org.apache.poi.xssf.usermodel.XSSFClientAnchor;
import org.apache.poi.xssf.usermodel.XSSFDrawing;
import org.apache.poi.xssf.usermodel.XSSFFont;
import org.apache.poi.xssf.usermodel.XSSFRichTextString;
import org.apache.poi.xssf.usermodel.XSSFRow;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;

import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageOutputStream;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

/**
 * 给客户的到货清单（Order Status Report）、发货清单（Packing Details）：用 POI 生成 Excel，PDF 由它转换。
 * 页头来自单据模板（租户可加公司抬头）：填好页头占位符，从 ${list.body} 所在行起写正文，该行及以下的模板内容清掉。
 * 正文全英文、不含价格；8 列网格（列宽由这里设定，覆盖模板），A4 纵向、宽度缩到一页，页脚页码。
 * 打印时约缩到 88%，字号按缩小后正文约 11 磅、照片标题约 22 磅来定。
 */
public final class CustomerDocWriter {

    /** 列宽（字符）：No. / 型号（合并 3 列）/ 四个数量或日期列 */
    private static final int[] WIDTHS = {6, 20, 20, 10, 12, 12, 12, 15};
    private static final int COLS = WIDTHS.length;
    /** 放进文件的照片最长边（像素）：两列大图在 A4 上约 9 cm 宽，1600 像素放大看铭牌也清楚 */
    private static final int IMAGE_MAX = 1600;
    private static final float JPEG_QUALITY = 0.9f;
    /** 拼图里照片之间的间隔（像素） */
    private static final int COLLAGE_GAP = 6;
    /** 拼图按显示尺寸的 2 倍像素绘制，打印和放大都清楚 */
    private static final int COLLAGE_SCALE = 2;
    /** 单行（含行高上限 409 磅）留余量：一张拼图超过这个高度时拆成几行来放 */
    private static final float MAX_ROW_PT = 400f;
    private static final int CARTON_PHOTO = 100;
    /** 照片块标题占的高度（磅）：细线 6 + 型号 34 + 说明 20 + 间隔 6 */
    private static final float PHOTO_HEAD_PT = 6 + 34 + 20 + 6;
    /** 每个型号最多导出的照片张数，两列排成四宫格 */
    public static final int PHOTOS_PER_MODEL = 4;
    /** A4 纵向、左右边距各 0.5 英寸、上下 0.6 英寸（含页脚）后的可打印尺寸（磅） */
    private static final float PRINT_W = (8.27f - 1.0f) * 72;
    private static final float PRINT_H = (11.69f - 1.2f) * 72;

    private final XSSFWorkbook wb;
    private final XSSFSheet sheet;
    private final XSSFDrawing drawing;
    private final Function<String, byte[]> images;
    private final XSSFCellStyle muted;
    private final XSSFCellStyle strong;
    private final XSSFCellStyle section;
    private final XSSFCellStyle head;
    private final XSSFCellStyle headNum;
    private final XSSFCellStyle cell;
    private final XSSFCellStyle cellWrap;
    private final XSSFCellStyle item;
    private final XSSFFont itemSub;
    private final XSSFCellStyle noPhoto;
    private final XSSFCellStyle num;
    private final XSSFCellStyle total;
    private final XSSFCellStyle totalNum;
    private final XSSFCellStyle tbc;
    private final XSSFCellStyle warnNum;
    private final XSSFCellStyle modelTitle;
    private final XSSFCellStyle modelSub;
    private final XSSFCellStyle modelNo;
    private final XSSFCellStyle rule;
    private int r;

    /** 页头占位符的值：单号、日期、客户、PI 号、业务员；发货清单另有 ship（到货清单为 null） */
    public record Header(String ref, LocalDate date, String customer, String piNo, String preparedBy, String email, String phone,
                         Ship ship) {

        Map<String, String> values() {
            Map<String, String> m = new HashMap<>();
            m.put("doc.ref", nz(ref));
            m.put("doc.date", date == null ? "" : date.toString());
            m.put("customer.name", nz(customer));
            m.put("pi.no", nz(piNo));
            m.put("seller.name", nz(preparedBy));
            m.put("seller.email", nz(email));
            m.put("seller.phone", nz(phone));
            if (ship != null) {
                m.put("ship.via", nz(ship.via()));
                m.put("ship.trackingNo", nz(ship.trackingNo()));
                m.put("ship.date", nz(ship.date()));
            }
            return m;
        }
    }

    /** 出运信息；还没出运的项由调用方填 To be advised */
    public record Ship(String via, String trackingNo, String date) {
    }

    /** 到货清单的一行；ready 为 Received、日期或 TBC */
    public record ArrivalRow(int no, String partNo, String model, String brand, int ordered, int received, int pending, String ready) {
    }

    /**
     * 一个型号的照片（照片引用：a+附件 ID、m+素材 ID、p+商品图片 ID，由调用方的 images 读取）；
     * qty 为数量说明，如 Received 10 pcs、This shipment 3 pcs
     */
    public record PhotoRow(int no, String partNo, String model, String brand, String qty, List<String> photoIds) {
    }

    public record ArrivalDoc(Header header, String summary, List<ArrivalRow> received, List<ArrivalRow> pending,
                             List<PhotoRow> photos) {
    }

    public record Carton(int no, String dims, BigDecimal grossWeight, BigDecimal netWeight, List<String> contents, String photoId) {
    }

    public record ItemRow(int no, String partNo, String model, String brand, int ordered, int thisQty, int toDate, int remaining) {
    }

    /** productPhotos：型号汇总里业务员附的商品图，导出在 Item Summary 后（openspec feedback-1215） */
    public record ShippingDoc(Header header, String summary, List<Carton> cartons, List<ItemRow> items, List<String> groupPhotoIds,
                              List<PhotoRow> productPhotos) {
    }

    private CustomerDocWriter(byte[] template, Header header, Function<String, byte[]> images) {
        this.images = images;
        try {
            wb = new XSSFWorkbook(new ByteArrayInputStream(template));
        } catch (IOException e) {
            throw new UncheckedIOException("清单模板无法打开", e);
        }
        // 只保留第一个工作表；租户设的打印区域会把正文挡在打印范围外，去掉；引用已删工作表的名称一并删掉
        wb.removePrintArea(0);
        List<String> dropped = new java.util.ArrayList<>();
        while (wb.getNumberOfSheets() > 1) {
            dropped.add(wb.getSheetName(wb.getNumberOfSheets() - 1));
            wb.removeSheetAt(wb.getNumberOfSheets() - 1);
        }
        for (org.apache.poi.ss.usermodel.Name n : new java.util.ArrayList<>(wb.getAllNames())) {
            String f = n.getRefersToFormula();
            if (f != null && dropped.stream().anyMatch(d -> f.contains(d + "!") || f.contains("'" + d + "'!"))) {
                wb.removeName(n);
            }
        }
        wb.setSheetHidden(0, false);
        wb.setActiveSheet(0);
        sheet = wb.getSheetAt(0);
        // 列宽按工作簿默认字体的数字宽度换算：模板默认字体各不相同（宋体、Calibri 等），统一成 Arial 10，
        // 否则转 PDF 时页面更宽、缩得更小，字号和照片大小随模板变化
        XSSFFont normal = wb.getFontAt((int) wb.getStylesSource().getCellStyleXfAt(0).getFontId());
        normal.setScheme(org.apache.poi.ss.usermodel.FontScheme.NONE);
        normal.setFontName("Arial");
        normal.setFontHeightInPoints((short) 10);
        drawing = sheet.createDrawingPatriarch();
        r = ListTemplate.apply(sheet, drawing, header.values());
        for (int i = 0; i < COLS; i++) {
            sheet.setColumnWidth(i, WIDTHS[i] * 256);
        }
        sheet.setDisplayGridlines(false);
        sheet.setPrintGridlines(false);
        sheet.setFitToPage(true);
        PrintSetup ps = sheet.getPrintSetup();
        ps.setPaperSize(PrintSetup.A4_PAPERSIZE);
        ps.setLandscape(false);
        ps.setFitWidth((short) 1);
        ps.setFitHeight((short) 0);
        sheet.setMargin(org.apache.poi.ss.usermodel.Sheet.LeftMargin, 0.5);
        sheet.setMargin(org.apache.poi.ss.usermodel.Sheet.RightMargin, 0.5);
        sheet.setMargin(org.apache.poi.ss.usermodel.Sheet.TopMargin, 0.6);
        sheet.setMargin(org.apache.poi.ss.usermodel.Sheet.BottomMargin, 0.6);
        sheet.getFooter().setRight("Page &P of &N");
        muted = style(font(11, false, IndexedColors.GREY_50_PERCENT), false, false);
        strong = style(font(14, true, IndexedColors.BLACK), false, false);
        section = style(font(14, true, IndexedColors.BLACK), false, false);
        head = style(font(12, true, IndexedColors.BLACK), true, true);
        head.setFillForegroundColor(IndexedColors.GREY_25_PERCENT.getIndex());
        head.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        headNum = wb.createCellStyle();
        headNum.cloneStyleFrom(head);
        headNum.setAlignment(HorizontalAlignment.RIGHT);
        cell = style(font(12, false, IndexedColors.BLACK), true, false);
        cellWrap = style(font(12, true, IndexedColors.BLACK), true, true);
        item = style(font(13, true, IndexedColors.BLACK), true, true);
        itemSub = font(10, false, IndexedColors.GREY_80_PERCENT);
        noPhoto = style(font(10, false, IndexedColors.GREY_50_PERCENT), true, true);
        num = style(font(12, false, IndexedColors.BLACK), true, false);
        num.setAlignment(HorizontalAlignment.RIGHT);
        total = style(font(12, true, IndexedColors.BLACK), true, false);
        total.setFillForegroundColor(IndexedColors.GREY_25_PERCENT.getIndex());
        total.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        totalNum = wb.createCellStyle();
        totalNum.cloneStyleFrom(total);
        totalNum.setAlignment(HorizontalAlignment.RIGHT);
        tbc = style(font(12, true, IndexedColors.ORANGE), true, false);
        warnNum = wb.createCellStyle();
        warnNum.cloneStyleFrom(tbc);
        warnNum.setAlignment(HorizontalAlignment.RIGHT);
        // 照片段每个型号的标题：上方一条通栏细线分隔各型号，型号大字，下一行品牌 · 客户料号 · 数量
        // （LibreOffice 转 PDF 不认单元格缩进，不用左侧竖条，免得贴着文字）
        modelTitle = style(font(25, true, IndexedColors.BLACK), false, false);
        modelTitle.setVerticalAlignment(VerticalAlignment.BOTTOM);
        modelTitle.setShrinkToFit(true);
        modelSub = style(font(13, false, IndexedColors.GREY_80_PERCENT), false, false);
        modelNo = style(font(12, false, IndexedColors.GREY_50_PERCENT), false, false);
        modelNo.setAlignment(HorizontalAlignment.RIGHT);
        modelNo.setVerticalAlignment(VerticalAlignment.BOTTOM);
        rule = wb.createCellStyle();
        rule.setBorderTop(BorderStyle.THIN);
        rule.setTopBorderColor(IndexedColors.GREY_25_PERCENT.getIndex());
    }

    // ================================================================ 到货清单

    /** template：到货清单模板（xlsx），页头已排好、含 ${list.body} */
    public static byte[] arrival(ArrivalDoc d, byte[] template, Function<String, byte[]> images) {
        CustomerDocWriter w = new CustomerDocWriter(template, d.header(), images);
        w.line(d.summary(), w.strong);
        String[] cols = {"No.", "Item", "", "", "Ordered", "Received", "Pending", "Est. Ready"};
        boolean[] right = {false, false, false, false, true, true, true, false};
        if (!d.received().isEmpty()) {
            w.tableTitle("RECEIVED AT OUR WAREHOUSE");
            w.merge(w.tableHead(cols, right).getRowNum(), 1, 3);
            d.received().forEach(w::arrivalRow);
        }
        if (!d.pending().isEmpty()) {
            w.tableTitle("PARTIALLY RECEIVED / PENDING");
            w.merge(w.tableHead(cols, right).getRowNum(), 1, 3);
            d.pending().forEach(w::arrivalRow);
        }
        List<ArrivalRow> all = new java.util.ArrayList<>(d.received());
        all.addAll(d.pending());
        w.totalRow(new Object[]{"", "Total", "", "", all.stream().mapToInt(ArrivalRow::ordered).sum(),
                all.stream().mapToInt(ArrivalRow::received).sum(), all.stream().mapToInt(ArrivalRow::pending).sum(), ""});
        if (d.photos().stream().anyMatch(p -> !p.photoIds().isEmpty())) {
            w.photoRows("PHOTOS OF RECEIVED GOODS", d.photos());
        }
        w.gap();
        w.line("Est. Ready = estimated date the goods are ready at our warehouse; it may change. TBC = to be confirmed.", w.muted);
        return w.bytes();
    }

    private void arrivalRow(ArrivalRow x) {
        XSSFRow row = sheet.createRow(r++);
        put(row, 0, x.no(), cell);
        putItem(row, x.partNo(), x.model(), x.brand());
        put(row, 4, x.ordered(), num);
        put(row, 5, x.received(), num);
        put(row, 6, x.pending() == 0 ? "—" : x.pending(), num);
        put(row, 7, x.ready(), "TBC".equals(x.ready()) ? tbc : cell);
    }

    // ================================================================ 发货清单

    /** template：发货清单模板（xlsx），页头已排好、含 ${list.body} */
    public static byte[] shipping(ShippingDoc d, byte[] template, Function<String, byte[]> images) {
        CustomerDocWriter w = new CustomerDocWriter(template, d.header(), images);
        w.line(d.summary(), w.strong);
        w.tableTitle("CARTONS");
        // 8 列网格：No. | Contents（合并 2 列）| Size（合并 2 列）| G.W. | N.W. | Photo
        XSSFRow h = w.tableHead(new String[]{"No.", "Contents", "", "Size (cm)", "", "G.W. (kg)", "N.W. (kg)", "Photo"},
                new boolean[]{false, false, false, false, false, true, true, false});
        w.merge(h.getRowNum(), 1, 2);
        w.merge(h.getRowNum(), 3, 4);
        for (Carton c : d.cartons()) {
            XSSFRow row = w.sheet.createRow(w.r++);
            int lines = Math.max(1, c.contents().stream().mapToInt(x -> linesOf(x, 26)).sum());
            float hgt = Math.max(lines * 16f + 10, c.photoId() == null ? 34 : CARTON_PHOTO * 0.75f + 10);
            row.setHeightInPoints(hgt);
            w.put(row, 0, c.no(), w.cell);
            w.put(row, 1, String.join("\n", c.contents()), w.cellWrap);
            w.put(row, 2, "", w.cellWrap);
            w.put(row, 3, c.dims(), w.cell);
            w.put(row, 4, "", w.cell);
            w.put(row, 5, c.grossWeight() == null ? "" : c.grossWeight().toPlainString(), w.num);
            w.put(row, 6, c.netWeight() == null ? "" : c.netWeight().toPlainString(), w.num);
            w.put(row, 7, c.photoId() == null ? "Photo not available" : "", w.noPhoto);
            w.merge(row.getRowNum(), 1, 2);
            w.merge(row.getRowNum(), 3, 4);
            if (c.photoId() != null) {
                w.picture(c.photoId(), row.getRowNum(), w.colLeft(7) + 4, 4, CARTON_PHOTO, (int) (hgt / 0.75f) - 8, false);
            }
        }
        w.tableTitle("ITEM SUMMARY");
        XSSFRow ih = w.tableHead(new String[]{"No.", "Item", "", "", "Ordered", "This time", "Shipped", "Remaining"},
                new boolean[]{false, false, false, false, true, true, true, true});
        w.merge(ih.getRowNum(), 1, 3);
        for (ItemRow x : d.items()) {
            XSSFRow row = w.sheet.createRow(w.r++);
            w.put(row, 0, x.no(), w.cell);
            w.putItem(row, x.partNo(), x.model(), x.brand());
            w.put(row, 4, x.ordered(), w.num);
            w.put(row, 5, x.thisQty(), w.num);
            w.put(row, 6, x.toDate(), w.num);
            w.put(row, 7, x.remaining(), x.remaining() > 0 ? w.warnNum : w.num);
        }
        w.totalRow(new Object[]{"", "Total", "", "", d.items().stream().mapToInt(ItemRow::ordered).sum(),
                d.items().stream().mapToInt(ItemRow::thisQty).sum(), d.items().stream().mapToInt(ItemRow::toDate).sum(),
                d.items().stream().mapToInt(ItemRow::remaining).sum()});
        if (d.productPhotos().stream().anyMatch(p -> !p.photoIds().isEmpty())) {
            w.photoRows("PRODUCT PHOTOS", d.productPhotos());
        }
        if (!d.groupPhotoIds().isEmpty()) {
            w.groupPhotos("ALL CARTONS", d.groupPhotoIds());
        }
        return w.bytes();
    }

    // ================================================================ 公共部分

    /** 表格标题；和表头、第一行放在同一页 */
    private void tableTitle(String title) {
        keepTogether(8 + 24 + 28 + 40);
        gap();
        line(title, section);
    }

    private XSSFRow tableHead(String[] cols, boolean[] right) {
        XSSFRow row = sheet.createRow(r++);
        row.setHeightInPoints(28);
        for (int i = 0; i < cols.length; i++) {
            put(row, i, cols[i], right[i] ? headNum : head);
        }
        return row;
    }

    /** 型号格（合并 1–3 列）：第一行型号加粗，第二行品牌与客户型号；同时按行数定行高 */
    private void putItem(XSSFRow row, String partNo, String model, String brand) {
        String name = nz(model);
        String sub = describe(brand, partNo, model, null);
        XSSFRichTextString v = new XSSFRichTextString(sub.isEmpty() ? name : name + "\n" + sub);
        if (!sub.isEmpty()) {
            v.applyFont(0, name.length(), item.getFont());
            v.applyFont(name.length(), v.length(), itemSub);
        }
        put(row, 1, "", item);
        row.getCell(1).setCellValue(v);
        put(row, 2, "", item);
        put(row, 3, "", item);
        merge(row.getRowNum(), 1, 3);
        row.setHeightInPoints(10 + 17 * linesOf(name, 30) + (sub.isEmpty() ? 0 : 13 * linesOf(sub, 46)));
    }

    /** 品牌 · 客户型号（与型号相同时不写）· 数量说明 */
    private static String describe(String brand, String partNo, String model, String qty) {
        List<String> parts = new java.util.ArrayList<>();
        if (!nz(brand).isBlank()) {
            parts.add(brand);
        }
        if (!nz(partNo).isBlank() && !partNo.equals(model)) {
            parts.add("Your P/N " + partNo);
        }
        if (!nz(qty).isBlank()) {
            parts.add(qty);
        }
        return String.join("  ·  ", parts);
    }

    /** 按每行大约能放的字符数估算行数 */
    private static int linesOf(String s, int perLine) {
        return Math.max(1, (s.length() + perLine - 1) / perLine);
    }

    private void totalRow(Object[] values) {
        XSSFRow row = sheet.createRow(r++);
        row.setHeightInPoints(24);
        for (int i = 0; i < values.length; i++) {
            put(row, i, values[i], values[i] instanceof Integer ? totalNum : total);
        }
        merge(row.getRowNum(), 1, 3);
    }

    private void line(String content, XSSFCellStyle style) {
        XSSFRow row = sheet.createRow(r++);
        row.setHeightInPoints(style == muted ? 18 : 24);
        put(row, 0, content, style);
    }

    private void gap() {
        sheet.createRow(r++).setHeightInPoints(8);
    }

    /**
     * 每个型号一块：通栏细线 + 型号大字 + 品牌、客户型号、数量，下面是这个型号最多 4 张照片拼成的一张图。
     * 一块放不进当前页的剩余空间时从新的一页开始；段落标题跟第一块一起分页。
     */
    private void photoRows(String heading, List<PhotoRow> rows) {
        boolean first = true;
        for (PhotoRow p : rows) {
            List<BufferedImage> imgs = load(p.photoIds().subList(0, Math.min(PHOTOS_PER_MODEL, p.photoIds().size())));
            if (imgs.isEmpty()) {
                continue;
            }
            Collage c = Collage.of(imgs, printedWidth(), maxCollageHeight(PHOTO_HEAD_PT), COLLAGE_GAP, COLLAGE_SCALE);
            float block = PHOTO_HEAD_PT + c.height() * 0.75f;
            if (first) {
                keepTogether(8 + 24 + block);
                gap();
                line(heading, section);
                first = false;
            } else {
                keepTogether(block);
            }
            XSSFRow line = sheet.createRow(r++);
            line.setHeightInPoints(6);
            for (int col = 0; col < COLS; col++) {
                put(line, col, "", rule);
            }
            XSSFRow title = sheet.createRow(r++);
            title.setHeightInPoints(34);
            put(title, 0, p.model(), modelTitle);
            merge(title.getRowNum(), 0, COLS - 2);
            put(title, 7, "No. " + p.no(), modelNo);
            XSSFRow sub = sheet.createRow(r++);
            sub.setHeightInPoints(20);
            put(sub, 0, describe(p.brand(), p.partNo(), p.model(), p.qty()), modelSub);
            sheet.createRow(r++).setHeightInPoints(6);
            placeCollage(c);
        }
    }

    /** 整批合照：每 4 张拼成一张图，一张图不跨页；段落标题跟第一张图一起分页 */
    private void groupPhotos(String heading, List<String> ids) {
        boolean first = true;
        for (int i = 0; i < ids.size(); i += PHOTOS_PER_MODEL) {
            List<BufferedImage> imgs = load(ids.subList(i, Math.min(i + PHOTOS_PER_MODEL, ids.size())));
            if (imgs.isEmpty()) {
                continue;
            }
            Collage c = Collage.of(imgs, printedWidth(), maxCollageHeight(8 + 24), COLLAGE_GAP, COLLAGE_SCALE);
            keepTogether(8 + (first ? 24 : 0) + c.height() * 0.75f);
            gap();
            if (first) {
                line(heading, section);
                first = false;
            }
            placeCollage(c);
        }
    }

    private List<BufferedImage> load(List<String> ids) {
        List<BufferedImage> out = new java.util.ArrayList<>(ids.size());
        for (String id : ids) {
            byte[] raw = id == null ? null : images.apply(id);
            BufferedImage img = raw == null ? null : read(raw);
            if (img != null) {
                out.add(img);
            }
        }
        return out;
    }

    /**
     * 把拼图放在接下来的几行：从 A 列左边铺到 H 列右边、从第一行顶铺到最后一行底。
     * 不按列宽换算像素偏移（PDF 转换时列宽和这里算的略有出入，按偏移放会被挤压或超出打印区域被裁掉）。
     * Excel 按单元格锚点显示，转 PDF 按图片自身尺寸（ext）显示，PDF 的列略宽：两边各按自己的页宽铺满、保持比例。
     */
    private void placeCollage(Collage c) {
        float totalPt = c.height() * 0.75f;
        int n = (int) Math.ceil(totalPt / MAX_ROW_PT);
        float each = totalPt / n;
        int top = r;
        for (int i = 0; i < n; i++) {
            sheet.createRow(r++).setHeightInPoints(each);
        }
        int idx = wb.addPicture(jpeg(c.render()), Workbook.PICTURE_TYPE_JPEG);
        // 右边取下一列的左边（偏移 0），正好是 H 列右边；Excel 的列略窄，图按比例矮一点，落在最后一行内
        float lastPt = each - (totalPt - totalPt * totalWidth() / printedWidth());
        XSSFClientAnchor anchor = new XSSFClientAnchor(0, 0, 0, Units.toEMU(lastPt), 0, top, COLS, r - 1);
        anchor.setAnchorType(ClientAnchor.AnchorType.MOVE_DONT_RESIZE);
        var ext = drawing.createPicture(anchor, idx).getCTPicture().getSpPr().getXfrm().getExt();
        // 略小一点：超出 H 列右边会多带一列进打印范围，整页被缩小
        ext.setCx(Units.toEMU(printedWidth() * 0.75 * 0.995));
        ext.setCy(Units.toEMU(totalPt * 0.995));
    }

    /** 一页能放的拼图高度（像素）：整页可打印高度减去块标题 */
    private int maxCollageHeight(float headPt) {
        return (int) ((pageHeight() - headPt - 12) / 0.75f);
    }

    /** 一页可打印高度，换算成表格里的磅数（打印按页宽缩放，缩放比按整百分比向下取）；留 3% 余量 */
    private float pageHeight() {
        float scale = Math.min(1f, (float) Math.floor(PRINT_W / (printedWidth() * 0.75f) * 100) / 100f);
        return PRINT_H / scale * 0.97f;
    }

    /**
     * 接下来 heightPt 磅的内容放不进当前页剩下的空间时，在上一行后分页。
     * 当前页已用高度按转换时的规则逐行模拟：一行放不下就整行换到下一页，遇到手动分页从头算。
     */
    private void keepTogether(float heightPt) {
        float pageH = pageHeight();
        java.util.Set<Integer> breaks = new java.util.HashSet<>();
        for (int b : sheet.getRowBreaks()) {
            breaks.add(b);
        }
        float used = 0;
        for (int i = 0; i < r; i++) {
            XSSFRow row = sheet.getRow(i);
            float h = row == null ? sheet.getDefaultRowHeightInPoints() : row.getHeightInPoints();
            if (used > 0 && used + h > pageH) {
                used = 0;
            }
            used += h;
            if (breaks.contains(i)) {
                used = 0;
            }
        }
        if (used > 0 && used + heightPt > pageH && r > 0) {
            sheet.setRowBreak(r - 1);
        }
    }

    /** 在第 rowIdx 行、离左边 x 像素处放一张图，缩到 maxW × maxH 内、保持比例 */
    private void picture(String id, int rowIdx, int x, int y, int maxW, int maxH, boolean center) {
        byte[] raw = id == null ? null : images.apply(id);
        BufferedImage img = raw == null ? null : read(raw);
        if (img == null) {
            return;
        }
        double scale = Math.min((double) maxW / img.getWidth(), (double) maxH / img.getHeight());
        int w = Math.max(1, (int) Math.round(img.getWidth() * scale));
        int h = Math.max(1, (int) Math.round(img.getHeight() * scale));
        if (center) {
            x += (maxW - w) / 2;
        }
        int idx = wb.addPicture(jpeg(img), Workbook.PICTURE_TYPE_JPEG);
        int[] from = columnAt(x);
        int[] to = columnAt(x + w);
        XSSFClientAnchor anchor = new XSSFClientAnchor(from[1] * Units.EMU_PER_PIXEL, y * Units.EMU_PER_PIXEL,
                to[1] * Units.EMU_PER_PIXEL, (y + h) * Units.EMU_PER_PIXEL, from[0], rowIdx, to[0], rowIdx);
        anchor.setAnchorType(ClientAnchor.AnchorType.MOVE_DONT_RESIZE);
        drawing.createPicture(anchor, idx);
    }

    /** 像素横坐标 → [列, 列内偏移像素] */
    private int[] columnAt(int x) {
        int left = 0;
        for (int c = 0; c < COLS; c++) {
            int w = Math.round(sheet.getColumnWidthInPixels(c));
            if (x < left + w || c == COLS - 1) {
                return new int[]{c, Math.min(w, x - left)};
            }
            left += w;
        }
        return new int[]{COLS - 1, 0};
    }

    private int colLeft(int col) {
        int left = 0;
        for (int c = 0; c < col; c++) {
            left += Math.round(sheet.getColumnWidthInPixels(c));
        }
        return left;
    }

    private int totalWidth() {
        return colLeft(COLS);
    }

    /**
     * 转 PDF 时表格的实际宽度（像素）：LibreOffice 排单元格时按默认字体 Arial 10 的数字宽度 7.43 像素（Liberation Sans 同宽）换算列宽，
     * 比 POI 按 7 像素算的宽约 6%；打印按页宽缩放，分页高度要按这个宽度算，否则页面估矮、能放下的块也被推到下一页。
     * 图片层仍按 7 像素换算列宽（锚到 H 列右边的图片实际比表格窄约 5%），所以拼图宽度用 totalWidth()，照片不被横向压扁。
     */
    private int printedWidth() {
        int chars = 0;
        for (int w : WIDTHS) {
            chars += w;
        }
        return Math.round(chars * 7.43f);
    }

    private static BufferedImage read(byte[] raw) {
        try {
            BufferedImage src = ImageIO.read(new ByteArrayInputStream(raw));
            if (src == null) {
                return null;
            }
            src = ImageCompressor.upright(raw, src);
            double scale = Math.min(1.0, (double) IMAGE_MAX / Math.max(src.getWidth(), src.getHeight()));
            int w = Math.max(1, (int) Math.round(src.getWidth() * scale));
            int h = Math.max(1, (int) Math.round(src.getHeight() * scale));
            BufferedImage out = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
            Graphics2D g = out.createGraphics();
            g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            g.setColor(java.awt.Color.WHITE);
            g.fillRect(0, 0, w, h);
            g.drawImage(src, 0, 0, w, h, null);
            g.dispose();
            return out;
        } catch (IOException e) {
            return null;
        }
    }

    private static byte[] jpeg(BufferedImage img) {
        ImageWriter writer = ImageIO.getImageWritersByFormatName("jpeg").next();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (ImageOutputStream ios = ImageIO.createImageOutputStream(out)) {
            writer.setOutput(ios);
            ImageWriteParam p = writer.getDefaultWriteParam();
            p.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
            p.setCompressionQuality(JPEG_QUALITY);
            writer.write(null, new IIOImage(img, null, null), p);
        } catch (IOException e) {
            throw new UncheckedIOException("图片压缩失败", e);
        } finally {
            writer.dispose();
        }
        return out.toByteArray();
    }

    private void put(XSSFRow row, int col, Object v, XSSFCellStyle style) {
        XSSFCell c = row.createCell(col);
        if (v instanceof Integer n) {
            c.setCellValue(n);
        } else {
            c.setCellValue(v == null ? "" : String.valueOf(v));
        }
        c.setCellStyle(style);
    }

    private void merge(int row, int from, int to) {
        sheet.addMergedRegion(new CellRangeAddress(row, row, from, to));
    }

    private XSSFFont font(int size, boolean bold, IndexedColors color) {
        XSSFFont f = wb.createFont();
        f.setFontName("Arial");
        f.setFontHeightInPoints((short) size);
        f.setBold(bold);
        f.setColor(color.getIndex());
        return f;
    }

    private XSSFCellStyle style(XSSFFont f, boolean bordered, boolean wrap) {
        XSSFCellStyle s = wb.createCellStyle();
        s.setFont(f);
        s.setVerticalAlignment(VerticalAlignment.CENTER);
        s.setWrapText(wrap);
        if (bordered) {
            s.setAlignment(HorizontalAlignment.LEFT);
            s.setIndention((short) 1);
            s.setBorderBottom(BorderStyle.THIN);
            s.setBorderTop(BorderStyle.THIN);
            s.setBorderLeft(BorderStyle.THIN);
            s.setBorderRight(BorderStyle.THIN);
            short grey = IndexedColors.GREY_25_PERCENT.getIndex();
            s.setBottomBorderColor(grey);
            s.setTopBorderColor(grey);
            s.setLeftBorderColor(grey);
            s.setRightBorderColor(grey);
        }
        return s;
    }

    private byte[] bytes() {
        try (wb) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            wb.write(out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new UncheckedIOException("生成清单失败", e);
        }
    }

    private static String nz(String s) {
        return s == null ? "" : s;
    }
}
