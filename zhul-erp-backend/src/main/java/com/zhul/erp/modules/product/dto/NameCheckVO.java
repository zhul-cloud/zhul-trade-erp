package com.zhul.erp.modules.product.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;

/** 新建或改名前的查重结果：same 有值时不能保存；similar 不为空时要填区别说明 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class NameCheckVO {

    private Item same;
    private List<Item> similar;

    /** 一个已有的品牌或品类 */
    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class Item {
        private Long id;
        private String name;
        /** 依据，如「拼写接近」「名称包含」「别名 LSIS」 */
        private String reason;
        private long productCount;
        /** 状态（0-停用、1-启用） */
        private Integer status;
    }
}
