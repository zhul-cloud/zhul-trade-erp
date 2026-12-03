package com.zhul.erp.framework.security;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.framework.tenant.TenantScope;
import com.zhul.erp.modules.system.entity.AccountDO;
import com.zhul.erp.modules.system.entity.ResourceDO;
import com.zhul.erp.modules.system.entity.RoleResourceDO;
import com.zhul.erp.modules.system.entity.UserBasicDO;
import com.zhul.erp.modules.system.repository.AccountMapper;
import com.zhul.erp.modules.system.repository.ResourceMapper;
import com.zhul.erp.modules.system.repository.RoleResourceMapper;
import com.zhul.erp.modules.system.repository.UserBasicMapper;
import com.zhul.erp.modules.tenant.entity.TenantDO;
import com.zhul.erp.modules.tenant.entity.TenantPackageDO;
import com.zhul.erp.modules.tenant.repository.TenantMapper;
import com.zhul.erp.modules.tenant.repository.TenantPackageMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.util.ArrayDeque;
import java.util.Collections;
import java.util.Deque;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 计算一个账号最终能访问的 resource id 集合，供 {@link PermissionChecker}（按钮/接口级拦截）
 * 和菜单接口（侧边栏展示）共用——服务端拦截和前端展示必须用同一份口径，否则会出现
 * "前端隐藏了按钮，后端接口其实还能调"或反过来的不一致。
 *
 * <p>判定规则（tenant_id=0 是平台级共享池，没有"所属套餐"这个概念，只有真实租户
 * tenant_id&gt;0 才受套餐 menu_ids 限制）：
 * <ul>
 *   <li>tenant_id=0 且 admin_flag=1：平台超级管理员，不受限（返回 null）</li>
 *   <li>tenant_id=0 且 admin_flag=0：平台级但非管理员账号，只受角色 role_resource 限制</li>
 *   <li>tenant_id&gt;0 且 admin_flag=1：租户管理员，只受套餐 menu_ids 限制，不受角色限制</li>
 *   <li>tenant_id&gt;0 且 admin_flag=0：租户内普通员工，受套餐 menu_ids 与角色 role_resource 的交集限制</li>
 * </ul>
 * 租户账号（tenant_id&gt;0）一律去掉平台专属菜单（租户管理、菜单管理及其下按钮），即使套餐里勾了也不给：
 * 这些页面路由要求平台账号，给了权限只会在侧边栏露出点不进去的入口（UI-139）。
 */
@Component
@RequiredArgsConstructor
public class EffectivePermissionResolver {

    private final AccountMapper accountMapper;
    private final UserBasicMapper userBasicMapper;
    private final RoleResourceMapper roleResourceMapper;
    private final TenantMapper tenantMapper;
    private final TenantPackageMapper packageMapper;
    private final ObjectMapper objectMapper;
    private final ResourceMapper resourceMapper;

    /**
     * 平台专属菜单的路径：本身及其下全部子菜单、按钮都只给平台账号。约定：/tenant 下不放给公司用的页面；
     * 平台在菜单管理里改这几个菜单的路径时，要同步这里，否则它们会重新对公司可见。
     */
    static final List<String> PLATFORM_ONLY_PATHS = List.of("/tenant", "/system/menu");

    /** 返回 null 表示不受限；返回具体集合（可能为空集合）表示只能访问这些 resource id */
    public Set<Integer> resolveAllowedResourceIds(String username) {
        // 按全局唯一的用户名解析账号，再按账号自己的租户与角色计算权限
        return TenantScope.platform(() -> {
            AccountDO account = accountMapper.selectOne(
                    new LambdaQueryWrapper<AccountDO>().eq(AccountDO::getUsername, username).last("LIMIT 1"));
            if (account == null) {
                return Collections.emptySet();
            }

            boolean isAdmin = account.getAdminFlag() != null && account.getAdminFlag() == 1;
            boolean isPlatformScoped = account.getTenantId() == null || account.getTenantId() == 0;

            if (isPlatformScoped) {
                return isAdmin ? null : resolveByRole(username);
            }

            Set<Integer> packageIds = resolvePackageResourceIds(account.getTenantId());
            if (!isAdmin) {
                packageIds.retainAll(resolveByRole(username));
            }
            packageIds.removeAll(platformOnlyResourceIds());
            return packageIds;
        });
    }

    private Set<Integer> resolveByRole(String username) {
        UserBasicDO user = userBasicMapper.selectOne(
                new LambdaQueryWrapper<UserBasicDO>().eq(UserBasicDO::getUsername, username).last("LIMIT 1"));
        if (user == null || !StringUtils.hasText(user.getRoleCode())) {
            return new HashSet<>();
        }
        return roleResourceMapper.selectList(
                new LambdaQueryWrapper<RoleResourceDO>().eq(RoleResourceDO::getRoleCode, user.getRoleCode())
        ).stream().map(RoleResourceDO::getResourceId).collect(Collectors.toCollection(HashSet::new));
    }

    /** 平台专属的资源 ID：路径是 {@link #PLATFORM_ONLY_PATHS} 之一或在其下的菜单，加上它们的全部下级（含按钮） */
    public Set<Integer> platformOnlyResourceIds() {
        // 只取三列；用字符串列名，不依赖实体元数据（单元测试里没有 MyBatis 环境）
        List<ResourceDO> all = resourceMapper.selectList(new QueryWrapper<ResourceDO>().select("id", "pid", "path"));
        Deque<Integer> queue = new ArrayDeque<>();
        for (ResourceDO r : all) {
            String path = r.getPath();
            if (StringUtils.hasText(path)
                    && PLATFORM_ONLY_PATHS.stream().anyMatch(p -> path.equals(p) || path.startsWith(p + "/"))) {
                queue.add(r.getId());
            }
        }
        Set<Integer> out = new HashSet<>();
        while (!queue.isEmpty()) {
            Integer id = queue.poll();
            if (out.add(id)) {
                all.stream().filter(r -> id.equals(r.getPid())).forEach(r -> queue.add(r.getId()));
            }
        }
        return out;
    }

    /** 公司所属套餐包含的资源 ID（不看员工角色）；租户或套餐不存在时为空集合 */
    public Set<Integer> resolveTenantPackageResourceIds(Integer tenantId) {
        return resolvePackageResourceIds(tenantId);
    }

    private Set<Integer> resolvePackageResourceIds(Integer tenantId) {
        TenantDO tenant = tenantMapper.selectById(tenantId);
        if (tenant == null || tenant.getPackageId() == null) {
            return new HashSet<>();
        }
        TenantPackageDO pkg = packageMapper.selectById(tenant.getPackageId());
        if (pkg == null) {
            return new HashSet<>();
        }
        return parseMenuIds(pkg.getMenuIds());
    }

    private Set<Integer> parseMenuIds(String menuIdsJson) {
        if (!StringUtils.hasText(menuIdsJson)) {
            return new HashSet<>();
        }
        try {
            List<Integer> ids = objectMapper.readValue(menuIdsJson,
                    objectMapper.getTypeFactory().constructCollectionType(List.class, Integer.class));
            return new HashSet<>(ids);
        } catch (JsonProcessingException e) {
            return new HashSet<>();
        }
    }
}
