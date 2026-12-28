package com.zhul.erp.modules.finance.support;

import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.common.utils.MoneyText;
import com.zhul.erp.modules.finance.entity.PaySheetDO;
import com.zhul.erp.modules.finance.entity.PaySheetLineDO;
import org.apache.poi.ss.usermodel.BorderStyle;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellStyle;
import org.apache.poi.ss.usermodel.FillPatternType;
import org.apache.poi.ss.usermodel.HorizontalAlignment;
import org.apache.poi.ss.usermodel.IndexedColors;
import org.apache.poi.ss.usermodel.PrintSetup;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.VerticalAlignment;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xssf.usermodel.XSSFCellStyle;
import org.apache.poi.xssf.usermodel.XSSFColor;
import org.apache.poi.xssf.usermodel.XSSFFont;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Function;

/**
 * 工资表与工资条的 Excel（spec finance/payroll「工资表导出」）。PDF 与图片由它转换。
 * 工资条只拿到一行数据、新建工作簿，不从整表隐藏或删除，文件里不会残留别人的数据。
 */
public final class PayrollWorkbook {

    private static final String MONEY = "#,##0.00";
    private static final String DAYS = "0.0";
    private static final String PERCENT = "0.00%";
    private static final String FONT = "宋体";

    /** 整表的一列：分组标题、列名、取值、格式、是否合计 */
    private record Col(String group, String title, Function<PaySheetLineDO, Object> value, String format, boolean total, int width) {
    }

    private PayrollWorkbook() {
    }

    // ---------------------------------------------------------------- 整表

    public static byte[] sheet(String company, String unit, PaySheetDO s, List<PaySheetLineDO> lines, boolean draft) {
        try (XSSFWorkbook wb = new XSSFWorkbook()) {
            XSSFSheet sh = wb.createSheet(monthName(s.getPayMonth()));
            List<Col> cols = columns(lines);
            int last = cols.size() - 1;
            CellStyle head = style(wb, 10, true, HorizontalAlignment.CENTER, null, true);
            Row title = sh.createRow(0);
            title.setHeightInPoints(32);
            put(title, 0, company + "人员工资表（" + unit + " · " + monthName(s.getPayMonth()) + "）" + (draft ? "（未结薪）" : ""),
                    style(wb, 16, true, HorizontalAlignment.CENTER, null, false));
            sh.addMergedRegion(new CellRangeAddress(0, 0, 0, last));

            Row groups = sh.createRow(1);
            Row names = sh.createRow(2);
            names.setHeightInPoints(30);
            for (int i = 0; i <= last; i++) {
                put(groups, i, cols.get(i).group().isEmpty() ? cols.get(i).title() : cols.get(i).group(), head);
                put(names, i, cols.get(i).title(), head);
                sh.setColumnWidth(i, cols.get(i).width() * 256);
            }
            for (int i = 0; i <= last; ) {
                int j = i;
                String g = cols.get(i).group();
                while (!g.isEmpty() && j < last && g.equals(cols.get(j + 1).group())) {
                    j++;
                }
                if (g.isEmpty()) {
                    sh.addMergedRegion(new CellRangeAddress(1, 2, i, i));
                } else if (j > i) {
                    sh.addMergedRegion(new CellRangeAddress(1, 1, i, j));
                }
                i = j + 1;
            }

            List<CellStyle> body = cols.stream().map(c -> style(wb, 10, false,
                    c.format() == null ? HorizontalAlignment.CENTER : HorizontalAlignment.RIGHT, c.format(), true)).toList();
            int r = 3;
            for (PaySheetLineDO l : lines) {
                Row row = sh.createRow(r++);
                row.setHeightInPoints(22);
                put(row, 0, r - 3, body.get(0));
                for (int i = 1; i <= last; i++) {
                    put(row, i, cols.get(i).value().apply(l), body.get(i));
                }
            }
            CellStyle sum = style(wb, 10, true, HorizontalAlignment.RIGHT, MONEY, true);
            Row total = sh.createRow(r++);
            total.setHeightInPoints(24);
            for (int i = 0; i <= last; i++) {
                Col c = cols.get(i);
                put(total, i, i == 0 ? "合计" : c.total() ? lines.stream().map(l -> (BigDecimal) c.value().apply(l))
                        .reduce(BigDecimal.ZERO, BigDecimal::add) : "", i == 0 ? head : sum);
            }
            sh.addMergedRegion(new CellRangeAddress(r - 1, r - 1, 0, 2));
            CellStyle left = style(wb, 11, true, HorizontalAlignment.LEFT, null, false);
            Row upper = sh.createRow(r++);
            upper.setHeightInPoints(28);
            put(upper, 0, "金额共计（大写）：" + RmbUpper.of(s.getNetTotal()), left);
            sh.addMergedRegion(new CellRangeAddress(r - 1, r - 1, 0, last));
            Row sign = sh.createRow(r);
            sign.setHeightInPoints(32);
            String gap = " ".repeat(24);
            put(sign, 0, "制表人签字：" + gap + "部门领导签字：" + gap + "总经理签字：" + gap + "制表日期：" + LocalDate.now(), left);
            sh.addMergedRegion(new CellRangeAddress(r, r, 0, last));
            page(sh, true);
            return bytes(wb);
        } catch (IOException e) {
            throw new BizException("工资表生成失败，请重试", e);
        }
    }

    /** 现行工资表的列；本月全部为 0 的津贴、其他应发、代扣不列出来 */
    private static List<Col> columns(List<PaySheetLineDO> lines) {
        List<Col> c = new ArrayList<>();
        c.add(new Col("", "编号", l -> "", null, false, 6));
        c.add(new Col("", "姓名", PaySheetLineDO::getEmployeeName, null, false, 10));
        c.add(new Col("", "职务级别", PaySheetLineDO::getGradeCode, null, false, 9));
        wage(c, lines, "基本工资", PaySheetLineDO::getBaseWage, true);
        wage(c, lines, "管理津贴", PaySheetLineDO::getManageAllowance, false);
        wage(c, lines, "加班津贴", PaySheetLineDO::getOvertimeAllowance, true);
        wage(c, lines, "资历津贴", PaySheetLineDO::getSeniorityAllowance, false);
        wage(c, lines, "保密工资", PaySheetLineDO::getSecrecyWage, true);
        wage(c, lines, "全勤奖金", PaySheetLineDO::getFullAttendance, true);
        wage(c, lines, "绩效奖金", PaySheetLineDO::getPerformance, true);
        c.add(new Col("工资", "合计", PaySheetLineDO::getWage, MONEY, true, 12));
        if (lines.stream().anyMatch(l -> l.getSales() != null)) {
            c.add(new Col("季度提成", "销售额", PaySheetLineDO::getSales, MONEY, false, 14));
            c.add(new Col("季度提成", "提成比例", PaySheetLineDO::getRate, PERCENT, false, 9));
            c.add(new Col("季度提成", "合计", PaySheetLineDO::getCommission, MONEY, true, 11));
        }
        optional(c, lines, "", "其他应发", PaySheetLineDO::getOtherPay);
        c.add(new Col("", "应发合计", PaySheetLineDO::getGross, MONEY, true, 12));
        c.add(new Col("出勤", "应到天数", PaySheetLineDO::getDueDays, DAYS, false, 8));
        c.add(new Col("出勤", "实际出勤", PaySheetLineDO::getActualDays, DAYS, false, 8));
        c.add(new Col("出勤", "缺勤天数", l -> l.getDueDays().subtract(l.getActualDays()), DAYS, false, 8));
        c.add(new Col("出勤", "扣款", PaySheetLineDO::getAbsence, MONEY, true, 10));
        c.add(new Col("", "其他扣款", PaySheetLineDO::getOtherDeduct, MONEY, true, 10));
        optional(c, lines, "代扣", "社保", PaySheetLineDO::getSocial);
        optional(c, lines, "代扣", "公积金", PaySheetLineDO::getHousingFund);
        optional(c, lines, "代扣", "个税", PaySheetLineDO::getTax);
        c.add(new Col("", "应扣合计", PaySheetLineDO::getDeduct, MONEY, true, 11));
        c.add(new Col("", "实发工资", PaySheetLineDO::getNet, MONEY, true, 12));
        c.add(new Col("", "签字", l -> "", null, false, 11));
        c.add(new Col("", "备注", PayrollWorkbook::notes, null, false, 18));
        return c;
    }

    private static void wage(List<Col> c, List<PaySheetLineDO> lines, String title, Function<PaySheetLineDO, BigDecimal> f, boolean always) {
        if (always || any(lines, f)) {
            // 固定总额的岗位不拆明细，留空
            c.add(new Col("工资", title, l -> l.getPayMode() == 2 ? BigDecimal.ZERO : f.apply(l), MONEY + ";-" + MONEY + ";", true, 11));
        }
    }

    private static void optional(List<Col> c, List<PaySheetLineDO> lines, String group, String title, Function<PaySheetLineDO, BigDecimal> f) {
        if (any(lines, f)) {
            c.add(new Col(group, title, f::apply, MONEY, true, 11));
        }
    }

    private static boolean any(List<PaySheetLineDO> lines, Function<PaySheetLineDO, BigDecimal> f) {
        return lines.stream().anyMatch(l -> f.apply(l).signum() != 0);
    }

    private static String notes(PaySheetLineDO l) {
        return String.join("；", java.util.stream.Stream.of(l.getOtherPayNote(), l.getAbsenceNote(), l.getOtherDeductNote())
                .filter(x -> x != null && !x.isBlank()).toList());
    }

    // ---------------------------------------------------------------- 工资条

    public static byte[] slip(String company, String unit, String payMonth, PaySheetLineDO l, boolean draft) {
        try (XSSFWorkbook wb = new XSSFWorkbook()) {
            XSSFSheet sh = wb.createSheet("工资条");
            sh.setDisplayGridlines(false);
            int[] widths = {34, 15, 5, 34, 15};
            for (int i = 0; i < widths.length; i++) {
                sh.setColumnWidth(i, widths[i] * 256);
            }
            CellStyle label = style(wb, 11, false, HorizontalAlignment.LEFT, null, false);
            CellStyle money = style(wb, 11, false, HorizontalAlignment.RIGHT, MONEY, false);
            CellStyle strong = style(wb, 11, true, HorizontalAlignment.LEFT, null, false);
            CellStyle right = style(wb, 11, false, HorizontalAlignment.RIGHT, null, false);
            Row r0 = sh.createRow(0);
            r0.setHeightInPoints(34);
            put(r0, 0, draft ? "工资条（未结薪）" : "工资条", style(wb, 20, true, HorizontalAlignment.LEFT, null, false));
            put(r0, 3, monthName(payMonth), style(wb, 13, true, HorizontalAlignment.RIGHT, null, false));
            sh.addMergedRegion(new CellRangeAddress(0, 0, 0, 1));
            sh.addMergedRegion(new CellRangeAddress(0, 0, 3, 4));
            Row r1 = sh.createRow(1);
            r1.setHeightInPoints(24);
            XSSFCellStyle under = (XSSFCellStyle) wb.createCellStyle();
            under.cloneStyleFrom(label);
            under.setBorderBottom(BorderStyle.MEDIUM);
            XSSFCellStyle underRight = (XSSFCellStyle) wb.createCellStyle();
            underRight.cloneStyleFrom(right);
            underRight.setBorderBottom(BorderStyle.MEDIUM);
            for (int i = 0; i < 5; i++) {
                put(r1, i, "", under);
            }
            put(r1, 0, company.isEmpty() ? unit : company + " · " + unit, under);
            put(r1, 3, l.getEmployeeName() + " · " + l.getGradeCode() + " " + l.getGradeName(), underRight);
            sh.addMergedRegion(new CellRangeAddress(1, 1, 0, 2));
            sh.addMergedRegion(new CellRangeAddress(1, 1, 3, 4));

            List<Object[]> pay = payItems(l);
            List<Object[]> cut = cutItems(l);
            Row heads = row(sh, 3);
            put(heads, 0, "应发 CNY", strong);
            put(heads, 3, "应扣 CNY", strong);
            int n = Math.max(pay.size(), cut.size());
            for (int i = 0; i < n; i++) {
                Row row = row(sh, 4 + i);
                if (i < pay.size()) {
                    put(row, 0, pay.get(i)[0], label);
                    put(row, 1, pay.get(i)[1], money);
                }
                if (i < cut.size()) {
                    put(row, 3, cut.get(i)[0], label);
                    put(row, 4, cut.get(i)[1], money);
                }
            }
            int r = 4 + n;
            Row totals = row(sh, r);
            CellStyle sumLabel = top(wb, strong);
            CellStyle sumMoney = top(wb, style(wb, 11, true, HorizontalAlignment.RIGHT, MONEY, false));
            put(totals, 0, "应发合计", sumLabel);
            put(totals, 1, l.getGross(), sumMoney);
            put(totals, 3, "应扣合计", sumLabel);
            put(totals, 4, l.getDeduct(), sumMoney);

            r += 2;
            CellStyle boxLabel = fill(wb, style(wb, 12, true, HorizontalAlignment.LEFT, null, false));
            CellStyle boxSmall = fill(wb, label);
            CellStyle boxMoney = fill(wb, style(wb, 20, true, HorizontalAlignment.RIGHT, null, false));
            for (CellStyle c : List.of(boxLabel, boxSmall, boxMoney)) {
                c.setIndention((short) 1);
            }
            Row net = sh.createRow(r);
            net.setHeightInPoints(26);
            Row upper = sh.createRow(r + 1);
            upper.setHeightInPoints(26);
            for (int i = 0; i < 5; i++) {
                put(net, i, "", boxMoney);
                put(upper, i, "", boxSmall);
            }
            put(net, 0, "实发工资", boxLabel);
            put(net, 3, MoneyText.of("CNY", l.getNet()), boxMoney);
            put(upper, 0, RmbUpper.of(l.getNet()), boxSmall);
            sh.addMergedRegion(new CellRangeAddress(r + 1, r + 1, 0, 1));
            sh.addMergedRegion(new CellRangeAddress(r, r + 1, 3, 4));
            Row sign = sh.createRow(r + 3);
            sign.setHeightInPoints(24);
            put(sign, 0, "签收：", label);
            put(sign, 3, "日期：", label);
            page(sh, false);
            return bytes(wb);
        } catch (IOException e) {
            throw new BizException("工资条生成失败，请重试", e);
        }
    }

    private static List<Object[]> payItems(PaySheetLineDO l) {
        List<Object[]> out = new ArrayList<>();
        if (l.getPayMode() == 2) {
            out.add(new Object[]{"固定工资", l.getFixedWage()});
        } else {
            out.add(new Object[]{"基本工资", l.getBaseWage()});
            add(out, "管理津贴", l.getManageAllowance());
            add(out, "加班津贴", l.getOvertimeAllowance());
            add(out, "资历津贴", l.getSeniorityAllowance());
            add(out, "保密工资", l.getSecrecyWage());
            add(out, "全勤奖", l.getFullAttendance());
            add(out, "绩效奖金", l.getPerformance());
        }
        if (l.getSales() != null) {
            out.add(new Object[]{"季度提成（" + MoneyText.number(l.getSales()) + " × "
                    + l.getRate().movePointRight(2).setScale(2, java.math.RoundingMode.HALF_UP) + "%）", l.getCommission()});
        }
        add(out, "其他应发" + why(l.getOtherPayNote()), l.getOtherPay());
        return out;
    }

    private static List<Object[]> cutItems(PaySheetLineDO l) {
        List<Object[]> out = new ArrayList<>();
        out.add(new Object[]{"缺勤扣款（应到 " + days(l.getDueDays()) + " 天，出勤 " + days(l.getActualDays()) + " 天）", l.getAbsence()});
        out.add(new Object[]{"其他扣款" + why(l.getOtherDeductNote()), l.getOtherDeduct()});
        out.add(new Object[]{"代扣社保", l.getSocial()});
        out.add(new Object[]{"代扣公积金", l.getHousingFund()});
        out.add(new Object[]{"代扣个税", l.getTax()});
        return out;
    }

    private static void add(List<Object[]> out, String label, BigDecimal v) {
        if (v.signum() != 0) {
            out.add(new Object[]{label, v});
        }
    }

    private static String why(String note) {
        return note == null || note.isBlank() ? "" : "（" + note + "）";
    }

    private static String days(BigDecimal d) {
        return d.stripTrailingZeros().toPlainString();
    }

    // ---------------------------------------------------------------- 公共

    /** 2026-12 → 2026年12月 */
    public static String monthName(String payMonth) {
        return payMonth.substring(0, 4) + "年" + Integer.parseInt(payMonth.substring(5)) + "月";
    }

    private static Row row(XSSFSheet sh, int i) {
        Row r = sh.createRow(i);
        // 说明较长时自动换行，行高交给打开的软件计算；这里给最小高度
        r.setHeightInPoints(24);
        return r;
    }

    private static void put(Row row, int col, Object v, CellStyle style) {
        Cell c = row.createCell(col);
        c.setCellStyle(style);
        if (v instanceof Number n) {
            c.setCellValue(n.doubleValue());
        } else if (v != null) {
            c.setCellValue(v.toString());
        }
    }

    private static CellStyle style(XSSFWorkbook wb, int size, boolean bold, HorizontalAlignment align, String format, boolean border) {
        XSSFFont f = wb.createFont();
        f.setFontName(FONT);
        f.setFontHeightInPoints((short) size);
        f.setBold(bold);
        XSSFCellStyle s = wb.createCellStyle();
        s.setFont(f);
        s.setAlignment(align);
        s.setVerticalAlignment(VerticalAlignment.CENTER);
        s.setWrapText(format == null);
        if (format != null) {
            s.setDataFormat(wb.createDataFormat().getFormat(format));
        }
        if (border) {
            s.setBorderTop(BorderStyle.THIN);
            s.setBorderBottom(BorderStyle.THIN);
            s.setBorderLeft(BorderStyle.THIN);
            s.setBorderRight(BorderStyle.THIN);
        }
        return s;
    }

    private static CellStyle top(XSSFWorkbook wb, CellStyle base) {
        CellStyle s = wb.createCellStyle();
        s.cloneStyleFrom(base);
        s.setBorderTop(BorderStyle.THIN);
        s.setTopBorderColor(IndexedColors.GREY_40_PERCENT.getIndex());
        return s;
    }

    private static CellStyle fill(XSSFWorkbook wb, CellStyle base) {
        XSSFCellStyle s = wb.createCellStyle();
        s.cloneStyleFrom(base);
        s.setFillForegroundColor(new XSSFColor(new byte[]{(byte) 0xF6, (byte) 0xF7, (byte) 0xF9}, null));
        s.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        return s;
    }

    private static void page(XSSFSheet sh, boolean landscape) {
        PrintSetup p = sh.getPrintSetup();
        p.setPaperSize(PrintSetup.A4_PAPERSIZE);
        p.setLandscape(landscape);
        p.setFitWidth((short) 1);
        p.setFitHeight((short) 0);
        sh.setFitToPage(true);
        sh.setHorizontallyCenter(true);
        for (org.apache.poi.ss.usermodel.PageMargin m : List.of(org.apache.poi.ss.usermodel.PageMargin.LEFT,
                org.apache.poi.ss.usermodel.PageMargin.RIGHT)) {
            sh.setMargin(m, 0.4);
        }
    }

    private static byte[] bytes(XSSFWorkbook wb) throws IOException {
        // 文件属性里不留作者等信息
        wb.getProperties().getCoreProperties().setCreator("");
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        wb.write(out);
        return out.toByteArray();
    }
}
