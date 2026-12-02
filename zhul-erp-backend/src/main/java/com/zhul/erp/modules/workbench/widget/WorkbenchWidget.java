package com.zhul.erp.modules.workbench.widget;

import com.zhul.erp.common.exception.BizException;

import java.util.List;

/**
 * 工作台看板组件（spec system/workbench「工作台模板与看板组件」）。
 * 新增组件 = 新增一个实现这个接口的 Spring Bean，编码与前端组件注册表一致，模板里引用编码即可，不改框架。
 */
public interface WorkbenchWidget {

    /** 组件编码，模板里按它引用 */
    String key();

    /** 需要的菜单路径，有其中任一个即可显示 */
    List<String> menus();

    /** 组件数据；数据范围由调用的业务服务按当前用户的数据范围处理。只用现有接口取数的组件（前端直接调用）不实现 */
    default Object load() {
        throw new BizException("这个组件没有工作台数据接口");
    }

    /**
     * 按事业部取数（openspec feedback-1202-insights）：businessUnitId 已由框架按统计可见范围校验，为空表示不限事业部。
     * 不能按事业部过滤的数字在返回数据里标 scope = company；不区分事业部的组件不用重写。
     */
    default Object load(Integer businessUnitId) {
        return load();
    }
}
