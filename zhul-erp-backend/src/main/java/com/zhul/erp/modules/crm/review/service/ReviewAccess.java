package com.zhul.erp.modules.crm.review.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.security.DataScope;
import com.zhul.erp.framework.security.DataScopeResolver;
import com.zhul.erp.framework.security.EffectivePermissionResolver;
import com.zhul.erp.framework.security.PermissionChecker;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.crm.review.constants.ReviewConstants;
import com.zhul.erp.modules.crm.review.entity.DailyReviewDO;
import com.zhul.erp.modules.crm.review.repository.DailyReviewMapper;
import com.zhul.erp.modules.system.entity.ResourceDO;
import com.zhul.erp.modules.system.entity.UserBasicDO;
import com.zhul.erp.modules.system.repository.ResourceMapper;
import com.zhul.erp.modules.system.repository.UserBasicMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** 谁能看、谁能处理（spec「复盘的可见范围」）：主持人按数据权限；其他人只看自己的 */
@Component
@RequiredArgsConstructor
public class ReviewAccess {

    private final PermissionChecker permissions;
    private final DataScopeResolver scopes;
    private final EffectivePermissionResolver permissionResolver;
    private final ResourceMapper resourceMapper;
    private final UserBasicMapper userMapper;
    private final DailyReviewMapper reviewMapper;

    public record Viewer(boolean host, DataScope scope) {

        public Long selfId() {
            return scope.selfId();
        }

        public boolean canSee(Long ownerId) {
            return host ? scope.canSee(ownerId) : ownerId.equals(scope.selfId());
        }

        public LambdaQueryWrapper<DailyReviewDO> apply(LambdaQueryWrapper<DailyReviewDO> w) {
            return (host ? scope : scope.mine()).apply(w, DailyReviewDO::getOwnerId);
        }
    }

    public Viewer viewer() {
        return new Viewer(permissions.has(ReviewConstants.PERM_HOST), scopes.current());
    }

    public DailyReviewDO require(Long id, Viewer viewer) {
        DailyReviewDO r = reviewMapper.selectById(id);
        if (r == null || r.getDeletedAt() != null || !viewer.canSee(r.getOwnerId())) {
            throw new BizException("复盘不存在");
        }
        return r;
    }

    /** 本公司有「主持复盘」权限的有效用户及各自的数据范围；定时任务里用，不依赖登录 */
    public Map<Long, DataScope> hosts() {
        ResourceDO host = resourceMapper.selectOne(new LambdaQueryWrapper<ResourceDO>()
                .eq(ResourceDO::getPermission, ReviewConstants.PERM_HOST).last("LIMIT 1"));
        Map<Long, DataScope> out = new LinkedHashMap<>();
        if (host == null) {
            return out;
        }
        List<UserBasicDO> users = userMapper.selectList(new LambdaQueryWrapper<UserBasicDO>()
                .eq(UserBasicDO::getTenantId, TenantContext.getTenantId()).eq(UserBasicDO::getStatus, 1));
        for (UserBasicDO u : users) {
            Set<Integer> allowed = permissionResolver.resolveAllowedResourceIds(u.getUsername());
            if (allowed == null || allowed.contains(host.getId())) {
                out.put(u.getId().longValue(), scopes.resolve(u.getUsername()));
            }
        }
        return out;
    }
}
