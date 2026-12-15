package com.zhul.erp.modules.document.support;

import com.zhul.erp.modules.document.constants.DocTypes;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.ss.util.CellReference;
import org.apache.poi.xssf.usermodel.XSSFCell;
import org.apache.poi.xssf.usermodel.XSSFDrawing;
import org.apache.poi.xssf.usermodel.XSSFFont;
import org.apache.poi.xssf.usermodel.XSSFRichTextString;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.openxmlformats.schemas.drawingml.x2006.spreadsheetDrawing.CTDrawing;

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
        if (bodies.isEmpty()) {
            problems.add(new TemplateProblem("", "缺少 ${list.body}：在 A 列标出清单正文从哪一行开始"));
        } else if (bodies.size() > 1) {
            problems.add(new TemplateProblem(String.join("、", bodies), "${list.body} 只能有一个"));
        }
        return problems;
    }

    /** 套用模板：填页头，清掉正文位置及以下，返回正文起始行（从 0 开始） */
    public static int apply(XSSFSheet sheet, XSSFDrawing drawing, Map<String, String> values) {
        int body = bodyRow(sheet);
        for (int i = sheet.getNumMergedRegions() - 1; i >= 0; i--) {
            CellRangeAddress a = sheet.getMergedRegion(i);
            if (a.getLastRow() >= body) {
                sheet.removeMergedRegion(i);
            }
        }
        for (int i = sheet.getLastRowNum(); i >= body; i--) {
            Row row = sheet.getRow(i);
            if (row != null) {
                sheet.removeRow(row);
            }
        }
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
        for (Row row : sheet) {
            for (Cell cell : row) {
                if (cell.getCellType() == CellType.STRING && cell.getStringCellValue().contains("${")) {
                    fill((XSSFCell) cell, values);
                }
            }
        }
        return body;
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

    /** 逐个格式段替换占位符，保留每段原来的字体（「Customer  ${customer.name}」标签灰、值黑） */
    private static void fill(XSSFCell cell, Map<String, String> values) {
        XSSFRichTextString src = cell.getRichStringCellValue();
        String raw = src.getString();
        int runs = src.numFormattingRuns();
        if (runs <= 1) {
            cell.setCellValue(replace(raw, values));
            return;
        }
        XSSFRichTextString out = new XSSFRichTextString();
        for (int i = 0; i < runs; i++) {
            int start = src.getIndexOfFormattingRun(i);
            int end = i + 1 < runs ? src.getIndexOfFormattingRun(i + 1) : raw.length();
            XSSFFont font = src.getFontOfFormattingRun(i);
            String piece = replace(raw.substring(start, end), values);
            if (font == null) {
                out.append(piece);
            } else {
                out.append(piece, font);
            }
        }
        cell.setCellValue(out);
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
