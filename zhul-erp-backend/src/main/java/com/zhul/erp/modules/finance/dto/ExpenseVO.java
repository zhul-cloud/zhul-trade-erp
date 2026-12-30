package com.zhul.erp.modules.finance.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

/** 费用单 */
@Data
public class ExpenseVO {
    private Long id;
    private String expenseNo;
    /** 关联售后单 */
    private Long afterSalesId;
    private String asNo;
    /** 兼职结算生成的：结算单（来源单号；openspec part-time-sourcing-settlement） */
    private Long partTimeSettlementId;
    private String partTimeSettlementNo;
    /** 由工资表确认后生成时的工资表；只有编号，不含个人工资 */
    private Long paySheetId;
    private String paySheetNo;
    private String name;
    /** 所属事业部；为空表示「公共」 */
    private Integer businessUnitId;
    private String category;
    private String categoryName;
    private Integer amortizeMonths;
    /** 获客渠道，0 为不是获客投入 */
    private Integer sourceChannel;
    private String sourceChannelName;
    /** 是否关联了订单型号（不关联的为运营成本） */
    private Boolean linked;
    private LocalDate occurDate;
    private Integer payeeType;
    private Long supplierId;
    private String shopPlatform;
    private String shopName;
    private String payeeName;
    private String currencyCode;
    private BigDecimal amount;
    private BigDecimal exchangeRate;
    private BigDecimal amountCny;
    private Integer method;
    private Long advanceUserId;
    private String advanceUserName;
    private String remark;
    /** 1-有效、2-已作废 */
    private Integer status;
    private String voidReason;
    /** 公司对公：应付单 ID 与状态、已付 */
    private Long payableId;
    private Integer payStatus;
    private BigDecimal paidAmount;
    /** 员工垫付：所在报销单编号与状态（1-待付款、2-已报销），没进报销单为空 */
    private Long reimbursementId;
    private String reimburseNo;
    private Integer reimburseStatus;
    /** 私对私：保存时登记的付款单与账户快照（详情返回；付款单作废后为空） */
    private Long paymentId;
    private String paymentNo;
    private LocalDate payDate;
    private String payerAccount;
    private String payeeAccount;
    /** 已付款或已进报销单：只能改名称、说明与分摊 */
    private boolean locked;
    private List<Alloc> allocations = new ArrayList<>();
    private List<PayableVO.AttachmentRef> attachments = new ArrayList<>();
    private LocalDateTime createTime;
    private String createBy;
    private LocalDateTime updateTime;
    private String updateBy;

    @Data
    public static class Alloc {
        private Long soId;
        private String soNo;
        private Long soItemId;
        private String model;
        private String brand;
        private BigDecimal amount;
        private BigDecimal amountCny;
    }
    /** 历史迁移的单据（只读） */
    private Boolean migrated;
    /** 以下只在详情返回（change finance-expense-docs） */
    private List<com.zhul.erp.modules.attachment.dto.AttachmentVO> files;
    private List<com.zhul.erp.modules.system.doclog.DocRefVO> related;
    private List<com.zhul.erp.modules.system.doclog.DocLogVO> logs;
    private Boolean editable;
}
