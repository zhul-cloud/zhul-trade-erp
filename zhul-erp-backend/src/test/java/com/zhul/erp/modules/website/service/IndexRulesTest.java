package com.zhul.erp.modules.website.service;

import com.zhul.erp.modules.website.constants.IndexConstants;
import com.zhul.erp.modules.website.entity.WebsiteIndexRecordDO;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.time.LocalDateTime;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 收录记录的纯规则：超期天数边界、撤销收录的目标状态、导入的状态对照与只往前更新、表格解析 */
class IndexRulesTest {

    private static final LocalDate TODAY = LocalDate.of(2026, 11, 16);

    private static WebsiteIndexRecordDO rec(String engine, int status, LocalDateTime submit, LocalDateTime push) {
        WebsiteIndexRecordDO r = new WebsiteIndexRecordDO();
        r.setEngine(engine);
        r.setStatus(status);
        r.setSubmitTime(submit);
        r.setPushTime(push);
        r.setPrevStatus(0);
        return r;
    }

    @Test
    void overdue_isMoreThan14DaysByDate() {
        assertNull(IndexRecordService.overdueDays(rec("google", 2, TODAY.minusDays(13).atTime(23, 0), null), TODAY));
        assertNull(IndexRecordService.overdueDays(rec("google", 2, TODAY.minusDays(14).atTime(0, 1), null), TODAY));
        // 规格例子：11 月 1 日提交，11 月 16 日为超期 15 天
        assertEquals(15, IndexRecordService.overdueDays(rec("google", 2, LocalDateTime.of(2026, 11, 1, 10, 0), null), TODAY));
        assertEquals(15, IndexRecordService.overdueDays(rec("bing", 3, null, LocalDateTime.of(2026, 11, 1, 23, 59)), TODAY));
        assertNull(IndexRecordService.overdueDays(rec("google", 5, LocalDateTime.of(2026, 10, 1, 10, 0), null), TODAY), "已收录不超期");
        assertNull(IndexRecordService.overdueDays(rec("google", 1, null, null), TODAY), "待提交不超期");
        assertEquals(LocalDateTime.of(2026, 11, 2, 0, 0), IndexRecordService.overdueBefore(TODAY));
    }

    @Test
    void undoIndexed_goesBackToPreviousOrInferred() {
        WebsiteIndexRecordDO r = rec("google", 5, null, null);
        r.setPrevStatus(IndexConstants.ST_SUBMITTED);
        assertEquals(IndexConstants.ST_SUBMITTED, IndexRecordService.undoTarget(r));
        r.setPrevStatus(0);
        assertEquals(IndexConstants.ST_PENDING, IndexRecordService.undoTarget(r));
        r.setSubmitTime(LocalDateTime.now());
        assertEquals(IndexConstants.ST_SUBMITTED, IndexRecordService.undoTarget(r));
        assertEquals(IndexConstants.ST_PUSHED, IndexRecordService.undoTarget(rec("bing", 5, null, LocalDateTime.now())));
    }

    @Test
    void importStatus_andRank() {
        assertEquals(IndexConstants.ST_PENDING, IndexImportService.status("未提交", "google"));
        assertEquals(IndexConstants.ST_PENDING, IndexImportService.status("待重新提交（内容已更新）", "google"));
        assertEquals(IndexConstants.ST_SUBMITTED, IndexImportService.status("已提交", "google"));
        assertEquals(IndexConstants.ST_INDEXED, IndexImportService.status("已确认收录", "google"));
        assertEquals(IndexConstants.ST_INDEXED, IndexImportService.status("已确认", "bing"));
        assertEquals(IndexConstants.ST_PUSHED, IndexImportService.status("未确认", "yandex"));
        assertNull(IndexImportService.status("未确认", "google"));
        assertNull(IndexImportService.status("待定", "google"));
        assertTrue(IndexImportService.rank(IndexConstants.ST_INDEXED) > IndexImportService.rank(IndexConstants.ST_SUBMITTED));
        assertTrue(IndexImportService.rank(IndexConstants.ST_PUSHED) > IndexImportService.rank(IndexConstants.ST_PUSH_FAILED));
        assertEquals(LocalDateTime.of(2026, 9, 14, 10, 30), IndexImportService.date("2026-09-14 10:30"));
        assertEquals(LocalDateTime.of(2026, 9, 14, 0, 0), IndexImportService.date(" 2026-09-14 "));
        assertNull(IndexImportService.date("—"));
    }

    @Test
    void parse_byColumnName_obsidianPadding_skipsForeignAndUnknown() {
        String md = "# 表\n\n| URL   | 备注 | 收录确认状态 | 类型 | 确认日期 |\n| --- | --- | --- | --- | --- |\n"
                + "| https://FOUWELL.com/brands/abb/?x=1   |  | 已确认 | 品牌Hub | 2026-09-20 |\n"
                + "| https://other.com/a/ |  | 未确认 | 型号页 |  |\n"
                + "| https://fouwell.com/products/a/ | n | 不知道 | 型号页 |  |\n"
                + "\n后面的文字\n| URL | 收录确认状态 |\n|---|---|\n| https://fouwell.com/x/ | 未确认 |\n";
        IndexImportService.Parsed p = IndexImportService.parse(md, "bing", "https://fouwell.com");
        assertEquals(1, p.rows().size(), "只读第一张表");
        IndexImportService.Row r = p.rows().get(0);
        assertEquals("https://fouwell.com/brands/abb/", r.url());
        assertEquals(IndexConstants.TYPE_BRAND, r.type());
        assertEquals(IndexConstants.ST_INDEXED, r.status());
        assertEquals(LocalDateTime.of(2026, 9, 20, 0, 0), r.indexedTime());
        assertEquals(2, p.skipped().size());
        assertEquals("不是这个站点的网址", p.skipped().get(0).reason());
        assertEquals("状态「不知道」对应不上", p.skipped().get(1).reason());
    }
}
