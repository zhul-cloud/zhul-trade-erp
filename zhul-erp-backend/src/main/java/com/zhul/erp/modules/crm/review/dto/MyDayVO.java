package com.zhul.erp.modules.crm.review.dto;

import java.util.List;

/** 今日待办最上面的安排；on 为打开了「今天重点」 */
public record MyDayVO(boolean on, List<MyPlanVO> plans) {
}
