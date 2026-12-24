package com.zhul.erp.modules.finance.dto;

import com.zhul.erp.modules.attachment.dto.AttachmentVO;
import com.zhul.erp.modules.sales.dto.ReceiptRowVO;
import com.zhul.erp.modules.system.doclog.DocLogVO;
import com.zhul.erp.modules.system.doclog.DocRefVO;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

/** 汇兑差异单（spec finance/fx-difference）；人民币金额带正负号，收益为正、损失为负 */
@Data
public class FxDifferenceVO {
    private Long id;
    private String differenceNo;
    private LocalDate differenceDate;
    private Long settlementId;
    private String settleNo;
    private Integer businessUnitId;
    private String currencyCode;
    private BigDecimal amount;
    /** 账面平均汇率与结汇汇率 */
    private BigDecimal bookRate;
    private BigDecimal settleRate;
    private BigDecimal bookCny;
    private BigDecimal actualCny;
    /** 计入汇兑损益 = 实际入账 − 账面 = 汇率差额 − 结汇手续费 */
    private BigDecimal gainCny;
    private BigDecimal rateDiffCny;
    private BigDecimal feeCny;
    /** 偏离（%） */
    private BigDecimal deviation;
    private Boolean overLimit;
    /** 1-待确认、2-已确认、3-已作废 */
    private Integer status;
    private String statusName;
    private String confirmNote;
    private String confirmedByName;
    private LocalDateTime confirmedAt;
    private String voidReason;
    private String remark;
    private LocalDateTime createTime;
    private String createBy;
    private LocalDateTime updateTime;
    private String updateBy;
    /** 以下只在详情返回 */
    private List<Item> items;
    private List<AttachmentVO> files;
    private List<DocRefVO> related;
    private List<DocLogVO> logs;
    /** 当前用户能否确认、能否改备注与附件 */
    private Boolean confirmable;
    private Boolean editable;

    @Data
    public static class Item {
        private ReceiptRowVO receipt;
        private BigDecimal amount;
        private BigDecimal bookRate;
        private BigDecimal bookCny;
        private BigDecimal actualCny;
        private BigDecimal feeCny;
        private BigDecimal diffCny;
        /** 旧口径收款单：按实际人民币计账面 */
        private Boolean legacy;
    }
}
