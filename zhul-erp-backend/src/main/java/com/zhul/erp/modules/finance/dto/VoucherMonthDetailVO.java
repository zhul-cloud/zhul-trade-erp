package com.zhul.erp.modules.finance.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

/** 业务凭证月份详情：核对、凭证列表与分录 */
@Data
public class VoucherMonthDetailVO {
    private String month;
    private String currencyCode;
    private Boolean generated;
    /** 未结账月份的预览：按当前单据实时计算，不存库、不能导出（openspec finance-voucher-preview） */
    private Boolean preview;
    /** 预览的计算时间 */
    private LocalDateTime previewAt;
    /** 预览：结账前要处理的问题数（缺科目的业务项 + 缺科目的公司账户 + 缺账户的单据 + 待确认的汇兑差异单） */
    private Integer issueCount;
    /** 预览：该月待确认的汇兑差异单张数，结账前要确认 */
    private Integer pendingFxDifferences;
    /** 收付款类凭证是否已生成；false 为上线前结账的月份，可「生成收付款凭证」 */
    private Boolean cashGenerated;
    private LocalDateTime cashGeneratedAt;
    private String generatedByName;
    private LocalDateTime generatedAt;
    private Integer exportCount;
    private String exportedByName;
    private LocalDateTime exportedAt;
    /** 已导出的凭证张数（月份导出状态：0 未导出、等于凭证数 已导出、其余 部分导出） */
    private Integer exportedVoucherCount;
    /** 能导出的凭证张数（收付款凭证暂不导出） */
    private Integer exportableVoucherCount;
    private Recon recon;
    /** 收付款核对；收付款凭证还没生成时为空 */
    private CashRecon cashRecon;
    /** 各类别凭证张数（键为类别） */
    private Map<Integer, Integer> categoryCounts;
    private BigDecimal debitTotal;
    /** 当月凭证用到、还没设置科目编码的业务项名称 */
    private List<String> missingItems;
    /** 缺科目的业务项用到的凭证张数（键为业务项名称） */
    private Map<String, Integer> missingItemVoucherCounts;
    /** 当月凭证用到、还没设置 T+ 科目的公司账户 */
    private List<MissingAccount> missingAccounts;
    /** 库存月结的本月销售成本（不扣退货入库），与退货入库凭证金额，用于说明差异 */
    private BigDecimal periodCogsAmount;
    private BigDecimal returnInAmount;
    private List<Voucher> vouchers;

    /** 期初 + 凭证里库存商品净额 + 不生成凭证的变动 = 期末 */
    @Data
    public static class Recon {
        private BigDecimal openingAmount;
        private BigDecimal stockNetAmount;
        private BigDecimal noVoucherAmount;
        private BigDecimal closingAmount;
        private BigDecimal diff;
        private List<NoVoucherItem> noVoucherItems;
    }

    /** 收付款核对：每类「已生成凭证 + 不生成凭证 = 当月单据合计」，都取钱的一侧（公司账户）的人民币 */
    @Data
    public static class CashRecon {
        private List<CashReconRow> rows;
        private List<NoVoucherDoc> noVoucherDocs;
        /** 各类差额绝对值之和；0 为相符 */
        private BigDecimal diff;
    }

    @Data
    public static class CashReconRow {
        private Integer category;
        private String categoryName;
        private BigDecimal voucherAmount;
        private BigDecimal noVoucherAmount;
        private BigDecimal docAmount;
        /** 当月单据合计 − 已生成凭证 − 不生成凭证；0 为相符 */
        private BigDecimal diff;
    }

    /** 不生成凭证的单据（作废事件金额为负） */
    @Data
    public static class NoVoucherDoc {
        private Integer category;
        private String categoryName;
        private String docType;
        private Long docId;
        private String docNo;
        private LocalDate date;
        private String reason;
        private Boolean voided;
        /** 结账前要处理：缺少公司账户、没作废的单据（历史迁移不算） */
        private Boolean issue;
        private String currencyCode;
        private BigDecimal origAmount;
        private BigDecimal amountCny;
    }

    @Data
    public static class MissingAccount {
        private Long bankAccountId;
        private String label;
        /** 用到这个账户的凭证张数 */
        private Integer voucherCount;
    }

    @Data
    public static class NoVoucherItem {
        private String bizType;
        private String name;
        private BigDecimal amount;
    }

    @Data
    public static class Voucher {
        private Long id;
        private LocalDate voucherDate;
        private Integer category;
        private String categoryName;
        private String sourceDocType;
        private Long sourceDocId;
        private String sourceDocNo;
        private String bizType;
        private String summary;
        /** 摘要拆开：动作、单号、往来单位，前端把单号做成链接 */
        private String action;
        private String partnerText;
        private BigDecimal debitTotal;
        private LocalDateTime exportedAt;
        private List<Entry> entries;
    }

    @Data
    public static class Entry {
        private String itemKey;
        private String itemName;
        private String accountCode;
        private String accountName;
        /** 往来单位类型：0-无、1-供应商、2-客户、3-线上店铺、4-员工、5-公司账户 */
        private Integer partnerType;
        private Long partnerId;
        private String partnerName;
        /** 原币：公司账户一侧为账户币种，其余为 CNY */
        private String currencyCode;
        private BigDecimal origAmount;
        private BigDecimal exchangeRate;
        private BigDecimal debit;
        private BigDecimal credit;
    }
}
