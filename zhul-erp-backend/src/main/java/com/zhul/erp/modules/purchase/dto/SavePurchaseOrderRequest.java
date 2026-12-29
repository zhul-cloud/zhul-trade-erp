package com.zhul.erp.modules.purchase.dto;

import com.zhul.erp.modules.masterdata.dto.PaymentTermDTO;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.math.BigDecimal;
import java.util.List;

/** 保存采购订单（草稿或已下单）：单头、各行数量与单价、其他费用、付款条件、合同 */
@Data
public class SavePurchaseOrderRequest {
    @NotBlank(message = "请选择币种")
    private String currencyCode;
    @NotNull(message = "请选择是否开票")
    private Boolean invoiceRequired;
    /** 付款方式（1-对公、2-对私）；不传时按开票带出默认值 */
    @Min(value = 1, message = "付款方式不正确")
    @Max(value = 2, message = "付款方式不正确")
    private Integer payMethod;
    @DecimalMin(value = "0", message = "税点不能为负")
    @DecimalMax(value = "100", message = "税点不能超过 100%")
    private BigDecimal taxPoint;
    /** 开票金额；为空时按货款合计 */
    @DecimalMin(value = "0", message = "开票金额不能为负")
    private BigDecimal invoiceAmount;
    private java.time.LocalDate expectedInvoiceDate;
    private List<PaymentTermDTO> paymentTerms;
    @Size(max = 64, message = "合同编号不能超过 64 个字符")
    private String contractNo;
    @DecimalMin(value = "0", message = "合同金额不能为负")
    private BigDecimal contractAmount;
    @Valid
    @NotNull(message = "缺少型号")
    private List<Line> items;
    /** 预计发货日期：草稿可以不填；已下单的不填表示不改 */
    private java.time.LocalDate expectedShipDate;
    @Valid
    @Size(max = 20, message = "其他费用最多 20 项")
    private List<Fee> fees;

    @Data
    public static class Line {
        @NotNull(message = "缺少行")
        private Long id;
        @NotNull(message = "请填写数量")
        /** 已全部取消的行（取消未发货的型号）为 0，其余须大于 0，由服务层校验 */
        @Min(value = 0, message = "数量不能为负")
        private Integer quantity;
        /** 打开页面时这一行的已取消数量；和现在不一致说明页面已过时，拒绝保存。不传时不校验 */
        private Integer cancelledQuantity;
        @DecimalMin(value = "0", message = "单价不能为负")
        private BigDecimal unitPrice;
    }

    @Data
    public static class Fee {
        /** 费用类型编码（字典 purchase_fee_type），方向由类型决定；不传时按名称与 feeType 推断（兼容旧调用方） */
        @Size(max = 32, message = "费用类型编码不能超过 32 个字符")
        private String feeCode;
        /** 名称：类型为「其他费用」「其他优惠」时必填 */
        @Size(max = 64, message = "费用名称不能超过 64 个字符")
        private String feeName;
        /** 旧调用方用：1-费用（默认）、2-优惠；传了类型编码时以类型的方向为准 */
        @Min(value = 1, message = "费用类型无效")
        @Max(value = 2, message = "费用类型无效")
        private Integer feeType;
        @NotNull(message = "请填写费用金额")
        @DecimalMin(value = "0", message = "费用金额不能为负")
        private BigDecimal amount;
    }
}
