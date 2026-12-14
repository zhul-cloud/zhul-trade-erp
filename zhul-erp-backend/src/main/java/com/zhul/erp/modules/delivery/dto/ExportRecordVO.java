package com.zhul.erp.modules.delivery.dto;

import java.time.LocalDateTime;
import lombok.Data;

/** 一次客户清单导出 */
@Data
public class ExportRecordVO {
    private Long id;
    /** 1-到货清单、2-发货清单 */
    private Integer docKind;
    private String summary;
    private Integer arrivedQty;
    private String operatorName;
    private LocalDateTime createTime;
    private Boolean hasPdf;
    private Long pdfAttachmentId;
    private Long xlsxAttachmentId;
    /** PDF 生成失败的原因（只在刚导出时返回） */
    private String pdfError;
}
