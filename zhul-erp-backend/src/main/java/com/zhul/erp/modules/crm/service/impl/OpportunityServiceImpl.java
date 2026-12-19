package com.zhul.erp.modules.crm.service.impl;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.zhul.erp.common.utils.MigratedGuard;
import com.zhul.erp.common.constants.DictTypes;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.common.result.StatusCounts;
import com.zhul.erp.framework.security.DataScope;
import com.zhul.erp.framework.security.DataScopeResolver;
import com.zhul.erp.framework.storage.FileStorageService;
import com.zhul.erp.framework.storage.FileStorageService.FileLink;
import com.zhul.erp.framework.storage.StorageArea;
import com.zhul.erp.framework.storage.UploadRules;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.aitask.translation.ContactNameTranslations;
import com.zhul.erp.modules.crm.constants.OpportunityConstants;
import com.zhul.erp.modules.crm.dto.ChangeStageRequest;
import com.zhul.erp.modules.crm.dto.CloseOpportunityRequest;
import com.zhul.erp.modules.crm.dto.OpportunityAttachmentRequest;
import com.zhul.erp.modules.crm.dto.OpportunityAttachmentVO;
import com.zhul.erp.modules.crm.dto.OpportunityDetailVO;
import com.zhul.erp.modules.crm.dto.OpportunityPageQuery;
import com.zhul.erp.modules.crm.dto.OpportunityStageVO;
import com.zhul.erp.modules.crm.dto.OpportunityStatRow;
import com.zhul.erp.modules.crm.dto.OpportunityStatsVO;
import com.zhul.erp.modules.crm.dto.OpportunitySummaryVO;
import com.zhul.erp.modules.crm.dto.OpportunityUploadVO;
import com.zhul.erp.modules.crm.dto.OpportunityVO;
import com.zhul.erp.modules.crm.dto.RegisterOpportunityRequest;
import com.zhul.erp.modules.crm.dto.StageLogVO;
import com.zhul.erp.modules.crm.dto.UpdateOpportunityRequest;
import com.zhul.erp.modules.crm.entity.OpportunityAttachmentDO;
import com.zhul.erp.modules.crm.entity.OpportunityDO;
import com.zhul.erp.modules.crm.entity.OpportunityStageDO;
import com.zhul.erp.modules.crm.entity.OpportunityStageLogDO;
import com.zhul.erp.modules.crm.repository.OpportunityAttachmentMapper;
import com.zhul.erp.modules.crm.repository.OpportunityMapper;
import com.zhul.erp.modules.crm.repository.OpportunityStageLogMapper;
import com.zhul.erp.modules.crm.service.OpportunityService;
import com.zhul.erp.modules.crm.support.OpportunityStageRules;
import com.zhul.erp.modules.masterdata.dto.CustomerLeadCommand;
import com.zhul.erp.modules.system.service.BusinessUnitService;
import com.zhul.erp.modules.system.service.LogService;
import com.zhul.erp.modules.masterdata.entity.CustomerDO;
import com.zhul.erp.modules.masterdata.repository.CustomerMapper;
import com.zhul.erp.modules.masterdata.service.CustomerService;
import com.zhul.erp.modules.masterdata.support.AliLevels;
import com.zhul.erp.modules.system.entity.UserBasicDO;
import com.zhul.erp.modules.system.repository.UserBasicMapper;
import com.zhul.erp.modules.system.service.DictItemService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

@lombok.extern.slf4j.Slf4j
@Service
@RequiredArgsConstructor
public class OpportunityServiceImpl implements OpportunityService {

    private static final DateTimeFormatter CODE_DATE = DateTimeFormatter.ofPattern("yyyyMMdd");
    /** 关键词先匹配客户，最多取这么多个客户再过滤商机 */
    private static final int KEYWORD_CUSTOMER_LIMIT = 500;

    private final BusinessUnitService businessUnitService;
    private final OpportunityMapper opportunityMapper;
    private final LogService logService;
    private final OpportunityStageLogMapper logMapper;
    private final OpportunityAttachmentMapper attachmentMapper;
    private final OpportunityStageRules stageRules;
    private final CustomerService customerService;
    private final CustomerMapper customerMapper;
    private final UserBasicMapper userBasicMapper;
    private final DataScopeResolver dataScopeResolver;
    private final FileStorageService fileStorage;
    private final DictItemService dictItemService;
    private final ContactNameTranslations contactNameTranslations;
    private final com.zhul.erp.modules.crm.followup.support.FollowupSync followupSync;
    private final com.zhul.erp.modules.system.notification.support.Notifier notifier;
    private final org.springframework.transaction.support.TransactionTemplate tx;
    private final com.zhul.erp.modules.crm.followup.support.FollowupSettings followupSettings;

    // ---------------------------------------------------------------- 阶段配置

    @Override
    public List<OpportunityStageVO> stages() {
        return stageRules.load().byCode().values().stream().map(s -> {
            OpportunityStageVO vo = new OpportunityStageVO();
            vo.setCode(s.getCode());
            vo.setName(s.getName());
            vo.setCategory(s.getCategory());
            vo.setCountsAsValid(Objects.equals(s.getCountsAsValid(), 1));
            vo.setSortOrder(s.getSortOrder());
            return vo;
        }).toList();
    }

    // ---------------------------------------------------------------- 登记 / 编辑

    @Override
    @Transactional(rollbackFor = Exception.class)
    public Long register(RegisterOpportunityRequest req) {
        return register(req, null);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public Long registerFromLead(RegisterOpportunityRequest req, Long ownerId) {
        return register(req, ownerId);
    }

    /** ownerId 为空时负责人取登记人 */
    private Long register(RegisterOpportunityRequest req, Long ownerId) {
        int tenantId = currentTenantId();
        DataScope scope = dataScopeResolver.current();
        OpportunityStageRules.Stages stages = stageRules.load();
        // 查重在客户服务里做（客户是查重对象）；命中时直接抛 CUSTOMER_DUPLICATE
        Long customerId = customerService.createLead(new CustomerLeadCommand(req.getCustomerName(),
                req.getContactName().trim(), req.getCountry(), req.getSourceChannel(), req.getAliLevel(), req.getEmail(),
                req.getWhatsapp(), req.getPhone(), req.getWebsite(), req.getAddress(), req.getBusinessUnitId(), ownerId));

        OpportunityDO o = new OpportunityDO();
        o.setTenantId(tenantId);
        o.setOpportunityCode(nextCode(tenantId));
        o.setCustomerId(customerId);
        o.setBusinessUnitId(businessUnitService.unitOfCustomer(customerId));
        o.setSourceChannel(req.getSourceChannel());
        o.setAliLevel(aliLevel(req.getSourceChannel(), req.getAliLevel()));
        o.setFirstContactDate(req.getFirstContactDate());
        o.setOwnerId(ownerId != null ? ownerId : scope.selfId() != null ? scope.selfId() : 0L);
        o.setStageCode(stages.first());
        o.setStageChangedAt(LocalDateTime.now());
        o.setReopenStageCode("");
        o.setCloseReason(0);
        o.setCloseNote("");
        o.setReachedValid(stages.countsAsValid(stages.first()) ? 1 : 0);
        o.setDemandSummary(text(req.getDemandSummary()));
        opportunityMapper.insert(o);
        log(o, "", o.getStageCode(), OpportunityConstants.ACTION_REGISTER, 0, "");
        if (req.getAttachments() != null) {
            mergeAttachments(o, req.getAttachments());
        }
        // 填了客户名称的由客户服务按公司名翻译；没填的才把联系人名音译成客户中文名称
        if (req.getCustomerName() == null || req.getCustomerName().isBlank()) {
            contactNameTranslations.submit(customerId, req.getContactName(), scope.selfId());
        }
        followupSync.customerChanged(customerId);
        return o.getId();
    }

    @Override
    public OpportunityDO createForCustomer(Long customerId, LocalDate firstContactDate, String demandSummary, Long ownerId) {
        int tenantId = currentTenantId();
        CustomerDO c = customerMapper.selectById(customerId);
        if (c == null || c.getDeletedAt() != null) {
            throw new BizException("客户不存在或已删除");
        }
        OpportunityDO active = opportunityMapper.selectOne(new LambdaQueryWrapper<OpportunityDO>()
                .eq(OpportunityDO::getCustomerId, customerId)
                .isNull(OpportunityDO::getClosedAt)
                .isNull(OpportunityDO::getDeletedAt)
                .last("LIMIT 1"));
        if (active != null) {
            java.util.Map<String, Object> detail = new java.util.LinkedHashMap<>();
            detail.put("opportunityId", active.getId());
            detail.put("opportunityCode", active.getOpportunityCode());
            throw BizException.of(OpportunityConstants.ERROR_ALREADY_ACTIVE,
                    "这个客户已有进行中的商机 " + active.getOpportunityCode() + "，请打开已有商机", detail);
        }
        OpportunityStageRules.Stages stages = stageRules.load();
        DataScope scope = dataScopeResolver.current();
        OpportunityDO o = new OpportunityDO();
        o.setTenantId(tenantId);
        o.setOpportunityCode(nextCode(tenantId));
        o.setCustomerId(customerId);
        o.setBusinessUnitId(businessUnitService.unitOfCustomer(customerId));
        o.setSourceChannel(OpportunityConstants.SOURCE_DEVELOP);
        o.setAliLevel("");
        o.setFirstContactDate(firstContactDate == null ? LocalDate.now() : firstContactDate);
        if (ownerId != null && ownerId > 0 && !scope.canSee(ownerId)) {
            throw new BizException("负责人不在你的数据范围内");
        }
        o.setOwnerId(ownerId != null && ownerId > 0 ? ownerId : c.getOwnerId() != null && c.getOwnerId() > 0 ? c.getOwnerId()
                : scope.selfId() != null ? scope.selfId() : 0L);
        o.setStageCode(stages.first());
        o.setStageChangedAt(LocalDateTime.now());
        o.setReopenStageCode("");
        o.setCloseReason(0);
        o.setCloseNote("");
        o.setReachedValid(stages.countsAsValid(stages.first()) ? 1 : 0);
        o.setDemandSummary(text(demandSummary));
        opportunityMapper.insert(o);
        log(o, "", o.getStageCode(), OpportunityConstants.ACTION_REGISTER, 0, "登记商机（来自主动开发）");
        return o;
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void update(Long id, UpdateOpportunityRequest req) {
        OpportunityDO o = lockedInScope(id);
        o.setMigrated(0);
        if (!Objects.equals(req.getSourceChannel(), o.getSourceChannel())) {
            dictItemService.requireEnabledValue(DictTypes.SOURCE_CHANNEL, req.getSourceChannel(), "来源渠道不正确");
        }
        o.setSourceChannel(req.getSourceChannel());
        o.setAliLevel(aliLevel(req.getSourceChannel(), req.getAliLevel()));
        o.setFirstContactDate(req.getFirstContactDate());
        o.setDemandSummary(text(req.getDemandSummary()));
        // 只写基本信息，不写阶段与结束字段，避免覆盖并发的阶段流转（BUS-013）
        opportunityMapper.update(null, new com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper<OpportunityDO>()
                .set(OpportunityDO::getMigrated, 0)
                .set(OpportunityDO::getSourceChannel, o.getSourceChannel())
                .set(OpportunityDO::getAliLevel, o.getAliLevel())
                .set(OpportunityDO::getFirstContactDate, o.getFirstContactDate())
                .set(OpportunityDO::getDemandSummary, o.getDemandSummary())
                .set(OpportunityDO::getUpdateTime, LocalDateTime.now())
                .eq(OpportunityDO::getId, o.getId()));
        syncCustomerAliLevel(o);
        if (req.getAttachments() != null) {
            mergeAttachments(o, req.getAttachments());
        }
    }

    /** 阿里等级：只有阿里巴巴国际站渠道保存，其余渠道清空（与客户资料同一规则） */
    private static String aliLevel(Integer channel, String level) {
        return AliLevels.normalize(channel, level);
    }

    /** 修改商机的阿里等级时同步到客户资料（只在填了等级时同步，不清空客户上已有的等级） */
    private void syncCustomerAliLevel(OpportunityDO o) {
        if (!StringUtils.hasText(o.getAliLevel())) {
            return;
        }
        customerMapper.update(null, new com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper<CustomerDO>()
                .set(CustomerDO::getAliLevel, o.getAliLevel())
                .set(CustomerDO::getUpdateTime, LocalDateTime.now())
                .eq(CustomerDO::getId, o.getCustomerId())
                .eq(CustomerDO::getTenantId, o.getTenantId()));
    }

    // ---------------------------------------------------------------- 阶段流转

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void changeStage(Long id, ChangeStageRequest req) {
        OpportunityDO o = lockedInScope(id);
        o.setMigrated(0);
        OpportunityStageRules.Stages stages = stageRules.load();
        String to = req.getToStage().trim();
        stages.checkChange(o.getStageCode(), to);
        String from = o.getStageCode();
        moveTo(o, to, stages);
        opportunityMapper.updateById(o);
        log(o, from, to, OpportunityConstants.ACTION_CHANGE, 0, text(req.getNote()));
        followupSync.customerChanged(o.getCustomerId());
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void close(Long id, CloseOpportunityRequest req) {
        OpportunityDO o = lockedInScope(id);
        o.setMigrated(0);
        OpportunityStageRules.Stages stages = stageRules.load();
        String result = req.getResult().trim();
        stages.checkClose(o.getStageCode(), result, req.getReason());
        String from = o.getStageCode();
        int reason = req.getReason() == null ? 0 : req.getReason();
        o.setReopenStageCode(from);
        o.setCloseReason(reason);
        o.setCloseNote(text(req.getNote()));
        o.setClosedAt(LocalDateTime.now());
        moveTo(o, result, stages);
        opportunityMapper.updateById(o);
        log(o, from, result, OpportunityConstants.ACTION_CLOSE, reason, o.getCloseNote());
        // 结束商机是业务员的主动操作：跟进对象的处理与结束在同一事务内，出错整体回滚
        boolean lost = stages.get(result).getCategory() == OpportunityConstants.CATEGORY_LOST;
        followupSync.onOpportunityClosed(o.getCustomerId(), lost && Boolean.TRUE.equals(req.getNurture()), reason,
                req.getNurtureUntil(), o.getCloseNote());
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void delete(Long id) {
        remove(getInScope(id));
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void deleteFromLead(Long id) {
        OpportunityDO o = lockedRow(id);
        if (o != null && o.getDeletedAt() == null && Objects.equals(o.getTenantId(), currentTenantId())) {
            remove(o);
        }
    }

    private void remove(OpportunityDO o) {
        if (!opportunityMapper.selectLinkedInquiries(o.getTenantId(), o.getId()).isEmpty()) {
            throw new BizException("这条商机已有关联的询盘，不能删除");
        }
        opportunityMapper.update(null, new com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper<OpportunityDO>()
                .set(OpportunityDO::getDeletedAt, LocalDateTime.now())
                .set(OpportunityDO::getUpdateTime, LocalDateTime.now())
                .eq(OpportunityDO::getId, o.getId()));
        logService.recordOperateLog("商机", "删除商机", Map.of("opportunityCode", o.getOpportunityCode(),
                "customerId", String.valueOf(o.getCustomerId())), null);
        // 与登记、改阶段、结束一样随即同步，商机的跟进对象移出商机成交（BUS-055）
        followupSync.customerChanged(o.getCustomerId());
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void reopen(Long id) {
        OpportunityDO o = lockedInScope(id);
        o.setMigrated(0);
        OpportunityStageRules.Stages stages = stageRules.load();
        if (stages.isActive(o.getStageCode())) {
            throw new BizException("商机还在进行中，不需要重新打开");
        }
        String from = o.getStageCode();
        String to = stages.isActive(o.getReopenStageCode()) ? o.getReopenStageCode() : stages.first();
        o.setReopenStageCode("");
        o.setCloseReason(0);
        o.setCloseNote("");
        o.setClosedAt(null);
        // 重新打开后从今天重新算 20 天，否则首次接触早的商机当晚又会被自动结束
        o.setAutoCloseFrom(LocalDate.now());
        moveTo(o, to, stages);
        opportunityMapper.updateById(o);
        log(o, from, to, OpportunityConstants.ACTION_REOPEN, 0, "");
        followupSync.customerChanged(o.getCustomerId());
    }

    /**
     * 历史迁移的商机可以照常跟进：一经修改、推进、结束、重新打开或从它创建询盘，就成为普通商机（清除迁移标记），
     * 见 openspec migrate-feishu-history「迁移数据只读」。
     */
    private void clearMigrated(OpportunityDO o) {
        if (Objects.equals(o.getMigrated(), 1)) {
            opportunityMapper.update(null, new com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper<OpportunityDO>()
                    .set(OpportunityDO::getMigrated, 0)
                    .set(OpportunityDO::getUpdateTime, LocalDateTime.now())
                    .eq(OpportunityDO::getId, o.getId()));
        }
    }

    /** 切换阶段；进入计为有效的阶段时记下「曾有效」，之后不会再清掉 */
    private static void moveTo(OpportunityDO o, String to, OpportunityStageRules.Stages stages) {
        o.setStageCode(to);
        o.setStageChangedAt(LocalDateTime.now());
        if (stages.countsAsValid(to)) {
            o.setReachedValid(1);
        }
    }

    private void log(OpportunityDO o, String from, String to, int action, int reason, String note) {
        log(o, from, to, action, reason, note, false);
    }

    /** system 为 true 时记为系统自动推进（操作人显示「系统」） */
    private void log(OpportunityDO o, String from, String to, int action, int reason, String note, boolean system) {
        OpportunityStageLogDO row = new OpportunityStageLogDO();
        if (system) {
            row.setCreateBy(OpportunityConstants.OPERATOR_SYSTEM);
            row.setUpdateBy(OpportunityConstants.OPERATOR_SYSTEM);
        }
        row.setTenantId(o.getTenantId());
        row.setOpportunityId(o.getId());
        row.setFromStage(from);
        row.setToStage(to);
        row.setAction(action);
        row.setReason(reason);
        row.setNote(note);
        logMapper.insert(row);
    }

    // ---------------------------------------------------------------- 查询

    @Override
    public PageResult<OpportunityVO> page(OpportunityPageQuery q) {
        OpportunityStageRules.Stages stages = stageRules.load();
        List<Long> customerIds = StringUtils.hasText(q.getKeyword())
                ? customerIdsMatching(q.getKeyword().trim()) : List.of();
        List<String> active = stages.byCode().values().stream()
                .filter(s -> s.getCategory() == OpportunityConstants.CATEGORY_ACTIVE).map(OpportunityStageDO::getCode).toList();
        // 阶段下拉的数量（阶段编码 → 条数）：除阶段外的同一组条件（UI-139 第 7 批）
        Map<String, Long> counts = new HashMap<>(StatusCounts.of(opportunityMapper, filtered(q, customerIds),
                OpportunityDO::getStageCode));
        // 整组合计，口径同下面 ACTIVE / CLOSED 的筛选：已结束 = 不在进行中阶段，含阶段配置里已删除的历史阶段
        long activeCount = active.stream().mapToLong(c -> counts.getOrDefault(c, 0L)).sum();
        long allCount = counts.values().stream().mapToLong(Long::longValue).sum();
        counts.put("ACTIVE", activeCount);
        counts.put("CLOSED", allCount - activeCount);
        LambdaQueryWrapper<OpportunityDO> w = filtered(q, customerIds);
        if (StringUtils.hasText(q.getStage())) {
            switch (q.getStage()) {
                case "ACTIVE" -> w.in(OpportunityDO::getStageCode, active);
                case "CLOSED" -> w.notIn(OpportunityDO::getStageCode, active);
                case OpportunityConstants.STAGE_PENDING_REASON -> w.notIn(OpportunityDO::getStageCode, active)
                        .eq(OpportunityDO::getCloseReason, OpportunityConstants.REASON_AUTO_CLOSED);
                default -> w.eq(OpportunityDO::getStageCode, q.getStage());
            }
        }
        w.orderByDesc(OpportunityDO::getUpdateTime).orderByDesc(OpportunityDO::getId);
        Page<OpportunityDO> page = opportunityMapper.selectPage(new Page<>(q.getPage(), q.getPageSize()), w);
        return PageResult.of(page.getTotal(), toVos(page.getRecords(), stages)).withStatusCounts(counts);
    }

    /** 商机列表除阶段外的条件（列表与阶段数量共用）；customerIds 是关键词命中的客户 */
    private LambdaQueryWrapper<OpportunityDO> filtered(OpportunityPageQuery q, List<Long> customerIds) {
        LambdaQueryWrapper<OpportunityDO> w = scoped();
        if (StringUtils.hasText(q.getKeyword())) {
            // 商机编号，或客户（编号、名称、联系人、邮箱、WhatsApp）匹配（audit UI-103）
            String kw = q.getKeyword().trim();
            w.and(x -> x.like(OpportunityDO::getOpportunityCode, kw)
                    .or(!customerIds.isEmpty(), y -> y.in(OpportunityDO::getCustomerId, customerIds)));
        }
        return w.eq(q.getSourceChannel() != null, OpportunityDO::getSourceChannel, q.getSourceChannel())
                .eq(q.getOwnerId() != null, OpportunityDO::getOwnerId, q.getOwnerId())
                .ge(q.getFrom() != null, OpportunityDO::getFirstContactDate, q.getFrom())
                .le(q.getTo() != null, OpportunityDO::getFirstContactDate, q.getTo());
    }

    @Override
    public OpportunitySummaryVO summary() {
        LocalDate today = LocalDate.now();
        LocalDate weekStart = today.with(DayOfWeek.MONDAY);
        LocalDate monthStart = today.withDayOfMonth(1);
        OpportunityStageRules.Stages stages = stageRules.load();
        OpportunitySummaryVO vo = new OpportunitySummaryVO();
        vo.setTodayNew(count(scoped().eq(OpportunityDO::getFirstContactDate, today)));
        vo.setTodayInvalid(count(scoped().eq(OpportunityDO::getFirstContactDate, today)
                .eq(OpportunityDO::getStageCode, OpportunityConstants.STAGE_INVALID)));
        vo.setWeekNew(count(scoped().between(OpportunityDO::getFirstContactDate, weekStart, today)));
        vo.setLastWeekNew(count(scoped().between(OpportunityDO::getFirstContactDate, weekStart.minusWeeks(1),
                weekStart.minusDays(1))));
        String first = stages.first();
        vo.setFirstStageStale(count(scoped().eq(OpportunityDO::getStageCode, first)
                .lt(OpportunityDO::getStageChangedAt, LocalDateTime.now().minusDays(OpportunityConstants.STALE_DAYS))));
        vo.setMonthNew(count(scoped().between(OpportunityDO::getFirstContactDate, monthStart, today)));
        vo.setMonthValid(count(scoped().between(OpportunityDO::getFirstContactDate, monthStart, today)
                .eq(OpportunityDO::getReachedValid, 1)));
        vo.setPendingReason(count(scoped().eq(OpportunityDO::getCloseReason, OpportunityConstants.REASON_AUTO_CLOSED)
                .notIn(OpportunityDO::getStageCode, stages.byCode().values().stream()
                        .filter(x -> x.getCategory() == OpportunityConstants.CATEGORY_ACTIVE).map(OpportunityStageDO::getCode).toList())));
        return vo;
    }

    @Override
    public OpportunityDetailVO detail(Long id) {
        OpportunityDO o = getInScope(id);
        OpportunityStageRules.Stages stages = stageRules.load();
        CustomerDO c = customerMapper.selectById(o.getCustomerId());
        OpportunityDetailVO vo = new OpportunityDetailVO();
        fill(vo, o, c, ownerNames(List.of(o.getOwnerId())), stages);
        if (c != null) {
            vo.setCustomerCode(c.getCustomerCode());
            vo.setContactName(c.getContactName());
            vo.setEmail(c.getContactEmail());
            vo.setWhatsapp(c.getWhatsapp());
            vo.setPhone(c.getContactPhone());
            vo.setWebsite(c.getWebsite());
        }
        vo.setReopenStageCode(o.getReopenStageCode());
        vo.setCloseReason(o.getCloseReason());
        vo.setCloseReasonLabel(OpportunityStageRules.Stages.reasonLabel(o.getCloseReason()));
        vo.setCloseNote(o.getCloseNote());
        vo.setAttachments(activeAttachments(o.getId()).stream().map(OpportunityServiceImpl::toAttachmentVo).toList());
        vo.setStageLogs(logMapper.selectList(new LambdaQueryWrapper<OpportunityStageLogDO>()
                        .eq(OpportunityStageLogDO::getOpportunityId, o.getId())
                        .orderByDesc(OpportunityStageLogDO::getId))
                .stream().map(l -> toLogVo(l, stages)).toList());
        vo.setInquiries(opportunityMapper.selectLinkedInquiries(o.getTenantId(), o.getId()));
        // 输单转培育的默认提醒天数：与结束时后端实际取的租户参数一致（UI-068）
        vo.setNurtureDefaultDays(followupSettings.params(o.getTenantId()).nurtureDefaultDays());
        return vo;
    }

    @Override
    public OpportunityStatsVO stats(LocalDate from, LocalDate to, String groupBy) {
        if (from == null || to == null || from.isAfter(to)) {
            throw new BizException("请选择正确的日期范围");
        }
        if (ChronoUnit.DAYS.between(from, to) >= OpportunityConstants.STATS_MAX_DAYS) {
            throw new BizException("统计范围最长 " + OpportunityConstants.STATS_MAX_DAYS + " 天");
        }
        LambdaQueryWrapper<OpportunityDO> w = scoped().between(OpportunityDO::getFirstContactDate, from, to);
        String by = groupBy == null ? "channel" : groupBy;
        List<OpportunityStatRow> rows;
        Function<String, String> labeler;
        switch (by) {
            case "channel" -> {
                rows = opportunityMapper.statsByChannel(w);
                Map<Integer, String> sourceLabels = dictItemService.intLabels(DictTypes.SOURCE_CHANNEL);
                labeler = k -> sourceLabels.getOrDefault(Integer.valueOf(k), "未设置");
            }
            case "owner" -> {
                rows = opportunityMapper.statsByOwner(w);
                Map<Long, String> names = ownerNames(rows.stream().map(r -> Long.valueOf(r.getGroupKey())).toList());
                labeler = k -> names.getOrDefault(Long.valueOf(k), "未分配");
            }
            case "date" -> {
                rows = opportunityMapper.statsByDate(w);
                labeler = k -> k;
            }
            default -> throw new BizException("不支持的分组方式");
        }
        OpportunityStatsVO vo = new OpportunityStatsVO();
        vo.setGroupBy(by);
        OpportunityStatsVO.Row sum = new OpportunityStatsVO.Row();
        sum.setKey("total");
        sum.setLabel("合计");
        List<OpportunityStatsVO.Row> out = new ArrayList<>(rows.size());
        for (OpportunityStatRow r : rows) {
            OpportunityStatsVO.Row row = new OpportunityStatsVO.Row();
            row.setKey(r.getGroupKey());
            row.setLabel(labeler.apply(r.getGroupKey()));
            row.setTotal(nz(r.getTotal()));
            row.setInvalid(nz(r.getInvalid()));
            row.setValid(nz(r.getValid()));
            row.setWon(nz(r.getWon()));
            row.setLost(nz(r.getLost()));
            out.add(row);
            sum.setTotal(sum.getTotal() + row.getTotal());
            sum.setInvalid(sum.getInvalid() + row.getInvalid());
            sum.setValid(sum.getValid() + row.getValid());
            sum.setWon(sum.getWon() + row.getWon());
            sum.setLost(sum.getLost() + row.getLost());
        }
        // 日期升序；渠道、业务员按新增数从多到少
        out.sort("date".equals(by) ? Comparator.comparing(OpportunityStatsVO.Row::getKey)
                : Comparator.comparingLong(OpportunityStatsVO.Row::getTotal).reversed());
        vo.setRows(out);
        vo.setSummary(sum);
        return vo;
    }

    // ---------------------------------------------------------------- 附件

    @Override
    public OpportunityUploadVO uploadAttachment(MultipartFile file) {
        FileStorageService.StoredFile f = fileStorage.store(StorageArea.OPPORTUNITY, currentTenantId(), file,
                OpportunityConstants.ATTACHMENT_EXTS, OpportunityConstants.ATTACHMENT_MAX_BYTES,
                OpportunityConstants.ATTACHMENT_TYPE_MESSAGE);
        OpportunityUploadVO vo = new OpportunityUploadVO();
        vo.setFileKey(f.fileKey());
        vo.setFileName(f.fileName());
        vo.setFileSize(f.fileSize());
        vo.setContentType(f.contentType());
        return vo;
    }

    @Override
    public AttachmentFile attachmentFile(Long id, Long attachmentId) {
        OpportunityDO o = getInScope(id);
        OpportunityAttachmentDO a = attachmentMapper.selectById(attachmentId);
        if (a == null || a.getDeletedAt() != null || !Objects.equals(a.getOpportunityId(), o.getId())) {
            throw new BizException("附件不存在");
        }
        return new AttachmentFile(a.getStorage(), a.getFileKey(), a.getFileName(), a.getContentType());
    }

    @Override
    public FileLink attachmentLink(Long id, Long attachmentId, boolean download) {
        AttachmentFile f = attachmentFile(id, attachmentId);
        return fileStorage.link(f.storage(), f.fileKey(), f.fileName(), download);
    }

    /** 按 id 合并：带 id 的保留，不带的按上传返回的 fileKey 新增，未出现的软删除 */
    private void mergeAttachments(OpportunityDO o, List<OpportunityAttachmentRequest> reqs) {
        if (reqs.size() > OpportunityConstants.MAX_ATTACHMENTS) {
            throw new BizException("每条商机最多 " + OpportunityConstants.MAX_ATTACHMENTS + " 个附件");
        }
        Map<Long, OpportunityAttachmentDO> existing = new HashMap<>(16);
        for (OpportunityAttachmentDO a : activeAttachments(o.getId())) {
            existing.put(a.getId(), a);
        }
        Set<Long> kept = new HashSet<>(16);
        for (OpportunityAttachmentRequest req : reqs) {
            if (req.getId() != null) {
                if (!existing.containsKey(req.getId()) || !kept.add(req.getId())) {
                    throw new BizException("附件不存在或已被删除，请刷新后重试");
                }
                continue;
            }
            String storage = fileStorage.locate(StorageArea.OPPORTUNITY, req.getFileKey(), o.getTenantId());
            OpportunityAttachmentDO a = new OpportunityAttachmentDO();
            a.setTenantId(o.getTenantId());
            a.setOpportunityId(o.getId());
            a.setFileKey(req.getFileKey());
            a.setStorage(storage);
            a.setFileName(UploadRules.cleanFileName(req.getFileName(), UploadRules.extOf(req.getFileKey())));
            a.setContentType(UploadRules.contentTypeOf(req.getFileKey()));
            a.setFileSize(fileStorage.storages().of(storage).size(false, req.getFileKey()));
            attachmentMapper.insert(a);
        }
        LocalDateTime now = LocalDateTime.now();
        for (OpportunityAttachmentDO a : existing.values()) {
            if (!kept.contains(a.getId())) {
                a.setDeletedAt(now);
                attachmentMapper.updateById(a);
            }
        }
    }

    private List<OpportunityAttachmentDO> activeAttachments(Long opportunityId) {
        return attachmentMapper.selectList(new LambdaQueryWrapper<OpportunityAttachmentDO>()
                .eq(OpportunityAttachmentDO::getOpportunityId, opportunityId)
                .isNull(OpportunityAttachmentDO::getDeletedAt)
                .orderByAsc(OpportunityAttachmentDO::getId));
    }

    // ---------------------------------------------------------------- 询盘关联

    @Override
    public Long customerIdOf(Long opportunityId) {
        return getInScope(opportunityId).getCustomerId();
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void onInquiryCreated(Long opportunityId, String inquiryCode) {
        inquiryCreated(lockedInScope(opportunityId), inquiryCode);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void onInquiryCreatedFromLead(Long opportunityId, String inquiryCode) {
        OpportunityDO o = lockedRow(opportunityId);
        if (o == null || o.getDeletedAt() != null || !Objects.equals(o.getTenantId(), currentTenantId())) {
            throw new BizException("商机不存在");
        }
        inquiryCreated(o, inquiryCode);
    }

    private void inquiryCreated(OpportunityDO o, String inquiryCode) {
        OpportunityStageRules.Stages stages = stageRules.load();
        if (!stages.isActive(o.getStageCode())) {
            throw new BizException("商机已结束，不能再创建询盘；老客户的新需求请在询盘单列表新建");
        }
        if (stages.countsAsValid(o.getStageCode())) {
            clearMigrated(o);
            return;
        }
        o.setMigrated(0);
        String from = o.getStageCode();
        String to = stages.firstValid().getCode();
        moveTo(o, to, stages);
        opportunityMapper.updateById(o);
        log(o, from, to, OpportunityConstants.ACTION_CHANGE, 0, "创建询盘单 " + inquiryCode + "，自动推进", true);
        followupSync.customerChanged(o.getCustomerId());
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void onQuoted(Long opportunityId, String quotationNo) {
        OpportunityDO o = opportunityId == null ? null : lockedRow(opportunityId);
        if (o == null || o.getDeletedAt() != null || !Objects.equals(o.getTenantId(), currentTenantId())) {
            return;
        }
        OpportunityStageRules.Stages stages = stageRules.load();
        OpportunityStageDO quoted = stages.byCode().get(OpportunityConstants.STAGE_QUOTED);
        if (quoted == null || !stages.isActive(o.getStageCode())
                || stages.get(o.getStageCode()).getSortOrder() >= quoted.getSortOrder()) {
            return;
        }
        o.setMigrated(0);
        String from = o.getStageCode();
        moveTo(o, quoted.getCode(), stages);
        opportunityMapper.updateById(o);
        log(o, from, quoted.getCode(), OpportunityConstants.ACTION_CHANGE, 0, "生成报价单 " + quotationNo + "，自动推进", true);
        followupSync.customerChanged(o.getCustomerId());
    }

    @Override
    public String autoAdvance(Long customerId, String toStage, String from, String note) {
        OpportunityStageRules.Stages stages = stageRules.load();
        OpportunityDO o = activeOf(customerId, stages);
        if (o == null || !stages.isActive(toStage)) {
            return null;
        }
        int cur = stages.orderOf(o.getStageCode());
        if (cur >= stages.orderOf(toStage) || (from != null && cur < stages.orderOf(from))) {
            return null;
        }
        String before = o.getStageCode();
        o.setMigrated(0);
        moveTo(o, toStage, stages);
        opportunityMapper.updateById(o);
        log(o, before, toStage, OpportunityConstants.ACTION_CHANGE, 0, note, true);
        return toStage;
    }

    @Override
    public Long autoWin(Long customerId, String source) {
        OpportunityStageRules.Stages stages = stageRules.load();
        OpportunityDO o = activeOf(customerId, stages);
        if (o == null) {
            o = autoClosedOf(customerId, stages);
        }
        if (o == null) {
            return null;
        }
        o.setMigrated(0);
        String last = stages.lastCode();
        if (!stages.isActive(o.getStageCode())) {
            // 超期自动结束、还没补原因的商机：客户付款说明其实成交了，按重新打开再赢单记录
            String closed = o.getStageCode();
            String back = stages.isActive(o.getReopenStageCode()) ? o.getReopenStageCode() : stages.first();
            moveTo(o, back, stages);
            log(o, closed, back, OpportunityConstants.ACTION_REOPEN, 0, source + " 收款到账，重新打开超期自动结束的商机", true);
        }
        if (!last.equals(o.getStageCode())) {
            String before = o.getStageCode();
            moveTo(o, last, stages);
            log(o, before, last, OpportunityConstants.ACTION_CHANGE, 0, source + " 收款到账，补记推进", true);
        }
        String won = stages.wonCode();
        o.setReopenStageCode(last);
        o.setCloseReason(0);
        o.setCloseNote("");
        o.setClosedAt(LocalDateTime.now());
        moveTo(o, won, stages);
        opportunityMapper.updateById(o);
        log(o, last, won, OpportunityConstants.ACTION_CLOSE, 0, source + " 收款到账，自动赢单", true);
        return o.getId();
    }

    /** 客户最近一条超期自动结束、还没补原因的商机（加锁）；没有返回 null */
    private OpportunityDO autoClosedOf(Long customerId, OpportunityStageRules.Stages stages) {
        if (customerId == null) {
            return null;
        }
        OpportunityDO found = opportunityMapper.selectList(new LambdaQueryWrapper<OpportunityDO>()
                        .eq(OpportunityDO::getCustomerId, customerId)
                        .in(OpportunityDO::getCloseReason, OpportunityConstants.REASON_AUTO_CLOSED,
                                OpportunityConstants.REASON_HISTORY_CLOSED)
                        .isNull(OpportunityDO::getDeletedAt)).stream()
                .filter(x -> !stages.isActive(x.getStageCode()))
                .max(java.util.Comparator.comparing(OpportunityDO::getId)).orElse(null);
        if (found == null) {
            return null;
        }
        OpportunityDO o = lockedRow(found.getId());
        return o != null && o.getDeletedAt() == null && !stages.isActive(o.getStageCode())
                && (Objects.equals(o.getCloseReason(), OpportunityConstants.REASON_AUTO_CLOSED)
                || Objects.equals(o.getCloseReason(), OpportunityConstants.REASON_HISTORY_CLOSED)) ? o : null;
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void fillReason(Long id, CloseOpportunityRequest req) {
        OpportunityDO o = lockedInScope(id);
        OpportunityStageRules.Stages stages = stageRules.load();
        if (stages.isActive(o.getStageCode()) || !Objects.equals(o.getCloseReason(), OpportunityConstants.REASON_AUTO_CLOSED)) {
            throw new BizException("这条商机不需要补原因，请刷新后再试");
        }
        OpportunityStageDO cur = stages.get(o.getStageCode());
        boolean lost = cur.getCategory() == OpportunityConstants.CATEGORY_LOST;
        Integer reason = req.getReason();
        if (reason == null || !(lost ? OpportunityConstants.LOST_REASONS : OpportunityConstants.INVALID_REASONS).containsKey(reason)) {
            throw new BizException(lost ? "请选择输单原因" : "请选择无效原因");
        }
        o.setMigrated(0);
        o.setCloseReason(reason);
        o.setCloseNote(text(req.getNote()));
        opportunityMapper.updateById(o);
        // 前后阶段相同的结束记录即「补填原因」，前端按此显示
        log(o, o.getStageCode(), o.getStageCode(), OpportunityConstants.ACTION_CLOSE, reason, o.getCloseNote());
        // 自动结束时跟进对象已转为培育：不再培育的关闭，继续培育的按新原因更新
        followupSync.onOpportunityClosed(o.getCustomerId(), lost && Boolean.TRUE.equals(req.getNurture()), reason,
                req.getNurtureUntil(), o.getCloseNote());
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void remindDue(LocalDate today) {
        OpportunityStageRules.Stages stages = stageRules.load();
        for (OpportunityDO o : opportunityMapper.selectList(new LambdaQueryWrapper<OpportunityDO>()
                .eq(OpportunityDO::getTenantId, currentTenantId())
                .and(clockOn(today.minusDays(OpportunityConstants.AUTO_CLOSE_REMIND_DAYS), true))
                .isNull(OpportunityDO::getDeletedAt))) {
            if (stages.isActive(o.getStageCode())) {
                notifier.send(com.zhul.erp.modules.system.notification.support.Notice.of(com.zhul.erp.modules.system.notification.constants.NotificationNode.OPPORTUNITY_DUE, o.getOpportunityCode(), "/crm/opportunities/" + o.getId())
                        .merge(o.getId()).ids(List.of(o.getId())).to(o.getOwnerId()));
            }
        }
    }

    @Override
    public int autoCloseDue(LocalDate today, LocalDate since) {
        OpportunityStageRules.Stages stages = stageRules.load();
        LambdaQueryWrapper<OpportunityDO> w = new LambdaQueryWrapper<OpportunityDO>()
                .eq(OpportunityDO::getTenantId, currentTenantId())
                .and(clockOn(today.minusDays(OpportunityConstants.AUTO_CLOSE_DAYS), false))
                .ge(since != null, OpportunityDO::getFirstContactDate, since)
                .isNull(OpportunityDO::getDeletedAt)
                .select(OpportunityDO::getId, OpportunityDO::getStageCode);
        int closed = 0;
        for (OpportunityDO x : opportunityMapper.selectList(w)) {
            if (!stages.isActive(x.getStageCode())) {
                continue;
            }
            try {
                if (Boolean.TRUE.equals(tx.execute(st -> autoCloseOne(x.getId(), today, stages)))) {
                    closed++;
                }
            } catch (RuntimeException e) {
                log.error("商机超期自动结束失败，opportunityId={}", x.getId(), e);
            }
        }
        return closed;
    }

    /** 起算日（重新打开过的从重新打开当天，否则从首次接触日）等于 {@code day}，或 {@code exact=false} 时不晚于它 */
    private static java.util.function.Consumer<LambdaQueryWrapper<OpportunityDO>> clockOn(LocalDate day, boolean exact) {
        return q -> {
            if (exact) {
                q.and(a -> a.isNull(OpportunityDO::getAutoCloseFrom).eq(OpportunityDO::getFirstContactDate, day))
                        .or().eq(OpportunityDO::getAutoCloseFrom, day);
            } else {
                q.and(a -> a.isNull(OpportunityDO::getAutoCloseFrom).le(OpportunityDO::getFirstContactDate, day))
                        .or().le(OpportunityDO::getAutoCloseFrom, day);
            }
        };
    }

    private static LocalDate clockOf(OpportunityDO o) {
        return o.getAutoCloseFrom() != null ? o.getAutoCloseFrom() : o.getFirstContactDate();
    }

    /**
     * 一条商机超期自动结束：到过有效阶段的记输单，没到过的记无效。起算 60 天内的原因「超期未确认」，进待补原因，
     * 客户的跟进对象转入培育；更早的历史商机原因「历史超期」，不用补原因，也不动客户的跟进状态。
     */
    private boolean autoCloseOne(Long id, LocalDate today, OpportunityStageRules.Stages stages) {
        OpportunityDO o = lockedRow(id);
        LocalDate clock = o == null ? null : clockOf(o);
        if (o == null || o.getDeletedAt() != null || !stages.isActive(o.getStageCode()) || clock == null
                || clock.plusDays(OpportunityConstants.AUTO_CLOSE_DAYS).isAfter(today)) {
            return false;
        }
        boolean history = clock.plusDays(OpportunityConstants.AUTO_CLOSE_HISTORY_DAYS).isBefore(today);
        int reason = history ? OpportunityConstants.REASON_HISTORY_CLOSED : OpportunityConstants.REASON_AUTO_CLOSED;
        String from = o.getStageCode();
        String result = stages.countsAsValid(from) || Objects.equals(o.getReachedValid(), 1)
                ? OpportunityConstants.STAGE_LOST : OpportunityConstants.STAGE_INVALID;
        String note = (o.getAutoCloseFrom() != null ? "重新打开（" + clock + "）后" : "首次接触 " + clock + " ")
                + "满 " + OpportunityConstants.AUTO_CLOSE_DAYS + " 天没有赢单或输单，系统自动结束"
                + (history ? "；超过 " + OpportunityConstants.AUTO_CLOSE_HISTORY_DAYS + " 天的历史商机，不用补原因" : "");
        o.setReopenStageCode(from);
        o.setCloseReason(reason);
        o.setCloseNote("");
        o.setClosedAt(LocalDateTime.now());
        moveTo(o, result, stages);
        opportunityMapper.updateById(o);
        log(o, from, result, OpportunityConstants.ACTION_CLOSE, reason, note, true);
        if (history) {
            followupSync.customerChanged(o.getCustomerId());
        } else {
            followupSync.onOpportunityClosed(o.getCustomerId(), true, 0, null, OpportunityConstants.REASON_AUTO_CLOSED_LABEL);
        }
        return true;
    }

    /** 客户进行中的商机（一个客户最多一条）；不按数据权限过滤，自动推进由单据事件触发 */
    private OpportunityDO activeOf(Long customerId, OpportunityStageRules.Stages stages) {
        if (customerId == null) {
            return null;
        }
        OpportunityDO found = opportunityMapper.selectList(new LambdaQueryWrapper<OpportunityDO>()
                        .eq(OpportunityDO::getCustomerId, customerId)
                        .isNull(OpportunityDO::getDeletedAt)).stream()
                .filter(x -> stages.isActive(x.getStageCode()))
                .max(java.util.Comparator.comparing(OpportunityDO::getId)).orElse(null);
        if (found == null) {
            return null;
        }
        // 锁住后按当前值重判，期间被别人结束或删除的不再处理
        OpportunityDO o = lockedRow(found.getId());
        return o != null && o.getDeletedAt() == null && stages.isActive(o.getStageCode()) ? o : null;
    }

    @Override
    public List<OpportunityDetailVO> activeOfCustomer(Long customerId) {
        if (customerId == null) {
            return List.of();
        }
        OpportunityStageRules.Stages stages = stageRules.load();
        List<OpportunityDO> rows = opportunityMapper.selectList(scoped()
                .eq(OpportunityDO::getCustomerId, customerId)
                .orderByDesc(OpportunityDO::getUpdateTime)
                .orderByDesc(OpportunityDO::getId)).stream()
                .filter(o -> stages.isActive(o.getStageCode())).toList();
        if (rows.isEmpty()) {
            return List.of();
        }
        CustomerDO c = customerMapper.selectById(customerId);
        Map<Long, String> owners = ownerNames(rows.stream().map(OpportunityDO::getOwnerId).toList());
        List<OpportunityDetailVO> out = new ArrayList<>(rows.size());
        for (OpportunityDO o : rows) {
            OpportunityDetailVO vo = new OpportunityDetailVO();
            fill(vo, o, c, owners, stages);
            vo.setAttachments(activeAttachments(o.getId()).stream().map(OpportunityServiceImpl::toAttachmentVo).toList());
            out.add(vo);
        }
        return out;
    }

    @Override
    public OpportunityVO findVisible(Long id) {
        OpportunityDO o = id == null ? null : opportunityMapper.selectById(id);
        if (o == null || o.getDeletedAt() != null || !Objects.equals(o.getTenantId(), currentTenantId())
                || !dataScopeResolver.current().canSee(o.getOwnerId())) {
            return null;
        }
        return toVos(List.of(o), stageRules.load()).get(0);
    }

    // ---------------------------------------------------------------- 工具

    /** 本租户、未删除、数据权限内的商机，否则抛「商机不存在」 */
    /** 行锁读取当前值（FOR UPDATE 读最新提交，不受事务快照影响）；阶段流转与编辑都先锁再判断 */
    private OpportunityDO lockedRow(Long id) {
        return opportunityMapper.selectOne(new LambdaQueryWrapper<OpportunityDO>()
                .eq(OpportunityDO::getId, id).last("FOR UPDATE"));
    }

    private OpportunityDO lockedInScope(Long id) {
        OpportunityDO o = id == null ? null : lockedRow(id);
        if (o == null || o.getDeletedAt() != null || !Objects.equals(o.getTenantId(), currentTenantId())
                || !dataScopeResolver.current().canSee(o.getOwnerId())) {
            throw new BizException("商机不存在");
        }
        return o;
    }

    private OpportunityDO getInScope(Long id) {
        OpportunityDO o = id == null ? null : opportunityMapper.selectById(id);
        if (o == null || o.getDeletedAt() != null || !Objects.equals(o.getTenantId(), currentTenantId())
                || !dataScopeResolver.current().canSee(o.getOwnerId())) {
            throw new BizException("商机不存在");
        }
        return o;
    }

    /** 本租户、未删除、数据权限内 */
    private LambdaQueryWrapper<OpportunityDO> scoped() {
        LambdaQueryWrapper<OpportunityDO> w = new LambdaQueryWrapper<OpportunityDO>()
                .eq(OpportunityDO::getTenantId, currentTenantId())
                .isNull(OpportunityDO::getDeletedAt);
        return dataScopeResolver.current().apply(w, OpportunityDO::getOwnerId);
    }

    private long count(LambdaQueryWrapper<OpportunityDO> w) {
        Long n = opportunityMapper.selectCount(w);
        return n == null ? 0 : n;
    }

    private List<Long> customerIdsMatching(String kw) {
        return customerMapper.selectList(new LambdaQueryWrapper<CustomerDO>()
                        .select(CustomerDO::getId)
                        .eq(CustomerDO::getTenantId, currentTenantId())
                        .isNull(CustomerDO::getDeletedAt)
                        .and(x -> x.like(CustomerDO::getCustomerCode, kw).or().like(CustomerDO::getName, kw)
                                .or().like(CustomerDO::getContactName, kw)
                                .or().like(CustomerDO::getContactEmail, kw).or().like(CustomerDO::getWhatsapp, kw))
                        .last("LIMIT " + KEYWORD_CUSTOMER_LIMIT))
                .stream().map(CustomerDO::getId).toList();
    }

    private String nextCode(int tenantId) {
        String prefix = OpportunityConstants.CODE_PREFIX + LocalDate.now().format(CODE_DATE);
        Integer max = opportunityMapper.selectMaxSequenceByPrefix(tenantId, prefix);
        return prefix + String.format("%03d", (max == null ? 0 : max) + 1);
    }

    private List<OpportunityVO> toVos(List<OpportunityDO> list, OpportunityStageRules.Stages stages) {
        if (list.isEmpty()) {
            return List.of();
        }
        Map<Long, CustomerDO> customers = customerMapper.selectBatchIds(
                list.stream().map(OpportunityDO::getCustomerId).collect(Collectors.toSet()))
                .stream().collect(Collectors.toMap(CustomerDO::getId, Function.identity()));
        Map<Long, String> owners = ownerNames(list.stream().map(OpportunityDO::getOwnerId).toList());
        List<OpportunityVO> out = new ArrayList<>(list.size());
        for (OpportunityDO o : list) {
            OpportunityVO vo = new OpportunityVO();
            fill(vo, o, customers.get(o.getCustomerId()), owners, stages);
            out.add(vo);
        }
        return out;
    }

    private static void fill(OpportunityVO vo, OpportunityDO o, CustomerDO c, Map<Long, String> owners,
                             OpportunityStageRules.Stages stages) {
        vo.setId(o.getId());
        vo.setMigrated(MigratedGuard.isMigrated(o.getMigrated()));
        vo.setOpportunityCode(o.getOpportunityCode());
        vo.setCustomerId(o.getCustomerId());
        if (c != null) {
            boolean missing = !StringUtils.hasText(c.getName());
            vo.setCustomerName(missing ? c.getContactName() : c.getName());
            vo.setCustomerNameMissing(missing);
            vo.setCustomerContact(com.zhul.erp.modules.inquiry.support.InquiryLookups.contactName(c));
            vo.setCountry(c.getCountry());
        }
        vo.setSourceChannel(o.getSourceChannel());
        vo.setAliLevel(o.getAliLevel());
        vo.setFirstContactDate(o.getFirstContactDate());
        vo.setOwnerId(o.getOwnerId());
        vo.setOwnerName(owners.get(o.getOwnerId()));
        vo.setStageCode(o.getStageCode());
        OpportunityStageDO s = stages.byCode().get(o.getStageCode());
        vo.setStageName(s != null ? s.getName() : o.getStageCode());
        vo.setStageCategory(s != null ? s.getCategory() : null);
        vo.setDemandSummary(o.getDemandSummary());
        vo.setCloseReason(o.getCloseReason());
        vo.setCloseReasonLabel(OpportunityStageRules.Stages.reasonLabel(o.getCloseReason()));
        vo.setClosedAt(o.getClosedAt());
        boolean active = stages.isActive(o.getStageCode());
        vo.setPendingReason(!active && Objects.equals(o.getCloseReason(), OpportunityConstants.REASON_AUTO_CLOSED));
        vo.setAutoCloseOn(active && clockOf(o) != null
                ? clockOf(o).plusDays(OpportunityConstants.AUTO_CLOSE_DAYS) : null);
        vo.setCreateTime(o.getCreateTime());
        vo.setCreateBy(o.getCreateBy());
        vo.setUpdateTime(o.getUpdateTime());
        vo.setUpdateBy(o.getUpdateBy());
    }

    private static OpportunityAttachmentVO toAttachmentVo(OpportunityAttachmentDO a) {
        OpportunityAttachmentVO vo = new OpportunityAttachmentVO();
        vo.setId(a.getId());
        vo.setFileName(a.getFileName());
        vo.setFileSize(a.getFileSize());
        vo.setContentType(a.getContentType());
        vo.setCreateBy(a.getCreateBy());
        vo.setCreateTime(a.getCreateTime());
        return vo;
    }

    private static StageLogVO toLogVo(OpportunityStageLogDO l, OpportunityStageRules.Stages stages) {
        StageLogVO vo = new StageLogVO();
        vo.setId(l.getId());
        vo.setAction(l.getAction());
        vo.setFromStage(l.getFromStage());
        vo.setFromStageName(StringUtils.hasText(l.getFromStage()) ? stages.nameOf(l.getFromStage()) : "");
        vo.setToStage(l.getToStage());
        vo.setToStageName(stages.nameOf(l.getToStage()));
        vo.setReason(l.getReason());
        vo.setReasonLabel(OpportunityStageRules.Stages.reasonLabel(l.getReason()));
        vo.setNote(l.getNote());
        vo.setOperator(l.getCreateBy());
        vo.setCreateTime(l.getCreateTime());
        return vo;
    }

    private Map<Long, String> ownerNames(Collection<Long> ownerIds) {
        Set<Integer> ids = ownerIds.stream().filter(i -> i != null && i > 0).map(Long::intValue).collect(Collectors.toSet());
        Map<Long, String> names = new HashMap<>(ids.size() * 2 + 1);
        if (!ids.isEmpty()) {
            for (UserBasicDO u : userBasicMapper.selectBatchIds(ids)) {
                names.put(u.getId().longValue(), u.getName());
            }
        }
        return names;
    }

    private static long nz(Long v) {
        return v == null ? 0 : v;
    }

    private static String text(String v) {
        return v == null ? "" : v.trim();
    }

    private int currentTenantId() {
        Integer tenantId = TenantContext.getTenantId();
        return tenantId != null ? tenantId : 0;
    }
}
