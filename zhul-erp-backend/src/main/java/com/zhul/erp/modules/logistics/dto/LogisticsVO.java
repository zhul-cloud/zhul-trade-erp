package com.zhul.erp.modules.logistics.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

/** 出运单 */
@Data
public class LogisticsVO {
    private Long id;
    private String shNo;
    private Long customerId;
    private String customerName;
    /** 客户国家/地区、新老客户、主联系人（列表客户列三行显示） */
    private String customerCountry;
    private Integer customerType;
    private String customerContact;
    private Long forwarderId;
    private String forwarderName;
    private Integer volumeDivisor;
    /** 交客户指定货代：运单号选填（未填显示「客户安排」），运费为送货运费，不进运费账单 */
    private Boolean customerForwarder;
    /** 上门取件（openspec customer-courier-pickup）：待出运按货代当前的交接方式，已出运按登记时的快照 */
    private Boolean pickup;
    /** 上门取件的货代信息「上门取件 · DHL · 账号」，登记出运时承运商默认取 pickupCarrier */
    private String pickupLabel;
    private String pickupCarrier;
    private Long ownerId;
    private String ownerName;
    private Integer status;
    private String statusName;
    private String carrier;
    private String waybillNo;
    private LocalDate shippedDate;
    private BigDecimal freight;
    /** 实际重量（kg，整票总重），没填为空 */
    private BigDecimal actualWeight;
    private Boolean reconciled;
    private String voidReason;
    private String note;
    private Integer outboundCount;
    /** 所装销售出库单号（列表「来源单号」） */
    private List<String> outboundNos;
    private List<Long> outboundIds;
    /** 列表「型号 · 数量」「品牌」「品类」：所装销售出库单的第一个型号、件数合计、去重的品牌与品类 */
    private String firstModel;
    private Integer firstQty;
    private Integer totalQuantity;
    private List<String> brands;
    private List<String> categories;
    private List<SoRef> orders;
    private Integer boxCount;
    /** 装箱毛重合计（kg） */
    private BigDecimal grossWeight;
    /** 按货代体积系数的计费重合计 */
    private BigDecimal chargeableWeight;
    /** 详情才有：销售出库单（箱上带国际运费分摊） */
    private List<OutboundVO> outbounds;
    /** 详情才有：箱号 → 分到的国际运费 */
    private java.util.Map<Long, BigDecimal> boxFreight;
    /** 详情才有：按货代体积系数的每箱计费重 */
    private java.util.Map<Long, BigDecimal> boxChargeable;
    private List<DirectRef> directs;
    private List<DocGroup> docGroups;
    private List<com.zhul.erp.modules.attachment.dto.AttachmentVO> faceSheets;
    /** 详情才有：单据附件（LOGISTICS_DOC，与面单分开） */
    private List<com.zhul.erp.modules.attachment.dto.AttachmentVO> attachments;
    /** 详情才有：关联单据（销售出库单、销售订单、直发的发货单、运费账单） */
    private List<com.zhul.erp.modules.system.doclog.DocRefVO> related;
    /** 详情才有：单据操作日志 */
    private List<com.zhul.erp.modules.system.doclog.DocLogVO> logs;
    private LocalDateTime createTime;
    private String createBy;
    private LocalDateTime updateTime;
    private String updateBy;

    @Data
    public static class SoRef {
        private Long id;
        private String soNo;
    }

    @Data
    public static class DocGroup {
        private Long id;
        private String ciNo;
        private String plNo;
        private List<String> soNos;
        private String paymentRef;
    }
    /** 历史迁移的单据（只读） */
    private Boolean migrated;
}
