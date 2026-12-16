package com.zhul.erp.modules.product.dto;

import lombok.Data;

@Data
public class SaveCategoryRequest {
    /** 品类编码：小写字母开头，只含小写字母、数字、下划线，≤32；有商品后不可修改 */
    private String categoryCode;
    private String categoryName;
    /** 中文名称，≤32；细分品类必填 */
    private String categoryNameZh;
    /** 上级品类ID：为空创建一级品类，否则创建该一级品类下的细分品类 */
    private Long parentId;
    /** 品类简介，≤500 字；可空 */
    private String description;
    /** 中文简介 */
    private String descriptionZh;
    private Integer sortOrder;
    /** 所属行业编码（字典 industry），只对一级品类有效；不传时新建用默认行业、修改保持不变 */
    private String industryCode;
    /** 默认海关编码：6~10 位数字（可带点和空格），空字符串表示清空；不传时修改保持不变 */
    private String hsCode;
    /** 区别说明，≤200 字：与同一上级下的品类相似、确认不是同一品类时必填，记入操作日志 */
    private String distinctReason;
}
