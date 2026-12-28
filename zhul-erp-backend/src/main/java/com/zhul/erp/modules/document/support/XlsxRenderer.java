package com.zhul.erp.modules.document.support;

import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.modules.document.constants.DocTypes;
import org.apache.poi.ss.SpreadsheetVersion;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellStyle;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.ss.usermodel.DataFormat;
import org.apache.poi.ss.usermodel.DataFormatter;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.util.AreaReference;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.ss.util.CellReference;
import org.apache.poi.xssf.usermodel.XSSFClientAnchor;
import org.apache.poi.xssf.usermodel.XSSFDrawing;
import org.apache.poi.xssf.usermodel.XSSFFormulaEvaluator;
import org.apache.poi.xssf.usermodel.XSSFShape;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 用 POI 按模版生成 Excel：表头占位符替换；明细行、费用行按实际行数展开（复制样式、行高、行内合并区域，
 * 行内公式按行号平移）；引用模版行的合计公式扩展到全部展开行；明细行之下的图片随之下移；表头行设为每页重复打印。
 */
public final class XlsxRenderer {

    /** 单元格引用：可选 $、列字母、可选 $、行号 */
    private static final Pattern CELL_REF = Pattern.compile("(?<![A-Za-z_$])(\\$?)([A-Z]{1,3})(\\$?)(\\d+)(?![\\d(])");
    /** 区域引用 A1:B2 */
    private static final Pattern AREA_REF = Pattern.compile("(\\$?[A-Z]{1,3}\\$?)(\\d+):(\\$?[A-Z]{1,3}\\$?)(\\d+)");

    private static final int MAX_COLUMN_CHARS = 60;

    /** 数字格式里的货币符号：[$$-409] 这类区域写法、带引号或反斜杠转义的符号、裸的 $ */
    private static final Pattern FORMAT_SYMBOL = Pattern.compile(
            "\\[\\$[^\\]\\-]*(?:-[0-9A-Fa-f]+)?]|\"[$￥¥€£₽]\"|\\\\[$￥¥€£₽]|[$€£₽]");

    private XlsxRenderer() {
    }

    public static byte[] render(byte[] template, RenderModel model) {
        return render(template, DocTypes.QUOTATION, model);
    }

    public static byte[] render(byte[] template, int docType, RenderModel model) {
        String typeName = DocTypes.NAMES.get(docType).split(" ")[0];
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(template))) {
            XlsxTemplateInspector.Layout layout = XlsxTemplateInspector.inspect(wb, docType, true);
            if (!layout.ok()) {
                throw new BizException(typeName + "模板有问题：" + layout.problems().get(0));
            }
            XSSFSheet sheet = wb.getSheetAt(0);
            int itemRow = layout.itemRow();
            int feeRow = layout.feeRow();
            List<Map<String, Object>> fees = numberFees(model);
            String printArea = wb.getPrintArea(0);
            int lastRowBefore = sheet.getLastRowNum();
            List<Integer> boxColumns = docType == DocTypes.PL && itemRow >= 0 ? boxColumns(sheet.getRow(itemRow)) : List.of();
            if (sheet.getRepeatingRows() == null && itemRow > 0) {
                sheet.setRepeatingRows(new CellRangeAddress(itemRow - 1, itemRow - 1, -1, -1));
            }
            // 先处理靠下的那一行，靠上那一行展开时会把它整体下移，引用随之更新
            if (feeRow > itemRow) {
                expand(sheet, feeRow, fees, model.header());
                expand(sheet, itemRow, model.items(), model.header());
            } else {
                expand(sheet, itemRow, model.items(), model.header());
                if (feeRow >= 0) {
                    expand(sheet, feeRow, fees, model.header());
                }
            }
            if (!boxColumns.isEmpty() && (feeRow < 0 || feeRow > itemRow)) {
                mergeBoxes(sheet, itemRow, model.items(), boxColumns);
            }
            int lastDetail = Math.max(itemRow + Math.max(model.items().size(), 1) - 1,
                    feeRow < 0 ? -1 : (feeRow > itemRow ? feeRow + model.items().size() - 1 : feeRow) + Math.max(fees.size(), 1) - 1);
            appendCredit(sheet, lastDetail, model.header());
            growPrintArea(wb, printArea, sheet.getLastRowNum() - lastRowBefore);
            fillHeader(sheet, model.header());
            swapCurrencySymbol(wb, model.header());
            wb.setForceFormulaRecalculation(true);
            try {
                XSSFFormulaEvaluator.evaluateAllFormulaCells(wb);
            } catch (RuntimeException e) {
                // 管理员模版里有 POI 不支持的函数时，交给 Excel / LibreOffice 打开时再算
            }
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            wb.write(out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new BizException(typeName + "模板无法打开，请检查是否为有效的 Excel 文件", e);
        }
    }

    /**
     * PI 抵扣客户余额（spec sales/proforma-invoice「PI 抵扣客户余额」）：在明细与费用之后第一行带 SUM 公式的合计行下面插入两行，
     * 「Less: Credit」为负数，「Amount Due」= 合计 + 抵扣（公式）；样式、行高、行内合并照合计行。模版里找不到合计行时不追加。
     */
    static void appendCredit(XSSFSheet sheet, int lastDetailRow, Map<String, Object> header) {
        Object v = header.get(RenderModel.CREDIT);
        if (!(v instanceof java.math.BigDecimal credit) || credit.signum() <= 0) {
            return;
        }
        int totalIdx = -1;
        int amountCol = -1;
        for (int r = lastDetailRow + 1; r <= Math.min(lastDetailRow + 6, sheet.getLastRowNum()) && totalIdx < 0; r++) {
            Row row = sheet.getRow(r);
            if (row == null) {
                continue;
            }
            for (Cell c : row) {
                if (c.getCellType() == CellType.FORMULA && c.getCellFormula().toUpperCase().contains("SUM(")) {
                    totalIdx = r;
                    amountCol = c.getColumnIndex();
                    break;
                }
            }
        }
        if (totalIdx < 0) {
            return;
        }
        Row total = sheet.getRow(totalIdx);
        int labelCol = -1;
        for (Cell c : total) {
            if (c.getCellType() == CellType.STRING && !c.getStringCellValue().isBlank()) {
                labelCol = c.getColumnIndex();
                break;
            }
        }
        List<CellRangeAddress> merges = mergesInRow(sheet, totalIdx);
        int last = sheet.getLastRowNum();
        if (totalIdx < last) {
            sheet.shiftRows(totalIdx + 1, last, 2, true, false);
        }
        shiftPictures(sheet, totalIdx, 2);
        String amountRef = new org.apache.poi.ss.util.CellReference(totalIdx, amountCol).formatAsString();
        for (int k = 1; k <= 2; k++) {
            Row target = sheet.createRow(totalIdx + k);
            target.setHeight(total.getHeight());
            for (Cell c : total) {
                target.createCell(c.getColumnIndex()).setCellStyle(c.getCellStyle());
            }
            for (CellRangeAddress m : merges) {
                sheet.addMergedRegion(new CellRangeAddress(totalIdx + k, totalIdx + k, m.getFirstColumn(), m.getLastColumn()));
            }
            Object currency = header.getOrDefault("pi.currency", "");
            if (labelCol >= 0) {
                target.getCell(labelCol).setCellValue(k == 1 ? RenderModel.CREDIT_LABEL
                        : RenderModel.AMOUNT_DUE_LABEL + " (" + currency + ")");
            }
            Cell amount = target.getCell(amountCol);
            if (k == 1) {
                amount.setCellValue(credit.negate().doubleValue());
            } else {
                String creditRef = new org.apache.poi.ss.util.CellReference(totalIdx + 1, amountCol).formatAsString();
                amount.setCellFormula(amountRef + "+" + creditRef);
            }
        }
    }

    /**
     * 模版固定了打印区域时，按展开后增减的行数移动它的末行，否则 PDF 只印到原来的末行，后面的型号和合计被截掉（audit BUS-135）。
     * 以展开前的区域为准重新设置：POI 移动行时只在末行正好落在被移动的行里才会跟着改。整列、多块的打印区域不动。
     */
    private static void growPrintArea(XSSFWorkbook wb, String printArea, int delta) {
        if (printArea == null || delta == 0 || printArea.contains(",")) {
            return;
        }
        AreaReference area = new AreaReference(printArea, SpreadsheetVersion.EXCEL2007);
        if (area.isWholeColumnReference()) {
            return;
        }
        CellReference first = area.getFirstCell();
        CellReference last = area.getLastCell();
        wb.setPrintArea(0, first.getCol(), last.getCol(), first.getRow(), Math.max(first.getRow(), last.getRow() + delta));
    }

    /** 明细行中写了 ${box.*} 的列 */
    private static List<Integer> boxColumns(Row row) {
        List<Integer> cols = new ArrayList<>();
        if (row == null) {
            return cols;
        }
        for (Cell cell : row) {
            if (cell.getCellType() == CellType.STRING && cell.getStringCellValue().contains("${" + Placeholders.BOX_PREFIX)) {
                cols.add(cell.getColumnIndex());
            }
        }
        return cols;
    }

    /** PL：同一箱的连续明细行，箱字段所在列纵向合并（箱内只有一行的不合并；与模版已有合并区重叠的列跳过） */
    private static void mergeBoxes(XSSFSheet sheet, int firstRow, List<Map<String, Object>> items, List<Integer> cols) {
        int start = 0;
        for (int k = 1; k <= items.size(); k++) {
            boolean end = k == items.size() || !java.util.Objects.equals(items.get(k).get(RenderModel.BOX_GROUP), items.get(start).get(RenderModel.BOX_GROUP));
            if (!end) {
                continue;
            }
            if (k - 1 > start) {
                for (int c : cols) {
                    CellRangeAddress range = new CellRangeAddress(firstRow + start, firstRow + k - 1, c, c);
                    boolean overlaps = sheet.getMergedRegions().stream().anyMatch(m -> m.intersects(range));
                    if (!overlaps) {
                        sheet.addMergedRegion(range);
                    }
                }
            }
            start = k;
        }
    }

    /** 费用行的序号接着型号行往下编（如 9 个型号时运费为 10），对应占位符 ${fee.no} */
    private static List<Map<String, Object>> numberFees(RenderModel model) {
        List<Map<String, Object>> fees = new ArrayList<>(model.fees().size());
        int no = model.items().size();
        for (Map<String, Object> f : model.fees()) {
            Map<String, Object> copy = new LinkedHashMap<>(f);
            copy.put("fee.no", ++no);
            fees.add(copy);
        }
        return fees;
    }

    /** 把第 rowIdx 行展开成 rows.size() 行；没有数据时删除这一行 */
    static void expand(XSSFSheet sheet, int rowIdx, List<Map<String, Object>> rows, Map<String, Object> header) {
        int n = rows.size();
        if (n == 0) {
            removeRow(sheet, rowIdx);
            return;
        }
        if (n > 1) {
            int last = sheet.getLastRowNum();
            List<CellRangeAddress> rowMerges = mergesInRow(sheet, rowIdx);
            if (rowIdx < last) {
                sheet.shiftRows(rowIdx + 1, last, n - 1, true, false);
            }
            shiftPictures(sheet, rowIdx, n - 1);
            Row tpl = sheet.getRow(rowIdx);
            for (int k = 1; k < n; k++) {
                Row target = sheet.createRow(rowIdx + k);
                copyRow(tpl, target, rowIdx, rowIdx + k);
                for (CellRangeAddress m : rowMerges) {
                    sheet.addMergedRegion(new CellRangeAddress(rowIdx + k, rowIdx + k, m.getFirstColumn(), m.getLastColumn()));
                }
            }
            extendFormulas(sheet, rowIdx, rowIdx + n - 1);
        }
        for (int k = 0; k < n; k++) {
            Row row = sheet.getRow(rowIdx + k);
            boolean noStock = Boolean.TRUE.equals(rows.get(k).get(RenderModel.NO_STOCK));
            for (Cell cell : row) {
                // 无货行没有单价：行内公式（如 数量 × 单价）清空，避免 #VALUE!，合计求和时按空单元格处理
                if (noStock && cell.getCellType() == CellType.FORMULA) {
                    cell.setBlank();
                    continue;
                }
                fillCell(cell, rows.get(k), header);
            }
        }
        widenColumns(sheet, rowIdx, rowIdx + n - 1);
        fitRowHeights(sheet, rowIdx, rowIdx + n - 1);
    }

    /**
     * 列宽加到上限后仍放不下的文字（如很长的英文描述）自动换行，并按折行数加高这一行，避免文字被截断或压到上下行（audit UI-099）。
     * 行数按显示宽度 ÷ 列宽估算（合并单元格按合并范围的总宽度），行高 = 行数 × 字号 × 1.3，不低于模版行高。
     */
    static void fitRowHeights(Sheet sheet, int firstRow, int lastRow) {
        DataFormatter fmt = new DataFormatter();
        List<CellRangeAddress> merges = sheet.getMergedRegions();
        java.util.Map<Short, org.apache.poi.ss.usermodel.CellStyle> wrapped = new java.util.HashMap<>();
        for (int r = firstRow; r <= lastRow; r++) {
            Row row = sheet.getRow(r);
            if (row == null) {
                continue;
            }
            float height = row.getHeightInPoints();
            for (Cell cell : row) {
                if (cell.getCellType() == CellType.BLANK) {
                    continue;
                }
                String text = fmt.formatCellValue(cell);
                if (text.isEmpty()) {
                    continue;
                }
                int first = cell.getColumnIndex();
                int last = first;
                for (CellRangeAddress m : merges) {
                    if (m.isInRange(cell)) {
                        first = m.getFirstColumn();
                        last = m.getLastColumn();
                        break;
                    }
                }
                int widthChars = 0;
                for (int c = first; c <= last; c++) {
                    widthChars += sheet.getColumnWidth(c) / 256;
                }
                int lines = 0;
                for (String part : text.split("\n", -1)) {
                    lines += Math.max(1, (int) Math.ceil(displayWidth(part) / (double) Math.max(widthChars - 1, 1)));
                }
                if (lines <= 1) {
                    continue;
                }
                org.apache.poi.ss.usermodel.CellStyle style = cell.getCellStyle();
                if (!style.getWrapText()) {
                    cell.setCellStyle(wrapped.computeIfAbsent(style.getIndex(), k -> {
                        org.apache.poi.ss.usermodel.CellStyle copy = sheet.getWorkbook().createCellStyle();
                        copy.cloneStyleFrom(style);
                        copy.setWrapText(true);
                        return copy;
                    }));
                }
                short fontPt = sheet.getWorkbook().getFontAt(style.getFontIndex()).getFontHeightInPoints();
                height = Math.max(height, lines * fontPt * 1.3f + 2);
            }
            if (height > row.getHeightInPoints()) {
                row.setHeightInPoints(height);
            }
        }
    }

    /**
     * 明细 / 费用行填完后，按内容估算显示宽度（中日韩字符按 2、其他按 1 个字符宽，留 2 个余量），
     * 列宽不够时加宽，单列最多 60 个字符宽；合并单元格按合并范围的总宽度判断，不够时加宽范围内最后一列。只加宽不缩窄。
     */
    static void widenColumns(Sheet sheet, int firstRow, int lastRow) {
        DataFormatter fmt = new DataFormatter();
        List<CellRangeAddress> merges = sheet.getMergedRegions();
        for (int r = firstRow; r <= lastRow; r++) {
            Row row = sheet.getRow(r);
            if (row == null) {
                continue;
            }
            for (Cell cell : row) {
                if (cell.getCellType() == CellType.FORMULA || cell.getCellType() == CellType.BLANK) {
                    continue;
                }
                String text = fmt.formatCellValue(cell);
                if (text.isEmpty() || text.contains("\n")) {
                    continue;
                }
                int first = cell.getColumnIndex();
                int last = first;
                for (CellRangeAddress m : merges) {
                    if (m.isInRange(cell)) {
                        first = m.getFirstColumn();
                        last = m.getLastColumn();
                        break;
                    }
                }
                int need = Math.min(displayWidth(text) + 2, MAX_COLUMN_CHARS) * 256;
                int have = 0;
                for (int c = first; c <= last; c++) {
                    have += sheet.getColumnWidth(c);
                }
                if (have < need) {
                    sheet.setColumnWidth(last, Math.min(sheet.getColumnWidth(last) + need - have, MAX_COLUMN_CHARS * 256));
                }
            }
        }
    }

    private static int displayWidth(String text) {
        int w = 0;
        for (int i = 0; i < text.length(); i++) {
            w += text.charAt(i) > 0x2E80 ? 2 : 1;
        }
        return w;
    }

    private static void removeRow(XSSFSheet sheet, int rowIdx) {
        // 合计公式的区域若以这一行结尾，先收缩到上一行，避免删除后变成 #REF!
        for (Row row : sheet) {
            for (Cell cell : row) {
                if (cell.getCellType() == CellType.FORMULA) {
                    cell.setCellFormula(shrinkEnd(cell.getCellFormula(), rowIdx + 1));
                }
            }
        }
        for (int i = sheet.getNumMergedRegions() - 1; i >= 0; i--) {
            CellRangeAddress m = sheet.getMergedRegion(i);
            if (m.getFirstRow() == rowIdx && m.getLastRow() == rowIdx) {
                sheet.removeMergedRegion(i);
            }
        }
        Row row = sheet.getRow(rowIdx);
        if (row != null) {
            sheet.removeRow(row);
        }
        int last = sheet.getLastRowNum();
        if (rowIdx < last) {
            sheet.shiftRows(rowIdx + 1, last, -1, true, false);
            shiftPictures(sheet, rowIdx, -1);
        }
    }

    private static List<CellRangeAddress> mergesInRow(Sheet sheet, int rowIdx) {
        List<CellRangeAddress> list = new ArrayList<>();
        for (CellRangeAddress m : sheet.getMergedRegions()) {
            if (m.getFirstRow() == rowIdx && m.getLastRow() == rowIdx) {
                list.add(m);
            }
        }
        return list;
    }

    private static void copyRow(Row src, Row target, int srcIdx, int targetIdx) {
        target.setHeight(src.getHeight());
        for (Cell c : src) {
            Cell t = target.createCell(c.getColumnIndex());
            t.setCellStyle(c.getCellStyle());
            switch (c.getCellType()) {
                case STRING -> t.setCellValue(c.getStringCellValue());
                case NUMERIC -> t.setCellValue(c.getNumericCellValue());
                case BOOLEAN -> t.setCellValue(c.getBooleanCellValue());
                case FORMULA -> t.setCellFormula(moveRelativeRows(c.getCellFormula(), srcIdx + 1, targetIdx + 1));
                default -> {
                }
            }
        }
    }

    /** 行内公式（如 =I11*J11）复制到下一行时，相对引用的行号随之平移 */
    static String moveRelativeRows(String formula, int fromRow, int toRow) {
        Matcher m = CELL_REF.matcher(formula);
        StringBuilder sb = new StringBuilder();
        while (m.find()) {
            String rowAbs = m.group(3);
            int row = Integer.parseInt(m.group(4));
            String newRow = rowAbs.isEmpty() && row == fromRow ? String.valueOf(toRow) : m.group(4);
            m.appendReplacement(sb, Matcher.quoteReplacement(m.group(1) + m.group(2) + rowAbs + newRow));
        }
        m.appendTail(sb);
        return sb.toString();
    }

    /** 模版行之外、以模版行结尾的区域（如 SUM(K11:K11)、SUM(J11:J12) 中的 J12）扩展到展开后的最后一行 */
    private static void extendFormulas(Sheet sheet, int tplRow, int lastRow) {
        for (Row row : sheet) {
            if (row.getRowNum() >= tplRow && row.getRowNum() <= lastRow) {
                continue;
            }
            for (Cell cell : row) {
                if (cell.getCellType() == CellType.FORMULA) {
                    cell.setCellFormula(extendEnd(cell.getCellFormula(), tplRow + 1, lastRow + 1));
                }
            }
        }
    }

    static String extendEnd(String formula, int tplRow1, int lastRow1) {
        Matcher m = AREA_REF.matcher(formula);
        StringBuilder sb = new StringBuilder();
        while (m.find()) {
            int start = Integer.parseInt(m.group(2));
            int end = Integer.parseInt(m.group(4));
            String rep = m.group();
            if (end == tplRow1 && start <= tplRow1) {
                rep = m.group(1) + start + ":" + m.group(3) + lastRow1;
            }
            m.appendReplacement(sb, Matcher.quoteReplacement(rep));
        }
        m.appendTail(sb);
        return sb.toString();
    }

    static String shrinkEnd(String formula, int removedRow1) {
        Matcher m = AREA_REF.matcher(formula);
        StringBuilder sb = new StringBuilder();
        while (m.find()) {
            int start = Integer.parseInt(m.group(2));
            int end = Integer.parseInt(m.group(4));
            String rep = m.group();
            if (end == removedRow1 && start < removedRow1) {
                rep = m.group(1) + start + ":" + m.group(3) + (removedRow1 - 1);
            }
            m.appendReplacement(sb, Matcher.quoteReplacement(rep));
        }
        m.appendTail(sb);
        return sb.toString();
    }

    /** shiftRows 不会移动图片：锚点在 rowIdx 之下的图片按插入 / 删除的行数平移 */
    private static void shiftPictures(XSSFSheet sheet, int rowIdx, int delta) {
        XSSFDrawing drawing = sheet.getDrawingPatriarch();
        if (drawing == null) {
            return;
        }
        for (XSSFShape shape : drawing.getShapes()) {
            if (shape.getAnchor() instanceof XSSFClientAnchor a && a.getRow1() > rowIdx) {
                a.setRow1(a.getRow1() + delta);
                // 单格锚点（只有起点和尺寸，常见于公章、签名图片）没有终点
                if (a.getSize() == null) {
                    a.setRow2(a.getRow2() + delta);
                }
            }
        }
    }

    private static void fillHeader(Sheet sheet, Map<String, Object> header) {
        for (Row row : sheet) {
            for (Cell cell : row) {
                fillCell(cell, header, header);
            }
        }
    }

    private static void fillCell(Cell cell, Map<String, Object> values, Map<String, Object> header) {
        if (cell.getCellType() != CellType.STRING) {
            return;
        }
        String text = cell.getStringCellValue();
        Matcher whole = Placeholders.TOKEN.matcher(text);
        if (whole.matches()) {
            String name = whole.group(1);
            Object v = values.containsKey(name) ? values.get(name) : header.get(name);
            // 先清空再写数字：模版里的内联文字单元格直接写数字会残留 <is> 原文，Excel / WPS 显示的是原文
            if (v instanceof BigDecimal b) {
                cell.setBlank();
                cell.setCellValue(b.doubleValue());
            } else if (v instanceof Integer i) {
                cell.setBlank();
                cell.setCellValue(i);
            } else if (values.containsKey(name) || header.containsKey(name)) {
                setText(cell, RenderModel.text(v));
            }
            return;
        }
        if (text.contains("${")) {
            String filled = TextTemplateEngine.fill(TextTemplateEngine.fill(text, values), header);
            if (!filled.equals(text)) {
                setText(cell, filled);
            }
        }
    }

    /**
     * 模版金额单元格的数字格式常写死货币符号（如 \$#,##0.00），导出时换成当前单据币种的符号，否则卢布单据也显示 $。
     * 符号取表头 *.currencySymbol；没有（如装箱单）时不动。
     */
    private static void swapCurrencySymbol(XSSFWorkbook wb, Map<String, Object> header) {
        String symbol = header.entrySet().stream()
                .filter(e -> e.getKey().endsWith(".currencySymbol") && e.getValue() != null)
                .map(e -> e.getValue().toString().trim()).filter(v -> !v.isEmpty()).findFirst().orElse(null);
        if (symbol == null) {
            return;
        }
        DataFormat formats = wb.createDataFormat();
        for (int i = 0; i < wb.getNumCellStyles(); i++) {
            CellStyle style = wb.getCellStyleAt(i);
            String swapped = swapSymbol(style.getDataFormatString(), symbol);
            if (swapped != null) {
                style.setDataFormat(formats.getFormat(swapped));
            }
        }
    }

    /** 把格式里的货币符号换成 symbol；格式里没有货币符号或已是该符号时返回 null */
    public static String swapSymbol(String format, String symbol) {
        if (format == null || !FORMAT_SYMBOL.matcher(format).find()) {
            return null;
        }
        String quoted = "\"" + symbol.replace("\"", "") + "\"";
        String swapped = FORMAT_SYMBOL.matcher(format).replaceAll(Matcher.quoteReplacement(quoted));
        return swapped.equals(format) ? null : swapped;
    }

    /** 先清空再写：内联字符串（inlineStr）单元格直接 setCellValue 时 POI 仍读写旧的内联值 */
    private static void setText(Cell cell, String text) {
        cell.setBlank();
        cell.setCellValue(text);
    }
}
