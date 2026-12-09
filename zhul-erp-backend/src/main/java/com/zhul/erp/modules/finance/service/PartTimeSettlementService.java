package com.zhul.erp.modules.finance.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.zhul.erp.common.utils.MoneyText;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.common.result.StatusCounts;
import com.zhul.erp.modules.attachment.service.AttachmentService;
import com.zhul.erp.modules.finance.constants.FinanceConstants;
import com.zhul.erp.modules.finance.dto.ExpenseVO;
import com.zhul.erp.modules.finance.dto.PartTimeDailyVO;
import com.zhul.erp.modules.finance.dto.PartTimePayeeVO;
import com.zhul.erp.modules.finance.dto.PartTimePendingVO;
import com.zhul.erp.modules.finance.dto.PartTimePieceVO;
import com.zhul.erp.modules.finance.dto.PartTimeSettlementVO;
import com.zhul.erp.modules.finance.dto.SaveExpenseRequest;
import com.zhul.erp.modules.finance.dto.SettlePartTimeRequest;
import com.zhul.erp.modules.finance.entity.PartTimePieceDO;
import com.zhul.erp.modules.finance.entity.PartTimeSettlementDO;
import com.zhul.erp.modules.finance.repository.PartTimePieceMapper;
import com.zhul.erp.modules.finance.repository.PartTimeSettlementMapper;
import com.zhul.erp.modules.inquiry.customerinquiry.entity.CustomerInquiryDO;
import com.zhul.erp.modules.inquiry.customerinquiry.repository.CustomerInquiryMapper;
import com.zhul.erp.modules.inquiry.sourcing.entity.SourcingTaskDO;
import com.zhul.erp.modules.inquiry.sourcing.repository.SourcingTaskMapper;
import com.zhul.erp.modules.inquiry.support.CurrentUserResolver;
import com.zhul.erp.modules.inquiry.support.InquiryLookups;
import com.zhul.erp.modules.sales.support.PiStore;
import com.zhul.erp.modules.system.constants.DocumentType;
import com.zhul.erp.modules.system.doclog.DocLogs;
import com.zhul.erp.modules.system.doclog.DocRefVO;
import com.zhul.erp.modules.system.entity.BankAccountDO;
import com.zhul.erp.modules.system.repository.BankAccountMapper;
import com.zhul.erp.modules.system.service.DocumentNumberService;
import com.zhul.erp.modules.system.service.LogService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * 兼职结算（spec finance/part-time-settlement）：待结算按人汇总、每日件数、按人结算到截止日并生成私对私费用单、作废。
 * 事务边界：结算时锁住这个兼职截止日及之前未结算的计件，与结算单、费用单、私对私付款在同一事务；作废同理。
 * 金额：各件单价（人民币，两位）直接相加，不再舍入。
 */
@Service
@RequiredArgsConstructor
public class PartTimeSettlementService {

    private static final String MENU = "兼职结算";
    private static final String CNY = "CNY";
    private static final String CATEGORY_SALARY = "SALARY";
    private static final int MAX_PAGE_SIZE = 200;
    private static final DateTimeFormatter MD = DateTimeFormatter.ofPattern("MM-dd");

    private final PartTimePieceMapper pieceMapper;
    private final PartTimeSettlementMapper settlementMapper;
    private final SourcingTaskMapper taskMapper;
    private final CustomerInquiryMapper inquiryMapper;
    private final BankAccountMapper bankAccountMapper;
    private final ExpenseService expenseService;
    private final com.zhul.erp.modules.finance.repository.ExpenseMapper expenseMapper;
    private final com.zhul.erp.modules.system.repository.UserBasicMapper userBasicMapper;
    private final AttachmentService attachments;
    private final DocumentNumberService documentNumberService;
    private final DocLogs docLogs;
    private final LogService logService;
    private final InquiryLookups lookups;
    private final CurrentUserResolver currentUser;

    // ---------------------------------------------------------------- 待结算与每日

    /** 待结算：未结算的计件按人汇总，可按兼职、审核通过日期筛选；件数多的在前 */
    public List<PartTimePendingVO> pending(Long userId, LocalDate from, LocalDate to) {
        List<PartTimePieceDO> pieces = pieceMapper.selectList(pieces(userId, from, to).isNull(PartTimePieceDO::getSettlementId));
        Map<Long, List<PartTimePieceDO>> byUser = pieces.stream().collect(Collectors.groupingBy(PartTimePieceDO::getUserId,
                LinkedHashMap::new, Collectors.toList()));
        Map<Long, String> names = lookups.userNames(byUser.keySet());
        Map<Long, PartTimeSettlementDO> last = lastSettlements(byUser.keySet());
        List<PartTimePendingVO> out = new ArrayList<>(byUser.size());
        byUser.forEach((uid, list) -> {
            PartTimePendingVO vo = new PartTimePendingVO();
            vo.setUserId(uid);
            vo.setUserName(names.getOrDefault(uid, ""));
            vo.setPieceCount(list.size());
            vo.setAmount(sum(list));
            vo.setFirstDate(list.stream().map(PartTimePieceDO::getApprovedDate).min(Comparator.naturalOrder()).orElse(null));
            vo.setLastDate(list.stream().map(PartTimePieceDO::getApprovedDate).max(Comparator.naturalOrder()).orElse(null));
            PartTimeSettlementDO s = last.get(uid);
            if (s != null) {
                vo.setLastSettlementId(s.getId());
                vo.setLastSettleNo(s.getSettleNo());
                vo.setLastPayDate(s.getPayDate());
                vo.setLastAmount(s.getAmount());
            }
            out.add(vo);
        });
        out.sort(Comparator.comparing(PartTimePendingVO::getPieceCount).reversed());
        return out;
    }

    /** 一个兼职的计件（待结算的，或某张结算单的），审核通过日期从近到远 */
    public PageResult<PartTimePieceVO> pieceList(Long userId, Long settlementId, LocalDate from, LocalDate to, Integer page, Integer pageSize) {
        if (userId == null && settlementId == null) {
            throw new BizException("请选择兼职");
        }
        LambdaQueryWrapper<PartTimePieceDO> w = pieces(userId, from, to);
        if (settlementId != null) {
            w.eq(PartTimePieceDO::getSettlementId, settlementId);
        } else {
            w.isNull(PartTimePieceDO::getSettlementId);
        }
        w.orderByDesc(PartTimePieceDO::getApprovedDate).orderByDesc(PartTimePieceDO::getId);
        int size = pageSize == null ? 20 : Math.min(Math.max(pageSize, 1), MAX_PAGE_SIZE);
        Page<PartTimePieceDO> p = pieceMapper.selectPage(new Page<>(page == null ? 1 : Math.max(page, 1), size), w);
        return PageResult.of(p.getTotal(), toPieceVos(p.getRecords()));
    }

    /** 每日：日期范围内（默认近 7 天）各人每天的件数与金额，含已结算的 */
    public PartTimeDailyVO daily(Long userId, LocalDate from, LocalDate to) {
        LocalDate end = to == null ? LocalDate.now() : to;
        LocalDate start = from == null ? end.minusDays(6) : from;
        if (start.isBefore(end.minusDays(92))) {
            throw new BizException("每日视图一次最多查 93 天");
        }
        List<PartTimePieceDO> list = pieceMapper.selectList(pieces(userId, start, end));
        Map<Long, String> names = lookups.userNames(list.stream().map(PartTimePieceDO::getUserId).distinct().toList());
        Map<Long, List<PartTimePieceDO>> byUser = list.stream().collect(Collectors.groupingBy(PartTimePieceDO::getUserId));
        PartTimeDailyVO vo = new PartTimeDailyVO();
        vo.setPeople(byUser.entrySet().stream()
                .sorted(Comparator.comparing((Map.Entry<Long, List<PartTimePieceDO>> e) -> e.getValue().size()).reversed())
                .map(e -> {
                    PartTimeDailyVO.Person person = new PartTimeDailyVO.Person();
                    person.setUserId(e.getKey());
                    person.setUserName(names.getOrDefault(e.getKey(), ""));
                    return person;
                }).toList());
        Map<LocalDate, List<PartTimePieceDO>> byDate = list.stream().collect(Collectors.groupingBy(PartTimePieceDO::getApprovedDate));
        vo.setRows(byDate.entrySet().stream().sorted(Map.Entry.<LocalDate, List<PartTimePieceDO>>comparingByKey().reversed())
                .map(e -> {
                    PartTimeDailyVO.Row row = new PartTimeDailyVO.Row();
                    row.setDate(e.getKey());
                    row.setCells(cellsByUser(e.getValue()));
                    row.setTotal(cell(e.getValue()));
                    return row;
                }).toList());
        vo.setTotals(cellsByUser(list));
        vo.setTotal(cell(list));
        return vo;
    }

    // ---------------------------------------------------------------- 结算

    /** 下次结算带出的对方收款信息：这个兼职最近一张有效结算单；没有时为空 */
    public PartTimePayeeVO lastPayee(Long userId) {
        PartTimeSettlementDO s = lastSettlements(List.of(userId)).get(userId);
        if (s == null) {
            return null;
        }
        PartTimePayeeVO vo = new PartTimePayeeVO();
        vo.setSettleNo(s.getSettleNo());
        vo.setBankAccountId(s.getBankAccountId() == null ? null : s.getBankAccountId().longValue());
        vo.setPayeeChannel(s.getPayeeChannel());
        vo.setPayeeAccountName(s.getPayeeAccountName());
        vo.setPayeeAccountNo(s.getPayeeAccountNo());
        return vo;
    }

    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public PartTimeSettlementVO settle(SettlePartTimeRequest req) {
        LocalDate today = LocalDate.now();
        if (req.getCutoff().isAfter(today)) {
            throw new BizException("结算日期不能晚于今天");
        }
        if (req.getPayDate().isAfter(today)) {
            throw new BizException("付款日期不能晚于今天");
        }
        if (!ExpenseService.PAYEE_CHANNELS.containsKey(req.getPayeeChannel())) {
            throw new BizException("请选择对方收款方式");
        }
        String userName = lookups.userNames(List.of(req.getUserId())).getOrDefault(req.getUserId(), "");
        // 锁住这个兼职截止日及之前未结算的计件：两人同时结算时，后到的等前一个提交后看到的是剩下的，件数对不上就拒绝
        List<PartTimePieceDO> locked = pieceMapper.selectList(new LambdaQueryWrapper<PartTimePieceDO>()
                .eq(PartTimePieceDO::getTenantId, PiStore.tenantId())
                .eq(PartTimePieceDO::getUserId, req.getUserId())
                .isNull(PartTimePieceDO::getSettlementId)
                .le(PartTimePieceDO::getApprovedDate, req.getCutoff())
                .isNull(PartTimePieceDO::getDeletedAt)
                .orderByAsc(PartTimePieceDO::getId)
                .last("FOR UPDATE"));
        BigDecimal amount = sum(locked);
        if (locked.size() != req.getExpectedCount() || amount.compareTo(req.getExpectedAmount()) != 0) {
            PartTimeSettlementDO other = lastSettlements(List.of(req.getUserId())).get(req.getUserId());
            if (other != null && locked.size() < req.getExpectedCount()) {
                throw new BizException(userName + " 有计件已被 " + other.getSettleNo() + " 结算，请刷新后再试");
            }
            throw new BizException(userName + " 的待结算计件有变化（现在 " + locked.size() + " 件 "
                    + MoneyText.of(CNY, amount) + "），请刷新后再试");
        }
        if (locked.isEmpty()) {
            throw new BizException("没有待结算的计件");
        }
        BankAccountDO bank = bankAccountMapper.selectById(req.getBankAccountId());
        if (bank == null || !Objects.equals(bank.getTenantId(), PiStore.tenantId())
                || !com.zhul.erp.modules.system.service.BankAccountService.isPersonal(bank)) {
            throw new BizException("我方付款账户请选择个人账户");
        }
        PartTimeSettlementDO s = new PartTimeSettlementDO();
        s.setTenantId(PiStore.tenantId());
        s.setSettleNo(documentNumberService.next(DocumentType.JZ));
        s.setUserId(req.getUserId());
        s.setPeriodFrom(locked.stream().map(PartTimePieceDO::getApprovedDate).min(Comparator.naturalOrder()).orElse(req.getCutoff()));
        s.setPeriodTo(req.getCutoff());
        s.setPieceCount(locked.size());
        s.setCurrencyCode(CNY);
        s.setAmount(amount);
        s.setAmountCny(amount);
        s.setPayDate(req.getPayDate());
        s.setBankAccountId(bank.getId());
        s.setPayeeChannel(req.getPayeeChannel());
        s.setPayeeAccountName(req.getPayeeAccountName().trim());
        s.setPayeeAccountNo(req.getPayeeAccountNo().replace(" ", "").trim());
        s.setStatus(FinanceConstants.FE_VALID);
        s.setVoidReason("");
        s.setRemark(req.getRemark() == null ? "" : req.getRemark().trim());
        s.setOperatorId(currentUser.resolve());
        settlementMapper.insert(s);
        // 转账凭证挂在结算单上，费用单（及私对私付款）复制一份
        attachments.sync(AttachmentService.PART_TIME_SETTLEMENT, s.getId(), req.getAttachmentIds());
        for (PartTimePieceDO p : locked) {
            p.setSettlementId(s.getId());
            pieceMapper.updateById(p);
        }
        ExpenseVO expense = expenseService.createForPartTime(expenseRequest(s, userName), s.getId());
        s.setExpenseId(expense.getId());
        settlementMapper.updateById(s);
        docLogs.add(DocumentType.JZ, s.getId(), "结算", s.getPieceCount() + " 件 " + MoneyText.of("CNY", amount)
                + "（" + s.getPeriodFrom() + " ～ " + s.getPeriodTo() + "），生成费用单 " + expense.getExpenseNo());
        logService.recordOperateLog(MENU, "兼职结算", null, Map.of("settleNo", s.getSettleNo(), "user", userName,
                "pieces", s.getPieceCount(), "amount", "CNY " + amount.toPlainString(), "expenseNo", expense.getExpenseNo()));
        return detail(s.getId());
    }

    /** 生成的费用单：人员工资、公共、私对私、收款方为兼职本人，不分摊到订单 */
    private SaveExpenseRequest expenseRequest(PartTimeSettlementDO s, String userName) {
        SaveExpenseRequest e = new SaveExpenseRequest();
        String name = "兼职询价计件 " + userName + " " + s.getPeriodFrom().format(MD) + "～" + s.getPeriodTo().format(MD);
        e.setName(name.length() > 64 ? name.substring(0, 64) : name);
        e.setCategory(CATEGORY_SALARY);
        e.setAmortizeMonths(1);
        e.setOccurDate(s.getPayDate());
        e.setPayeeType(FinanceConstants.PAYEE_OTHER);
        e.setPayeeName(StringUtils.hasText(userName) ? userName : s.getPayeeAccountName());
        e.setCurrencyCode(CNY);
        e.setAmount(s.getAmount());
        e.setMethod(FinanceConstants.METHOD_PRIVATE);
        e.setBankAccountId(s.getBankAccountId().longValue());
        e.setPayeeChannel(s.getPayeeChannel());
        e.setPayeeAccountName(s.getPayeeAccountName());
        e.setPayeeAccountNo(s.getPayeeAccountNo());
        e.setRemark("由兼职结算单 " + s.getSettleNo() + " 生成：" + s.getPieceCount() + " 件");
        e.setBusinessUnitId(null);
        return e;
    }

    // ---------------------------------------------------------------- 结算单

    public PageResult<PartTimeSettlementVO> page(String keyword, Integer status, LocalDate payFrom, LocalDate payTo,
                                                 Integer page, Integer pageSize) {
        List<Long> users = StringUtils.hasText(keyword) ? usersNamed(keyword.trim()) : List.of();
        // 状态下拉的数量：除状态外的同一组条件（UI-139 第 7 批）
        Map<Integer, Long> counts = StatusCounts.of(settlementMapper, filtered(keyword, payFrom, payTo, users),
                PartTimeSettlementDO::getStatus);
        LambdaQueryWrapper<PartTimeSettlementDO> w = filtered(keyword, payFrom, payTo, users);
        if (status != null) {
            w.eq(PartTimeSettlementDO::getStatus, status);
        }
        w.orderByDesc(PartTimeSettlementDO::getUpdateTime).orderByDesc(PartTimeSettlementDO::getId);
        int size = pageSize == null ? 20 : Math.min(Math.max(pageSize, 1), MAX_PAGE_SIZE);
        Page<PartTimeSettlementDO> p = settlementMapper.selectPage(new Page<>(page == null ? 1 : Math.max(page, 1), size), w);
        return PageResult.of(p.getTotal(), toVos(p.getRecords())).withStatusCounts(counts);
    }

    /** 结算单列表除状态外的条件（列表与状态数量共用）；users 是姓名命中关键词的兼职 */
    private LambdaQueryWrapper<PartTimeSettlementDO> filtered(String keyword, LocalDate payFrom, LocalDate payTo,
                                                              List<Long> users) {
        LambdaQueryWrapper<PartTimeSettlementDO> w = new LambdaQueryWrapper<PartTimeSettlementDO>()
                .eq(PartTimeSettlementDO::getTenantId, PiStore.tenantId())
                .isNull(PartTimeSettlementDO::getDeletedAt);
        if (payFrom != null) {
            w.ge(PartTimeSettlementDO::getPayDate, payFrom);
        }
        if (payTo != null) {
            w.le(PartTimeSettlementDO::getPayDate, payTo);
        }
        if (StringUtils.hasText(keyword)) {
            String kw = keyword.trim();
            w.and(x -> {
                x.like(PartTimeSettlementDO::getSettleNo, kw);
                if (!users.isEmpty()) {
                    x.or().in(PartTimeSettlementDO::getUserId, users);
                }
            });
        }
        return w;
    }

    /** 姓名包含关键词的用户（最多 200 个） */
    private List<Long> usersNamed(String kw) {
        return userBasicMapper.selectList(new LambdaQueryWrapper<com.zhul.erp.modules.system.entity.UserBasicDO>()
                        .select(com.zhul.erp.modules.system.entity.UserBasicDO::getId)
                        .like(com.zhul.erp.modules.system.entity.UserBasicDO::getName, kw)
                        .last("LIMIT 200"))
                .stream().map(u -> u.getId().longValue()).toList();
    }

    public PartTimeSettlementVO detail(Long id) {
        PartTimeSettlementDO s = require(id);
        PartTimeSettlementVO vo = toVos(List.of(s)).get(0);
        vo.setPieces(toPieceVos(pieceMapper.selectList(new LambdaQueryWrapper<PartTimePieceDO>()
                .eq(PartTimePieceDO::getTenantId, PiStore.tenantId())
                .eq(PartTimePieceDO::getSettlementId, s.getId())
                .isNull(PartTimePieceDO::getDeletedAt)
                .orderByDesc(PartTimePieceDO::getApprovedDate).orderByDesc(PartTimePieceDO::getId))));
        vo.setAttachments(attachments.listOf(AttachmentService.PART_TIME_SETTLEMENT, s.getId()));
        List<DocRefVO> related = new ArrayList<>();
        if (s.getExpenseId() != null) {
            ExpenseVO e = expenseService.detail(s.getExpenseId());
            vo.setExpenseNo(e.getExpenseNo());
            vo.setPaymentId(e.getPaymentId());
            vo.setPaymentNo(e.getPaymentNo());
            related.add(new DocRefVO(DocumentType.FE.name(), e.getId(), e.getExpenseNo(), e.getStatus(), null));
            if (e.getPaymentId() != null) {
                related.add(new DocRefVO(DocumentType.PY.name(), e.getPaymentId(), e.getPaymentNo(), null, null));
            }
        }
        vo.setRelated(related);
        vo.setLogs(docLogs.list(DocumentType.JZ, s.getId()));
        return vo;
    }

    /** 作废：私对私付款须先在付款单里作废；作废时费用单随之作废，计件回到待结算 */
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public PartTimeSettlementVO voidSettlement(Long id, String reason) {
        String why = reason == null ? "" : reason.trim();
        if (why.isEmpty()) {
            throw new BizException("请填写作废原因");
        }
        require(id);
        PartTimeSettlementDO s = settlementMapper.selectOne(new LambdaQueryWrapper<PartTimeSettlementDO>()
                .eq(PartTimeSettlementDO::getId, id).last("FOR UPDATE"));
        if (!Objects.equals(s.getStatus(), FinanceConstants.FE_VALID)) {
            throw new BizException("兼职结算单已作废");
        }
        if (s.getExpenseId() != null) {
            ExpenseVO e = expenseService.detail(s.getExpenseId());
            if (e.getPaymentId() != null) {
                throw new BizException("请先在付款单里作废这笔私对私付款（" + e.getPaymentNo() + "）");
            }
            if (!Objects.equals(e.getStatus(), FinanceConstants.FE_VOID)) {
                expenseService.voidForPartTime(s.getExpenseId(), "兼职结算单 " + s.getSettleNo() + " 作废：" + why);
            }
        }
        List<PartTimePieceDO> pieces = pieceMapper.selectList(new LambdaQueryWrapper<PartTimePieceDO>()
                .eq(PartTimePieceDO::getTenantId, PiStore.tenantId())
                .eq(PartTimePieceDO::getSettlementId, s.getId()));
        for (PartTimePieceDO p : pieces) {
            p.setSettlementId(null);
            pieceMapper.updateById(p);
        }
        s.setStatus(FinanceConstants.FE_VOID);
        s.setVoidReason(why.length() > 200 ? why.substring(0, 200) : why);
        settlementMapper.updateById(s);
        docLogs.add(DocumentType.JZ, s.getId(), "作废", why + "；" + pieces.size() + " 件回到待结算");
        logService.recordOperateLog(MENU, "作废兼职结算单", Map.of("settleNo", s.getSettleNo(), "status", "有效"),
                Map.of("settleNo", s.getSettleNo(), "status", "已作废", "reason", why));
        return detail(id);
    }

    @Transactional(rollbackFor = Exception.class)
    public PartTimeSettlementVO remark(Long id, String remark) {
        PartTimeSettlementDO s = requireValid(id);
        String r = remark == null ? "" : remark.trim();
        if (r.length() > 500) {
            throw new BizException("备注不能超过 500 字");
        }
        s.setRemark(r);
        settlementMapper.updateById(s);
        docLogs.add(DocumentType.JZ, id, "修改备注", r.isEmpty() ? "清空备注" : r);
        return detail(id);
    }

    @Transactional(rollbackFor = Exception.class)
    public PartTimeSettlementVO attach(Long id, List<Long> ids) {
        requireValid(id);
        attachments.attach(AttachmentService.PART_TIME_SETTLEMENT, id, ids);
        docLogs.add(DocumentType.JZ, id, "上传附件", (ids == null ? 0 : ids.size()) + " 个");
        return detail(id);
    }

    @Transactional(rollbackFor = Exception.class)
    public PartTimeSettlementVO removeAttachment(Long id, Long attachmentId) {
        requireValid(id);
        List<Long> keep = attachments.listOf(AttachmentService.PART_TIME_SETTLEMENT, id).stream()
                .map(a -> a.getId()).filter(x -> !Objects.equals(x, attachmentId)).toList();
        attachments.sync(AttachmentService.PART_TIME_SETTLEMENT, id, keep);
        docLogs.add(DocumentType.JZ, id, "删除附件", "");
        return detail(id);
    }

    // ---------------------------------------------------------------- 工具

    private PartTimeSettlementDO require(Long id) {
        PartTimeSettlementDO s = id == null ? null : settlementMapper.selectById(id);
        if (s == null || s.getDeletedAt() != null || !Objects.equals(s.getTenantId(), PiStore.tenantId())) {
            throw new BizException("兼职结算单不存在");
        }
        return s;
    }

    private PartTimeSettlementDO requireValid(Long id) {
        PartTimeSettlementDO s = require(id);
        if (!Objects.equals(s.getStatus(), FinanceConstants.FE_VALID)) {
            throw new BizException("兼职结算单已作废，只能查看");
        }
        return s;
    }

    private LambdaQueryWrapper<PartTimePieceDO> pieces(Long userId, LocalDate from, LocalDate to) {
        LambdaQueryWrapper<PartTimePieceDO> w = new LambdaQueryWrapper<PartTimePieceDO>()
                .eq(PartTimePieceDO::getTenantId, PiStore.tenantId())
                .isNull(PartTimePieceDO::getDeletedAt);
        if (userId != null) {
            w.eq(PartTimePieceDO::getUserId, userId);
        }
        if (from != null) {
            w.ge(PartTimePieceDO::getApprovedDate, from);
        }
        if (to != null) {
            w.le(PartTimePieceDO::getApprovedDate, to);
        }
        return w;
    }

    /** 每个兼职最近一张有效结算单 */
    private Map<Long, PartTimeSettlementDO> lastSettlements(Collection<Long> userIds) {
        if (userIds.isEmpty()) {
            return Map.of();
        }
        Map<Long, PartTimeSettlementDO> out = new HashMap<>();
        settlementMapper.selectList(new LambdaQueryWrapper<PartTimeSettlementDO>()
                        .eq(PartTimeSettlementDO::getTenantId, PiStore.tenantId())
                        .in(PartTimeSettlementDO::getUserId, userIds)
                        .eq(PartTimeSettlementDO::getStatus, FinanceConstants.FE_VALID)
                        .isNull(PartTimeSettlementDO::getDeletedAt)
                        .orderByDesc(PartTimeSettlementDO::getId))
                .forEach(s -> out.putIfAbsent(s.getUserId(), s));
        return out;
    }

    private List<PartTimeSettlementVO> toVos(List<PartTimeSettlementDO> rows) {
        if (rows.isEmpty()) {
            return List.of();
        }
        Map<Long, String> names = lookups.userNames(rows.stream()
                .flatMap(s -> java.util.stream.Stream.of(s.getUserId(), s.getOperatorId())).filter(Objects::nonNull).distinct().toList());
        Map<Integer, BankAccountDO> banks = bankAccountMapper.selectBatchIds(rows.stream().map(PartTimeSettlementDO::getBankAccountId)
                .filter(Objects::nonNull).distinct().toList()).stream().collect(Collectors.toMap(BankAccountDO::getId, Function.identity()));
        List<Long> expenseIds = rows.stream().map(PartTimeSettlementDO::getExpenseId).filter(Objects::nonNull).distinct().toList();
        Map<Long, String> expenseNos = expenseIds.isEmpty() ? Map.of() : expenseMapper.selectBatchIds(expenseIds).stream()
                .collect(Collectors.toMap(com.zhul.erp.modules.finance.entity.ExpenseDO::getId,
                        com.zhul.erp.modules.finance.entity.ExpenseDO::getExpenseNo));
        return rows.stream().map(s -> {
            PartTimeSettlementVO vo = new PartTimeSettlementVO();
            vo.setId(s.getId());
            vo.setSettleNo(s.getSettleNo());
            vo.setUserId(s.getUserId());
            vo.setUserName(names.getOrDefault(s.getUserId(), ""));
            vo.setPeriodFrom(s.getPeriodFrom());
            vo.setPeriodTo(s.getPeriodTo());
            vo.setPieceCount(s.getPieceCount());
            vo.setCurrencyCode(s.getCurrencyCode());
            vo.setAmount(s.getAmount());
            vo.setPayDate(s.getPayDate());
            vo.setBankAccountId(s.getBankAccountId());
            BankAccountDO b = banks.get(s.getBankAccountId());
            vo.setBankAccountName(b == null ? null : b.getBankName() + (StringUtils.hasText(b.getAccountName()) ? " · " + b.getAccountName() : "")
                    + " " + mask(b.getAccountNo()) + "（对私）");
            vo.setPayeeChannel(s.getPayeeChannel());
            vo.setPayeeChannelName(ExpenseService.PAYEE_CHANNELS.get(s.getPayeeChannel()));
            vo.setPayeeAccountName(s.getPayeeAccountName());
            vo.setPayeeAccountNoMasked(mask(s.getPayeeAccountNo()));
            vo.setExpenseId(s.getExpenseId());
            vo.setExpenseNo(s.getExpenseId() == null ? null : expenseNos.get(s.getExpenseId()));
            vo.setStatus(s.getStatus());
            vo.setVoidReason(s.getVoidReason());
            vo.setRemark(s.getRemark());
            vo.setOperatorName(names.get(s.getOperatorId()));
            vo.setCreateTime(s.getCreateTime());
            vo.setCreateBy(s.getCreateBy());
            vo.setUpdateTime(s.getUpdateTime());
            vo.setUpdateBy(s.getUpdateBy());
            return vo;
        }).toList();
    }

    private List<PartTimePieceVO> toPieceVos(List<PartTimePieceDO> rows) {
        if (rows.isEmpty()) {
            return List.of();
        }
        Map<Long, SourcingTaskDO> tasks = taskMapper.selectBatchIds(rows.stream().map(PartTimePieceDO::getTaskId).distinct().toList())
                .stream().collect(Collectors.toMap(SourcingTaskDO::getId, Function.identity()));
        List<Long> inquiryIds = rows.stream().map(PartTimePieceDO::getCustomerInquiryId).filter(x -> x != null && x > 0).distinct().toList();
        Map<Long, String> codes = inquiryIds.isEmpty() ? Map.of() : inquiryMapper.selectBatchIds(inquiryIds).stream()
                .collect(Collectors.toMap(CustomerInquiryDO::getId, CustomerInquiryDO::getInquiryCode));
        return rows.stream().map(p -> {
            PartTimePieceVO vo = new PartTimePieceVO();
            vo.setId(p.getId());
            vo.setApprovedDate(p.getApprovedDate());
            vo.setTaskId(p.getTaskId());
            SourcingTaskDO t = tasks.get(p.getTaskId());
            if (t != null) {
                vo.setTaskCode(t.getTaskCode());
                vo.setBrand(t.getBrand());
                vo.setCategory(t.getCategory());
                vo.setItemCount(t.getItemCount());
            }
            vo.setInquiryId(p.getCustomerInquiryId());
            vo.setInquiryCode(codes.get(p.getCustomerInquiryId()));
            vo.setUnitPrice(p.getUnitPrice());
            vo.setSettlementId(p.getSettlementId());
            return vo;
        }).toList();
    }

    private static Map<Long, PartTimeDailyVO.Cell> cellsByUser(List<PartTimePieceDO> list) {
        Map<Long, PartTimeDailyVO.Cell> out = new LinkedHashMap<>();
        list.stream().collect(Collectors.groupingBy(PartTimePieceDO::getUserId)).forEach((k, v) -> out.put(k, cell(v)));
        return out;
    }

    private static PartTimeDailyVO.Cell cell(List<PartTimePieceDO> list) {
        PartTimeDailyVO.Cell c = new PartTimeDailyVO.Cell();
        c.setCount(list.size());
        c.setAmount(sum(list));
        return c;
    }

    private static BigDecimal sum(List<PartTimePieceDO> list) {
        return list.stream().map(PartTimePieceDO::getUnitPrice).filter(Objects::nonNull).reduce(BigDecimal.ZERO, BigDecimal::add)
                .setScale(2, java.math.RoundingMode.HALF_UP);
    }

    /** 账号脱敏：长的留前 3 后 4，短的只留后 4 */
    static String mask(String no) {
        String n = no == null ? "" : no.replace(" ", "").trim();
        return n.length() > 7 ? n.substring(0, 3) + "****" + n.substring(n.length() - 4)
                : n.length() > 4 ? "****" + n.substring(n.length() - 4) : n;
    }
}
