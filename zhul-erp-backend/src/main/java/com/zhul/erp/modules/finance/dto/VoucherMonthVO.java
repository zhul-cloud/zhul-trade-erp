package com.zhul.erp.modules.finance.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/** 业务凭证页的月份行（已结账月份；未结账月份为预览行） */
@Data
public class VoucherMonthVO {
    private String month;
    /** 是否已生成凭证；false 为上线前结账、还没有凭证的月份 */
    private Boolean generated;
    /** 未结账月份的预览行：张数、借方合计按当前单据实时计算，没有核对、导出 */
    private Boolean preview;
    /** 预览行：结账前要处理的问题数 */
    private Integer issueCount;
    /** 预览行：实时计算失败的原因（如凭证借贷不平），为空表示正常 */
    private String previewError;
    private Integer voucherCount;
    private BigDecimal debitTotal;
    private String currencyCode;
    /** 核对差额：期初 + 凭证里库存商品净额 + 不生成凭证的变动 − 期末；0 为相符 */
    private BigDecimal reconDiff;
    /** 收付款类凭证是否已生成；false 时显示「生成收付款凭证」 */
    private Boolean cashGenerated;
    /** 收付款核对差额（各类差额绝对值之和）；收付款凭证没生成时为空 */
    private BigDecimal cashReconDiff;
    /** 已导出的凭证张数 */
    private Integer exportedVoucherCount;
    /** 能导出的凭证张数（收付款凭证暂不导出） */
    private Integer exportableVoucherCount;
    private Integer exportCount;
    private String exportedByName;
    private LocalDateTime exportedAt;
}
