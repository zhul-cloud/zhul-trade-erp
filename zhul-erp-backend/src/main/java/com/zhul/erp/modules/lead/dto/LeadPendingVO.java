package com.zhul.erp.modules.lead.dto;

/** 待处理线索的数量：菜单徽标用 total，列表的快捷筛选用其余三项；都不含「建议忽略」 */
public record LeadPendingVO(long total, long unassigned, long suspect, long unrecognized) {
}
