package com.zhul.erp.modules.lead.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.security.DataScope;
import com.zhul.erp.framework.security.DataScopeResolver;
import com.zhul.erp.framework.security.PermissionChecker;
import com.zhul.erp.modules.lead.entity.LeadDO;
import com.zhul.erp.modules.lead.repository.LeadMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/** 谁能看到哪些线索（spec「线索的查看与操作范围」）：分配人看全部；其他人看数据范围内的，看不到未分配的 */
@Component
@RequiredArgsConstructor
public class LeadAccess {

    private static final String ASSIGN = "crm:lead:assign";

    private final PermissionChecker permissions;
    private final DataScopeResolver scopes;
    private final LeadMapper leadMapper;

    /** @param assigner 有「分配线索」权限 */
    public record Viewer(boolean assigner, DataScope scope) {

        public Long selfId() {
            return scope.selfId();
        }

        boolean canSee(LeadDO lead) {
            return assigner || (lead.getOwnerId() > 0 && scope.canSee(lead.getOwnerId()));
        }

        public LambdaQueryWrapper<LeadDO> apply(LambdaQueryWrapper<LeadDO> w) {
            return assigner ? w : scope.apply(w.gt(LeadDO::getOwnerId, 0), LeadDO::getOwnerId);
        }
    }

    public Viewer viewer() {
        return new Viewer(permissions.has(ASSIGN), scopes.current());
    }

    public LeadDO require(Long id, Viewer viewer) {
        LeadDO lead = leadMapper.selectById(id);
        if (lead == null || lead.getDeletedAt() != null || !viewer.canSee(lead)) {
            throw new BizException("线索不存在");
        }
        return lead;
    }
}
