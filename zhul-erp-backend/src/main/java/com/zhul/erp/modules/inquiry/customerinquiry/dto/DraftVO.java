package com.zhul.erp.modules.inquiry.customerinquiry.dto;

import lombok.Data;

import java.util.List;

/** 解析确认页数据 */
@Data
public class DraftVO {
    private CustomerInquiryVO inquiry;
    /** 追加型号的批次 ID；首次确认时为空 */
    private Long appendId;
    private String rawContent;
    private List<AttachmentVO> attachments;
    /** 这次录入或追加的铭牌图片 */
    private List<AttachmentVO> nameplates;
    private List<DraftRowVO> rows;
    /** 到这个时间还没确认就自动确认；没开启、追加型号、手动录入时为空 */
    private java.time.LocalDateTime autoConfirmAt;
    /** 到时也不会自动确认的原因；可以自动确认时为空 */
    private String autoConfirmBlock;
    /** AI 没能解析的部分，确认页提示用户自行核对；手动录入或没有时为空 */
    private List<AiParseOutputDTO.Unparsed> unparsed = List.of();
}
