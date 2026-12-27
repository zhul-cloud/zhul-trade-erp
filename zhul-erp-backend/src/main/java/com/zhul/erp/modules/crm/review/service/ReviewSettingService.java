package com.zhul.erp.modules.crm.review.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.crm.review.constants.ReviewConstants;
import com.zhul.erp.modules.crm.review.dto.ReviewRequests;
import com.zhul.erp.modules.crm.review.dto.ReviewSettingVO;
import com.zhul.erp.modules.crm.review.entity.ReviewMemberDO;
import com.zhul.erp.modules.crm.review.entity.ReviewSettingDO;
import com.zhul.erp.modules.crm.review.repository.ReviewMemberMapper;
import com.zhul.erp.modules.crm.review.repository.ReviewSettingMapper;
import com.zhul.erp.modules.crm.review.support.ReviewParams;
import com.zhul.erp.modules.system.entity.DepartmentDO;
import com.zhul.erp.modules.system.entity.UserBasicDO;
import com.zhul.erp.modules.system.repository.DepartmentMapper;
import com.zhul.erp.modules.system.repository.UserBasicMapper;
import com.zhul.erp.modules.system.service.LogService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;

/** 复盘设置与参加人员（spec「复盘设置」）：保存后从下一次生成起生效 */
@Service
@RequiredArgsConstructor
public class ReviewSettingService {

    private final ReviewSettingMapper settingMapper;
    private final ReviewMemberMapper memberMapper;
    private final UserBasicMapper userMapper;
    private final DepartmentMapper departmentMapper;
    private final LogService logService;

    public ReviewParams params() {
        return ReviewParams.of(row());
    }

    private ReviewSettingDO row() {
        return settingMapper.selectOne(new LambdaQueryWrapper<ReviewSettingDO>().isNull(ReviewSettingDO::getDeletedAt).last("LIMIT 1"));
    }

    public List<ReviewMemberDO> members() {
        return memberMapper.selectList(new LambdaQueryWrapper<ReviewMemberDO>().isNull(ReviewMemberDO::getDeletedAt)
                .orderByAsc(ReviewMemberDO::getMode).orderByAsc(ReviewMemberDO::getId));
    }

    public ReviewSettingVO get() {
        ReviewParams p = params();
        ReviewSettingDO row = row();
        Map<Long, ReviewMemberDO> members = members().stream()
                .collect(Collectors.toMap(ReviewMemberDO::getUserId, m -> m, (a, b) -> a));
        Map<Integer, String> depts = departmentMapper.selectList(new LambdaQueryWrapper<DepartmentDO>()
                        .select(DepartmentDO::getId, DepartmentDO::getName).isNull(DepartmentDO::getDeletedAt)
                        .eq(DepartmentDO::getTenantId, tenantId()))
                .stream().collect(Collectors.toMap(DepartmentDO::getId, DepartmentDO::getName));
        ReviewSettingVO vo = new ReviewSettingVO();
        vo.setCutoffTime(p.cutoff().toString());
        vo.setReviewDays(p.days());
        vo.setQuoteThreshold(p.quoteThreshold());
        vo.setThresholdCurrency(ReviewConstants.THRESHOLD_CURRENCY);
        vo.setQuoteIdleDays(p.quoteIdleDays());
        vo.setPiIdleDays(p.piIdleDays());
        vo.setObserveDays(p.observeDays());
        vo.setChatReviewTo(row == null ? ReviewConstants.REVIEW_TO_HOST : row.getChatReviewTo());
        vo.setUsers(activeUsers().stream().map(u -> {
            ReviewMemberDO m = members.get(u.getId().longValue());
            return new ReviewSettingVO.User(u.getId().longValue(), u.getName(), depts.getOrDefault(u.getDeptId(), ""),
                    m == null ? 0 : m.getMode(), m != null && m.getFocusOn() == 1);
        }).toList());
        return vo;
    }

    private List<UserBasicDO> activeUsers() {
        return userMapper.selectList(new LambdaQueryWrapper<UserBasicDO>().eq(UserBasicDO::getTenantId, tenantId())
                .eq(UserBasicDO::getStatus, 1).orderByAsc(UserBasicDO::getDeptId).orderByAsc(UserBasicDO::getId));
    }

    @Transactional(rollbackFor = Exception.class)
    public void save(ReviewRequests.Setting req) {
        Map<Long, String> users = activeUsers().stream().collect(Collectors.toMap(u -> u.getId().longValue(), UserBasicDO::getName));
        Map<Long, ReviewRequests.Member> wanted = new LinkedHashMap<>();
        for (ReviewRequests.Member m : req.members()) {
            if (!users.containsKey(m.userId())) {
                throw new BizException("参加人员里有已停用或不存在的账号，请刷新后再选");
            }
            if (wanted.put(m.userId(), m) != null) {
                throw new BizException("同一个人只能选一种参加方式");
            }
        }
        Map<String, Object> before = describe();
        saveRow(req);
        saveMembers(wanted);
        logService.recordOperateLog(ReviewConstants.MENU, "修改复盘设置", before, describe());
    }

    private void saveRow(ReviewRequests.Setting req) {
        ReviewSettingDO s = row();
        boolean fresh = s == null;
        if (fresh) {
            s = new ReviewSettingDO();
            s.setTenantId(tenantId());
            s.setThresholdCurrency(ReviewConstants.THRESHOLD_CURRENCY);
        }
        s.setCutoffTime(req.cutoffTime());
        s.setReviewDays(req.reviewDays().stream().distinct().sorted().map(String::valueOf).collect(Collectors.joining(",")));
        s.setQuoteThreshold(req.quoteThreshold().setScale(2, RoundingMode.HALF_UP));
        s.setQuoteIdleDays(req.quoteIdleDays());
        s.setPiIdleDays(req.piIdleDays());
        s.setObserveDays(req.observeDays());
        // 旧页面不带这一项时保持原来的设置
        s.setChatReviewTo(req.chatReviewTo() != null ? req.chatReviewTo()
                : fresh ? ReviewConstants.REVIEW_TO_HOST : s.getChatReviewTo());
        if (fresh) {
            settingMapper.insert(s);
        } else {
            settingMapper.updateById(s);
        }
    }

    /** 移出的软删除；再加入的新写一行，加入时间从现在算。「今天重点」每次打开都重新记时间 */
    private void saveMembers(Map<Long, ReviewRequests.Member> wanted) {
        LocalDateTime now = LocalDateTime.now().withNano(0);
        Map<Long, ReviewMemberDO> current = members().stream()
                .collect(Collectors.toMap(ReviewMemberDO::getUserId, m -> m, (a, b) -> a, LinkedHashMap::new));
        current.forEach((user, m) -> {
            ReviewRequests.Member w = wanted.get(user);
            if (w == null) {
                memberMapper.update(null, new LambdaUpdateWrapper<ReviewMemberDO>().eq(ReviewMemberDO::getId, m.getId())
                        .set(ReviewMemberDO::getDeletedAt, now).set(ReviewMemberDO::getUpdateTime, now));
                return;
            }
            boolean on = m.getFocusOn() == 1;
            boolean wantOn = w.focusOn() == null ? on : w.focusOn();
            if (!Objects.equals(w.mode(), m.getMode()) || wantOn != on) {
                m.setMode(w.mode());
                m.setFocusOn(wantOn ? 1 : 0);
                if (wantOn && !on) {
                    m.setFocusSince(now);
                }
                memberMapper.updateById(m);
            }
        });
        wanted.forEach((user, w) -> {
            if (!current.containsKey(user)) {
                boolean on = Boolean.TRUE.equals(w.focusOn());
                ReviewMemberDO m = new ReviewMemberDO();
                m.setTenantId(tenantId());
                m.setUserId(user);
                m.setMode(w.mode());
                m.setJoinedAt(now);
                m.setFocusOn(on ? 1 : 0);
                m.setFocusSince(on ? now : null);
                memberMapper.insert(m);
            }
        });
    }

    private Map<String, Object> describe() {
        ReviewParams p = params();
        List<ReviewMemberDO> members = members();
        Map<Long, String> names = names(members.stream().map(ReviewMemberDO::getUserId).toList());
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("截止时间", p.cutoff().toString());
        m.put("复盘日", p.daysText());
        m.put("报价金额门槛", ReviewConstants.THRESHOLD_CURRENCY + " " + p.quoteThreshold().toPlainString());
        m.put("报价没跟进天数", p.quoteIdleDays());
        m.put("PI 没跟进天数", p.piIdleDays());
        m.put("新商机观察天数", p.observeDays());
        m.put("参加复盘", join(members, names, ReviewConstants.MODE_JOIN));
        m.put("单独看", join(members, names, ReviewConstants.MODE_SEPARATE));
        m.put("今天重点", members.stream().filter(x -> x.getFocusOn() == 1).map(x -> names.getOrDefault(x.getUserId(), "—"))
                .collect(Collectors.joining("、")));
        ReviewSettingDO row = row();
        m.put("点评给谁看", row != null && row.getChatReviewTo() == ReviewConstants.REVIEW_TO_SALES ? "也给业务员" : "只给负责人");
        return m;
    }

    private static String join(List<ReviewMemberDO> members, Map<Long, String> names, int mode) {
        return members.stream().filter(m -> m.getMode() == mode).map(m -> names.getOrDefault(m.getUserId(), "—"))
                .collect(Collectors.joining("、"));
    }

    public Map<Long, String> names(List<Long> ids) {
        List<Integer> keys = ids.stream().filter(i -> i != null && i > 0).map(Long::intValue).distinct().toList();
        return keys.isEmpty() ? Map.of() : userMapper.selectBatchIds(keys).stream()
                .collect(Collectors.toMap(u -> u.getId().longValue(), UserBasicDO::getName));
    }

    private static Integer tenantId() {
        return TenantContext.getTenantId();
    }
}
