package com.zhul.erp.modules.sales.service.impl;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.modules.inquiry.support.CurrentUserResolver;
import com.zhul.erp.modules.masterdata.entity.CustomerDO;
import com.zhul.erp.modules.masterdata.repository.CustomerMapper;
import com.zhul.erp.modules.sales.constants.SalesConstants;
import com.zhul.erp.modules.sales.dto.ReceiptRecordPageVO;
import com.zhul.erp.modules.sales.dto.ReceiptRecordQuery;
import com.zhul.erp.modules.sales.dto.ReceiptRowVO;
import com.zhul.erp.modules.sales.dto.UnclaimedListVO;
import com.zhul.erp.modules.sales.dto.UnclaimedReceiptRequest;
import com.zhul.erp.modules.sales.entity.PaymentReceiptDO;
import com.zhul.erp.modules.sales.entity.ProformaInvoiceDO;
import com.zhul.erp.modules.sales.entity.SalesOrderDO;
import com.zhul.erp.modules.sales.repository.PaymentReceiptMapper;
import com.zhul.erp.modules.sales.repository.ProformaInvoiceMapper;
import com.zhul.erp.modules.sales.service.ReceiptLedgerService;
import com.zhul.erp.modules.sales.support.ReceiptDocs;
import com.zhul.erp.modules.sales.support.PaymentMethods;
import com.zhul.erp.modules.sales.support.PiStore;
import com.zhul.erp.modules.sales.support.PiSummary;
import com.zhul.erp.modules.sales.support.ReceiptMoney;
import com.zhul.erp.modules.sales.support.ReceiptRows;
import com.zhul.erp.modules.system.entity.BankAccountDO;
import com.zhul.erp.modules.system.service.BankAccountService;
import com.zhul.erp.modules.system.service.LogService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;

@Service
@RequiredArgsConstructor
public class ReceiptLedgerServiceImpl implements ReceiptLedgerService {

    private final com.zhul.erp.modules.finance.support.FxRates fxRates;

    private static final int RECENT_CLAIMED = 20;
    private static final int KEYWORD_LIMIT = 500;

    private final ReceiptDocs receiptDocs;
    private final PaymentReceiptMapper receiptMapper;
    private final com.zhul.erp.modules.inventory.service.InventoryPeriods periods;
    private final ProformaInvoiceMapper piMapper;
    private final CustomerMapper customerMapper;
    private final PiStore store;
    private final PiSummary summary;
    private final PaymentMethods paymentMethods;
    private final ReceiptRows receiptRows;
    private final BankAccountService bankAccountService;
    private final com.zhul.erp.modules.finance.support.FundPosting fundPosting;
    private final com.zhul.erp.modules.system.service.BusinessUnitService businessUnitService;
    private final CurrentUserResolver currentUser;
    private final com.zhul.erp.modules.sales.repository.SalesOrderMapper orderMapper;
    private final LogService logService;

    // ---------------------------------------------------------------- 未认领到账

    @Override
    public UnclaimedListVO unclaimed(String keyword, String currencyCode, Integer businessUnitId) {
        int tenant = PiStore.tenantId();
        LambdaQueryWrapper<PaymentReceiptDO> w = base(tenant)
                .isNull(PaymentReceiptDO::getPiId)
                .isNull(PaymentReceiptDO::getSoId)
                .eq(PaymentReceiptDO::getStatus, SalesConstants.RECORD_VALID)
                .eq(businessUnitId != null, PaymentReceiptDO::getBusinessUnitId, businessUnitId);
        if (StringUtils.hasText(currencyCode)) {
            w.eq(PaymentReceiptDO::getCurrencyCode, currencyCode.trim().toUpperCase(Locale.ROOT));
        }
        if (StringUtils.hasText(keyword)) {
            String kw = keyword.trim();
            w.and(x -> x.like(PaymentReceiptDO::getPayer, kw).or().like(PaymentReceiptDO::getNote, kw)
                    .or().apply("CAST(amount AS CHAR) LIKE {0}", "%" + kw.replace(",", "") + "%"));
        }
        w.orderByDesc(PaymentReceiptDO::getReceiptDate).orderByDesc(PaymentReceiptDO::getId);
        UnclaimedListVO vo = new UnclaimedListVO();
        vo.setUnclaimed(receiptRows.of(receiptMapper.selectList(w)));
        vo.setRecentClaimed(receiptRows.of(receiptMapper.selectList(base(tenant)
                .isNotNull(PaymentReceiptDO::getClaimedBy)
                .and(x -> x.isNotNull(PaymentReceiptDO::getPiId).or().isNotNull(PaymentReceiptDO::getSoId))
                .eq(PaymentReceiptDO::getStatus, SalesConstants.RECORD_VALID)
                .orderByDesc(PaymentReceiptDO::getClaimedAt)
                .last("LIMIT " + RECENT_CLAIMED))));
        return vo;
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public ReceiptRowVO registerUnclaimed(UnclaimedReceiptRequest req) {
        String currency = req.getCurrencyCode().trim().toUpperCase(Locale.ROOT);
        // 按入库的两位 HALF_UP 舍入后判断（audit BUS-040）
        if (req.getAmount().setScale(2, java.math.RoundingMode.HALF_UP).signum() <= 0) {
            throw new BizException("到账金额需要大于 0");
        }
        BankAccountDO bank = bankAccountService.requireReceive(req.getBankAccountId(), currency);
        PaymentMethods.Method method = paymentMethods.offline(req.getPaymentMethod());
        // 未认领到账先按收款账户的事业部归属（账户适用多个事业部时须选），认领后改为订单的
        Integer unit = unclaimedUnit(bank, req.getBusinessUnitId());
        BigDecimal rate = fxRates.estimate(unit, currency);
        PaymentReceiptDO r = new PaymentReceiptDO();
        r.setTenantId(PiStore.tenantId());
        r.setPiId(null);
        r.setKind(SalesConstants.KIND_RECEIPT);
        r.setCurrencyCode(currency);
        PaymentReceiptServiceImpl.setMethod(r, method);
        ReceiptMoney.apply(r, req.getAmount().setScale(2, RoundingMode.HALF_UP), BigDecimal.ZERO, rate);
        r.setFeeDiff(BigDecimal.ZERO);
        r.setPayer(trim(req.getPayer(), 128));
        r.setReceiptDate(req.getReceiptDate());
        r.setBankAccountId(bank.getId());
        r.setBusinessUnitId(unit);
        r.setFileKeys("[]");
        r.setNote(trim(req.getNote(), 300));
        r.setStatus(SalesConstants.RECORD_VALID);
        r.setVoidReason("");
        r.setOperatorId(currentUserId());
        receiptDocs.number(r);
        periods.requireMoneyOpen(r.getReceiptDate(), "登记");
        receiptMapper.insert(r);
        fundPosting.receipt(r, r.getPayer());
        receiptDocs.log(r, "登记", "未认领到账：" + ReceiptDocs.money(r) + (r.getPayer().isEmpty() ? "" : "，付款人 " + r.getPayer()));
        Map<String, Object> after = new LinkedHashMap<>();
        after.put("amount", currency + " " + r.getAmount());
        after.put("payer", r.getPayer());
        after.put("netAmountCny", r.getNetAmountCny());
        logService.recordOperateLog(SalesConstants.MENU_RECEIPTS, "登记未认领到账", null, after);
        return receiptRows.of(List.of(r)).get(0);
    }

    /** 未认领到账的事业部：账户只适用一个事业部时取它；适用多个或全部时须选，且须在适用范围内 */
    private Integer unclaimedUnit(BankAccountDO bank, Integer requested) {
        if (!businessUnitService.enabled()) {
            return null;
        }
        Integer single = bankAccountService.singleUnit(bank.getId());
        if (requested == null) {
            if (single == null) {
                throw new BizException("「" + BankAccountService.label(bank) + "」适用多个事业部，请选择这笔到账的事业部");
            }
            return single;
        }
        Integer unit = businessUnitService.require(requested);
        if (!bankAccountService.covers(bank.getId(), unit)) {
            throw new BizException("「" + BankAccountService.label(bank) + "」不适用所选事业部");
        }
        return unit;
    }

    @Override
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public void unclaim(Long id, String reason) {
        String why = requireReason(reason);
        PaymentReceiptDO found = require(id);
        if ((found.getPiId() == null && found.getSoId() == null) || found.getClaimedBy() == null) {
            throw new BizException("这笔到账不是认领来的，不能取消认领");
        }
        // 先锁 PI / 订单再锁收款记录（与认领的加锁顺序一致）
        ProformaInvoiceDO pi = found.getPiId() == null ? null : store.lockVisible(found.getPiId());
        SalesOrderDO so = found.getSoId() == null ? null : lockOrder(found.getSoId());
        PaymentReceiptDO r = lockRow(id);
        if (!Objects.equals(r.getPiId(), pi == null ? null : pi.getId()) || !Objects.equals(r.getSoId(), so == null ? null : so.getId())
                || r.getStatus() != SalesConstants.RECORD_VALID) {
            throw new BizException("这笔到账状态已变化，请刷新后再试");
        }
        // 取消认领后回到收款账户的事业部；已在订单事业部结过汇的不能换回（结汇池按事业部分开）
        Integer single = r.getBankAccountId() == null ? null : bankAccountService.singleUnit(r.getBankAccountId());
        Integer accountUnit = single == null ? r.getBusinessUnitId() : single;
        if (!Objects.equals(accountUnit, r.getBusinessUnitId()) && r.getSettledAmount() != null && r.getSettledAmount().signum() > 0) {
            throw new BizException("这笔到账已结汇，不能取消认领，请先作废结汇单");
        }
        String offset = ReceiptDocs.money(r);
        if (ReceiptMoney.isRmb(r)) {
            // 人民币收款认领来的：恢复为原来的人民币到账，清掉抵扣金额（openspec rmb-wallet-receipt）
            BigDecimal cny = r.getReceivedAmount();
            r.setCurrencyCode("CNY");
            r.setReceivedCurrency("");
            r.setReceivedAmount(null);
            ReceiptMoney.apply(r, cny, BigDecimal.ZERO, BigDecimal.ONE);
        }
        r.setPiId(null);
        r.setSoId(null);
        r.setSlipId(null);
        r.setClaimedBy(null);
        r.setClaimedAt(null);
        r.setBusinessUnitId(accountUnit);
        r.setBuMismatch(0);
        receiptMapper.updateById(r);
        fundPosting.retagReceipt(r);
        receiptDocs.log(r, "取消认领", "从 " + (pi != null ? pi.getPiNo() : so.getSoNo()) + " 退回未认领" + (offset.equals(ReceiptDocs.money(r)) ? "" : "（原抵扣 " + offset + "）") + "：" + why);
        if (pi != null) {
            summary.refresh(pi);
        } else {
            summary.refreshOrder(so);
        }
        logService.recordOperateLog(SalesConstants.MENU_RECEIPTS, "取消认领",
                Map.of(pi != null ? "piNo" : "soNo", pi != null ? pi.getPiNo() : so.getSoNo(), "amount", r.getCurrencyCode() + " " + r.getAmount()),
                Map.of("reason", why));
    }

    private SalesOrderDO lockOrder(Long soId) {
        SalesOrderDO so = orderMapper.selectOne(new LambdaQueryWrapper<SalesOrderDO>().eq(SalesOrderDO::getId, soId).last("FOR UPDATE"));
        if (so == null || so.getDeletedAt() != null || !Objects.equals(so.getTenantId(), PiStore.tenantId())) {
            throw new BizException("销售订单不存在");
        }
        return so;
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void voidUnclaimed(Long id, String reason) {
        String why = requireReason(reason);
        require(id);
        PaymentReceiptDO r = lockRow(id);
        if (r.getPiId() != null || r.getSoId() != null) {
            throw new BizException("这笔到账已被认领，请在 PI 或订单上作废，或先取消认领");
        }
        if (r.getStatus() == SalesConstants.RECORD_VOID) {
            throw new BizException("这笔到账已作废");
        }
        fxRates.requireNotSettled(r);
        periods.requireMoneyOpen(r.getReceiptDate(), "作废");
        r.setStatus(SalesConstants.RECORD_VOID);
        r.setVoidReason(trim(why, 200));
        r.setVoidedAt(java.time.LocalDateTime.now());
        receiptMapper.updateById(r);
        fundPosting.voidReceipt(r, r.getVoidReason());
        receiptDocs.log(r, "作废", r.getVoidReason());
        logService.recordOperateLog(SalesConstants.MENU_RECEIPTS, "作废未认领到账",
                Map.of("amount", r.getCurrencyCode() + " " + r.getAmount(), "payer", r.getPayer()), Map.of("reason", r.getVoidReason()));
    }

    // ---------------------------------------------------------------- 收款记录

    @Override
    public ReceiptRecordPageVO records(ReceiptRecordQuery q) {
        int tenant = PiStore.tenantId();
        LambdaQueryWrapper<PaymentReceiptDO> w = base(tenant)
                // 余额抵扣不是新到账的钱，不进收款单列表与报税统计（在 PI 收款面板与客户余额流水中查看）
                .ne(PaymentReceiptDO::getPaymentMethod, SalesConstants.METHOD_CREDIT);
        // 默认只列有效、已认领的；勾选后一并列出已作废与未认领（change finance-cash-docs）
        boolean all = Boolean.TRUE.equals(q.getIncludeVoid());
        if (!all) {
            w.eq(PaymentReceiptDO::getStatus, SalesConstants.RECORD_VALID)
                    .and(x -> x.isNotNull(PaymentReceiptDO::getPiId).or().isNotNull(PaymentReceiptDO::getSoId));
        }
        if (q.getDateFrom() != null) {
            w.ge(PaymentReceiptDO::getReceiptDate, q.getDateFrom());
        }
        if (q.getDateTo() != null) {
            w.le(PaymentReceiptDO::getReceiptDate, q.getDateTo());
        }
        if (StringUtils.hasText(q.getPaymentMethod())) {
            w.eq(PaymentReceiptDO::getPaymentMethod, q.getPaymentMethod().trim());
        }
        if (q.getChannel() != null) {
            w.eq(PaymentReceiptDO::getChannel, q.getChannel());
        }
        if (q.getSettleStatus() != null) {
            w.eq(PaymentReceiptDO::getSettleStatus, q.getSettleStatus());
        }
        if (q.getBusinessUnitId() != null) {
            w.eq(PaymentReceiptDO::getBusinessUnitId, q.getBusinessUnitId());
        }
        if (StringUtils.hasText(q.getCurrencyCode())) {
            w.eq(PaymentReceiptDO::getCurrencyCode, q.getCurrencyCode().trim().toUpperCase(Locale.ROOT));
        }
        if (StringUtils.hasText(q.getKeyword())) {
            String kw = q.getKeyword().trim();
            List<Long> customerIds = customerMapper.selectList(new LambdaQueryWrapper<CustomerDO>()
                            .select(CustomerDO::getId)
                            .eq(CustomerDO::getTenantId, tenant)
                            .and(x -> x.like(CustomerDO::getName, kw).or().like(CustomerDO::getShortName, kw)
                                    .or().like(CustomerDO::getContactName, kw))
                            .last("LIMIT " + KEYWORD_LIMIT))
                    .stream().map(CustomerDO::getId).toList();
            LambdaQueryWrapper<ProformaInvoiceDO> pw = new LambdaQueryWrapper<ProformaInvoiceDO>()
                    .select(ProformaInvoiceDO::getId)
                    .eq(ProformaInvoiceDO::getTenantId, tenant)
                    .and(x -> {
                        x.like(ProformaInvoiceDO::getPiNo, kw);
                        if (!customerIds.isEmpty()) {
                            x.or().in(ProformaInvoiceDO::getCustomerId, customerIds);
                        }
                    })
                    .last("LIMIT " + KEYWORD_LIMIT);
            List<Long> piIds = piMapper.selectList(pw).stream().map(ProformaInvoiceDO::getId).toList();
            List<Long> soIds = orderMapper.selectList(new LambdaQueryWrapper<SalesOrderDO>()
                            .select(SalesOrderDO::getId)
                            .eq(SalesOrderDO::getTenantId, tenant)
                            .in(SalesOrderDO::getSource, SalesConstants.ORDER_RECEIPT_SOURCES)
                            .and(x -> {
                                x.like(SalesOrderDO::getSoNo, kw);
                                if (!customerIds.isEmpty()) {
                                    x.or().in(SalesOrderDO::getCustomerId, customerIds);
                                }
                            })
                            .last("LIMIT " + KEYWORD_LIMIT))
                    .stream().map(SalesOrderDO::getId).toList();
            w.and(x -> {
                x.like(PaymentReceiptDO::getReceiptNo, kw).or().like(PaymentReceiptDO::getPlatformOrderNo, kw).or().like(PaymentReceiptDO::getPayer, kw);
                if (!piIds.isEmpty()) {
                    x.or().in(PaymentReceiptDO::getPiId, piIds);
                }
                if (!soIds.isEmpty()) {
                    x.or().in(PaymentReceiptDO::getSoId, soIds);
                }
            });
        }
        // 汇总按筛选结果（只算有效、已认领的到账），列表分页
        List<PaymentReceiptDO> valid = receiptMapper.selectList(w.clone().eq(PaymentReceiptDO::getStatus, SalesConstants.RECORD_VALID)
                .and(x -> x.isNotNull(PaymentReceiptDO::getPiId).or().isNotNull(PaymentReceiptDO::getSoId)));
        ReceiptRecordPageVO vo = new ReceiptRecordPageVO();
        vo.setSummary(List.of(summarize(valid, SalesConstants.CHANNEL_ONLINE), summarize(valid, SalesConstants.CHANNEL_OFFLINE),
                summarize(valid, 0)));
        long total = receiptMapper.selectCount(w);
        int size = q.getPageSize() == null || q.getPageSize() <= 0 ? 20 : Math.min(q.getPageSize(), 100);
        int page = Math.max(1, q.getPage() == null ? 1 : q.getPage());
        // 列表页统一按更新时间倒序；对账时可按到账日期排
        if ("receiptDate".equals(q.getSort())) {
            w.orderByDesc(PaymentReceiptDO::getReceiptDate);
        } else {
            w.orderByDesc(PaymentReceiptDO::getUpdateTime);
        }
        w.orderByDesc(PaymentReceiptDO::getId)
                .last("LIMIT " + (long) (page - 1) * size + ", " + size);
        vo.setTotal(total);
        vo.setRecords(total == 0 ? List.of() : receiptRows.of(receiptMapper.selectList(w)));
        return vo;
    }

    /** channel 为 0 时汇总全部 */
    private static ReceiptRecordPageVO.Summary summarize(List<PaymentReceiptDO> rows, int channel) {
        Map<String, BigDecimal> amounts = new TreeMap<>();
        Map<String, BigDecimal> fees = new TreeMap<>();
        BigDecimal netCny = BigDecimal.ZERO;
        BigDecimal openCny = BigDecimal.ZERO;
        long count = 0;
        for (PaymentReceiptDO r : rows) {
            if (channel != 0 && !Objects.equals(r.getChannel(), channel)) {
                continue;
            }
            count++;
            amounts.merge(r.getCurrencyCode(), r.getAmount(), BigDecimal::add);
            BigDecimal fee = nz(r.getPlatformFee()).add(nz(r.getFeeDiff()));
            if (fee.signum() > 0) {
                fees.merge(r.getCurrencyCode(), fee, BigDecimal::add);
            }
            netCny = netCny.add(nz(r.getNetAmountCny()));
            if (Objects.equals(r.getSettleStatus(), SalesConstants.SETTLE_NONE) || Objects.equals(r.getSettleStatus(), SalesConstants.SETTLE_PARTIAL)) {
                openCny = openCny.add(nz(r.getNetAmountCny()));
            }
        }
        ReceiptRecordPageVO.Summary s = new ReceiptRecordPageVO.Summary();
        s.setChannel(channel);
        s.setCount(count);
        s.setAmounts(money(amounts));
        s.setFees(money(fees));
        s.setNetAmountCny(netCny);
        s.setOpenNetAmountCny(openCny);
        return s;
    }

    private static List<ReceiptRecordPageVO.Money> money(Map<String, BigDecimal> map) {
        List<ReceiptRecordPageVO.Money> list = new ArrayList<>(map.size());
        map.forEach((c, a) -> {
            ReceiptRecordPageVO.Money m = new ReceiptRecordPageVO.Money();
            m.setCurrencyCode(c);
            m.setAmount(a);
            list.add(m);
        });
        return list;
    }

    // ---------------------------------------------------------------- 内部

    private LambdaQueryWrapper<PaymentReceiptDO> base(int tenant) {
        return new LambdaQueryWrapper<PaymentReceiptDO>()
                .eq(PaymentReceiptDO::getTenantId, tenant)
                .eq(PaymentReceiptDO::getKind, SalesConstants.KIND_RECEIPT)
                .isNull(PaymentReceiptDO::getDeletedAt);
    }

    private PaymentReceiptDO require(Long id) {
        PaymentReceiptDO r = id == null ? null : receiptMapper.selectById(id);
        if (r == null || r.getDeletedAt() != null || !Objects.equals(r.getTenantId(), PiStore.tenantId())
                || r.getKind() != SalesConstants.KIND_RECEIPT) {
            throw new BizException("到账记录不存在");
        }
        return r;
    }

    private PaymentReceiptDO lockRow(Long id) {
        return receiptMapper.selectOne(new LambdaQueryWrapper<PaymentReceiptDO>().eq(PaymentReceiptDO::getId, id).last("FOR UPDATE"));
    }

    private static String requireReason(String reason) {
        String why = reason == null ? "" : reason.trim();
        if (why.isEmpty()) {
            throw new BizException("请填写原因");
        }
        return why;
    }

    private static BigDecimal nz(BigDecimal v) {
        return v == null ? BigDecimal.ZERO : v;
    }

    private Long currentUserId() {
        Long id = currentUser.resolve();
        return id == null ? 0L : id;
    }

    private static String trim(String s, int max) {
        String t = s == null ? "" : s.trim();
        return t.length() > max ? t.substring(0, max) : t;
    }
}
