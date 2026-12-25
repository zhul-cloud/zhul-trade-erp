package com.zhul.erp.modules.finance.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.common.result.StatusCounts;
import com.zhul.erp.common.utils.MoneyText;
import com.zhul.erp.framework.security.PermissionChecker;
import com.zhul.erp.modules.attachment.service.AttachmentService;
import com.zhul.erp.modules.finance.constants.FinanceConstants;
import com.zhul.erp.modules.finance.dto.FxDifferenceQuery;
import com.zhul.erp.modules.finance.dto.FxDifferenceVO;
import com.zhul.erp.modules.finance.entity.FxDifferenceDO;
import com.zhul.erp.modules.finance.entity.FxDifferenceItemDO;
import com.zhul.erp.modules.finance.entity.FxSettlementAllocationDO;
import com.zhul.erp.modules.finance.entity.FxSettlementDO;
import com.zhul.erp.modules.finance.entity.OtherIncomeDO;
import com.zhul.erp.modules.finance.repository.FxDifferenceItemMapper;
import com.zhul.erp.modules.finance.repository.FxDifferenceMapper;
import com.zhul.erp.modules.finance.support.ConfirmLimits;
import com.zhul.erp.modules.finance.support.FxDifferenceCalc;
import com.zhul.erp.modules.inquiry.support.CurrentUserResolver;
import com.zhul.erp.modules.inquiry.support.InquiryLookups;
import com.zhul.erp.modules.inventory.service.InventoryPeriods;
import com.zhul.erp.modules.sales.dto.ReceiptRowVO;
import com.zhul.erp.modules.sales.entity.PaymentReceiptDO;
import com.zhul.erp.modules.sales.entity.SalesOrderDO;
import com.zhul.erp.modules.sales.repository.PaymentReceiptMapper;
import com.zhul.erp.modules.sales.repository.SalesOrderMapper;
import com.zhul.erp.modules.sales.support.PiStore;
import com.zhul.erp.modules.sales.support.ReceiptRows;
import com.zhul.erp.modules.system.constants.DocumentType;
import com.zhul.erp.modules.system.doclog.DocLogs;
import com.zhul.erp.modules.system.doclog.DocRefVO;
import com.zhul.erp.modules.system.service.DocumentNumberService;
import com.zhul.erp.modules.system.service.LogService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.function.Supplier;
import java.util.stream.Collectors;

/**
 * 汇兑差异单（spec finance/fx-difference）：登记结汇单时生成，确认后计入汇兑损益，随结汇单作废；不改收款单、订单的任何金额。
 * 事务边界：生成与作废在结汇单的事务内；确认时先锁差异单行再判断状态，与生成的其他收入同一事务，
 * 另有 fin_other_income.uk_fx_diff_key 保证一张差异单只有一笔有效收入。
 */
@Service
@RequiredArgsConstructor
public class FxDifferenceService {

    private static final String MENU = "汇兑差异";

    private final FxDifferenceMapper mapper;
    private final FxDifferenceItemMapper itemMapper;
    private final PaymentReceiptMapper receiptMapper;
    private final SalesOrderMapper orderMapper;
    private final OtherIncomeService otherIncomes;
    private final ReceiptRows receiptRows;
    private final ConfirmLimits limits;
    private final InventoryPeriods periods;
    private final DocumentNumberService numbers;
    private final CurrentUserResolver currentUser;
    private final InquiryLookups lookups;
    private final AttachmentService attachments;
    private final DocLogs docLogs;
    private final LogService logService;
    private final PermissionChecker perm;

    // ---------------------------------------------------------------- 生成与作废（由结汇单调用）

    /** 按分摊算差异：账面取收款单登记时的记账汇率，旧口径收款单按实际人民币计账面 */
    public static FxDifferenceCalc.Result calc(BigDecimal settleRate, List<FxSettlementAllocationDO> allocs,
                                               Map<Long, PaymentReceiptDO> receipts) {
        return FxDifferenceCalc.compute(settleRate, allocs.stream().map(a -> {
            PaymentReceiptDO r = receipts.get(a.getReceiptId());
            return new FxDifferenceCalc.Part(a.getReceiptId(), a.getAmount(),
                    r.getBookRate() == null ? r.getExchangeRate() : r.getBookRate(), a.getAmountCny(),
                    a.getFeeAmountCny() == null ? BigDecimal.ZERO : a.getFeeAmountCny(), Objects.equals(r.getFxLegacy(), 1));
        }).toList());
    }

    /** 为结汇单生成待确认的差异单；没有差额也没有手续费时不生成，返回空 */
    @Transactional(propagation = Propagation.MANDATORY, rollbackFor = Exception.class)
    public FxDifferenceDO create(FxSettlementDO s, FxDifferenceCalc.Result r) {
        return create(s, r, numbers.next(DocumentType.HD));
    }

    @Transactional(propagation = Propagation.MANDATORY, rollbackFor = Exception.class)
    public FxDifferenceDO create(FxSettlementDO s, FxDifferenceCalc.Result r, String no) {
        if (r.none()) {
            return null;
        }
        FxDifferenceDO d = new FxDifferenceDO();
        d.setTenantId(s.getTenantId());
        d.setDifferenceNo(no);
        d.setSettlementId(s.getId());
        d.setSettleNo(s.getSettleNo());
        d.setDifferenceDate(s.getSettleDate());
        d.setBusinessUnitId(s.getBusinessUnitId());
        d.setCurrencyCode(s.getCurrencyCode());
        fill(d, r);
        d.setStatus(FinanceConstants.DIFF_PENDING);
        d.setConfirmNote("");
        d.setConfirmedByName("");
        d.setVoidReason("");
        d.setRemark("");
        mapper.insert(d);
        int sort = 1;
        for (FxDifferenceCalc.Line l : r.lines()) {
            FxDifferenceItemDO i = new FxDifferenceItemDO();
            i.setTenantId(s.getTenantId());
            i.setDifferenceId(d.getId());
            i.setReceiptId(l.receiptId());
            i.setAmount(l.amount());
            i.setBookRate(l.bookRate());
            i.setBookCny(l.bookCny());
            i.setActualCny(l.actualCny());
            i.setFeeCny(l.feeCny());
            i.setDiffCny(l.diffCny());
            i.setLegacy(l.legacy() ? 1 : 0);
            i.setSortOrder(sort++);
            itemMapper.insert(i);
        }
        docLogs.addBySystem(DocumentType.HD, d.getId(), "生成", "来自结汇单 " + s.getSettleNo() + "，计入汇兑损益 "
                + MoneyText.of("CNY", d.getGainCny()) + "，偏离 " + d.getDeviation().toPlainString() + "%");
        return d;
    }

    private void fill(FxDifferenceDO d, FxDifferenceCalc.Result r) {
        d.setAmount(r.amount());
        d.setBookRate(r.bookRate());
        d.setSettleRate(r.settleRate());
        d.setBookCny(r.bookCny());
        d.setActualCny(r.actualCny());
        d.setFeeCny(r.feeCny());
        d.setGainCny(r.gainCny());
        d.setDeviation(r.deviation());
        d.setOverLimit(r.over(limits.fxDeviation()) ? 1 : 0);
    }

    /** 收款单的记账汇率更正后，在待确认的原单上重算，单号不变（openspec fx-order-rate）；上限按当时的设置判断 */
    @Transactional(propagation = Propagation.MANDATORY, rollbackFor = Exception.class)
    public void recalc(FxDifferenceDO d, FxDifferenceCalc.Result r, String reason) {
        String before = MoneyText.of("CNY", d.getGainCny());
        fill(d, r);
        mapper.updateById(d);
        List<FxDifferenceItemDO> items = itemMapper.selectList(new LambdaQueryWrapper<FxDifferenceItemDO>()
                .eq(FxDifferenceItemDO::getTenantId, d.getTenantId())
                .eq(FxDifferenceItemDO::getDifferenceId, d.getId())
                .isNull(FxDifferenceItemDO::getDeletedAt)
                .orderByAsc(FxDifferenceItemDO::getSortOrder));
        if (items.size() != r.lines().size()) {
            throw new IllegalStateException("汇兑差异单 " + d.getDifferenceNo() + " 的明细与结汇分摊笔数不一致");
        }
        for (int n = 0; n < items.size(); n++) {
            FxDifferenceItemDO i = items.get(n);
            FxDifferenceCalc.Line l = r.lines().get(n);
            if (i.getReceiptId() != l.receiptId()) {
                throw new IllegalStateException("汇兑差异单 " + d.getDifferenceNo() + " 的明细与结汇分摊顺序不一致");
            }
            i.setBookRate(l.bookRate());
            i.setBookCny(l.bookCny());
            i.setDiffCny(l.diffCny());
            itemMapper.updateById(i);
        }
        docLogs.addBySystem(DocumentType.HD, d.getId(), "重算", reason + "，计入汇兑损益由 " + before + " 改为 "
                + MoneyText.of("CNY", d.getGainCny()) + "，偏离 " + d.getDeviation().toPlainString() + "%");
    }

    /** 结汇单作废时一起作废；已确认的把生成的汇兑损益也作废 */
    @Transactional(propagation = Propagation.MANDATORY, rollbackFor = Exception.class)
    public void voidBySettlement(Long settlementId, String reason) {
        FxDifferenceDO d = mapper.selectOne(active().eq(FxDifferenceDO::getSettlementId, settlementId).last("FOR UPDATE"));
        if (d == null) {
            return;
        }
        if (d.getStatus() == FinanceConstants.DIFF_CONFIRMED) {
            otherIncomes.voidBySource(FinanceConstants.SRC_FX_DIFF, d.getId(), reason);
        }
        d.setStatus(FinanceConstants.DIFF_VOID);
        d.setVoidReason(reason);
        mapper.updateById(d);
        docLogs.add(DocumentType.HD, d.getId(), "作废", reason);
    }

    /** 结汇单的差异单：有效的优先，没有时取最近作废的；没有差异单为空 */
    public FxDifferenceDO ofSettlement(Long settlementId) {
        return mapper.selectOne(scoped().eq(FxDifferenceDO::getSettlementId, settlementId)
                .last("ORDER BY (status <> " + FinanceConstants.DIFF_VOID + ") DESC, id DESC LIMIT 1"));
    }

    /** 结汇日期在该月的待确认差异单张数（结账检查） */
    public long pendingIn(YearMonth m) {
        return mapper.selectCount(scoped().eq(FxDifferenceDO::getStatus, FinanceConstants.DIFF_PENDING)
                .ge(FxDifferenceDO::getDifferenceDate, m.atDay(1))
                .lt(FxDifferenceDO::getDifferenceDate, m.plusMonths(1).atDay(1)));
    }

    /** 全部待确认的张数（页签上的数字） */
    public long pendingCount() {
        return mapper.selectCount(scoped().eq(FxDifferenceDO::getStatus, FinanceConstants.DIFF_PENDING));
    }

    // ---------------------------------------------------------------- 确认

    @Transactional(rollbackFor = Exception.class)
    public FxDifferenceVO confirm(Long id, String note) {
        doConfirm(id, note == null ? "" : note.trim(), false);
        return detail(id);
    }

    /** 批量确认：同一事务，任何一张不能确认时都不生效；偏离过大的只能逐张确认 */
    @Transactional(rollbackFor = Exception.class)
    public int confirmBatch(List<Long> ids) {
        List<Long> list = ids.stream().filter(Objects::nonNull).distinct().sorted().toList();
        list.forEach(id -> doConfirm(id, "", true));
        return list.size();
    }

    private void doConfirm(Long id, String note, boolean batch) {
        FxDifferenceDO d = lock(id);
        if (d.getStatus() == FinanceConstants.DIFF_CONFIRMED) {
            throw new BizException(batch ? "差异单 " + d.getDifferenceNo() + " 已确认" : "这张差异单已确认");
        }
        if (d.getStatus() == FinanceConstants.DIFF_VOID) {
            throw new BizException("差异单 " + d.getDifferenceNo() + " 已作废");
        }
        if (Objects.equals(d.getOverLimit(), 1) && note.isEmpty()) {
            throw new BizException(batch ? "差异单 " + d.getDifferenceNo() + " 汇率偏离过大，请单独确认并填写原因" : "汇率偏离过大，请填写原因");
        }
        periods.requireMoneyOpen(d.getDifferenceDate(), "确认");
        OtherIncomeDO income = otherIncomes.createFxGain(d.getDifferenceDate(), d.getGainCny(), d.getBusinessUnitId(),
                FinanceConstants.SRC_FX_DIFF, d.getId(),
                MoneyText.of(d.getCurrencyCode(), d.getAmount()) + " 结汇差异 " + d.getDifferenceNo());
        Long operator = currentUser.resolve();
        d.setStatus(FinanceConstants.DIFF_CONFIRMED);
        d.setIncomeId(income == null ? null : income.getId());
        d.setConfirmNote(note);
        d.setConfirmedBy(operator);
        d.setConfirmedByName(operator == null ? "" : Objects.requireNonNullElse(lookups.userNames(List.of(operator)).get(operator), ""));
        d.setConfirmedAt(LocalDateTime.now());
        mapper.updateById(d);
        docLogs.add(DocumentType.HD, id, "确认", "计入汇兑损益 " + MoneyText.of("CNY", d.getGainCny()) + (note.isEmpty() ? "" : "，" + note));
        logService.recordOperateLog(MENU, "确认汇兑差异", Map.of("differenceNo", d.getDifferenceNo(), "status", "待确认"),
                Map.of("differenceNo", d.getDifferenceNo(), "status", "已确认", "gainCny", d.getGainCny().toPlainString(), "note", note));
    }

    // ---------------------------------------------------------------- 查询

    public PageResult<FxDifferenceVO> page(FxDifferenceQuery q) {
        Supplier<LambdaQueryWrapper<FxDifferenceDO>> conditions = conditions(q);
        LambdaQueryWrapper<FxDifferenceDO> w = conditions.get();
        if (q.getStatus() != null) {
            w.eq(FxDifferenceDO::getStatus, q.getStatus());
        }
        int size = q.getPageSize() == null || q.getPageSize() <= 0 ? 20 : Math.min(q.getPageSize(), 100);
        Page<FxDifferenceDO> page = mapper.selectPage(new Page<>(Math.max(1, q.getPage() == null ? 1 : q.getPage()), size),
                w.orderByDesc(FxDifferenceDO::getUpdateTime).orderByDesc(FxDifferenceDO::getId));
        return PageResult.of(page.getTotal(), page.getRecords().stream().map(FxDifferenceService::head).toList())
                .withStatusCounts(StatusCounts.of(mapper, conditions.get(), FxDifferenceDO::getStatus));
    }

    /** 除状态外的条件；关键词命中的收款单、订单先查好，列表与计数各取一个新条件 */
    private Supplier<LambdaQueryWrapper<FxDifferenceDO>> conditions(FxDifferenceQuery q) {
        String kw = StringUtils.hasText(q.getKeyword()) ? q.getKeyword().trim() : null;
        Set<Long> byReceipt = kw == null ? Set.of() : idsByReceiptOrOrder(kw);
        return () -> {
            LambdaQueryWrapper<FxDifferenceDO> w = scoped()
                    .eq(q.getBusinessUnitId() != null, FxDifferenceDO::getBusinessUnitId, q.getBusinessUnitId())
                    .ge(q.getDateFrom() != null, FxDifferenceDO::getDifferenceDate, q.getDateFrom())
                    .le(q.getDateTo() != null, FxDifferenceDO::getDifferenceDate, q.getDateTo())
                    .eq(Boolean.TRUE.equals(q.getOverLimit()), FxDifferenceDO::getOverLimit, 1);
            if (kw != null) {
                w.and(x -> x.like(FxDifferenceDO::getDifferenceNo, kw).or().like(FxDifferenceDO::getSettleNo, kw)
                        .or(!byReceipt.isEmpty(), y -> y.in(FxDifferenceDO::getId, byReceipt)));
            }
            return w;
        };
    }

    private Set<Long> idsByReceiptOrOrder(String kw) {
        List<SalesOrderDO> orders = orderMapper.selectList(new LambdaQueryWrapper<SalesOrderDO>()
                .select(SalesOrderDO::getId, SalesOrderDO::getPiId)
                .eq(SalesOrderDO::getTenantId, PiStore.tenantId())
                .like(SalesOrderDO::getSoNo, kw)
                .isNull(SalesOrderDO::getDeletedAt)
                .last("LIMIT 200"));
        List<Long> soIds = orders.stream().map(SalesOrderDO::getId).toList();
        List<Long> piIds = orders.stream().map(SalesOrderDO::getPiId).filter(Objects::nonNull).toList();
        List<Long> receiptIds = receiptMapper.selectList(new LambdaQueryWrapper<PaymentReceiptDO>()
                        .select(PaymentReceiptDO::getId)
                        .eq(PaymentReceiptDO::getTenantId, PiStore.tenantId())
                        .and(x -> x.like(PaymentReceiptDO::getReceiptNo, kw)
                                .or(!soIds.isEmpty(), y -> y.in(PaymentReceiptDO::getSoId, soIds))
                                .or(!piIds.isEmpty(), y -> y.in(PaymentReceiptDO::getPiId, piIds)))
                        .last("LIMIT 1000"))
                .stream().map(PaymentReceiptDO::getId).toList();
        return receiptIds.isEmpty() ? Set.of() : new HashSet<>(itemMapper.selectList(new LambdaQueryWrapper<FxDifferenceItemDO>()
                        .select(FxDifferenceItemDO::getDifferenceId)
                        .eq(FxDifferenceItemDO::getTenantId, PiStore.tenantId())
                        .in(FxDifferenceItemDO::getReceiptId, receiptIds)
                        .isNull(FxDifferenceItemDO::getDeletedAt))
                .stream().map(FxDifferenceItemDO::getDifferenceId).toList());
    }

    public FxDifferenceVO detail(Long id) {
        FxDifferenceDO d = id == null ? null : mapper.selectOne(scoped().eq(FxDifferenceDO::getId, id));
        if (d == null) {
            throw new BizException("汇兑差异单不存在");
        }
        FxDifferenceVO vo = head(d);
        List<FxDifferenceItemDO> items = itemMapper.selectList(new LambdaQueryWrapper<FxDifferenceItemDO>()
                .eq(FxDifferenceItemDO::getTenantId, PiStore.tenantId())
                .eq(FxDifferenceItemDO::getDifferenceId, id)
                .isNull(FxDifferenceItemDO::getDeletedAt)
                .orderByAsc(FxDifferenceItemDO::getSortOrder));
        Map<Long, ReceiptRowVO> receipts = items.isEmpty() ? Map.of()
                : receiptRows.of(receiptMapper.selectBatchIds(items.stream().map(FxDifferenceItemDO::getReceiptId).distinct().toList()))
                .stream().collect(Collectors.toMap(ReceiptRowVO::getId, Function.identity()));
        vo.setItems(items.stream().map(i -> {
            FxDifferenceVO.Item x = new FxDifferenceVO.Item();
            x.setReceipt(receipts.get(i.getReceiptId()));
            x.setAmount(i.getAmount());
            x.setBookRate(i.getBookRate());
            x.setBookCny(i.getBookCny());
            x.setActualCny(i.getActualCny());
            x.setFeeCny(i.getFeeCny());
            x.setDiffCny(i.getDiffCny());
            x.setLegacy(Objects.equals(i.getLegacy(), 1));
            return x;
        }).toList());
        List<DocRefVO> related = new ArrayList<>();
        boolean voided = d.getStatus() == FinanceConstants.DIFF_VOID;
        related.add(new DocRefVO(DocumentType.JH.name(), d.getSettlementId(), d.getSettleNo(),
                voided ? FinanceConstants.FX_VOID : FinanceConstants.FX_VALID, voided ? "已作废" : "有效"));
        receipts.values().forEach(r -> related.add(new DocRefVO(DocumentType.SK.name(), r.getId(), r.getReceiptNo(), r.getStatus(),
                Objects.equals(r.getStatus(), 1) ? "有效" : "已作废")));
        OtherIncomeDO income = d.getIncomeId() == null ? null : otherIncomes.find(d.getIncomeId());
        if (income != null) {
            related.add(new DocRefVO(DocumentType.OI.name(), income.getId(), income.getIncomeNo(), income.getStatus(),
                    income.getStatus() == FinanceConstants.RECORD_VALID ? "有效" : "已作废"));
        }
        vo.setRelated(related);
        vo.setFiles(attachments.listOf(AttachmentService.FX_DIFFERENCE, id));
        vo.setLogs(docLogs.list(DocumentType.HD, id));
        boolean permitted = perm.has(FinanceConstants.PERM_FX_CONFIRM);
        vo.setConfirmable(permitted && d.getStatus() == FinanceConstants.DIFF_PENDING);
        vo.setEditable(permitted && !voided);
        return vo;
    }

    private static FxDifferenceVO head(FxDifferenceDO d) {
        FxDifferenceVO v = new FxDifferenceVO();
        v.setId(d.getId());
        v.setDifferenceNo(d.getDifferenceNo());
        v.setDifferenceDate(d.getDifferenceDate());
        v.setSettlementId(d.getSettlementId());
        v.setSettleNo(d.getSettleNo());
        v.setBusinessUnitId(d.getBusinessUnitId());
        v.setCurrencyCode(d.getCurrencyCode());
        v.setAmount(d.getAmount());
        v.setBookRate(d.getBookRate());
        v.setSettleRate(d.getSettleRate());
        v.setBookCny(d.getBookCny());
        v.setActualCny(d.getActualCny());
        v.setGainCny(d.getGainCny());
        v.setRateDiffCny(d.getGainCny().add(d.getFeeCny()));
        v.setFeeCny(d.getFeeCny());
        v.setDeviation(d.getDeviation());
        v.setOverLimit(Objects.equals(d.getOverLimit(), 1));
        v.setStatus(d.getStatus());
        v.setStatusName(FinanceConstants.DIFF_STATUS_NAMES.get(d.getStatus()));
        v.setConfirmNote(d.getConfirmNote());
        v.setConfirmedByName(d.getConfirmedByName());
        v.setConfirmedAt(d.getConfirmedAt());
        v.setVoidReason(d.getVoidReason());
        v.setRemark(d.getRemark());
        v.setCreateTime(d.getCreateTime());
        v.setCreateBy(d.getCreateBy());
        v.setUpdateTime(d.getUpdateTime());
        v.setUpdateBy(d.getUpdateBy());
        return v;
    }

    // ---------------------------------------------------------------- 备注与附件

    @Transactional(rollbackFor = Exception.class)
    public FxDifferenceVO remark(Long id, String remark) {
        FxDifferenceDO d = editable(id);
        String text = remark == null ? "" : remark.trim();
        if (text.length() > 500) {
            throw new BizException("备注最多 500 字");
        }
        d.setRemark(text);
        mapper.updateById(d);
        docLogs.add(DocumentType.HD, id, "修改备注", text.isEmpty() ? "清空备注" : text);
        return detail(id);
    }

    @Transactional(rollbackFor = Exception.class)
    public FxDifferenceVO attach(Long id, List<Long> ids) {
        editable(id);
        attachments.attach(AttachmentService.FX_DIFFERENCE, id, ids);
        docLogs.add(DocumentType.HD, id, "上传附件", ids.size() + " 个");
        return detail(id);
    }

    @Transactional(rollbackFor = Exception.class)
    public FxDifferenceVO removeAttachment(Long id, Long attachmentId) {
        editable(id);
        attachments.remove(AttachmentService.FX_DIFFERENCE, id, attachmentId);
        docLogs.add(DocumentType.HD, id, "删除附件", "");
        return detail(id);
    }

    private FxDifferenceDO editable(Long id) {
        FxDifferenceDO d = lock(id);
        if (d.getStatus() == FinanceConstants.DIFF_VOID) {
            throw new BizException("汇兑差异单已作废");
        }
        return d;
    }

    private FxDifferenceDO lock(Long id) {
        FxDifferenceDO d = id == null ? null : mapper.selectOne(scoped().eq(FxDifferenceDO::getId, id).last("FOR UPDATE"));
        if (d == null) {
            throw new BizException("汇兑差异单不存在");
        }
        return d;
    }

    private static LambdaQueryWrapper<FxDifferenceDO> scoped() {
        return new LambdaQueryWrapper<FxDifferenceDO>()
                .eq(FxDifferenceDO::getTenantId, PiStore.tenantId())
                .isNull(FxDifferenceDO::getDeletedAt);
    }

    private static LambdaQueryWrapper<FxDifferenceDO> active() {
        return scoped().ne(FxDifferenceDO::getStatus, FinanceConstants.DIFF_VOID);
    }
}
