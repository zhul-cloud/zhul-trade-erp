package com.zhul.erp.modules.system.support;

import lombok.Getter;
import lombok.RequiredArgsConstructor;

/**
 * 业务员、采购员下拉里列哪些人（openspec feedback-1217）：按角色权限判断，不按角色名称——
 * 能建销售订单的是业务员，能下采购单的是采购员；总经理、合伙人两种权限都有，两边都会列出。
 */
@Getter
@RequiredArgsConstructor
public enum UserDuty {
    SALES("sales:order:create"),
    PURCHASE("purchase:order:create");

    private final String permission;
}
