package com.zhul.erp.modules.finance.dto;

import com.zhul.erp.modules.attachment.dto.AttachmentVO;
import com.zhul.erp.modules.system.doclog.DocLogVO;
import com.zhul.erp.modules.system.doclog.DocRefVO;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

/** 工资表（列表与详情；详情另带逐人明细、附件、关联单据与日志）。金额均为人民币 */
@Data
public class PaySheetVO {
    private Long id;
    private String sheetNo;
    private Integer businessUnitId;
    /** 事业部名称；公共为「公共」 */
    private String businessUnitName;
    private String payMonth;
    private BigDecimal dueDays;
    private Integer headcount;
    private String currencyCode;
    private BigDecimal wageTotal;
    private BigDecimal commissionTotal;
    private BigDecimal grossTotal;
    private BigDecimal deductTotal;
    private BigDecimal withheldTotal;
    private BigDecimal netTotal;
    private BigDecimal paidTotal;
    /** 1-草稿、2-已确认、3-部分发放、4-已发放、9-已作废 */
    private Integer status;
    private Long expenseId;
    private String settledByName;
    private LocalDateTime settledAt;
    /** 计划发薪日：工资所属月份的次月 10 日，也是应付单的到期日 */
    private LocalDate plannedPayDate;
    private String voidReason;
    private String remark;
    private LocalDateTime createTime;
    private String createBy;
    private LocalDateTime updateTime;
    private String updateBy;
    // 详情
    /** 季度末月才有提成 */
    private Boolean quarterEnd;
    private BigDecimal companyMargin;
    /** 算提成采用的规则（可能已被新版本替换）；没有提成时为空 */
    private PayCommissionRuleDTO commissionRule;
    private Long withheldPaymentId;
    private List<Line> lines;
    private List<AttachmentVO> attachments;
    private List<DocRefVO> related;
    private List<DocLogVO> logs;

    /** 一人一岗 */
    @Data
    public static class Line {
        private Long id;
        private Long employeeId;
        private String employeeName;
        private Integer employmentType;
        private String gradeCode;
        private String gradeName;
        private Integer payMode;
        private BigDecimal fixedWage;
        private BigDecimal baseWage;
        private BigDecimal manageAllowance;
        private BigDecimal overtimeAllowance;
        private BigDecimal seniorityAllowance;
        private BigDecimal secrecyWage;
        private BigDecimal fullAttendance;
        private BigDecimal performance;
        private BigDecimal performanceCap;
        private BigDecimal monthSales;
        private BigDecimal monthTarget;
        private BigDecimal performanceLine;
        /** 系统判断：0-不达标、1-达标；为空表示还没计算或不计绩效 */
        private Integer performanceSys;
        private Integer performanceManual;
        private BigDecimal wage;
        private Integer commissionEnabled;
        private BigDecimal sysSales;
        private BigDecimal sysRate;
        private BigDecimal sales;
        private BigDecimal margin;
        private BigDecimal rate;
        private Integer orderCount;
        private Integer unsettledCount;
        private BigDecimal unsettledAmount;
        private String commissionNote;
        private BigDecimal commission;
        private BigDecimal otherPay;
        private String otherPayNote;
        private BigDecimal gross;
        private BigDecimal dueDays;
        private BigDecimal actualDays;
        private BigDecimal absence;
        private Integer absenceManual;
        private String absenceNote;
        private BigDecimal otherDeduct;
        private String otherDeductNote;
        private BigDecimal social;
        private BigDecimal housingFund;
        private BigDecimal tax;
        private BigDecimal deduct;
        private BigDecimal net;
        private Long paymentId;
        private String paymentNo;
        private LocalDate payDate;
        /** 付款账户名称 */
        private String payAccount;
        /** 收款方式与账号后四位，登记发放时核对；如「银行卡 **** 1234」 */
        private String payee;
    }
}
