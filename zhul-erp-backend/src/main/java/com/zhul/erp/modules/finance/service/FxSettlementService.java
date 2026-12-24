package com.zhul.erp.modules.finance.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.zhul.erp.common.utils.MoneyText;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.framework.security.SecurityUtils;
import com.zhul.erp.modules.finance.constants.FinanceConstants;
import com.zhul.erp.modules.finance.dto.FxDifferencePreviewVO;
import com.zhul.erp.modules.finance.dto.FxPendingVO;
import com.zhul.erp.modules.finance.dto.FxPreviewQuery;
import com.zhul.erp.modules.finance.dto.FxSettlementQuery;
import com.zhul.erp.modules.finance.dto.FxSettlementVO;
import com.zhul.erp.modules.finance.dto.SaveFxSettlementRequest;
import com.zhul.erp.modules.finance.entity.FxDifferenceDO;
import com.zhul.erp.modules.finance.entity.FxSettlementAllocationDO;
import com.zhul.erp.modules.finance.entity.FxSettlementDO;
import com.zhul.erp.modules.finance.repository.FxSettlementAllocationMapper;
import com.zhul.erp.modules.finance.repository.FxSettlementMapper;
import com.zhul.erp.modules.finance.support.ConfirmLimits;
import com.zhul.erp.modules.finance.support.FxDifferenceCalc;
import com.zhul.erp.modules.finance.support.FxRates;
import com.zhul.erp.modules.finance.support.FundLedger;
import com.zhul.erp.modules.finance.constants.FundConstants;
import com.zhul.erp.modules.sales.constants.SalesConstants;
import com.zhul.erp.modules.sales.dto.ReceiptRowVO;
import com.zhul.erp.modules.sales.entity.PaymentReceiptDO;
import com.zhul.erp.modules.sales.repository.PaymentReceiptMapper;
import com.zhul.erp.modules.sales.support.PiStore;
import com.zhul.erp.modules.sales.support.ReceiptRows;
import com.zhul.erp.modules.system.constants.DocumentType;
import com.zhul.erp.modules.system.entity.BankAccountDO;
import com.zhul.erp.modules.system.repository.BankAccountMapper;
import com.zhul.erp.modules.system.service.BankAccountService;
import com.zhul.erp.modules.system.service.BusinessUnitService;
import com.zhul.erp.modules.system.service.DocumentNumberService;
import com.zhul.erp.modules.system.service.LogService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * 结汇单（spec finance/fx-settlement）：按到账日期先进先出把结汇金额分摊到同币种未结完的外币到账；
 * 到账的汇率与人民币在登记时按记账汇率锁定，结汇只改已结汇金额与结汇状态；实际换到的人民币与账面的差额生成汇兑差异单
 * （spec finance/fx-difference），不影响订单的收入、成本与毛利。
 * 金额 HALF_UP 2 位、汇率 6 位；分摊的人民币尾差放在最后一笔。
 * 事务边界：登记 / 作废结汇单、分摊（或撤回）、资金流水、汇兑差异单（及它生成的其他收入）在同一事务内；
 * 并发：对该币种待结汇的到账行加锁（与到账作废互斥），登记带幂等键。
 */
@Service
@RequiredArgsConstructor
public class FxSettlementService {

    private static final String MENU = "结汇单";
    private static final List<Integer> OPEN = List.of(SalesConstants.SETTLE_NONE, SalesConstants.SETTLE_PARTIAL);

    private final FxSettlementMapper settlementMapper;
    private final FxSettlementAllocationMapper allocationMapper;
    private final PaymentReceiptMapper receiptMapper;
    private final BankAccountService bankAccountService;
    private final FundLedger fundLedger;
    private final BankAccountMapper bankAccountMapper;
    private final DocumentNumberService documentNumberService;
    private final LogService logService;
    private final FxRates fxRates;
    private final com.zhul.erp.modules.inventory.service.InventoryPeriods periods;
    private final ReceiptRows receiptRows;
    private final BusinessUnitService businessUnitService;
    private final com.zhul.erp.modules.attachment.service.AttachmentService attachments;
    private final com.zhul.erp.modules.system.doclog.DocLogs docLogs;
    private final com.zhul.erp.framework.security.PermissionChecker perm;
    private final FxDifferenceService differences;
    private final ConfirmLimits limits;

    // ---------------------------------------------------------------- 登记

    @Transactional(rollbackFor = Exception.class)
    public FxSettlementVO create(SaveFxSettlementRequest req) {
        FxSettlementDO dup = byKey(req.getIdempotencyKey());
        if (dup != null) {
            return detail(dup.getId());
        }
        String currency = req.getCurrencyCode().trim().toUpperCase(Locale.ROOT);
        if (FxRates.CNY.equals(currency)) {
            throw new BizException("人民币到账不需要结汇");
        }
        if (req.getSettleDate().isAfter(LocalDate.now())) {
            throw new BizException("结汇日期不能晚于今天");
        }
        BankAccountDO bank = bankAccountService.requireReceive(req.getBankAccountId(), null);
        if (!bankAccountService.supports(bank.getId(), FxRates.CNY)) {
            throw new BizException("入账账户须有人民币");
        }
        // 转出账户（openspec fund-accounts D5）：须有结汇币种；起算日之后必选
        BankAccountDO out = req.getOutAccountId() == null ? null : bankAccountService.requireReceive(req.getOutAccountId(), null);
        if (out != null && !bankAccountService.supports(out.getId(), currency)) {
            throw new BizException("转出账户「" + BankAccountService.label(out) + "」没有 " + currency);
        }
        fundLedger.requireAccount(req.getOutAccountId(), req.getSettleDate(), "结汇单");
        BigDecimal amount = req.getAmount().setScale(2, RoundingMode.HALF_UP);
        BigDecimal amountCny = req.getAmountCny().setScale(2, RoundingMode.HALF_UP);
        // 事业部：只分摊本事业部的到账；没选时取转出账户（只适用一个事业部时），其次入账账户的
        Integer unit = null;
        if (businessUnitService.enabled()) {
            Integer guess = req.getBusinessUnitId() != null ? req.getBusinessUnitId()
                    : out != null && bankAccountService.singleUnit(out.getId()) != null ? bankAccountService.singleUnit(out.getId())
                    : bankAccountService.singleUnit(bank.getId());
            if (guess == null) {
                throw new BizException("请选择事业部");
            }
            unit = businessUnitService.require(guess);
        }
        List<PaymentReceiptDO> open = lockOpen(unit, currency);
        BigDecimal balance = open.stream().map(FxSettlementService::unsettled).reduce(BigDecimal.ZERO, BigDecimal::add);
        if (amount.compareTo(balance) > 0) {
            String left = currency + " " + String.format("%,.2f", balance);
            throw new BizException(unit == null ? "结汇金额超过待结汇余额 " + left
                    : businessUnitService.names().get(unit) + "可结汇的" + currency + "只有 " + left);
        }
        BigDecimal fee = req.getFeeAmount() == null ? BigDecimal.ZERO.setScale(2) : req.getFeeAmount().setScale(2, RoundingMode.HALF_UP);
        if (fee.compareTo(amount) >= 0) {
            throw new BizException("手续费须小于结汇金额");
        }
        Plan plan = plan(open, amount, amountCny, fee);
        BigDecimal rate = plan.rate();
        BigDecimal feeCny = plan.feeCny();
        if (plan.difference().over(limits.fxDeviation()) && !Boolean.TRUE.equals(req.getSlipVerified())) {
            throw BizException.of("FX_DEVIATION", "结汇汇率与账面平均汇率偏离 " + plan.difference().deviation().toPlainString()
                    + "%，请核对银行水单，确认无误后勾选「已核对银行水单」再保存");
        }

        FxSettlementDO s = new FxSettlementDO();
        s.setTenantId(PiStore.tenantId());
        s.setSettleNo(documentNumberService.next(DocumentType.JH));
        s.setBusinessUnitId(unit);
        s.setCurrencyCode(currency);
        s.setSettleDate(req.getSettleDate());
        s.setAmount(amount);
        s.setAmountCny(amountCny);
        s.setExchangeRate(rate);
        s.setFeeAmount(fee);
        s.setFeeAmountCny(feeCny);
        s.setBankAccountId(bank.getId());
        s.setOutAccountId(out == null ? null : out.getId());
        s.setRemark(req.getRemark() == null ? "" : req.getRemark().trim());
        s.setMigrated(0);
        s.setStatus(FinanceConstants.FX_VALID);
        s.setVoidReason("");
        s.setVoidedBy("");
        s.setIdempotencyKey(req.getIdempotencyKey());
        periods.requireMoneyOpen(s.getSettleDate(), "登记");
        settlementMapper.insert(s);
        // 两条流水：转出账户减结汇金额（含手续费），入账账户加实际入账人民币
        if (out != null) {
            fundLedger.post(new FundLedger.Entry(out.getId(), s.getSettleDate(), currency, amount.negate(), FundConstants.TXN_FX_OUT,
                    FundConstants.SRC_FX, s.getId(), s.getSettleNo(), unit, BankAccountService.label(bank), "结汇转出"));
        }
        fundLedger.post(new FundLedger.Entry(bank.getId(), s.getSettleDate(), FxRates.CNY, amountCny, FundConstants.TXN_FX_IN,
                FundConstants.SRC_FX, s.getId(), s.getSettleNo(), unit, out == null ? "" : BankAccountService.label(out), "结汇入账"));

        Map<Long, PaymentReceiptDO> byId = open.stream().collect(Collectors.toMap(PaymentReceiptDO::getId, Function.identity()));
        for (FxSettlementAllocationDO a : plan.allocs()) {
            a.setTenantId(s.getTenantId());
            a.setSettlementId(s.getId());
            allocationMapper.insert(a);
            settle(byId.get(a.getReceiptId()), a.getAmount());
        }
        differences.create(s, plan.difference());
        docLogs.add(DocumentType.JH, s.getId(), "登记", MoneyText.of(currency, amount)
                + (fee.signum() > 0 ? "，手续费 " + MoneyText.of(currency, fee) : "") + "，汇率 " + rate.toPlainString()
                + "，入账 " + MoneyText.of("CNY", amountCny) + "，分摊 " + plan.allocs().size() + " 笔收款单");
        logService.recordOperateLog(MENU, "登记结汇单", null, Map.of("settleNo", s.getSettleNo(), "amount", currency + " " + amount,
                "amountCny", amountCny.toPlainString(), "rate", rate.toPlainString(), "receipts", plan.allocs().size()));
        return detail(s.getId());
    }

    // ---------------------------------------------------------------- 作废

    @Transactional(rollbackFor = Exception.class)
    public FxSettlementVO voidSettlement(Long id, String reason) {
        String why = reason == null ? "" : reason.trim();
        if (why.isEmpty()) {
            throw new BizException("请填写作废原因");
        }
        FxSettlementDO s = settlementMapper.selectOne(new LambdaQueryWrapper<FxSettlementDO>()
                .eq(FxSettlementDO::getId, id)
                .eq(FxSettlementDO::getTenantId, PiStore.tenantId())
                .isNull(FxSettlementDO::getDeletedAt)
                .last("FOR UPDATE"));
        if (s == null) {
            throw new BizException("结汇单不存在");
        }
        if (s.getStatus() == FinanceConstants.FX_VOID) {
            throw new BizException("结汇单已作废");
        }
        if (Objects.equals(s.getMigrated(), 1)) {
            throw new BizException("迁移生成的结汇单不能作废");
        }
        FxSettlementDO latest = fxRates.latest(s.getBusinessUnitId(), s.getCurrencyCode());
        if (latest != null && !latest.getId().equals(s.getId())) {
            throw new BizException("请先作废之后的结汇单 " + latest.getSettleNo());
        }
        List<FxSettlementAllocationDO> allocs = allocations(List.of(s.getId()));
        Map<Long, PaymentReceiptDO> receipts = lockReceipts(allocs.stream().map(FxSettlementAllocationDO::getReceiptId).toList());
        LocalDateTime now = LocalDateTime.now();
        for (FxSettlementAllocationDO a : allocs) {
            settle(receipts.get(a.getReceiptId()), a.getAmount().negate());
            a.setDeletedAt(now);
            allocationMapper.updateById(a);
        }
        periods.requireMoneyOpen(s.getSettleDate(), "作废");
        s.setStatus(FinanceConstants.FX_VOID);
        s.setVoidReason(why.length() > 200 ? why.substring(0, 200) : why);
        s.setVoidedBy(SecurityUtils.getCurrentUsername());
        s.setVoidedAt(now);
        settlementMapper.updateById(s);
        fundLedger.reverse(FundConstants.SRC_FX, s.getId(), s.getVoidReason());
        differences.voidBySettlement(s.getId(), "来源结汇单 " + s.getSettleNo() + " 已作废");
        docLogs.add(DocumentType.JH, id, "作废", s.getVoidReason());
        logService.recordOperateLog(MENU, "作废结汇单", Map.of("settleNo", s.getSettleNo(), "status", "有效"),
                Map.of("settleNo", s.getSettleNo(), "status", "已作废", "reason", s.getVoidReason()));
        return detail(id);
    }

    // ---------------------------------------------------------------- 分摊

    /** 一次结汇的分摊方案：汇率、手续费人民币、各笔分摊（还没有结汇单 ID）与汇兑差异 */
    private record Plan(BigDecimal rate, BigDecimal feeCny, List<FxSettlementAllocationDO> allocs, FxDifferenceCalc.Result difference) {
    }

    /**
     * 银行先扣手续费，余下的外币按汇率换成人民币：汇率 = 入账人民币 ÷ (结汇金额 − 手续费)；手续费折人民币按同一汇率。
     * 先进先出：按到账日期、登记先后分摊；人民币按汇率折算，手续费按分摊的结汇金额比例分，尾差都放在最后一笔。
     */
    private static Plan plan(List<PaymentReceiptDO> open, BigDecimal amount, BigDecimal amountCny, BigDecimal fee) {
        BigDecimal rate = amountCny.divide(amount.subtract(fee), 6, RoundingMode.HALF_UP);
        BigDecimal feeCny = fee.multiply(rate).setScale(2, RoundingMode.HALF_UP);
        BigDecimal left = amount;
        BigDecimal cnyLeft = amountCny.add(feeCny);
        BigDecimal feeLeft = feeCny;
        List<FxSettlementAllocationDO> allocs = new ArrayList<>();
        for (PaymentReceiptDO r : open) {
            if (left.signum() == 0) {
                break;
            }
            BigDecimal take = left.min(unsettled(r));
            if (take.signum() == 0) {
                continue;
            }
            left = left.subtract(take);
            BigDecimal cny = left.signum() == 0 ? cnyLeft : take.multiply(rate).setScale(2, RoundingMode.HALF_UP);
            cnyLeft = cnyLeft.subtract(cny);
            BigDecimal feeShare = left.signum() == 0 ? feeLeft : feeCny.multiply(take).divide(amount, 2, RoundingMode.HALF_UP);
            feeLeft = feeLeft.subtract(feeShare);
            FxSettlementAllocationDO a = new FxSettlementAllocationDO();
            a.setReceiptId(r.getId());
            a.setAmount(take);
            a.setAmountCny(cny);
            a.setFeeAmountCny(feeShare);
            a.setSortOrder(allocs.size() + 1);
            allocs.add(a);
        }
        return new Plan(rate, feeCny, allocs, FxDifferenceService.calc(rate, allocs,
                open.stream().collect(Collectors.toMap(PaymentReceiptDO::getId, Function.identity()))));
    }

    /** 登记前的汇兑差异预览；金额没填全或超过待结汇余额时为空（保存时另有提示） */
    public FxDifferencePreviewVO preview(FxPreviewQuery q) {
        String currency = q.getCurrencyCode() == null ? "" : q.getCurrencyCode().trim().toUpperCase(Locale.ROOT);
        if (currency.isEmpty() || q.getAmount() == null || q.getAmountCny() == null || q.getAmountCny().signum() <= 0
                || businessUnitService.enabled() && q.getBusinessUnitId() == null) {
            return null;
        }
        BigDecimal amount = q.getAmount().setScale(2, RoundingMode.HALF_UP);
        BigDecimal fee = q.getFeeAmount() == null ? BigDecimal.ZERO.setScale(2) : q.getFeeAmount().setScale(2, RoundingMode.HALF_UP);
        List<PaymentReceiptDO> open = receiptMapper.selectList(openWrapper(
                businessUnitService.enabled() ? q.getBusinessUnitId() : null, currency, true));
        BigDecimal balance = open.stream().map(FxSettlementService::unsettled).reduce(BigDecimal.ZERO, BigDecimal::add);
        if (amount.signum() <= 0 || fee.signum() < 0 || fee.compareTo(amount) >= 0 || amount.compareTo(balance) > 0) {
            return null;
        }
        Plan plan = plan(open, amount, q.getAmountCny().setScale(2, RoundingMode.HALF_UP), fee);
        BigDecimal limit = limits.fxDeviation();
        FxDifferencePreviewVO vo = new FxDifferencePreviewVO();
        vo.setReceiptCount(plan.allocs().size());
        vo.setSettleRate(plan.rate());
        vo.setBookRate(plan.difference().bookRate());
        vo.setBookCny(plan.difference().bookCny());
        vo.setGainCny(plan.difference().gainCny());
        vo.setFeeCny(plan.feeCny());
        vo.setDeviation(plan.difference().deviation());
        vo.setOverLimit(plan.difference().over(limit));
        vo.setLimit(limit);
        return vo;
    }

    /** 加（作废时减）已结汇金额并更新结汇状态；汇率与人民币不变 */
    private void settle(PaymentReceiptDO r, BigDecimal delta) {
        BigDecimal settled = r.getSettledAmount().add(delta);
        r.setSettledAmount(settled);
        r.setSettleStatus(settled.compareTo(r.getNetAmount()) >= 0 ? SalesConstants.SETTLE_DONE
                : settled.signum() > 0 ? SalesConstants.SETTLE_PARTIAL : SalesConstants.SETTLE_NONE);
        receiptMapper.updateById(r);
    }

    // ---------------------------------------------------------------- 查询

    public PageResult<FxSettlementVO> page(FxSettlementQuery q) {
        LambdaQueryWrapper<FxSettlementDO> w = new LambdaQueryWrapper<FxSettlementDO>()
                .eq(FxSettlementDO::getTenantId, PiStore.tenantId())
                .isNull(FxSettlementDO::getDeletedAt);
        if (!Boolean.TRUE.equals(q.getIncludeVoid())) {
            w.eq(FxSettlementDO::getStatus, FinanceConstants.FX_VALID);
        }
        if (q.getBusinessUnitId() != null) {
            w.eq(FxSettlementDO::getBusinessUnitId, q.getBusinessUnitId());
        }
        if (StringUtils.hasText(q.getCurrencyCode())) {
            w.eq(FxSettlementDO::getCurrencyCode, q.getCurrencyCode().trim().toUpperCase(Locale.ROOT));
        }
        if (q.getDateFrom() != null) {
            w.ge(FxSettlementDO::getSettleDate, q.getDateFrom());
        }
        if (q.getDateTo() != null) {
            w.le(FxSettlementDO::getSettleDate, q.getDateTo());
        }
        w.orderByDesc(FxSettlementDO::getUpdateTime).orderByDesc(FxSettlementDO::getId);
        int size = q.getPageSize() == null || q.getPageSize() <= 0 ? 20 : Math.min(q.getPageSize(), 100);
        Page<FxSettlementDO> page = settlementMapper.selectPage(new Page<>(Math.max(1, q.getPage() == null ? 1 : q.getPage()), size), w);
        return PageResult.of(page.getTotal(), toVos(page.getRecords(), false));
    }

    public FxSettlementVO detail(Long id) {
        FxSettlementDO s = settlementMapper.selectById(id);
        if (s == null || s.getDeletedAt() != null || !Objects.equals(s.getTenantId(), PiStore.tenantId())) {
            throw new BizException("结汇单不存在");
        }
        FxSettlementVO vo = toVos(List.of(s), true).get(0);
        boolean valid = s.getStatus() == FinanceConstants.FX_VALID;
        vo.setFiles(attachments.listOf(com.zhul.erp.modules.attachment.service.AttachmentService.FX_SETTLEMENT, id));
        vo.setLogs(docLogs.list(DocumentType.JH, id));
        vo.setEditable(valid && perm.has(PERM_SETTLE));
        FxDifferenceDO diff = differences.ofSettlement(id);
        if (diff != null) {
            FxSettlementVO.Difference x = new FxSettlementVO.Difference();
            x.setId(diff.getId());
            x.setDifferenceNo(diff.getDifferenceNo());
            x.setBookCny(diff.getBookCny());
            x.setGainCny(diff.getGainCny());
            x.setDeviation(diff.getDeviation());
            x.setOverLimit(Objects.equals(diff.getOverLimit(), 1));
            x.setStatus(diff.getStatus());
            x.setStatusName(FinanceConstants.DIFF_STATUS_NAMES.get(diff.getStatus()));
            vo.setDifference(x);
        }
        List<com.zhul.erp.modules.system.doclog.DocRefVO> related = new ArrayList<>(vo.getAllocations().stream().map(FxSettlementVO.Allocation::getReceipt).filter(Objects::nonNull)
                .map(r -> new com.zhul.erp.modules.system.doclog.DocRefVO(DocumentType.SK.name(), r.getId(), r.getReceiptNo(),
                        r.getStatus(), Objects.equals(r.getStatus(), 1) ? "有效" : "已作废"))
                .toList());
        if (diff != null) {
            related.add(new com.zhul.erp.modules.system.doclog.DocRefVO(DocumentType.HD.name(), diff.getId(), diff.getDifferenceNo(),
                    diff.getStatus(), FinanceConstants.DIFF_STATUS_NAMES.get(diff.getStatus())));
        }
        vo.setRelated(related);
        if (valid && !Boolean.TRUE.equals(vo.getLatest())) {
            FxSettlementDO latest = fxRates.latest(s.getBusinessUnitId(), s.getCurrencyCode());
            vo.setBlockingNo(latest == null ? null : latest.getSettleNo());
        }
        return vo;
    }

    // ---------------------------------------------------------------- 备注与附件（change finance-ap-fx-docs）

    private static final String PERM_SETTLE = "finance:fx:settle";

    @Transactional(rollbackFor = Exception.class)
    public FxSettlementVO remark(Long id, String remark) {
        FxSettlementDO s = editable(id);
        String text = remark == null ? "" : remark.trim();
        if (text.length() > 500) {
            throw new BizException("备注最多 500 字");
        }
        s.setRemark(text);
        settlementMapper.updateById(s);
        docLogs.add(DocumentType.JH, id, "修改备注", text.isEmpty() ? "清空备注" : text);
        return detail(id);
    }

    @Transactional(rollbackFor = Exception.class)
    public FxSettlementVO attach(Long id, List<Long> ids) {
        editable(id);
        attachments.attach(com.zhul.erp.modules.attachment.service.AttachmentService.FX_SETTLEMENT, id, ids);
        docLogs.add(DocumentType.JH, id, "上传附件", ids.size() + " 个");
        return detail(id);
    }

    @Transactional(rollbackFor = Exception.class)
    public FxSettlementVO removeAttachment(Long id, Long attachmentId) {
        editable(id);
        attachments.remove(com.zhul.erp.modules.attachment.service.AttachmentService.FX_SETTLEMENT, id, attachmentId);
        docLogs.add(DocumentType.JH, id, "删除附件", "");
        return detail(id);
    }

    private FxSettlementDO editable(Long id) {
        FxSettlementDO s = settlementMapper.selectOne(new LambdaQueryWrapper<FxSettlementDO>()
                .eq(FxSettlementDO::getId, id)
                .eq(FxSettlementDO::getTenantId, PiStore.tenantId())
                .isNull(FxSettlementDO::getDeletedAt)
                .last("FOR UPDATE"));
        if (s == null) {
            throw new BizException("结汇单不存在");
        }
        if (s.getStatus() == FinanceConstants.FX_VOID) {
            throw new BizException("结汇单已作废");
        }
        return s;
    }

    /** 记账汇率，与汇兑差异单、结汇凭证同一口径；启用切换前的收款 exchange_rate 可能被旧逻辑按结汇改写过。旧口径收款沿用 exchange_rate */
    private static BigDecimal bookRate(PaymentReceiptDO r) {
        return r.getBookRate() == null || Objects.equals(r.getFxLegacy(), 1) ? r.getExchangeRate() : r.getBookRate();
    }

    /** 各事业部、各外币的待结汇：余额、账面人民币与按先进先出排序的到账 */
    public List<FxPendingVO> pending() {
        List<PaymentReceiptDO> rows = receiptMapper.selectList(openWrapper(null, null, false));
        Map<String, List<PaymentReceiptDO>> byPool = rows.stream()
                .collect(Collectors.groupingBy(FxSettlementService::poolKey, LinkedHashMap::new, Collectors.toList()));
        Map<Long, ReceiptRowVO> views = receiptRows.of(rows).stream().collect(Collectors.toMap(ReceiptRowVO::getId, Function.identity()));
        List<FxPendingVO> out = new ArrayList<>();
        byPool.keySet().stream().sorted().forEach(key -> {
            List<PaymentReceiptDO> list = byPool.get(key);
            Integer unit = list.get(0).getBusinessUnitId();
            String currency = list.get(0).getCurrencyCode();
            FxPendingVO vo = new FxPendingVO();
            vo.setBusinessUnitId(unit);
            vo.setCurrencyCode(currency);
            vo.setBalance(list.stream().map(FxSettlementService::unsettled).reduce(BigDecimal.ZERO, BigDecimal::add));
            vo.setBookCny(list.stream().map(r -> unsettled(r).multiply(bookRate(r)).setScale(2, RoundingMode.HALF_UP))
                    .reduce(BigDecimal.ZERO, BigDecimal::add));
            vo.setReceipts(list.stream().map(r -> {
                ReceiptRowVO row = views.get(r.getId());
                row.setExchangeRate(bookRate(r));
                return row;
            }).toList());
            out.add(vo);
        });
        return out;
    }

    private List<FxSettlementVO> toVos(List<FxSettlementDO> rows, boolean withAllocations) {
        if (rows.isEmpty()) {
            return List.of();
        }
        // 详情里已作废的结汇单显示作废前的分摊（分摊只在作废时软删除）
        boolean voidedDetail = withAllocations && rows.size() == 1 && rows.get(0).getStatus() == FinanceConstants.FX_VOID;
        List<FxSettlementAllocationDO> allocs = voidedDetail
                ? allocationMapper.selectList(new LambdaQueryWrapper<FxSettlementAllocationDO>()
                        .eq(FxSettlementAllocationDO::getSettlementId, rows.get(0).getId())
                        .orderByAsc(FxSettlementAllocationDO::getSortOrder))
                : allocations(rows.stream().map(FxSettlementDO::getId).toList());
        Map<Long, List<FxSettlementAllocationDO>> bySettlement = allocs.stream()
                .collect(Collectors.groupingBy(FxSettlementAllocationDO::getSettlementId));
        Map<Long, ReceiptRowVO> receipts = !withAllocations || allocs.isEmpty() ? Map.of()
                : receiptRows.of(receiptMapper.selectBatchIds(allocs.stream().map(FxSettlementAllocationDO::getReceiptId).distinct().toList()))
                .stream().collect(Collectors.toMap(ReceiptRowVO::getId, Function.identity()));
        Set<Integer> bankIds = rows.stream().flatMap(s -> java.util.stream.Stream.of(s.getBankAccountId(), s.getOutAccountId()))
                .filter(Objects::nonNull).collect(Collectors.toSet());
        Map<Integer, BankAccountDO> banks = bankIds.isEmpty() ? Map.of()
                : bankAccountMapper.selectBatchIds(bankIds).stream().collect(Collectors.toMap(BankAccountDO::getId, b -> b));
        Map<String, Long> latestIds = new HashMap<>();
        rows.stream().map(s -> poolKey(s.getBusinessUnitId(), s.getCurrencyCode())).distinct().forEach(k -> {
            FxSettlementDO any = rows.stream().filter(s -> poolKey(s.getBusinessUnitId(), s.getCurrencyCode()).equals(k)).findFirst().orElseThrow();
            FxSettlementDO l = fxRates.latest(any.getBusinessUnitId(), any.getCurrencyCode());
            if (l != null) {
                latestIds.put(k, l.getId());
            }
        });
        List<FxSettlementVO> out = new ArrayList<>(rows.size());
        for (FxSettlementDO s : rows) {
            FxSettlementVO vo = new FxSettlementVO();
            vo.setId(s.getId());
            vo.setSettleNo(s.getSettleNo());
            vo.setBusinessUnitId(s.getBusinessUnitId());
            vo.setCurrencyCode(s.getCurrencyCode());
            vo.setSettleDate(s.getSettleDate());
            vo.setAmount(s.getAmount());
            vo.setAmountCny(s.getAmountCny());
            vo.setExchangeRate(s.getExchangeRate());
            vo.setFeeAmount(s.getFeeAmount());
            vo.setFeeAmountCny(s.getFeeAmountCny());
            vo.setBankAccountId(s.getBankAccountId());
            BankAccountDO b = s.getBankAccountId() == null ? null : banks.get(s.getBankAccountId());
            vo.setBankAccountName(b == null ? null : BankAccountService.label(b));
            vo.setOutAccountId(s.getOutAccountId());
            BankAccountDO ob = s.getOutAccountId() == null ? null : banks.get(s.getOutAccountId());
            vo.setOutAccountName(ob == null ? null : BankAccountService.label(ob));
            vo.setRemark(s.getRemark());
            vo.setMigrated(Objects.equals(s.getMigrated(), 1));
            vo.setStatus(s.getStatus());
            vo.setVoidReason(s.getVoidReason());
            vo.setVoidedBy(s.getVoidedBy());
            vo.setVoidedAt(s.getVoidedAt());
            List<FxSettlementAllocationDO> mine = bySettlement.getOrDefault(s.getId(), List.of());
            vo.setAllocationCount(mine.size());
            vo.setLatest(s.getId().equals(latestIds.get(poolKey(s.getBusinessUnitId(), s.getCurrencyCode()))));
            if (withAllocations) {
                vo.setAllocations(mine.stream().map(a -> {
                    FxSettlementVO.Allocation x = new FxSettlementVO.Allocation();
                    x.setAmount(a.getAmount());
                    x.setAmountCny(a.getAmountCny());
                    x.setFeeAmountCny(a.getFeeAmountCny());
                    x.setReceipt(receipts.get(a.getReceiptId()));
                    return x;
                }).toList());
            }
            vo.setCreateTime(s.getCreateTime());
            vo.setCreateBy(s.getCreateBy());
            vo.setUpdateTime(s.getUpdateTime());
            vo.setUpdateBy(s.getUpdateBy());
            out.add(vo);
        }
        return out;
    }

    // ---------------------------------------------------------------- 工具

    private static BigDecimal unsettled(PaymentReceiptDO r) {
        return r.getNetAmount().subtract(r.getSettledAmount());
    }

    /** 先进先出池：事业部 + 币种（公司没有事业部时只按币种） */
    private static String poolKey(PaymentReceiptDO r) {
        return poolKey(r.getBusinessUnitId(), r.getCurrencyCode());
    }

    private static String poolKey(Integer unit, String currency) {
        return (unit == null ? "" : String.format("%010d", unit)) + "/" + currency;
    }

    /** 某事业部某币种（currency 为空时全部池子）还没结完的有效到账，按先进先出排序 */
    private LambdaQueryWrapper<PaymentReceiptDO> openWrapper(Integer unit, String currency, boolean byUnit) {
        LambdaQueryWrapper<PaymentReceiptDO> w = new LambdaQueryWrapper<PaymentReceiptDO>()
                .eq(PaymentReceiptDO::getTenantId, PiStore.tenantId())
                .eq(PaymentReceiptDO::getKind, SalesConstants.KIND_RECEIPT)
                .eq(PaymentReceiptDO::getStatus, SalesConstants.RECORD_VALID)
                .isNull(PaymentReceiptDO::getDeletedAt)
                .in(PaymentReceiptDO::getSettleStatus, OPEN);
        if (currency != null) {
            w.eq(PaymentReceiptDO::getCurrencyCode, currency);
        }
        if (byUnit) {
            w.eq(unit != null, PaymentReceiptDO::getBusinessUnitId, unit).isNull(unit == null, PaymentReceiptDO::getBusinessUnitId);
        }
        return w.orderByAsc(PaymentReceiptDO::getReceiptDate).orderByAsc(PaymentReceiptDO::getId);
    }

    private List<PaymentReceiptDO> lockOpen(Integer unit, String currency) {
        return receiptMapper.selectList(openWrapper(unit, currency, true).last("FOR UPDATE"));
    }

    private Map<Long, PaymentReceiptDO> lockReceipts(List<Long> ids) {
        if (ids.isEmpty()) {
            return Map.of();
        }
        return receiptMapper.selectList(new LambdaQueryWrapper<PaymentReceiptDO>()
                        .in(PaymentReceiptDO::getId, ids)
                        .orderByAsc(PaymentReceiptDO::getId)
                        .last("FOR UPDATE"))
                .stream().collect(Collectors.toMap(PaymentReceiptDO::getId, Function.identity()));
    }

    private List<FxSettlementAllocationDO> allocations(List<Long> settlementIds) {
        return allocationMapper.selectList(new LambdaQueryWrapper<FxSettlementAllocationDO>()
                .in(FxSettlementAllocationDO::getSettlementId, settlementIds)
                .isNull(FxSettlementAllocationDO::getDeletedAt)
                .orderByAsc(FxSettlementAllocationDO::getSortOrder));
    }

    private FxSettlementDO byKey(String key) {
        return settlementMapper.selectOne(new LambdaQueryWrapper<FxSettlementDO>()
                .eq(FxSettlementDO::getTenantId, PiStore.tenantId())
                .eq(FxSettlementDO::getIdempotencyKey, key)
                .last("LIMIT 1"));
    }
}
