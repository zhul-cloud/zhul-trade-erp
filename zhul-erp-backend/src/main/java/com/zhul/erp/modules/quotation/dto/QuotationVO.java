package com.zhul.erp.modules.quotation.dto;

import com.zhul.erp.common.result.DocRefVO;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

/** 报价单详情 */
@Data
public class QuotationVO {
    private Long id;
    private String quotationNo;
    private Long customerId;
    private String customerName;
    /** 客户国家：贸易术语 DAP 的默认地点 */
    private String customerCountry;
    private Integer customerType;
    private Long ownerId;
    private String ownerName;
    private String currencyCode;
    private BigDecimal exchangeRate;
    private LocalDateTime rateTime;
    private String incoterm;
    private String incotermPlace;
    private LocalDate validUntil;
    /** 印在报价单上的备注（随版本） */
    private String remark;
    /** 内部备注：只在系统内显示，整张报价单一份（openspec quote-pi-inquiry-docs） */
    private String internalRemark;
    /** 报价单附件（备注与附件卡） */
    private List<com.zhul.erp.modules.attachment.dto.AttachmentVO> files;
    /** 能否改内部备注、增删附件：已作废的只读 */
    private Boolean docEditable;
    private Integer status;
    private String statusName;
    private String lostReason;
    private String lostReasonName;
    private String lostNote;
    private Long copiedFromId;
    private String copiedFromNo;
    private BigDecimal itemAmount;
    private BigDecimal feeAmount;
    private BigDecimal totalAmount;
    private BigDecimal totalAmountCny;
    private BigDecimal netProfit;
    private BigDecimal netProfitCny;
    private BigDecimal marginRate;
    private LocalDateTime sentAt;
    private LocalDateTime closedAt;
    private LocalDateTime createTime;
    private Boolean editable;
    /** 正在查看的版本号 */
    private Integer versionNo;
    /** 当前版本号（已发送报价单为当前有效版本） */
    private Integer currentVersionNo;
    /** 修改中的新版本号，没有时为空 */
    private Integer editingVersionNo;
    /** 各版本（草稿报价单只有 Rev.1 时为空列表） */
    private List<VersionBrief> versions;
    /** 引用当前版本、未作废的 PI（有时不能出新版本） */
    private Long activePiId;
    private String activePiNo;
    private List<QuotationItemVO> items;
    private List<QuotationFeeVO> fees;
    private List<SendLog> sendLogs;
    /** 来源询盘编号 */
    private List<String> inquiryCodes;
    /** 来源单号：询盘单（按明细顺序） */
    private List<DocRefVO> inquiries;
    /** 老客户提示：近 3 张已成交报价单的合计毛利率；不是老客户或提示已停用时为空 */
    private List<BigDecimal> returningCustomerMargins;
    private Boolean returningCustomer;
    /** 草稿的汇率快照与当前系统汇率不同时有值 */
    private BigDecimal systemRate;
    /** 新建时：所选询盘中还在询价、没有带入的型号数 */
    private Integer pendingItemCount;

    @Data
    public static class VersionBrief {
        private Integer versionNo;
        /** 1-编辑中、2-已发送 */
        private Integer status;
        private BigDecimal totalAmount;
        private LocalDateTime sentAt;
        private LocalDateTime createTime;
    }

    @Data
    public static class SendLog {
        private Integer versionNo;
        private Integer channel;
        private String channelName;
        private String sentByName;
        private LocalDateTime sentAt;
    }
}
