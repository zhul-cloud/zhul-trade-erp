package com.zhul.erp.modules.product.content.dto;

import lombok.Data;

import java.util.ArrayList;
import java.util.List;

/** 确认写入的逐行结果：不通过的行不写入并给出原因，其余照写 */
@Data
public class SpecSummaryConfirmVO {
    private int written;
    private List<Row> rows = new ArrayList<>();

    @Data
    public static class Row {
        private Long productId;
        private boolean ok;
        private String message;
    }
}
