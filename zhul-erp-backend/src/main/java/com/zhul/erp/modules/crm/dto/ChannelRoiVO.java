package com.zhul.erp.modules.crm.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

/**
 * 商机统计「投入产出」（12-04 反馈第 7 条）：一年里每个获客渠道的投入、商机、赢单、订单、毛利与 ROI，以及按月明细。
 * 金额均为人民币；商机与订单按商机首次接触的月份归属，客户首次接触起 12 个月内的订单（含复购）算这个商机的渠道。
 */
@Data
public class ChannelRoiVO {

    private int year;
    /** 合计行（含未分渠道的投入） */
    private Cell summary;
    /** 各渠道，最后一行可能是「未分渠道」（平台费、营销费没指定渠道的投入） */
    private List<Cell> rows = new ArrayList<>();

    /** 一个渠道（或一个月）的投入与产出 */
    @Data
    public static class Cell {
        /** 渠道编码（字典 crm_source_channel）；未分渠道为 unassigned，未设置渠道的商机为 0 */
        private String key;
        private String label;
        /** 按月明细的月份（1–12）；渠道行为空 */
        private Integer month;
        /** 获客投入：费用单按分摊月数平摊到当月的金额，两位小数 HALF_UP，尾差记在最后一个月 */
        private BigDecimal cost = BigDecimal.ZERO;
        private long opportunities;
        /** 到过有效阶段的商机 */
        private long valid;
        private long won;
        /** 首次接触起 12 个月内的销售订单数（不含已取消） */
        private long orders;
        /** 订单收入（扣退款） */
        private BigDecimal revenue = BigDecimal.ZERO;
        /** 订单毛利（订单成本明细口径，含已结算和预估） */
        private BigDecimal profit = BigDecimal.ZERO;
        /** 毛利 − 投入 */
        private BigDecimal net = BigDecimal.ZERO;
        /** 毛利 ÷ 投入，两位小数 HALF_UP；没有投入时为空 */
        private BigDecimal roi;
        /** 每个商机的投入，两位小数 HALF_UP；没有投入或没有商机时为空 */
        private BigDecimal costPerOpportunity;
        /** 渠道行的 12 个月明细；月份行与合计行为空 */
        private List<Cell> months;
    }
}
