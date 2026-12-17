package com.zhul.erp.modules.logistics.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/**
 * 登记出运 / 修改运单。承运商、运单号、运费是否必填由服务层按出运单是否交客户的货代判断
 * （openspec feedback-1119：交客户的货代时只要求交货日期；ship-forwarder-choice：登记时由业务员选择）。
 */
@Data
public class ShipRequest {
    @Size(max = 32, message = "承运商不能超过32个字")
    private String carrier;
    @Size(max = 64, message = "运单号不能超过64个字")
    private String waybillNo;
    private LocalDate shippedDate;
    @DecimalMin(value = "0", message = "运费不能为负数")
    @Digits(integer = 16, fraction = 2, message = "运费最多两位小数")
    private BigDecimal freight;
    /** 实际重量（kg，整票总重），选填，只作记录，不参与运费分摊 */
    @DecimalMin(value = "0.01", message = "实际重量需要大于 0")
    @Digits(integer = 8, fraction = 2, message = "实际重量最多两位小数")
    private BigDecimal actualWeight;
    /** 面单（PDF 或图片，先上传附件拿到 ID） */
    private List<Long> attachmentIds;
    /** 交给谁：true-客户的货代、false-我们的货代；只在登记出运时生效，不传按货代归属 */
    private Boolean customerForwarder;
}
