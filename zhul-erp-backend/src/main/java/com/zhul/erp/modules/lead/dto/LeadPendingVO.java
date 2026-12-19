package com.zhul.erp.modules.lead.dto;

/** 待处理线索的数量：菜单徽标用 total，列表的快捷筛选用后面几项；都不含「建议忽略」。auto 为系统自动处理的条数，不是待处理 */
public record LeadPendingVO(long total, long unassigned, long suspect, long unrecognized, long auto) {
}
