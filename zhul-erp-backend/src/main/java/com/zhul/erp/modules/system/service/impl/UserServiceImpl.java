package com.zhul.erp.modules.system.service.impl;

import cn.hutool.crypto.digest.BCrypt;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.framework.security.SecurityUtils;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.framework.tenant.TenantScope;
import com.zhul.erp.modules.system.dto.CreateUserRequest;
import com.zhul.erp.modules.system.dto.UpdateUserRequest;
import com.zhul.erp.modules.system.dto.UserPageQuery;
import com.zhul.erp.modules.system.dto.UserStatsVO;
import com.zhul.erp.modules.system.dto.UserOptionVO;
import com.zhul.erp.modules.system.dto.UserVO;
import com.zhul.erp.modules.system.entity.AccountDO;
import com.zhul.erp.modules.system.entity.AccountLocalAuthDO;
import com.zhul.erp.modules.system.entity.DepartmentDO;
import com.zhul.erp.modules.system.entity.PositionDO;
import com.zhul.erp.modules.system.entity.RoleDO;
import com.zhul.erp.modules.system.entity.UserBasicDO;
import com.zhul.erp.modules.system.repository.AccountLocalAuthMapper;
import com.zhul.erp.modules.system.repository.AccountMapper;
import com.zhul.erp.modules.system.repository.DepartmentMapper;
import com.zhul.erp.modules.system.repository.PositionMapper;
import com.zhul.erp.modules.system.repository.RoleMapper;
import com.zhul.erp.modules.system.repository.UserBasicMapper;
import com.zhul.erp.modules.system.service.AccountSessionService;
import com.zhul.erp.modules.system.service.UserService;
import com.zhul.erp.modules.system.support.DutyUsers;
import com.zhul.erp.modules.system.support.UserDuty;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class UserServiceImpl implements UserService {

    private final UserBasicMapper userBasicMapper;
    private final DepartmentMapper departmentMapper;
    private final PositionMapper positionMapper;
    private final RoleMapper roleMapper;
    private final AccountMapper accountMapper;
    private final AccountLocalAuthMapper accountLocalAuthMapper;
    private final AccountSessionService accountSessionService;
    private final DutyUsers dutyUsers;

    @Override
    public PageResult<UserVO> listUsers(UserPageQuery query) {
        LambdaQueryWrapper<UserBasicDO> wrapper = new LambdaQueryWrapper<UserBasicDO>()
                .ne(UserBasicDO::getStatus, STATUS_DELETED);

        Integer tenantId = TenantContext.getTenantId();
        if (tenantId != null) {
            wrapper.eq(UserBasicDO::getTenantId, tenantId);
        }
        if (StringUtils.hasText(query.getKeyword())) {
            String kw = query.getKeyword().trim();
            wrapper.and(w -> w.like(UserBasicDO::getName, kw).or().like(UserBasicDO::getUsername, kw)
                    .or().like(UserBasicDO::getPhone, kw));
        }
        if (StringUtils.hasText(query.getName())) {
            wrapper.like(UserBasicDO::getName, query.getName());
        }
        if (StringUtils.hasText(query.getPhone())) {
            wrapper.eq(UserBasicDO::getPhone, query.getPhone());
        }
        if (query.getDeptId() != null) {
            wrapper.eq(UserBasicDO::getDeptId, query.getDeptId());
        }
        if (query.getStatus() != null) {
            wrapper.eq(UserBasicDO::getStatus, query.getStatus());
        }
        wrapper.orderByDesc(UserBasicDO::getUpdateTime);

        Page<UserBasicDO> pageParam = new Page<>(query.getPage(), query.getPageSize());
        Page<UserBasicDO> pageResult = userBasicMapper.selectPage(pageParam, wrapper);

        List<UserVO> voList = new ArrayList<>(pageResult.getRecords().size());
        for (UserBasicDO user : pageResult.getRecords()) {
            UserVO vo = new UserVO();
            vo.setId(user.getId());
            vo.setName(user.getName());
            vo.setUsername(user.getUsername());
            vo.setPhone(user.getPhone());
            vo.setEmail(user.getEmail());
            vo.setNickname(user.getNickname());
            vo.setAvatarUrl(user.getAvatarUrl());
            vo.setDeptId(user.getDeptId());
            vo.setPositionId(user.getPositionId());
            vo.setRoleCode(user.getRoleCode());
            vo.setStatus(user.getStatus());
            vo.setCreateBy(user.getCreateBy());
            vo.setCreateTime(user.getCreateTime());
            vo.setUpdateBy(user.getUpdateBy());
            vo.setUpdateTime(user.getUpdateTime());

            if (user.getDeptId() != null) {
                DepartmentDO dept = departmentMapper.selectById(user.getDeptId());
                if (dept != null) {
                    vo.setDeptName(dept.getName());
                }
            }
            if (user.getPositionId() != null) {
                PositionDO position = positionMapper.selectById(user.getPositionId());
                if (position != null) {
                    vo.setPositionName(position.getName());
                }
            }
            if (StringUtils.hasText(user.getRoleCode())) {
                RoleDO role = roleMapper.selectOne(
                        new LambdaQueryWrapper<RoleDO>().eq(RoleDO::getCode, user.getRoleCode()));
                if (role != null) {
                    vo.setRoleName(role.getName());
                }
            }
            voList.add(vo);
        }

        return PageResult.of(pageResult.getTotal(), voList);
    }

    @Override
    public List<UserOptionVO> listUserOptions(String name, Integer status, Integer limit, UserDuty duty, boolean history) {
        Set<Integer> dutyIds = duty == null ? null : dutyUsers.ids(duty, history);
        if (dutyIds != null && dutyIds.isEmpty()) {
            return List.of();
        }
        int max = limit == null ? 200 : Math.min(Math.max(limit, 1), 500);
        LambdaQueryWrapper<UserBasicDO> wrapper = new LambdaQueryWrapper<UserBasicDO>()
                .select(UserBasicDO::getId, UserBasicDO::getName)
                .ne(UserBasicDO::getStatus, STATUS_DELETED);
        Integer tenantId = TenantContext.getTenantId();
        if (tenantId != null) {
            wrapper.eq(UserBasicDO::getTenantId, tenantId);
        }
        if (StringUtils.hasText(name)) {
            wrapper.like(UserBasicDO::getName, name.trim());
        }
        if (status != null) {
            wrapper.eq(UserBasicDO::getStatus, status);
        }
        if (dutyIds != null) {
            wrapper.in(UserBasicDO::getId, dutyIds);
        }
        wrapper.orderByDesc(UserBasicDO::getUpdateTime).last("LIMIT " + max);
        List<UserBasicDO> rows = userBasicMapper.selectList(wrapper);
        List<UserOptionVO> out = new ArrayList<>(rows.size());
        for (UserBasicDO u : rows) {
            UserOptionVO o = new UserOptionVO();
            o.setId(u.getId());
            o.setName(u.getName());
            out.add(o);
        }
        return out;
    }

    @Override
    public Map<String, String> namesByUsername(List<String> usernames) {
        List<String> wanted = usernames == null ? List.of()
                : usernames.stream().filter(StringUtils::hasText).map(String::trim).distinct().limit(200).toList();
        if (wanted.isEmpty()) {
            return Map.of();
        }
        // 已删除的用户也要显示姓名：历史单据的创建人可能已离职
        LambdaQueryWrapper<UserBasicDO> wrapper = new LambdaQueryWrapper<UserBasicDO>()
                .select(UserBasicDO::getUsername, UserBasicDO::getName)
                .in(UserBasicDO::getUsername, wanted);
        Integer tenantId = TenantContext.getTenantId();
        if (tenantId != null) {
            wrapper.eq(UserBasicDO::getTenantId, tenantId);
        }
        Map<String, String> out = new HashMap<>(wanted.size() * 2);
        for (UserBasicDO u : userBasicMapper.selectList(wrapper)) {
            if (StringUtils.hasText(u.getName())) {
                out.put(u.getUsername(), u.getName());
            }
        }
        return out;
    }

    @Override
    public UserStatsVO getUserStats() {
        Integer tenantId = TenantContext.getTenantId();

        LambdaQueryWrapper<UserBasicDO> base = new LambdaQueryWrapper<UserBasicDO>()
                .ne(UserBasicDO::getStatus, STATUS_DELETED);
        if (tenantId != null) {
            base.eq(UserBasicDO::getTenantId, tenantId);
        }

        LambdaQueryWrapper<UserBasicDO> enabledWrapper = base.clone().eq(UserBasicDO::getStatus, 1);
        LambdaQueryWrapper<UserBasicDO> disabledWrapper = base.clone().eq(UserBasicDO::getStatus, 0);
        LocalDateTime monthStart = LocalDateTime.now().withDayOfMonth(1)
                .withHour(0).withMinute(0).withSecond(0).withNano(0);
        LambdaQueryWrapper<UserBasicDO> newWrapper = base.clone().ge(UserBasicDO::getCreateTime, monthStart);

        UserStatsVO stats = new UserStatsVO();
        stats.setTotal(Math.toIntExact(userBasicMapper.selectCount(base)));
        stats.setEnabled(Math.toIntExact(userBasicMapper.selectCount(enabledWrapper)));
        stats.setDisabled(Math.toIntExact(userBasicMapper.selectCount(disabledWrapper)));
        stats.setNewThisMonth(Math.toIntExact(userBasicMapper.selectCount(newWrapper)));
        return stats;
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void updateUserStatus(Integer userId, Integer status) {
        // 启停只能在启用、停用之间切换；删除走 deleteUser（另有权限码），其他值会让账号既不能登录也不在列表里（audit SEC-012）
        if (status == null || (status != STATUS_ENABLED && status != STATUS_DISABLED)) {
            throw new BizException("用户状态只能是启用或停用");
        }
        requireUser(userId);
        if (status == STATUS_DISABLED) {
            guardSelfAndLastAdmin(userId, "禁用");
        }
        LambdaUpdateWrapper<UserBasicDO> wrapper = new LambdaUpdateWrapper<>();
        wrapper.eq(UserBasicDO::getId, userId)
               .ne(UserBasicDO::getStatus, STATUS_DELETED)
               .set(UserBasicDO::getStatus, status);
        userBasicMapper.update(new UserBasicDO(), wrapper);
        syncAccountStatus(userId, status);
    }

    /** 登录只看 account.status（见 AuthServiceImpl），停用、启用要同步到登录账号才能真正拦住或放开登录 */
    private void syncAccountStatus(Integer userId, Integer status) {
        accountMapper.update(new AccountDO(), new LambdaUpdateWrapper<AccountDO>()
                .eq(AccountDO::getUserId, userId)
                .ne(AccountDO::getStatus, STATUS_DELETED)
                .set(AccountDO::getStatus, status));
        // 认证过滤器只看会话是否存在，不查账号状态：停用后要撤销已有会话才能立即生效
        if (status != STATUS_ENABLED) {
            accountSessionService.revokeAllOfUser(userId);
        }
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void createUser(CreateUserRequest request) {
        // 用户名全局唯一（登录按用户名找账号），要查全部租户
        Long count = TenantScope.platform(() -> accountMapper.selectCount(
                new LambdaQueryWrapper<AccountDO>().eq(AccountDO::getUsername, request.getUsername())));
        if (count > 0) {
            throw new BizException("用户名已存在");
        }

        Integer tenantId = TenantContext.getTenantId() != null ? TenantContext.getTenantId() : 0;
        requireRefs(request.getDeptId(), request.getPositionId(), request.getRoleCode());
        if (StringUtils.hasText(request.getRoleCode())) {
            requireRoleEnabled(request.getRoleCode());
        }

        UserBasicDO user = new UserBasicDO();
        user.setTenantId(tenantId);
        user.setName(request.getName());
        user.setUsername(request.getUsername());
        user.setPhone(request.getPhone());
        user.setEmail(request.getEmail());
        user.setNickname(request.getNickname());
        user.setDeptId(request.getDeptId());
        user.setPositionId(request.getPositionId());
        user.setRoleCode(request.getRoleCode());
        user.setStatus(request.getStatus());
        userBasicMapper.insert(user);

        AccountDO account = new AccountDO();
        account.setTenantId(tenantId);
        account.setUserId(user.getId());
        account.setUsername(request.getUsername());
        account.setPhone(request.getPhone());
        account.setEmail(request.getEmail());
        account.setAdminFlag(0);
        account.setStatus(request.getStatus());
        accountMapper.insert(account);

        AccountLocalAuthDO localAuth = new AccountLocalAuthDO();
        localAuth.setAccountId(account.getId());
        localAuth.setUsername(request.getUsername());
        localAuth.setPassword(BCrypt.hashpw(request.getPassword(), BCrypt.gensalt()));
        localAuth.setSalt("");
        accountLocalAuthMapper.insert(localAuth);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void updateUser(Integer userId, UpdateUserRequest request) {
        requireUser(userId);
        if (request.getStatus() != null && request.getStatus() != STATUS_ENABLED) {
            guardSelfAndLastAdmin(userId, "禁用");
        }
        requireRefs(request.getDeptId(), request.getPositionId(),
                StringUtils.hasText(request.getRoleCode()) ? request.getRoleCode() : null);
        // 换成别的角色时才查是否禁用：原来就是禁用角色的用户仍能改其他资料
        if (StringUtils.hasText(request.getRoleCode())
                && !request.getRoleCode().equals(userBasicMapper.selectById(userId).getRoleCode())) {
            requireRoleEnabled(request.getRoleCode());
        }
        LambdaUpdateWrapper<UserBasicDO> wrapper = new LambdaUpdateWrapper<UserBasicDO>()
                .eq(UserBasicDO::getId, userId)
                .ne(UserBasicDO::getStatus, STATUS_DELETED);
        if (StringUtils.hasText(request.getName())) {
            wrapper.set(UserBasicDO::getName, request.getName());
        }
        if (StringUtils.hasText(request.getPhone())) {
            wrapper.set(UserBasicDO::getPhone, request.getPhone());
        }
        if (StringUtils.hasText(request.getEmail())) {
            wrapper.set(UserBasicDO::getEmail, request.getEmail());
        }
        if (StringUtils.hasText(request.getNickname())) {
            wrapper.set(UserBasicDO::getNickname, request.getNickname());
        }
        if (request.getDeptId() != null) {
            wrapper.set(UserBasicDO::getDeptId, request.getDeptId());
        }
        if (request.getPositionId() != null) {
            wrapper.set(UserBasicDO::getPositionId, request.getPositionId());
        }
        if (StringUtils.hasText(request.getRoleCode())) {
            wrapper.set(UserBasicDO::getRoleCode, request.getRoleCode());
        }
        if (request.getStatus() != null) {
            wrapper.set(UserBasicDO::getStatus, request.getStatus());
        }
        userBasicMapper.update(new UserBasicDO(), wrapper);
        if (request.getStatus() != null) {
            syncAccountStatus(userId, request.getStatus());
        }
        // 找回密码按登录账号上的邮箱发验证码，与用户资料保持一致
        if (StringUtils.hasText(request.getEmail())) {
            accountMapper.update(null, new LambdaUpdateWrapper<AccountDO>()
                    .eq(AccountDO::getUserId, userId)
                    .set(AccountDO::getEmail, request.getEmail())
                    .set(AccountDO::getUpdateTime, LocalDateTime.now()));
        }
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void deleteUser(Integer userId) {
        requireUser(userId);
        guardSelfAndLastAdmin(userId, "删除");
        // 软删除：记录保留，历史单据上的创建人、负责人照常显示；用户名不释放，避免和已删除的账号重名
        LambdaUpdateWrapper<UserBasicDO> userWrapper = new LambdaUpdateWrapper<UserBasicDO>()
                .eq(UserBasicDO::getId, userId)
                .set(UserBasicDO::getStatus, STATUS_DELETED);
        userBasicMapper.update(new UserBasicDO(), userWrapper);

        LambdaUpdateWrapper<AccountDO> accountWrapper = new LambdaUpdateWrapper<AccountDO>()
                .eq(AccountDO::getUserId, userId)
                .set(AccountDO::getStatus, STATUS_DELETED);
        accountMapper.update(new AccountDO(), accountWrapper);
        accountSessionService.revokeAllOfUser(userId);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void resetPassword(Integer userId, String newPassword) {
        requireUser(userId);
        AccountDO account = accountMapper.selectOne(
                new LambdaQueryWrapper<AccountDO>().eq(AccountDO::getUserId, userId));
        if (account == null) {
            throw new BizException("用户不存在");
        }
        LambdaUpdateWrapper<AccountLocalAuthDO> wrapper = new LambdaUpdateWrapper<AccountLocalAuthDO>()
                .eq(AccountLocalAuthDO::getAccountId, account.getId())
                .set(AccountLocalAuthDO::getPassword, BCrypt.hashpw(newPassword, BCrypt.gensalt()));
        accountLocalAuthMapper.update(new AccountLocalAuthDO(), wrapper);
        // 管理员重置密码多因账号可能泄露，旧会话一并失效，需用新密码重新登录
        accountSessionService.revokeAllOfUser(userId);
    }

    /**
     * 不能禁用、删除自己的账号，也不能禁用、删除公司最后一个启用的管理员账号（account.admin_flag=1），
     * 否则公司会被锁在系统外（UI-139 第 6 批：原来当前管理员能在「更多」里禁用、删除自己）。
     * 管理员身份在登录账号的 admin_flag 上，改角色不影响，所以只拦禁用和删除。
     * 计数前对本租户启用的管理员账号加行锁（调用方都在事务里），两位管理员同时互相禁用时后一个会看到对方已禁用并被拒绝。
     */
    private void guardSelfAndLastAdmin(Integer userId, String action) {
        UserBasicDO user = userBasicMapper.selectById(userId);
        String me = SecurityUtils.getCurrentUsername();
        if (user != null && me != null && me.equals(user.getUsername())) {
            throw new BizException("不能" + action + "自己的账号");
        }
        AccountDO account = accountMapper.selectOne(new LambdaQueryWrapper<AccountDO>()
                .eq(AccountDO::getUserId, userId)
                .ne(AccountDO::getStatus, STATUS_DELETED)
                .last("LIMIT 1"));
        if (account == null || !Integer.valueOf(1).equals(account.getAdminFlag())
                || !Integer.valueOf(STATUS_ENABLED).equals(account.getStatus())) {
            return;
        }
        long others = accountMapper.selectList(new LambdaQueryWrapper<AccountDO>()
                        .select(AccountDO::getId)
                        .eq(AccountDO::getTenantId, account.getTenantId())
                        .eq(AccountDO::getAdminFlag, 1)
                        .eq(AccountDO::getStatus, STATUS_ENABLED)
                        .last("FOR UPDATE"))
                .stream().filter(a -> !account.getId().equals(a.getId())).count();
        if (others == 0) {
            throw new BizException("这是公司唯一启用的管理员账号，不能" + action + "；先给另一个人开通管理员");
        }
    }

    /** 目标用户须是本租户未删除的用户（租户拦截器只让本租户的行可见），否则拒绝，不把影响 0 行当成功 */
    private void requireUser(Integer userId) {
        UserBasicDO user = userId == null ? null : userBasicMapper.selectById(userId);
        if (user == null || Integer.valueOf(STATUS_DELETED).equals(user.getStatus())) {
            throw new BizException("用户不存在");
        }
    }

    /** 引用的部门、岗位须是本租户的；角色可以是本租户的或平台内置的 */
    private void requireRefs(Integer deptId, Integer positionId, String roleCode) {
        if (deptId != null && departmentMapper.selectById(deptId) == null) {
            throw new BizException("部门不存在");
        }
        if (positionId != null && positionMapper.selectById(positionId) == null) {
            throw new BizException("岗位不存在");
        }
        if (roleCode != null && roleMapper.selectCount(new LambdaQueryWrapper<RoleDO>().eq(RoleDO::getCode, roleCode)) == 0) {
            throw new BizException("角色不存在");
        }
    }

    private void requireRoleEnabled(String roleCode) {
        if (roleMapper.selectCount(new LambdaQueryWrapper<RoleDO>().eq(RoleDO::getCode, roleCode)
                .eq(RoleDO::getStatus, 1)) == 0) {
            throw new BizException("角色已禁用，请选择其他角色");
        }
    }
}
