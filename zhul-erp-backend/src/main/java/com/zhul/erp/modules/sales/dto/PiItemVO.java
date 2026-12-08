package com.zhul.erp.modules.sales.dto;

import lombok.Data;
import java.math.BigDecimal;

/** PI 型号行（系统内查看，含成本与利润） */
@Data
public class PiItemVO {
    /** 型号备注（业务员填写，只在系统内显示，openspec item-remark）；没有时为空 */
    private String itemRemark;
    private String itemRemarkBy;
    private java.time.LocalDateTime itemRemarkAt;
    private Long id;
    private Integer lineNo;
    private Long quotationId;
    private String quotationNo;
    private Long quotationItemId;
    private Long customerInquiryId;
    private String inquiryCode;
    private Long inquiryItemId;
    private String model;
    /** 客户型号（询盘确认的型号）；与型号相同时为空 */
    private String customerModel;
    /** 已发送的当前有效版本：询盘型号的真实型号已更新为这个型号（与型号不同时才有值） */
    private String modelUpdatedTo;
    private String brand;
    private String category;
    /** 订货号（取来源询盘型号），系统内显示 */
    private String orderCode;
    /** 对应的商品档案；没有时为空 */
    private Long productId;
    /** 引用的商品是候选（还没建档），型号旁标「候选」 */
    private Boolean productCandidate;
    /** 候选审核用的候选 ID，productCandidate 为 true 时有值 */
    private Long productCandidateId;
    private String description;
    /** 英文描述（给客户看的单据用；系统内显示中文 description） */
    private String descriptionEn;
    private Integer itemCondition;
    private String conditionName;
    private Integer leadTime;
    private String leadTimeName;
    private String warranty;
    private Integer quantity;
    private BigDecimal quotedPrice;
    private BigDecimal unitPrice;
    private BigDecimal unitPriceCny;
    private BigDecimal amount;
    private BigDecimal amountCny;
    private BigDecimal costPrice;
    private BigDecimal floorMargin;
    private BigDecimal marginRate;
    private Boolean belowFloor;
    private BigDecimal netProfit;
    private BigDecimal netProfitCny;
    private String hsCode;
    private String originCountry;
    private String remark;
    /**
     * 修改订单（已转订单的 PI 正在编辑的新版本）：对应订单行的数量、单价与能改什么（OrderEditScope：0-不能改、1-只能改单价、2-都可以）；
     * 订单里没有的（新增）三项都为空
     */
    private Integer orderQuantity;
    private BigDecimal orderUnitPrice;
    private Integer orderEditScope;
}
