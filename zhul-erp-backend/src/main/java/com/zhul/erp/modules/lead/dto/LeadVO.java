package com.zhul.erp.modules.lead.dto;

import lombok.Data;
import lombok.EqualsAndHashCode;

import com.zhul.erp.modules.lead.support.LeadFacts;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

/** 线索列表行；详情见 {@link Detail} */
@Data
public class LeadVO {
    private Long id;
    /** 1-识别中、2-待处理、3-已建单、4-已提醒、5-已忽略 */
    private Integer status;
    private Boolean suggestIgnore;
    private Integer channel;
    private Integer leadType;
    /** 询盘类邮件：0-待确认客户、1-新商机、2-新询盘；其他类型为 null */
    private Integer inquiryKind;
    /** 邮件内容：0-未判断、1-具体询价、2-只留联系方式、3-一般咨询 */
    private Integer contentKind;
    private Boolean recognizeFailed;
    /** 发件人没有通过验证，或只是名字像平台 */
    private Boolean senderUnverified;
    private String contactName;
    private String companyName;
    /** 匹配到的客户的国家，没有时取邮件里识别出的；英文名，空为待补 */
    private String country;
    private String subject;
    private String senderName;
    private String senderAddress;
    private String demandSummary;
    private Integer matchType;
    /** 疑似重复的候选客户数 */
    private Integer candidateCount;
    private Integer suggestAction;
    private Integer finalAction;
    /** 匹配到的或最终的客户 */
    private Long customerId;
    private String customerName;
    private Long ownerId;
    private String ownerName;
    private Integer ignoreReason;
    private String ignoreNote;
    private Long opportunityId;
    private String opportunityCode;
    private Long customerInquiryId;
    private String inquiryCode;
    /** 询盘当前状态，已建单后显示「待确认」「解析失败」等 */
    private Integer inquiryStatus;
    private String handledByName;
    private LocalDateTime handledAt;
    /** 系统自动处理的，已撤销的不算 */
    private Boolean auto;
    /** 自动处理后在这个时间前可以撤销；不是自动处理的为 null */
    private LocalDateTime undoUntil;
    /** 自动处理没有完成的原因，留在待处理；空为没有 */
    private String autoFailReason;
    private LocalDateTime receivedAt;
    private LocalDateTime createTime;
    private String createBy;
    private LocalDateTime updateTime;
    private String updateBy;

    @Data
    @EqualsAndHashCode(callSuper = true)
    public static class Detail extends LeadVO {
        private String bodyText;
        /** 收件人：系统里有这个邮箱的用户写姓名，其余写邮箱 */
        private List<String> recipients;
        private List<Attachment> attachments;
        private LeadFacts facts;
        private Match match;
        /** 当前用户能不能更换负责人 */
        private Boolean canAssign;
        /** 当前用户就是负责人 */
        private Boolean mine;
        /** 客户、商机没有国家 */
        private Boolean countryPending;
        /** AI 中文总结；空为没有（升级前的线索或识别失败） */
        private String summary;
        /** 中文译文与翻译状态 */
        private Translation translation;
        /** 发件人现在对应的收件规则；没有为 null */
        private LeadReceiveRules.Rule senderRule;
        /** 当前用户能不能为发件人加规则（「收信设置」或「分配线索」） */
        private Boolean canEditRule;
        /** 发件人的域名能按域名加规则时给出；公共邮箱、平台域名为 null，只能按地址 */
        private String ruleDomain;
        /** 自动处理后已有后续业务、不能撤销的原因；可以撤销时为 null */
        private String undoBlocked;
    }

    /**
     * @param status 0-没翻译过、1-翻译中、2-已翻译、3-失败
     * @param error  失败原因
     */
    public record Translation(int status, String subject, String body, String error) {
        public static final int NONE = 0;
        public static final int TRANSLATING = 1;
        public static final int DONE = 2;
        public static final int FAILED = 3;
    }

    /** viewable 为假时系统里不能打开，要到邮箱里看 */
    public record Attachment(String fileName, long fileSize, boolean viewable, boolean inline) {
    }

    /** 匹配结果与候选客户；checked 为实际比对过的项 */
    @Data
    public static class Match {
        private Integer type;
        private List<String> checked;
        private List<Candidate> candidates;
    }

    /** 候选客户：联系方式脱敏，供判断是不是同一个客户 */
    @Data
    public static class Candidate {
        private Long customerId;
        private String customerCode;
        private String name;
        private String contactName;
        private String country;
        private String email;
        private String phone;
        private Integer sourceChannel;
        private Boolean inPool;
        /** 已停用的负责人不返回，要另外指定 */
        private Long ownerId;
        private String ownerName;
        /** 最近一次询盘日期，没有询盘时为空 */
        private LocalDate lastInquiryDate;
        private LocalDateTime createTime;
        private List<String> basis;
    }
}
