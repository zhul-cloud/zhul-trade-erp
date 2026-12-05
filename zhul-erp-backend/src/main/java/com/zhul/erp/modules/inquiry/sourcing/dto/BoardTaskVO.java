package com.zhul.erp.modules.inquiry.sourcing.dto;

import lombok.Data;

import java.time.LocalDateTime;
import java.util.List;

/** 分配工作台中的一个询价任务 */
@Data
public class BoardTaskVO {
    private Long id;
    private String taskCode;
    private Long customerInquiryId;
    /** 所属业务员（询盘单负责人） */
    private Long salesId;
    private String salesName;
    /** 询盘等级（字典 inquiry_level 码值，越小越优先） */
    private Integer level;
    /** 新老客户（1-新客户、2-老客户） */
    private Integer customerType;
    /** 客户名称；兼职采购看不到，为空 */
    private String customerName;
    /** 业务员在询盘单上写的备注（分配时参考；兼职采购不返回） */
    private String inquiryRemark;
    /** 询盘单的报价截止日期 */
    private java.time.LocalDate quoteDeadline;
    private String brand;
    private String category;
    private Integer itemCount;
    private Integer pricedCount;
    private Boolean urgent;
    private Integer status;
    private Boolean timeout;
    /** 待分配：从生成或被退回起等待的分钟数 */
    private Long waitingMinutes;
    private LocalDateTime firstAssignedAt;
    private Integer returnReason;
    private String returnReasonLabel;
    private String returnNote;
    private String returnedByName;
    private LocalDateTime returnedAt;
    /** 等业务员核实型号（在「已退回」） */
    private Boolean awaitingVerify;
    /** 业务员自询的回价人姓名；不是自询时为空 */
    private String selfSourcedBy;
    private Long recommendedId;
    private String recommendedName;
    /** 推荐理由，如「Mitsubishi 询过 23 次 · 进行中 8」 */
    private String recommendReason;
    private List<PurchaserVO> assignees;
    /** 待审核页签：有待审核回价的型号数 */
    private Integer reviewItemCount;
    /** 待审核页签：最早一批提交时间与已等待分钟数 */
    private LocalDateTime reviewSubmittedAt;
    private Long reviewWaitingMinutes;
    /** 待审核页签：提交回价的兼职采购 */
    private List<String> reviewBuyerNames;
}
