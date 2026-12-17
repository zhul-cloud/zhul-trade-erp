package com.zhul.erp.modules.lead.dto;

import java.math.BigDecimal;

/**
 * 一个渠道的建议准确率：已处理数量，以及动作、客户、负责人、三项都未被修改的比例（%，一位小数，HALF_UP）。
 * 分母为 0 时比例为 null，页面显示「—」。channel 为 -1 表示合计。
 */
public record LeadAccuracyVO(int channel, int total, BigDecimal actionRate, BigDecimal customerRate,
                             BigDecimal ownerRate, BigDecimal allRate) {

    public static final int TOTAL = -1;
}
