package com.zhul.erp.modules.document.support;

import com.zhul.erp.modules.document.constants.DocTypes;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.ss.usermodel.HeaderFooter;
import org.apache.poi.ss.usermodel.SheetConditionalFormatting;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.ss.util.CellReference;
import org.apache.poi.xssf.usermodel.XSSFCell;
import org.apache.poi.xssf.usermodel.XSSFDrawing;
import org.apache.poi.util.Units;
import org.apache.poi.xssf.usermodel.XSSFFont;
import org.apache.poi.xssf.usermodel.XSSFHyperlink;
import org.apache.poi.xssf.usermodel.XSSFRichTextString;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.openxmlformats.schemas.drawingml.x2006.spreadsheetDrawing.CTDrawing;
import org.openxmlformats.schemas.spreadsheetml.x2006.main.CTWorksheet;
import org.springframework.core.io.ClassPathResource;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;

/**
 * 到货清单、发货清单的模板：模板只排页头，第一个工作表 A 列的 ${list.body} 标出正文从哪一行开始。
 * 导出时填好页头占位符，删掉该行及以下的单元格、合并区域与图片，正文由 {@link CustomerDocWriter} 从该行写起。
 */
public final class ListTemplate {

    public static final String BODY = "list.body";

    private ListTemplate() {
    }

    /** 上传校验：${list.body} 有且只有一个、在 A 列；占位符都认识（到货清单不认 ${ship.…}） */
    public static List<TemplateProblem> inspect(Sheet sheet, int docType) {
        List<TemplateProblem> problems = new ArrayList<>();
        List<String> bodies = new ArrayList<>();
        for (Row row : sheet) {
            for (Cell cell : row) {
                if (cell.getCellType() != CellType.STRING) {
                    continue;
                }
                Matcher m = Placeholders.TOKEN.matcher(cell.getStringCellValue());
                while (m.find()) {
                    String name = m.group(1);
                    String at = new CellReference(cell).formatAsString(false);
                    if (BODY.equals(name)) {
                        bodies.add(at);
                        if (cell.getColumnIndex() != 0) {
                            problems.add(new TemplateProblem(at, "${list.body} 要放在 A 列"));
                        }
                    } else if (!Placeholders.known(docType, name)) {
                        problems.add(new TemplateProblem(at, "不认识的占位符 ${" + name + "}"
                                + (docType == DocTypes.ARRIVAL_LIST && name.startsWith("ship.") ? "（到货清单没有出运信息）" : "")));
                    }
                }
            }
        }
        for (HeaderFooter hf : List.of(sheet.getHeader(), sheet.getFooter())) {
            if ((hf.getLeft() + hf.getCenter() + hf.getRight()).contains("${")) {
                problems.add(new TemplateProblem("页眉页脚", "页眉页脚里的占位符不会替换，请改到单元格里"));
                break;
            }
        }
        if (bodies.isEmpty()) {
            problems.add(new TemplateProblem("", "缺少 ${list.body}：在 A 列标出清单正文从哪一行开始"));
        } else if (bodies.size() > 1) {
            problems.add(new TemplateProblem(String.join("、", bodies), "${list.body} 只能有一个"));
        }
        return problems;
    }

    /** 套用模板：填页头，清掉正文位置及以下（单元格、合并区、图片、超链接、条件格式等），返回正文起始行（从 0 开始） */
    public static int apply(XSSFSheet sheet, XSSFDrawing drawing, Map<String, String> values) {
        int body = bodyRow(sheet);
        for (int i = sheet.getNumMergedRegions() - 1; i >= 0; i--) {
            if (sheet.getMergedRegion(i).getLastRow() >= body) {
                sheet.removeMergedRegion(i);
            }
        }
        for (int i = sheet.getLastRowNum(); i >= body; i--) {
            Row row = sheet.getRow(i);
            if (row == null) {
                continue;
            }
            for (Cell c : row) {
                if (c.isPartOfArrayFormulaGroup()) {
                    sheet.removeArrayFormula(c);
                }
            }
            sheet.removeRow(row);
        }
        clearBelow(sheet, drawing, body);
        for (Row row : sheet) {
            for (Cell cell : row) {
                if (cell.getCellType() == CellType.STRING && cell.getStringCellValue().contains("${")) {
                    fill((XSSFCell) cell, values);
                }
            }
        }
        return body;
    }

    /** 正文区域上不留模板的残留：图片、超链接、条件格式、分页符；数据验证、筛选与工作表保护对客户单据没用，一律去掉 */
    private static void clearBelow(XSSFSheet sheet, XSSFDrawing drawing, int body) {
        CTDrawing ct = drawing.getCTDrawing();
        for (int i = ct.sizeOfTwoCellAnchorArray() - 1; i >= 0; i--) {
            if (ct.getTwoCellAnchorArray(i).getFrom().getRow() >= body) {
                ct.removeTwoCellAnchor(i);
            }
        }
        for (int i = ct.sizeOfOneCellAnchorArray() - 1; i >= 0; i--) {
            if (ct.getOneCellAnchorArray(i).getFrom().getRow() >= body) {
                ct.removeOneCellAnchor(i);
            }
        }
        long bodyTop = 0;
        for (int i = 0; i < body; i++) {
            Row row = sheet.getRow(i);
            bodyTop += (long) ((row == null ? sheet.getDefaultRowHeightInPoints() : row.getHeightInPoints()) * Units.EMU_PER_POINT);
        }
        for (int i = ct.sizeOfAbsoluteAnchorArray() - 1; i >= 0; i--) {
            if (Long.parseLong(String.valueOf(ct.getAbsoluteAnchorArray(i).getPos().getY())) >= bodyTop) {
                ct.removeAbsoluteAnchor(i);
            }
        }
        List<XSSFHyperlink> links = new ArrayList<>(sheet.getHyperlinkList());
        for (XSSFHyperlink h : links) {
            if (h.getFirstRow() >= body) {
                sheet.removeHyperlink(h.getFirstRow(), h.getFirstColumn());
            }
        }
        for (int b : sheet.getRowBreaks()) {
            if (b >= body) {
                sheet.removeRowBreak(b);
            }
        }
        SheetConditionalFormatting cf = sheet.getSheetConditionalFormatting();
        for (int i = cf.getNumConditionalFormattings() - 1; i >= 0; i--) {
            for (CellRangeAddress a : cf.getConditionalFormattingAt(i).getFormattingRanges()) {
                if (a.getLastRow() >= body) {
                    cf.removeConditionalFormatting(i);
                    break;
                }
            }
        }
        CTWorksheet ws = sheet.getCTWorksheet();
        if (ws.isSetDataValidations()) {
            ws.unsetDataValidations();
        }
        if (ws.isSetAutoFilter()) {
            ws.unsetAutoFilter();
        }
        if (ws.isSetSheetProtection()) {
            ws.unsetSheetProtection();
        }
    }

    private static int bodyRow(Sheet sheet) {
        for (Row row : sheet) {
            Cell c = row.getCell(0);
            if (c != null && c.getCellType() == CellType.STRING && c.getStringCellValue().contains("${" + BODY + "}")) {
                return row.getRowNum();
            }
        }
        // 上传时已校验；内置模板缺失等异常情况下接在页头后面写
        return sheet.getLastRowNum() + 1;
    }

    /**
     * 逐个格式段替换占位符，保留每段原来的字体（「Customer  ${customer.name}」标签灰、值黑）。
     * 占位符跨了格式段（只给它的一部分改了格式）时，把这几段并成一段、用第一段的字体，保证占位符一定被替换。
     */
    private static void fill(XSSFCell cell, Map<String, String> values) {
        XSSFRichTextString src = cell.getRichStringCellValue();
        String raw = src.getString();
        int runs = src.numFormattingRuns();
        if (runs == 0) {
            cell.setCellValue(replace(raw, values));
            return;
        }
        List<int[]> segs = new ArrayList<>(runs);
        List<XSSFFont> fonts = new ArrayList<>(runs);
        for (int i = 0; i < runs; i++) {
            int start = src.getIndexOfFormattingRun(i);
            segs.add(new int[]{start, i + 1 < runs ? src.getIndexOfFormattingRun(i + 1) : raw.length()});
            fonts.add(src.getFontOfFormattingRun(i));
        }
        if (segs.get(0)[0] > 0) {
            segs.add(0, new int[]{0, segs.get(0)[0]});
            fonts.add(0, null);
        }
        Matcher m = Placeholders.TOKEN.matcher(raw);
        while (m.find()) {
            for (int i = 0; i + 1 < segs.size(); i++) {
                int[] a = segs.get(i);
                if (a[0] < m.end() && a[1] > m.start() && a[1] < m.end()) {
                    a[1] = segs.get(i + 1)[1];
                    segs.remove(i + 1);
                    fonts.remove(i + 1);
                    i--;
                }
            }
        }
        XSSFRichTextString out = new XSSFRichTextString();
        for (int i = 0; i < segs.size(); i++) {
            String piece = replace(raw.substring(segs.get(i)[0], segs.get(i)[1]), values);
            if (fonts.get(i) == null) {
                out.append(piece);
            } else {
                out.append(piece, fonts.get(i));
            }
        }
        cell.setCellValue(out);
    }

    /** 内置 V1 模板（classpath），默认版本的文件丢失或打不开时退回它 */
    public static byte[] builtin(int docType) {
        String name = docType == DocTypes.SHIPPING_LIST ? "shipping-list-v1.xlsx" : "arrival-list-v1.xlsx";
        try (InputStream in = new ClassPathResource("document-template/" + name).getInputStream()) {
            return in.readAllBytes();
        } catch (IOException e) {
            throw new UncheckedIOException("内置清单模板缺失：" + name, e);
        }
    }

    private static String replace(String text, Map<String, String> values) {
        Matcher m = Placeholders.TOKEN.matcher(text);
        StringBuilder sb = new StringBuilder();
        while (m.find()) {
            String v = values.get(m.group(1));
            m.appendReplacement(sb, Matcher.quoteReplacement(v == null ? "" : v));
        }
        m.appendTail(sb);
        return sb.toString();
    }
}
