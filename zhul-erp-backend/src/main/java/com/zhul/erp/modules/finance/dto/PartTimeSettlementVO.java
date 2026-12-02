package com.zhul.erp.modules.finance.dto;

import com.zhul.erp.modules.attachment.dto.AttachmentVO;
import com.zhul.erp.modules.system.doclog.DocLogVO;
import com.zhul.erp.modules.system.doclog.DocRefVO;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

/** 兼职结算单（列表与详情；详情另带计件明细、附件、关联单据与日志） */
@Data
public class PartTimeSettlementVO {
    private Long id;
    private String settleNo;
    private Long userId;
    private String userName;
    private LocalDate periodFrom;
    private LocalDate periodTo;
    private Integer pieceCount;
    private String currencyCode;
    private BigDecimal amount;
    private LocalDate payDate;
    private Integer bankAccountId;
    /** 我方付款账户（脱敏） */
    private String bankAccountName;
    private Integer payeeChannel;
    private String payeeChannelName;
    private String payeeAccountName;
    /** 对方账号（脱敏） */
    private String payeeAccountNoMasked;
    private Long expenseId;
    private String expenseNo;
    /** 私对私付款单（作废后为空） */
    private Long paymentId;
    private String paymentNo;
    /** 1-有效、2-已作废 */
    private Integer status;
    private String voidReason;
    private String remark;
    private String operatorName;
    private LocalDateTime createTime;
    private String createBy;
    private LocalDateTime updateTime;
    private String updateBy;
    // 详情
    private List<PartTimePieceVO> pieces;
    private List<AttachmentVO> attachments;
    private List<DocRefVO> related;
    private List<DocLogVO> logs;
}
