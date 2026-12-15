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
    /** 1-生成中、2-已完成、3-失败 */
    private Integer status;
    /** 失败原因；已完成但没有 PDF 时为 PDF 没生成的原因 */
    private String error;
}
