package com.zhul.erp.modules.finance.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.common.utils.MoneyText;
import com.zhul.erp.modules.finance.dto.SaveVoucherAccountsRequest;
import com.zhul.erp.modules.finance.dto.SaveVoucherBankAccountsRequest;
import com.zhul.erp.modules.finance.dto.VoucherBankAccountVO;
import com.zhul.erp.modules.finance.dto.VoucherCustomerVO;
import com.zhul.erp.modules.finance.dto.VoucherAccountVO;
import com.zhul.erp.modules.finance.dto.VoucherMonthDetailVO;
import com.zhul.erp.modules.finance.dto.VoucherMonthVO;
import com.zhul.erp.modules.finance.dto.VoucherSupplierVO;
import com.zhul.erp.modules.finance.entity.VoucherAccountDO;
import com.zhul.erp.modules.finance.entity.VoucherDO;
import com.zhul.erp.modules.finance.entity.VoucherEntryDO;
import com.zhul.erp.modules.finance.entity.VoucherMonthDO;
import com.zhul.erp.modules.finance.repository.VoucherAccountMapper;
import com.zhul.erp.modules.finance.repository.VoucherEntryMapper;
import com.zhul.erp.modules.finance.repository.VoucherMapper;
import com.zhul.erp.modules.finance.repository.VoucherMonthMapper;
import com.zhul.erp.modules.finance.support.VoucherDraft;
import com.zhul.erp.modules.finance.support.VoucherRules;
import com.zhul.erp.modules.finance.support.VoucherRules.Action;
import com.zhul.erp.modules.inquiry.support.CurrentUserResolver;
import com.zhul.erp.modules.inquiry.support.InquiryLookups;
import com.zhul.erp.modules.inventory.constants.InvConstants;
import com.zhul.erp.modules.inventory.dto.LedgerRowVO;
import com.zhul.erp.modules.inventory.entity.InvCostAdjustDO;
import com.zhul.erp.modules.inventory.entity.InvCostAdjustItemDO;
import com.zhul.erp.modules.inventory.entity.InvMoveDO;
import com.zhul.erp.modules.inventory.entity.InvPeriodDO;
import com.zhul.erp.modules.inventory.repository.InvCostAdjustItemMapper;
import com.zhul.erp.modules.inventory.repository.InvCostAdjustMapper;
import com.zhul.erp.modules.inventory.repository.InvMoveMapper;
import com.zhul.erp.modules.inventory.repository.InvPeriodMapper;
import com.zhul.erp.modules.inventory.service.InventoryQueryService;
import com.zhul.erp.modules.sales.support.PiStore;
import com.zhul.erp.modules.system.entity.BankAccountDO;
import com.zhul.erp.modules.system.repository.BankAccountMapper;
import com.zhul.erp.modules.system.service.LogService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * 业务凭证（spec finance/business-voucher）：库存月结结账时按单据生成凭证，与库存账核对，按 T+ 凭证导入模板导出。
 * <ul>
 *   <li>一张凭证 = 一张来源单据的一次库存动作（流水按「单据类型 + 单据 + 业务类型 + 业务日期」分组），成本调整一张调整单一张；</li>
 *   <li>金额取当月库存流水与成本调整明细（月份结账后不再变化），只做加减，不再舍入；</li>
 *   <li>分录记业务项，T+ 科目编码在导出时按科目设置取，改科目不用重新生成。</li>
 * </ul>
 * 事务边界：生成、作废在库存月结的结账、反结账事务里执行（同一事务提交）；手动生成、导出、改设置各自一个事务。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class VoucherService {

    private static final String MENU = "/finance/vouchers";
    private static final String CNY = "CNY";
    private static final int ACTIVE = 1;
    /** 不生成凭证的原因里，缺少公司账户的前缀（缺少收款 / 付款 / 入账 / 退款账户） */
    private static final String MISSING_ACCOUNT = "缺少";
    private static final int VOIDED = 2;
    /** 收付款凭证的外币口径：到账月末前已结汇的按结汇汇率，其余按下单汇率 */
    private static final int FX_RULE_SETTLE = 2;

    private final VoucherMapper voucherMapper;
    private final VoucherEntryMapper entryMapper;
    private final VoucherMonthMapper monthMapper;
    private final VoucherAccountMapper accountMapper;
    private final InvMoveMapper moveMapper;
    private final InvCostAdjustMapper adjustMapper;
    private final FxDifferenceService fxDifferences;
    private final InvCostAdjustItemMapper adjustItemMapper;
    private final InvPeriodMapper periodMapper;
    private final InventoryQueryService inventoryQueries;
    private final CurrentUserResolver currentUser;
    private final InquiryLookups lookups;
    private final LogService logService;
    private final JdbcTemplate jdbc;
    private final CashVoucherBuilder cashBuilder;
    private final BankAccountMapper bankAccountMapper;

    private static final Comparator<VoucherDraft> ORDER = Comparator.comparing((VoucherDraft d) -> d.date)
            .thenComparing(d -> d.docNo).thenComparing(d -> d.bizType);

    // ---------------------------------------------------------------- 生成与作废

    /** 结账时生成该月凭证（库存类与收付款类，在结账事务内调用） */
    @Transactional(rollbackFor = Exception.class)
    public int generate(YearMonth m, Long periodId) {
        int tenant = PiStore.tenantId();
        fixVoucherRate(m, true);
        List<VoucherDraft> drafts = new ArrayList<>(build(m));
        drafts.addAll(cashBuilder.build(m).drafts());
        drafts.sort(ORDER);
        Long operator = currentUser.resolve();
        LocalDateTime now = LocalDateTime.now();
        VoucherMonthDO month = new VoucherMonthDO();
        month.setTenantId(tenant);
        month.setPeriodId(periodId);
        month.setPeriodMonth(m.toString());
        month.setGeneratedBy(operator);
        month.setGeneratedByName(userName(operator));
        month.setGeneratedAt(now);
        month.setCashGeneratedAt(now);
        month.setFxRule(FX_RULE_SETTLE);
        month.setExportCount(0);
        monthMapper.insert(month);
        persist(drafts, periodId, m);
        log.info("业务凭证已生成，month={}, count={}", m, drafts.size());
        return drafts.size();
    }

    /**
     * 该月外币到账记下收款凭证用的汇率（作废凭证时清空）；只供凭证使用，不算修改收款单，不更新 update_time。
     * 在生成凭证之前写：凭证取的就是这个值，生成期间收款单被认领改了汇率也不会两边不一致。
     */
    private void fixVoucherRate(YearMonth m, boolean generated) {
        jdbc.update("UPDATE payment_receipt SET voucher_rate = " + (generated ? "COALESCE(book_rate, exchange_rate)" : "NULL")
                        + " WHERE tenant_id = ? AND kind = 2 AND currency_code <> 'CNY' AND deleted_at IS NULL"
                        + " AND receipt_date >= ? AND receipt_date < ?",
                PiStore.tenantId(), m.atDay(1), m.plusMonths(1).atDay(1));
    }

    /** 写入凭证与分录：金额为人民币，公司账户一侧带原币与汇率；分析维度写到每条分录 */
    private void persist(List<VoucherDraft> drafts, Long periodId, YearMonth m) {
        for (VoucherDraft d : drafts) {
            Rows r = toRows(d, periodId, m);
            voucherMapper.insert(r.head());
            for (VoucherEntryDO en : r.lines()) {
                en.setVoucherId(r.head().getId());
                entryMapper.insert(en);
            }
        }
    }

    /** 一张凭证草稿对应的凭证头与分录（没有 ID）；落库与预览共用，保证两边字段一致 */
    private record Rows(VoucherDO head, List<VoucherEntryDO> lines) {
    }

    private static Rows toRows(VoucherDraft d, Long periodId, YearMonth m) {
        int tenant = PiStore.tenantId();
        VoucherDO v = new VoucherDO();
        v.setTenantId(tenant);
        v.setPeriodId(periodId);
        v.setPeriodMonth(m.toString());
        v.setCategory(d.category);
        v.setSourceDocType(d.docType);
        v.setSourceDocId(d.docId);
        v.setSourceDocNo(d.docNo);
        v.setBizType(d.bizType);
        v.setVoucherDate(d.date);
        v.setSummary(d.summary());
        v.setCurrencyCode(CNY);
        v.setDebitTotal(d.total(VoucherRules.DR));
        v.setCreditTotal(d.total(VoucherRules.CR));
        v.setStatus(ACTIVE);
        List<VoucherEntryDO> lines = new ArrayList<>(d.lines().size());
        int no = 0;
        for (Map.Entry<VoucherDraft.LineKey, VoucherDraft.Line> e : d.lines().entrySet()) {
            VoucherDraft.LineKey k = e.getKey();
            VoucherEntryDO en = new VoucherEntryDO();
            en.setTenantId(tenant);
            en.setLineNo(++no);
            en.setItemKey(k.item());
            en.setPartnerType(k.partnerType());
            en.setPartnerId(k.partnerId());
            en.setPartnerName(k.partnerName());
            en.setDirection(k.side());
            en.setCurrencyCode(k.currency());
            en.setOrigAmount(e.getValue().orig());
            en.setExchangeRate(VoucherDraft.rate(k, e.getValue()));
            en.setAmount(e.getValue().amount());
            en.setBusinessUnitId(d.businessUnitId);
            en.setSalespersonId(d.salespersonId);
            en.setSoId(d.soId);
            lines.add(en);
        }
        return new Rows(v, lines);
    }

    /** 反结账时作废该月凭证（在反结账事务内调用），返回作废前是否导出过 */
    @Transactional(rollbackFor = Exception.class)
    public boolean voidMonth(YearMonth m) {
        int tenant = PiStore.tenantId();
        VoucherMonthDO month = activeMonth(m);
        if (month == null) {
            return false;
        }
        LocalDateTime now = LocalDateTime.now();
        List<Long> ids = activeVouchers(m).stream().map(VoucherDO::getId).toList();
        if (!ids.isEmpty()) {
            entryMapper.update(null, new LambdaUpdateWrapper<VoucherEntryDO>()
                    .eq(VoucherEntryDO::getTenantId, tenant)
                    .in(VoucherEntryDO::getVoucherId, ids)
                    .isNull(VoucherEntryDO::getDeletedAt)
                    .set(VoucherEntryDO::getDeletedAt, now)
                    .set(VoucherEntryDO::getUpdateTime, now));
            voucherMapper.update(null, new LambdaUpdateWrapper<VoucherDO>()
                    .eq(VoucherDO::getTenantId, tenant)
                    .in(VoucherDO::getId, ids)
                    .set(VoucherDO::getStatus, VOIDED)
                    .set(VoucherDO::getDeletedAt, now)
                    .set(VoucherDO::getUpdateTime, now));
        }
        monthMapper.update(null, new LambdaUpdateWrapper<VoucherMonthDO>()
                .eq(VoucherMonthDO::getTenantId, tenant)
                .eq(VoucherMonthDO::getId, month.getId())
                .set(VoucherMonthDO::getDeletedAt, now)
                .set(VoucherMonthDO::getUpdateTime, now));
        fixVoucherRate(m, false);
        boolean exported = nz(month.getExportCount()) > 0;
        log.info("业务凭证已作废，month={}, count={}, exported={}", m, ids.size(), exported);
        return exported;
    }

    /** 该月凭证是否导出过（反结账确认框提示用） */
    public boolean exported(YearMonth m) {
        VoucherMonthDO month = activeMonth(m);
        return month != null && nz(month.getExportCount()) > 0;
    }

    /** 上线前已结账、还没有凭证的月份：手动生成 */
    @Transactional(rollbackFor = Exception.class)
    public VoucherMonthDetailVO generateManually(String month) {
        YearMonth m = parse(month);
        // 锁住月结行：与结账、反结账、并发的手动生成串行
        List<Long> locked = jdbc.queryForList("SELECT id FROM inv_period WHERE tenant_id = ? AND period_month = ? FOR UPDATE",
                Long.class, PiStore.tenantId(), m.toString());
        InvPeriodDO p = locked.isEmpty() ? null : periodMapper.selectById(locked.get(0));
        if (p == null || !Objects.equals(p.getStatus(), InvConstants.PERIOD_CLOSED)) {
            throw new BizException(m + " 还没结账，结账时会自动生成凭证");
        }
        if (activeMonth(m) != null) {
            throw new BizException(m + " 已经有凭证了");
        }
        int count = generate(m, p.getId());
        logService.recordOperateLog(MENU, "生成凭证", null, Map.of("month", m.toString(), "count", count));
        return detail(month);
    }

    /** 上线前结账、已有库存类凭证的月份：补生成收付款类凭证（类别 5–8），已有凭证不动 */
    @Transactional(rollbackFor = Exception.class)
    public VoucherMonthDetailVO generateCash(String month) {
        YearMonth m = parse(month);
        List<Long> locked = jdbc.queryForList("SELECT id FROM inv_period WHERE tenant_id = ? AND period_month = ? FOR UPDATE",
                Long.class, PiStore.tenantId(), m.toString());
        InvPeriodDO p = locked.isEmpty() ? null : periodMapper.selectById(locked.get(0));
        if (p == null || !Objects.equals(p.getStatus(), InvConstants.PERIOD_CLOSED)) {
            throw new BizException(m + " 还没结账，结账时会自动生成凭证");
        }
        VoucherMonthDO row = activeMonth(m);
        if (row == null) {
            throw new BizException(m + " 还没有凭证，请点「生成凭证」");
        }
        if (row.getCashGeneratedAt() != null) {
            throw new BizException(m + " 已经有收付款凭证了");
        }
        monthMapper.update(null, new LambdaUpdateWrapper<VoucherMonthDO>()
                .eq(VoucherMonthDO::getTenantId, PiStore.tenantId())
                .eq(VoucherMonthDO::getId, row.getId())
                .set(VoucherMonthDO::getFxRule, FX_RULE_SETTLE)
                .set(VoucherMonthDO::getUpdateTime, LocalDateTime.now()));
        fixVoucherRate(m, true);
        List<VoucherDraft> drafts = cashBuilder.build(m).drafts();
        persist(drafts, p.getId(), m);
        monthMapper.update(null, new LambdaUpdateWrapper<VoucherMonthDO>()
                .eq(VoucherMonthDO::getTenantId, PiStore.tenantId())
                .eq(VoucherMonthDO::getId, row.getId())
                .set(VoucherMonthDO::getCashGeneratedAt, LocalDateTime.now())
                .set(VoucherMonthDO::getUpdateTime, LocalDateTime.now()));
        log.info("收付款凭证已补生成，month={}, count={}", m, drafts.size());
        logService.recordOperateLog(MENU, "生成收付款凭证", null, Map.of("month", m.toString(), "count", drafts.size()));
        return detail(month);
    }

    // ---------------------------------------------------------------- 库存类凭证

    /** 按当月流水与成本调整明细生成凭证草稿，按日期、单号排序 */
    private List<VoucherDraft> build(YearMonth m) {
        int tenant = PiStore.tenantId();
        LocalDate start = m.atDay(1);
        LocalDate end = m.plusMonths(1).atDay(1);
        List<InvMoveDO> moves = moveMapper.selectList(new LambdaQueryWrapper<InvMoveDO>()
                .select(InvMoveDO::getId, InvMoveDO::getDocType, InvMoveDO::getDocId, InvMoveDO::getDocNo, InvMoveDO::getBizType,
                        InvMoveDO::getBizDate, InvMoveDO::getBatchId, InvMoveDO::getAmountCny)
                .eq(InvMoveDO::getTenantId, tenant)
                .ge(InvMoveDO::getBizDate, start)
                .lt(InvMoveDO::getBizDate, end)
                .in(InvMoveDO::getOpType, List.of(InvConstants.OP_IN, InvConstants.OP_OUT))
                .in(InvMoveDO::getBizType, VoucherRules.ACTIONS.keySet()));
        List<InvCostAdjustDO> adjusts = adjustMapper.selectList(new LambdaQueryWrapper<InvCostAdjustDO>()
                .eq(InvCostAdjustDO::getTenantId, tenant)
                .eq(InvCostAdjustDO::getPeriodMonth, m.toString())
                .eq(InvCostAdjustDO::getStatus, InvConstants.ADJUST_EFFECTIVE)
                .isNull(InvCostAdjustDO::getDeletedAt));
        List<InvCostAdjustItemDO> adjustItems = adjusts.isEmpty() ? List.of()
                : adjustItemMapper.selectList(new LambdaQueryWrapper<InvCostAdjustItemDO>()
                .eq(InvCostAdjustItemDO::getTenantId, tenant)
                .in(InvCostAdjustItemDO::getAdjustId, adjusts.stream().map(InvCostAdjustDO::getId).toList())
                .isNull(InvCostAdjustItemDO::getDeletedAt));

        Set<Long> batchIds = new LinkedHashSet<>();
        Set<Long> returnIds = new LinkedHashSet<>();
        Set<Long> outboundIds = new LinkedHashSet<>();
        for (InvMoveDO mv : moves) {
            batchIds.add(mv.getBatchId());
            collectDoc(mv.getDocType(), mv.getDocId(), returnIds, outboundIds);
        }
        for (InvCostAdjustItemDO i : adjustItems) {
            batchIds.add(i.getBatchId());
            if (Objects.equals(i.getPart(), InvConstants.PART_OTHER)) {
                collectDoc(i.getDocType(), i.getDocId(), returnIds, outboundIds);
            }
        }
        Map<Long, Long> batchSupplier = batchSuppliers(batchIds);
        Map<Long, Long> returnSupplier = idMap("SELECT id, supplier_id FROM purchase_return WHERE tenant_id = ? AND id IN ", returnIds);
        Map<Long, Long> outboundType = idMap("SELECT id, outbound_type FROM inv_other_outbound WHERE tenant_id = ? AND id IN ",
                outboundIds);

        List<VoucherDraft> drafts = new ArrayList<>();
        // 库存动作：一张单据的一次动作一张
        Map<List<Object>, VoucherDraft> byAction = new LinkedHashMap<>();
        for (InvMoveDO mv : moves) {
            Action a = VoucherRules.ACTIONS.get(mv.getBizType());
            VoucherDraft d = byAction.computeIfAbsent(List.of(mv.getDocType(), mv.getDocId(), mv.getBizType(), mv.getBizDate()),
                    k -> new VoucherDraft(a.category(), mv.getDocType(), mv.getDocId(), mv.getDocNo(), mv.getBizType(), mv.getBizDate(),
                            a.action()));
            // 库存商品记在动作的常规一侧：借方侧金额 = 库存增加额，贷方侧金额 = 库存减少额；反向动作因此为负（红字）
            BigDecimal amount = a.stockSide() == VoucherRules.DR ? mv.getAmountCny() : mv.getAmountCny().negate();
            int counterSide = a.stockSide() == VoucherRules.DR ? VoucherRules.CR : VoucherRules.DR;
            String counter = a.counter();
            if (counter == null) {
                int type = outboundType.getOrDefault(mv.getDocId(), (long) InvConstants.OO_SCRAP).intValue();
                counter = VoucherRules.otherOut(type);
                d.action = a.action() + " · " + InvConstants.OO_TYPE_NAMES.getOrDefault(type, "");
            }
            Long partner = null;
            if (a.supplier()) {
                partner = "PR".equals(mv.getDocType()) ? returnSupplier.get(mv.getDocId()) : batchSupplier.get(mv.getBatchId());
            }
            d.add(VoucherRules.STOCK, a.stockSide(), amount);
            d.addSupplier(counter, partner, counterSide, amount);
        }
        drafts.addAll(byAction.values());
        // 成本调整：一张调整单一张
        Map<Long, List<InvCostAdjustItemDO>> itemsByAdjust = adjustItems.stream()
                .collect(Collectors.groupingBy(InvCostAdjustItemDO::getAdjustId, LinkedHashMap::new, Collectors.toList()));
        for (InvCostAdjustDO a : adjusts) {
            VoucherDraft d = new VoucherDraft(VoucherRules.CAT_ADJUST, "CA", a.getId(), a.getAdjustNo(), InvConstants.BIZ_COST_ADJUST,
                    a.getAdjustDate(), "成本调整");
            String offset = VoucherRules.adjOffset(a.getReason());
            for (InvCostAdjustItemDO i : itemsByAdjust.getOrDefault(a.getId(), List.of())) {
                BigDecimal amount = i.getAmountCny();
                if (Objects.equals(i.getPart(), InvConstants.PART_STOCK)) {
                    d.add(VoucherRules.STOCK, VoucherRules.DR, amount);
                } else if (Objects.equals(i.getPart(), InvConstants.PART_SHIPPED)) {
                    d.add(VoucherRules.COGS, VoucherRules.DR, amount);
                } else if ("PR".equals(i.getDocType())) {
                    d.addSupplier(VoucherRules.AP, returnSupplier.get(i.getDocId()), VoucherRules.DR, amount);
                } else {
                    int type = outboundType.getOrDefault(i.getDocId(), (long) InvConstants.OO_SCRAP).intValue();
                    d.add(VoucherRules.otherOut(type), VoucherRules.DR, amount);
                }
                d.addSupplier(offset, batchSupplier.get(i.getBatchId()), VoucherRules.CR, amount);
            }
            d.partnerText = InvConstants.CA_REASON_NAMES.getOrDefault(a.getReason(), "");
            drafts.add(d);
        }
        drafts.removeIf(d -> d.lines().isEmpty());
        // 摘要里的往来单位：一个供应商写名称，多个写「第一个等」
        Set<Long> partners = new LinkedHashSet<>();
        drafts.forEach(d -> partners.addAll(d.suppliers));
        Map<Long, String> names = supplierNames(partners);
        for (VoucherDraft d : drafts) {
            String supplier = d.suppliers.isEmpty() ? "" : names.getOrDefault(d.suppliers.iterator().next(), "")
                    + (d.suppliers.size() > 1 ? " 等" : "");
            d.partnerText = (d.partnerText + " " + supplier).trim();
            BigDecimal dr = d.total(VoucherRules.DR);
            BigDecimal cr = d.total(VoucherRules.CR);
            if (dr.compareTo(cr) != 0) {
                throw new IllegalStateException("业务凭证借贷不平：" + d.summary() + " 借 " + dr + " 贷 " + cr);
            }
        }
        drafts.sort(ORDER);
        return drafts;
    }

    private static void collectDoc(String docType, Long docId, Set<Long> returnIds, Set<Long> outboundIds) {
        if (docId == null) {
            return;
        }
        if ("PR".equals(docType)) {
            returnIds.add(docId);
        } else if ("OO".equals(docType)) {
            outboundIds.add(docId);
        }
    }

    /** 批次 → 采购订单的供应商（退货入库、系统外入库、期初批次没有） */
    private Map<Long, Long> batchSuppliers(Collection<Long> batchIds) {
        List<Long> ids = batchIds.stream().filter(Objects::nonNull).distinct().toList();
        if (ids.isEmpty()) {
            return Map.of();
        }
        int tenant = PiStore.tenantId();
        List<Object> args = new ArrayList<>(List.of(tenant, tenant, tenant));
        args.addAll(ids);
        Map<Long, Long> out = new HashMap<>();
        jdbc.query("SELECT b.id, po.supplier_id FROM inv_batch b"
                        + " JOIN purchase_order_item pi ON pi.id = b.po_item_id AND pi.tenant_id = ?"
                        + " JOIN purchase_order po ON po.id = pi.po_id AND po.tenant_id = ?"
                        + " WHERE b.tenant_id = ? AND b.id IN (" + marks(ids.size()) + ")",
                rs -> {
                    long s = rs.getLong(2);
                    if (!rs.wasNull() && s > 0) {
                        out.put(rs.getLong(1), s);
                    }
                }, args.toArray());
        return out;
    }

    private Map<Long, Long> idMap(String sqlPrefix, Collection<Long> ids) {
        if (ids.isEmpty()) {
            return Map.of();
        }
        List<Object> args = new ArrayList<>();
        args.add(PiStore.tenantId());
        args.addAll(ids);
        Map<Long, Long> out = new HashMap<>();
        jdbc.query(sqlPrefix + "(" + marks(ids.size()) + ")", rs -> {
            long v = rs.getLong(2);
            if (!rs.wasNull()) {
                out.put(rs.getLong(1), v);
            }
        }, args.toArray());
        return out;
    }

    private Map<Long, String> supplierNames(Collection<Long> ids) {
        Map<Long, String> out = new HashMap<>();
        suppliers(ids).forEach(s -> out.put(s.getSupplierId(), s.getSupplierName()));
        return out;
    }

    private List<VoucherSupplierVO> suppliers(Collection<Long> ids) {
        List<Long> list = ids.stream().filter(Objects::nonNull).distinct().toList();
        if (list.isEmpty()) {
            return List.of();
        }
        List<Object> args = new ArrayList<>();
        args.add(PiStore.tenantId());
        args.addAll(list);
        return jdbc.query("SELECT id, name, supplier_code, tplus_partner_code FROM supplier WHERE tenant_id = ? AND id IN ("
                + marks(list.size()) + ") ORDER BY name", (rs, i) -> {
            VoucherSupplierVO v = new VoucherSupplierVO();
            v.setSupplierId(rs.getLong("id"));
            v.setSupplierName(rs.getString("name"));
            v.setSupplierCode(rs.getString("supplier_code"));
            v.setPartnerCode(rs.getString("tplus_partner_code"));
            return v;
        }, args.toArray());
    }

    // ---------------------------------------------------------------- 月份列表与详情

    /** 可预览的未结账月份在前，已结账月份在后，都按月份倒序 */
    public List<VoucherMonthVO> months() {
        int tenant = PiStore.tenantId();
        List<InvPeriodDO> closed = periodMapper.selectList(new LambdaQueryWrapper<InvPeriodDO>()
                .eq(InvPeriodDO::getTenantId, tenant)
                .eq(InvPeriodDO::getStatus, InvConstants.PERIOD_CLOSED)
                .orderByDesc(InvPeriodDO::getPeriodMonth));
        List<VoucherMonthVO> out = new ArrayList<>();
        List<YearMonth> open = previewMonths(closed.isEmpty() ? null : YearMonth.parse(closed.get(0).getPeriodMonth()));
        for (int i = open.size() - 1; i >= 0; i--) {
            out.add(previewRow(open.get(i)));
        }
        Map<String, VoucherMonthDO> monthRows = monthMapper.selectList(new LambdaQueryWrapper<VoucherMonthDO>()
                        .eq(VoucherMonthDO::getTenantId, tenant)
                        .isNull(VoucherMonthDO::getDeletedAt))
                .stream().collect(Collectors.toMap(VoucherMonthDO::getPeriodMonth, Function.identity(), (a, b) -> a));
        Map<String, Object[]> stats = new HashMap<>();
        jdbc.query("SELECT period_month, COUNT(*), SUM(debit_total), SUM(CASE WHEN exported_at IS NULL THEN 0 ELSE 1 END),"
                        + " SUM(CASE WHEN category < ? THEN 1 ELSE 0 END)"
                        + " FROM fin_voucher WHERE tenant_id = ? AND status = ? AND deleted_at IS NULL GROUP BY period_month",
                rs -> {
                    stats.put(rs.getString(1), new Object[]{rs.getInt(2), rs.getBigDecimal(3), rs.getInt(4), rs.getInt(5)});
                }, VoucherRules.CAT_RECEIPT, tenant, ACTIVE);
        for (InvPeriodDO p : closed) {
            VoucherMonthVO v = new VoucherMonthVO();
            v.setMonth(p.getPeriodMonth());
            v.setCurrencyCode(CNY);
            VoucherMonthDO row = monthRows.get(p.getPeriodMonth());
            v.setGenerated(row != null);
            if (row != null) {
                Object[] s = stats.getOrDefault(p.getPeriodMonth(), new Object[]{0, BigDecimal.ZERO, 0, 0});
                v.setVoucherCount((Integer) s[0]);
                v.setDebitTotal(money((BigDecimal) s[1]));
                v.setExportedVoucherCount((Integer) s[2]);
                v.setExportableVoucherCount((Integer) s[3]);
                v.setReconDiff(recon(YearMonth.parse(p.getPeriodMonth())).getDiff());
                v.setCashGenerated(row.getCashGeneratedAt() != null);
                if (row.getCashGeneratedAt() != null) {
                    v.setCashReconDiff(cashRecon(YearMonth.parse(p.getPeriodMonth())).getDiff());
                }
                v.setExportCount(nz(row.getExportCount()));
                v.setExportedByName(row.getExportedByName());
                v.setExportedAt(row.getExportedAt());
            }
            out.add(v);
        }
        return out;
    }

    /** 可预览的月份：最近一个已结账月份之后到本月；从未结账时只有本月 */
    private static List<YearMonth> previewMonths(YearMonth latestClosed) {
        YearMonth now = YearMonth.now();
        List<YearMonth> out = new ArrayList<>();
        for (YearMonth m = latestClosed == null ? now : latestClosed.plusMonths(1); !m.isAfter(now); m = m.plusMonths(1)) {
            out.add(m);
        }
        return out;
    }

    private boolean previewable(YearMonth m) {
        List<String> latest = jdbc.queryForList("SELECT MAX(period_month) FROM inv_period WHERE tenant_id = ? AND status = ?",
                String.class, PiStore.tenantId(), InvConstants.PERIOD_CLOSED);
        String l = latest.isEmpty() ? null : latest.get(0);
        return previewMonths(l == null ? null : YearMonth.parse(l)).contains(m);
    }

    /** 列表的预览行：只算张数、借方合计与问题数；实时计算失败时带上原因，不影响其他月份 */
    private VoucherMonthVO previewRow(YearMonth m) {
        VoucherMonthVO v = new VoucherMonthVO();
        v.setMonth(m.toString());
        v.setCurrencyCode(CNY);
        v.setPreview(true);
        v.setGenerated(false);
        try {
            VoucherMonthDetailVO d = preview(m, false);
            v.setVoucherCount(d.getVouchers().size());
            v.setDebitTotal(d.getDebitTotal());
            v.setIssueCount(d.getIssueCount());
        } catch (BizException e) {
            log.warn("业务凭证预览失败，month={}, reason={}", m, e.getMessage());
            v.setPreviewError(e.getMessage());
        } catch (RuntimeException e) {
            // 单据数据异常（如流水缺金额）只影响这一行，不能让整个月份列表打不开；详情页会照常报出原始错误
            log.error("业务凭证预览出错，month={}", m, e);
            v.setPreviewError("实时计算出错，请打开预览查看");
        }
        return v;
    }

    public VoucherMonthDetailVO detail(String month) {
        YearMonth m = parse(month);
        InvPeriodDO p = periodMapper.selectOne(new LambdaQueryWrapper<InvPeriodDO>()
                .eq(InvPeriodDO::getTenantId, PiStore.tenantId())
                .eq(InvPeriodDO::getPeriodMonth, m.toString())
                .last("LIMIT 1"));
        if (p == null || !Objects.equals(p.getStatus(), InvConstants.PERIOD_CLOSED)) {
            if (previewable(m)) {
                return preview(m, true);
            }
            throw new BizException(m + " 还没结账");
        }
        VoucherMonthDO row = activeMonth(m);
        VoucherMonthDetailVO v = new VoucherMonthDetailVO();
        v.setMonth(m.toString());
        v.setCurrencyCode(CNY);
        v.setGenerated(row != null);
        v.setRecon(recon(m));
        v.setPeriodCogsAmount(money(p.getCogsAmount()));
        v.setCategoryCounts(new LinkedHashMap<>());
        v.setMissingItems(List.of());
        v.setMissingItemVoucherCounts(Map.of());
        v.setMissingAccounts(List.of());
        v.setCashGenerated(false);
        v.setExportedVoucherCount(0);
        v.setExportableVoucherCount(0);
        v.setVouchers(List.of());
        v.setDebitTotal(money(null));
        v.setReturnInAmount(money(null));
        if (row == null) {
            return v;
        }
        v.setGeneratedByName(row.getGeneratedByName());
        v.setGeneratedAt(row.getGeneratedAt());
        v.setExportCount(nz(row.getExportCount()));
        v.setExportedByName(row.getExportedByName());
        v.setExportedAt(row.getExportedAt());
        v.setCashGenerated(row.getCashGeneratedAt() != null);
        v.setCashGeneratedAt(row.getCashGeneratedAt());
        if (row.getCashGeneratedAt() != null) {
            v.setCashRecon(cashRecon(m));
        }
        List<VoucherDO> vouchers = activeVouchers(m);
        fill(v, vouchers, entries(vouchers));
        return v;
    }

    /**
     * 未结账月份预览：与结账生成同一套规则（库存四类 + 收付款四类），不写库。
     * 凭证用序号作 ID；withRecon 为 false 时（列表）不算核对。
     */
    VoucherMonthDetailVO preview(YearMonth m, boolean withRecon) {
        List<VoucherDraft> drafts;
        CashVoucherBuilder.Result cash;
        try {
            drafts = new ArrayList<>(build(m));
            cash = cashBuilder.build(m);
        } catch (IllegalStateException e) {
            throw new BizException(e.getMessage(), e);
        }
        drafts.addAll(cash.drafts());
        drafts.sort(ORDER);
        List<VoucherDO> vouchers = new ArrayList<>(drafts.size());
        Map<Long, List<VoucherEntryDO>> entries = new HashMap<>();
        BigDecimal stockNet = BigDecimal.ZERO;
        Map<Integer, BigDecimal> cashVoucher = new LinkedHashMap<>();
        BigDecimal cogs = BigDecimal.ZERO;
        long id = 0;
        for (VoucherDraft d : drafts) {
            Rows r = toRows(d, null, m);
            r.head().setId(++id);
            for (VoucherEntryDO e : r.lines()) {
                e.setVoucherId(id);
                if (VoucherRules.STOCK.equals(e.getItemKey())) {
                    stockNet = stockNet.add(e.getDirection() == VoucherRules.DR ? e.getAmount() : e.getAmount().negate());
                }
                if (d.category >= VoucherRules.CAT_RECEIPT
                        && (VoucherRules.BANK.equals(e.getItemKey()) || VoucherRules.EMP_PAYABLE.equals(e.getItemKey()))) {
                    cashVoucher.merge(d.category, CashVoucherBuilder.money(d.category, e.getItemKey(), e.getDirection(), e.getAmount()),
                            BigDecimal::add);
                }
            }
            if (d.category == VoucherRules.CAT_COGS && !InvConstants.BIZ_RETURN_IN.equals(d.bizType)
                    && !InvConstants.BIZ_RETURN_IN_UNDO.equals(d.bizType)) {
                cogs = cogs.add(r.head().getDebitTotal());
            }
            vouchers.add(r.head());
            entries.put(id, r.lines());
        }
        VoucherMonthDetailVO v = new VoucherMonthDetailVO();
        v.setMonth(m.toString());
        v.setCurrencyCode(CNY);
        v.setGenerated(true);
        v.setCashGenerated(true);
        v.setPreview(true);
        v.setPreviewAt(LocalDateTime.now());
        v.setExportCount(0);
        v.setPeriodCogsAmount(money(cogs));
        if (withRecon) {
            v.setRecon(recon(m, stockNet));
            v.setCashRecon(cashRecon(m, cashVoucher, cash));
        }
        fill(v, vouchers, entries);
        v.setPendingFxDifferences((int) fxDifferences.pendingIn(m));
        v.setIssueCount(v.getMissingItems().size() + v.getMissingAccounts().size() + issueDocs(cash.skipped()).size()
                + v.getPendingFxDifferences());
        return v;
    }

    /** 结账前要处理的单据：缺少公司账户、没作废（同月作废的不算）；历史迁移不算 */
    private static Set<List<Object>> issueDocs(List<CashVoucherBuilder.Skipped> skipped) {
        Set<List<Object>> voided = new HashSet<>();
        skipped.stream().filter(CashVoucherBuilder.Skipped::voided).forEach(k -> voided.add(List.of(k.docType(), k.docId())));
        Set<List<Object>> out = new LinkedHashSet<>();
        for (CashVoucherBuilder.Skipped k : skipped) {
            List<Object> key = List.of(k.docType(), k.docId());
            if (!k.voided() && k.reason().startsWith(MISSING_ACCOUNT) && !voided.contains(key)) {
                out.add(key);
            }
        }
        return out;
    }

    /** 凭证列表、分录、缺科目统计：已结账读库里的凭证，预览传实时算出的凭证 */
    private void fill(VoucherMonthDetailVO v, List<VoucherDO> vouchers, Map<Long, List<VoucherEntryDO>> entries) {
        Map<String, String[]> accounts = accountMap();
        Map<Long, BankAccountDO> banks = bankAccounts();
        Map<Integer, Set<Long>> partnerIds = new HashMap<>();
        entries.values().forEach(l -> l.forEach(e -> partnerIds.computeIfAbsent(e.getPartnerType(), k -> new LinkedHashSet<>())
                .add(e.getPartnerId())));
        Map<Long, String> supplierNames = supplierNames(partnerIds.getOrDefault(VoucherRules.PARTNER_SUPPLIER, Set.of()));
        Map<Long, String> customerNames = customers(partnerIds.getOrDefault(VoucherRules.PARTNER_CUSTOMER, Set.of())).stream()
                .collect(Collectors.toMap(VoucherCustomerVO::getCustomerId, VoucherCustomerVO::getCustomerName, (a, b) -> a));
        Map<String, Set<Long>> missing = new LinkedHashMap<>();
        Map<Long, Set<Long>> missingBanks = new LinkedHashMap<>();
        int exported = 0;
        int exportable = 0;
        Map<Integer, Integer> counts = new LinkedHashMap<>();
        BigDecimal debit = BigDecimal.ZERO.setScale(2);
        BigDecimal returnIn = BigDecimal.ZERO.setScale(2);
        List<VoucherMonthDetailVO.Voucher> list = new ArrayList<>();
        for (VoucherDO d : vouchers) {
            VoucherMonthDetailVO.Voucher x = new VoucherMonthDetailVO.Voucher();
            x.setId(d.getId());
            x.setVoucherDate(d.getVoucherDate());
            x.setCategory(d.getCategory());
            x.setCategoryName(VoucherRules.CATEGORY_NAMES.get(d.getCategory()));
            x.setSourceDocType(d.getSourceDocType());
            x.setSourceDocId(d.getSourceDocId());
            x.setSourceDocNo(d.getSourceDocNo());
            x.setBizType(d.getBizType());
            x.setSummary(d.getSummary());
            splitSummary(x);
            x.setDebitTotal(d.getDebitTotal());
            x.setExportedAt(d.getExportedAt());
            if (d.getExportedAt() != null) {
                exported++;
            }
            if (VoucherRules.exportable(d.getCategory())) {
                exportable++;
            }
            List<VoucherMonthDetailVO.Entry> es = new ArrayList<>();
            for (VoucherEntryDO e : entries.getOrDefault(d.getId(), List.of())) {
                VoucherMonthDetailVO.Entry y = new VoucherMonthDetailVO.Entry();
                y.setItemKey(e.getItemKey());
                y.setItemName(VoucherRules.itemLabel(e.getItemKey()));
                if (VoucherRules.BANK.equals(e.getItemKey())) {
                    BankAccountDO b = e.getPartnerId() == null ? null : banks.get(e.getPartnerId());
                    y.setAccountCode(b == null ? "" : nzs(b.getTplusCode()));
                    y.setAccountName(b == null ? "" : nzs(b.getTplusName()));
                    if (!StringUtils.hasText(y.getAccountCode()) && e.getPartnerId() != null) {
                        missingBanks.computeIfAbsent(e.getPartnerId(), k -> new LinkedHashSet<>()).add(d.getId());
                    }
                } else {
                    String[] acc = accounts.get(e.getItemKey());
                    y.setAccountCode(acc == null ? "" : acc[0]);
                    y.setAccountName(acc == null ? "" : acc[1]);
                    if (!StringUtils.hasText(y.getAccountCode())) {
                        missing.computeIfAbsent(y.getItemName(), k -> new LinkedHashSet<>()).add(d.getId());
                    }
                }
                y.setPartnerType(e.getPartnerType());
                y.setPartnerId(e.getPartnerId());
                y.setPartnerName(partnerName(e, supplierNames, customerNames));
                y.setCurrencyCode(e.getCurrencyCode());
                y.setOrigAmount(e.getOrigAmount());
                y.setExchangeRate(e.getExchangeRate());
                if (e.getDirection() == VoucherRules.DR) {
                    y.setDebit(e.getAmount());
                } else {
                    y.setCredit(e.getAmount());
                }
                es.add(y);
            }
            x.setEntries(es);
            list.add(x);
            counts.merge(d.getCategory(), 1, Integer::sum);
            debit = debit.add(d.getDebitTotal());
            if (InvConstants.BIZ_RETURN_IN.equals(d.getBizType()) || InvConstants.BIZ_RETURN_IN_UNDO.equals(d.getBizType())) {
                returnIn = returnIn.add(d.getDebitTotal());
            }
        }
        v.setVouchers(list);
        v.setCategoryCounts(counts);
        v.setDebitTotal(debit);
        v.setReturnInAmount(returnIn);
        v.setMissingItems(new ArrayList<>(missing.keySet()));
        List<VoucherMonthDetailVO.MissingAccount> ma = new ArrayList<>();
        missingBanks.forEach((id, vs) -> {
            VoucherMonthDetailVO.MissingAccount a = new VoucherMonthDetailVO.MissingAccount();
            a.setBankAccountId(id);
            a.setLabel(CashVoucherBuilder.accountLabel(banks.get(id)));
            a.setVoucherCount(vs.size());
            ma.add(a);
        });
        v.setMissingAccounts(ma);
        v.setExportedVoucherCount(exported);
        v.setExportableVoucherCount(exportable);
        Map<String, Integer> itemCounts = new LinkedHashMap<>();
        missing.forEach((k, vs) -> itemCounts.put(k, vs.size()));
        v.setMissingItemVoucherCounts(itemCounts);
    }

    /** 分录上的往来单位名称：供应商、客户取当前名称，其余（线上店铺、员工、公司账户）取生成时的快照 */
    private static String partnerName(VoucherEntryDO e, Map<Long, String> suppliers, Map<Long, String> customers) {
        int type = e.getPartnerType() == null ? 0 : e.getPartnerType();
        if (type == VoucherRules.PARTNER_SUPPLIER) {
            return e.getPartnerId() == null ? null : suppliers.get(e.getPartnerId());
        }
        if (type == VoucherRules.PARTNER_CUSTOMER) {
            return e.getPartnerId() == null ? null : customers.get(e.getPartnerId());
        }
        return StringUtils.hasText(e.getPartnerName()) ? e.getPartnerName() : null;
    }

    /**
     * 收付款核对（spec「收付款核对」）：每类 已生成凭证 + 不生成凭证 = 当月单据合计，都取钱的一侧（公司账户、员工垫付）的人民币。
     * 已生成凭证取库里的分录；单据合计与不生成凭证按当前单据重算，结账后单据有变动时出现差额。
     */
    VoucherMonthDetailVO.CashRecon cashRecon(YearMonth m) {
        int tenant = PiStore.tenantId();
        Map<Integer, BigDecimal> voucher = new LinkedHashMap<>();
        jdbc.query("SELECT v.category, e.item_key, e.direction, SUM(e.amount) FROM fin_voucher_entry e"
                        + " JOIN fin_voucher v ON v.id = e.voucher_id AND v.tenant_id = ?"
                        + " WHERE e.tenant_id = ? AND e.deleted_at IS NULL AND v.period_month = ? AND v.status = ? AND v.deleted_at IS NULL"
                        + " AND v.category >= ? AND e.item_key IN (?, ?) GROUP BY v.category, e.item_key, e.direction",
                rs -> {
                    int cat = rs.getInt(1);
                    voucher.merge(cat, CashVoucherBuilder.money(cat, rs.getString(2), rs.getInt(3), rs.getBigDecimal(4)), BigDecimal::add);
                }, tenant, tenant, m.toString(), ACTIVE, VoucherRules.CAT_RECEIPT, VoucherRules.BANK, VoucherRules.EMP_PAYABLE);
        return cashRecon(m, voucher, cashBuilder.build(m));
    }

    /** 收付款核对：凭证金额由调用方给（已结账取库里分录，预览取实时凭证），单据合计与不生成凭证按当前单据重算 */
    private VoucherMonthDetailVO.CashRecon cashRecon(YearMonth m, Map<Integer, BigDecimal> voucherAmounts, CashVoucherBuilder.Result built) {
        Map<Integer, BigDecimal> voucher = new LinkedHashMap<>();
        Map<Integer, BigDecimal> skipped = new LinkedHashMap<>();
        VoucherRules.CASH_CATEGORIES.forEach(k -> {
            voucher.put(k, voucherAmounts.getOrDefault(k, BigDecimal.ZERO));
            skipped.put(k, BigDecimal.ZERO);
        });
        Set<List<Object>> issues = issueDocs(built.skipped());
        List<VoucherMonthDetailVO.NoVoucherDoc> docs = new ArrayList<>();
        for (CashVoucherBuilder.Skipped k : built.skipped()) {
            skipped.merge(k.category(), k.amountCny(), BigDecimal::add);
            VoucherMonthDetailVO.NoVoucherDoc d = new VoucherMonthDetailVO.NoVoucherDoc();
            d.setCategory(k.category());
            d.setCategoryName(VoucherRules.CATEGORY_NAMES.get(k.category()));
            d.setDocType(k.docType());
            d.setDocId(k.docId());
            d.setDocNo(k.docNo());
            d.setDate(k.date());
            d.setReason(k.reason());
            d.setVoided(k.voided());
            d.setIssue(!k.voided() && issues.contains(List.of(k.docType(), k.docId())));
            d.setCurrencyCode(k.currency());
            d.setOrigAmount(money(k.origAmount()));
            d.setAmountCny(money(k.amountCny()));
            docs.add(d);
        }
        List<VoucherMonthDetailVO.CashReconRow> rows = new ArrayList<>();
        BigDecimal diff = BigDecimal.ZERO.setScale(2);
        for (Integer k : VoucherRules.CASH_CATEGORIES) {
            VoucherMonthDetailVO.CashReconRow r = new VoucherMonthDetailVO.CashReconRow();
            r.setCategory(k);
            r.setCategoryName(VoucherRules.CATEGORY_NAMES.get(k));
            r.setVoucherAmount(money(voucher.get(k)));
            r.setNoVoucherAmount(money(skipped.get(k)));
            r.setDocAmount(money(built.docTotals().get(k)));
            r.setDiff(r.getDocAmount().subtract(r.getVoucherAmount()).subtract(r.getNoVoucherAmount()));
            diff = diff.add(r.getDiff().abs());
            rows.add(r);
        }
        VoucherMonthDetailVO.CashRecon out = new VoucherMonthDetailVO.CashRecon();
        out.setRows(rows);
        out.setNoVoucherDocs(docs);
        out.setDiff(diff);
        return out;
    }

    /** 摘要 = 动作 单号 往来单位；拆开给前端把单号做成链接 */
    private static void splitSummary(VoucherMonthDetailVO.Voucher x) {
        String s = x.getSummary();
        String no = x.getSourceDocNo();
        int at = StringUtils.hasText(no) ? s.indexOf(" " + no) : -1;
        if (at < 0) {
            x.setAction(s);
            x.setPartnerText("");
            return;
        }
        x.setAction(s.substring(0, at));
        x.setPartnerText(s.substring(at + no.length() + 1).trim());
    }

    /** 期初 + 凭证里库存商品净额 + 不生成凭证的变动 = 期末；期初、期末取库存月结（全部仓库合计，已结账读快照） */
    VoucherMonthDetailVO.Recon recon(YearMonth m) {
        int tenant = PiStore.tenantId();
        BigDecimal stockNet = jdbc.queryForObject("SELECT COALESCE(SUM(CASE WHEN e.direction = 1 THEN e.amount ELSE -e.amount END), 0)"
                        + " FROM fin_voucher_entry e JOIN fin_voucher v ON v.id = e.voucher_id AND v.tenant_id = ?"
                        + " WHERE e.tenant_id = ? AND e.deleted_at IS NULL AND e.item_key = ?"
                        + " AND v.period_month = ? AND v.status = ? AND v.deleted_at IS NULL",
                BigDecimal.class, tenant, tenant, VoucherRules.STOCK, m.toString(), ACTIVE);
        return recon(m, stockNet);
    }

    /** 库存核对：凭证里库存商品净额由调用方给（已结账取库里分录，预览取实时凭证） */
    private VoucherMonthDetailVO.Recon recon(YearMonth m, BigDecimal stockNet) {
        int tenant = PiStore.tenantId();
        List<LedgerRowVO> ledger = inventoryQueries.ledgerAll(m.toString());
        BigDecimal opening = ledger.stream().map(LedgerRowVO::getOpeningAmount).filter(Objects::nonNull)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal closing = ledger.stream().map(LedgerRowVO::getClosingAmount).filter(Objects::nonNull)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        Map<String, BigDecimal> noVoucher = new LinkedHashMap<>();
        VoucherRules.NO_VOUCHER.keySet().stream().sorted().forEach(k -> noVoucher.put(k, BigDecimal.ZERO));
        List<Object> args = new ArrayList<>(List.of(tenant, java.sql.Date.valueOf(m.atDay(1)),
                java.sql.Date.valueOf(m.plusMonths(1).atDay(1))));
        args.addAll(VoucherRules.NO_VOUCHER.keySet());
        jdbc.query("SELECT biz_type, SUM(amount_cny) FROM inv_move WHERE tenant_id = ? AND biz_date >= ? AND biz_date < ?"
                        + " AND op_type NOT IN (7, 8) AND biz_type IN (" + marks(VoucherRules.NO_VOUCHER.size()) + ") GROUP BY biz_type",
                rs -> {
                    noVoucher.put(rs.getString(1), rs.getBigDecimal(2));
                }, args.toArray());
        VoucherMonthDetailVO.Recon r = new VoucherMonthDetailVO.Recon();
        r.setOpeningAmount(money(opening));
        r.setStockNetAmount(money(stockNet));
        r.setClosingAmount(money(closing));
        List<VoucherMonthDetailVO.NoVoucherItem> items = new ArrayList<>();
        BigDecimal nv = BigDecimal.ZERO;
        for (Map.Entry<String, BigDecimal> e : noVoucher.entrySet()) {
            VoucherMonthDetailVO.NoVoucherItem i = new VoucherMonthDetailVO.NoVoucherItem();
            i.setBizType(e.getKey());
            i.setName(VoucherRules.NO_VOUCHER.get(e.getKey()));
            i.setAmount(money(e.getValue()));
            items.add(i);
            nv = nv.add(i.getAmount());
        }
        r.setNoVoucherItems(items);
        r.setNoVoucherAmount(money(nv));
        r.setDiff(r.getOpeningAmount().add(r.getStockNetAmount()).add(r.getNoVoucherAmount()).subtract(r.getClosingAmount()));
        return r;
    }

    // ---------------------------------------------------------------- 科目设置

    public List<VoucherAccountVO> accounts() {
        Map<String, String[]> map = accountMap();
        List<VoucherAccountVO> out = new ArrayList<>();
        for (VoucherRules.Item i : VoucherRules.ITEMS) {
            VoucherAccountVO v = new VoucherAccountVO();
            v.setItemKey(i.key());
            v.setGroup(i.group());
            v.setItemName(i.name());
            String[] acc = map.get(i.key());
            v.setAccountCode(acc[0]);
            v.setAccountName(acc[1]);
            out.add(v);
        }
        return out;
    }

    @Transactional(rollbackFor = Exception.class)
    public List<VoucherAccountVO> saveAccounts(SaveVoucherAccountsRequest req) {
        int tenant = PiStore.tenantId();
        Map<String, String[]> before = accountMap();
        Map<String, VoucherAccountDO> rows = accountMapper.selectList(new LambdaQueryWrapper<VoucherAccountDO>()
                        .eq(VoucherAccountDO::getTenantId, tenant))
                .stream().collect(Collectors.toMap(VoucherAccountDO::getItemKey, Function.identity(), (a, b) -> a));
        Map<String, String> changedBefore = new LinkedHashMap<>();
        Map<String, String> changedAfter = new LinkedHashMap<>();
        for (SaveVoucherAccountsRequest.Item i : req.getItems()) {
            if (VoucherRules.item(i.getItemKey()) == null) {
                throw new BizException("没有这个业务项：" + i.getItemKey());
            }
            String code = trim(i.getAccountCode());
            String name = trim(i.getAccountName());
            String[] old = before.get(i.getItemKey());
            if (old[0].equals(code) && old[1].equals(name)) {
                continue;
            }
            VoucherAccountDO row = rows.get(i.getItemKey());
            if (row == null) {
                row = new VoucherAccountDO();
                row.setTenantId(tenant);
                row.setItemKey(i.getItemKey());
                row.setStatus(1);
            }
            row.setAccountCode(code);
            row.setAccountName(name);
            if (row.getId() == null) {
                accountMapper.insert(row);
            } else {
                accountMapper.updateById(row);
            }
            String label = VoucherRules.itemLabel(i.getItemKey());
            changedBefore.put(label, (old[0] + " " + old[1]).trim());
            changedAfter.put(label, (code + " " + name).trim());
        }
        if (!changedAfter.isEmpty()) {
            logService.recordOperateLog(MENU, "科目设置", changedBefore, changedAfter);
        }
        return accounts();
    }

    /** 凭证里出现过的供应商（可按名称、编码搜索） */
    public List<VoucherSupplierVO> voucherSuppliers(String keyword) {
        int tenant = PiStore.tenantId();
        List<Long> ids = jdbc.queryForList("SELECT DISTINCT e.partner_id FROM fin_voucher_entry e"
                + " JOIN fin_voucher v ON v.id = e.voucher_id AND v.tenant_id = ? AND v.status = ? AND v.deleted_at IS NULL"
                + " WHERE e.tenant_id = ? AND e.partner_type = ? AND e.partner_id IS NOT NULL AND e.deleted_at IS NULL",
                Long.class, tenant, ACTIVE, tenant, VoucherRules.PARTNER_SUPPLIER);
        String k = trim(keyword).toLowerCase();
        return suppliers(ids).stream()
                .filter(s -> k.isEmpty() || nzs(s.getSupplierName()).toLowerCase().contains(k)
                        || nzs(s.getSupplierCode()).toLowerCase().contains(k))
                .toList();
    }

    @Transactional(rollbackFor = Exception.class)
    public VoucherSupplierVO saveSupplierCode(Long supplierId, String partnerCode) {
        List<VoucherSupplierVO> found = suppliers(List.of(supplierId));
        if (found.isEmpty()) {
            throw new BizException("供应商不存在");
        }
        String code = trim(partnerCode);
        String old = nzs(found.get(0).getPartnerCode());
        jdbc.update("UPDATE supplier SET tplus_partner_code = ?, update_time = NOW() WHERE tenant_id = ? AND id = ?",
                code, PiStore.tenantId(), supplierId);
        logService.recordOperateLog(MENU, "设置往来单位编码", Map.of("supplier", found.get(0).getSupplierName(), "code", old),
                Map.of("supplier", found.get(0).getSupplierName(), "code", code));
        return suppliers(List.of(supplierId)).get(0);
    }

    /** 凭证里出现过的客户（可按名称、编码搜索） */
    public List<VoucherCustomerVO> voucherCustomers(String keyword) {
        int tenant = PiStore.tenantId();
        List<Long> ids = jdbc.queryForList("SELECT DISTINCT e.partner_id FROM fin_voucher_entry e"
                + " JOIN fin_voucher v ON v.id = e.voucher_id AND v.tenant_id = ? AND v.status = ? AND v.deleted_at IS NULL"
                + " WHERE e.tenant_id = ? AND e.partner_type = ? AND e.partner_id IS NOT NULL AND e.deleted_at IS NULL",
                Long.class, tenant, ACTIVE, tenant, VoucherRules.PARTNER_CUSTOMER);
        String k = trim(keyword).toLowerCase();
        return customers(ids).stream()
                .filter(c -> k.isEmpty() || nzs(c.getCustomerName()).toLowerCase().contains(k)
                        || nzs(c.getCustomerCode()).toLowerCase().contains(k))
                .toList();
    }

    @Transactional(rollbackFor = Exception.class)
    public VoucherCustomerVO saveCustomerCode(Long customerId, String partnerCode) {
        List<VoucherCustomerVO> found = customers(List.of(customerId));
        if (found.isEmpty()) {
            throw new BizException("客户不存在");
        }
        String code = trim(partnerCode);
        String old = nzs(found.get(0).getPartnerCode());
        jdbc.update("UPDATE customer SET tplus_partner_code = ?, update_time = NOW() WHERE tenant_id = ? AND id = ?",
                code, PiStore.tenantId(), customerId);
        logService.recordOperateLog(MENU, "设置客户往来单位编码", Map.of("customer", found.get(0).getCustomerName(), "code", old),
                Map.of("customer", found.get(0).getCustomerName(), "code", code));
        return customers(List.of(customerId)).get(0);
    }

    private List<VoucherCustomerVO> customers(Collection<Long> ids) {
        List<Long> list = ids.stream().filter(Objects::nonNull).distinct().toList();
        if (list.isEmpty()) {
            return List.of();
        }
        List<Object> args = new ArrayList<>();
        args.add(PiStore.tenantId());
        args.addAll(list);
        return jdbc.query("SELECT id, name, customer_code, tplus_partner_code FROM customer WHERE tenant_id = ? AND id IN ("
                + marks(list.size()) + ") ORDER BY name", (rs, i) -> {
            VoucherCustomerVO v = new VoucherCustomerVO();
            v.setCustomerId(rs.getLong("id"));
            v.setCustomerName(rs.getString("name"));
            v.setCustomerCode(rs.getString("customer_code"));
            v.setPartnerCode(rs.getString("tplus_partner_code"));
            return v;
        }, args.toArray());
    }

    /** 全部启用的公司账户（对公、对私、钱包）与 T+ 科目，对公在前 */
    public List<VoucherBankAccountVO> bankAccountSettings() {
        return bankAccounts().values().stream()
                .filter(b -> Objects.equals(b.getStatus(), 1))
                .sorted(Comparator.comparing((BankAccountDO b) -> b.getAccountType() == null ? 1 : b.getAccountType())
                        .thenComparing(b -> nzs(b.getBankName())).thenComparing(BankAccountDO::getId))
                .map(VoucherService::bankVo)
                .toList();
    }

    @Transactional(rollbackFor = Exception.class)
    public List<VoucherBankAccountVO> saveBankAccounts(SaveVoucherBankAccountsRequest req) {
        Map<Long, BankAccountDO> banks = bankAccounts();
        Map<String, String> before = new LinkedHashMap<>();
        Map<String, String> after = new LinkedHashMap<>();
        for (SaveVoucherBankAccountsRequest.Item i : req.getItems()) {
            BankAccountDO b = banks.get(i.getBankAccountId());
            if (b == null) {
                throw new BizException("公司账户不存在");
            }
            String code = trim(i.getAccountCode());
            String name = trim(i.getAccountTitle());
            if (code.equals(nzs(b.getTplusCode())) && name.equals(nzs(b.getTplusName()))) {
                continue;
            }
            jdbc.update("UPDATE tenant_bank_account SET tplus_code = ?, tplus_name = ?, update_time = NOW() WHERE tenant_id = ? AND id = ?",
                    code, name, PiStore.tenantId(), b.getId());
            String label = CashVoucherBuilder.accountLabel(b);
            before.put(label, (nzs(b.getTplusCode()) + " " + nzs(b.getTplusName())).trim());
            after.put(label, (code + " " + name).trim());
        }
        if (!after.isEmpty()) {
            logService.recordOperateLog(MENU, "设置公司账户科目", before, after);
        }
        return bankAccountSettings();
    }

    private static VoucherBankAccountVO bankVo(BankAccountDO b) {
        VoucherBankAccountVO v = new VoucherBankAccountVO();
        v.setBankAccountId(b.getId().longValue());
        v.setLabel(CashVoucherBuilder.accountLabel(b));
        v.setBankName(b.getBankName());
        v.setAccountName(b.getAccountName());
        v.setAccountType(b.getAccountType());
        v.setPayChannel(b.getPayChannel());
        v.setCurrencyCode(b.getCurrencyCode());
        v.setAccountNoMasked(com.zhul.erp.modules.system.service.BankAccountService.mask(b.getAccountNo()));
        v.setAccountCode(nzs(b.getTplusCode()));
        v.setAccountTitle(nzs(b.getTplusName()));
        return v;
    }

    /** 本租户全部公司账户（含停用的：历史凭证仍要显示） */
    private Map<Long, BankAccountDO> bankAccounts() {
        Map<Long, BankAccountDO> out = new LinkedHashMap<>();
        bankAccountMapper.selectList(new LambdaQueryWrapper<BankAccountDO>().eq(BankAccountDO::getTenantId, PiStore.tenantId()))
                .forEach(b -> out.put(b.getId().longValue(), b));
        return out;
    }

    /** 业务项 → {科目编码, 科目名称}：会计改过的取设置，没改过的取默认 */
    private Map<String, String[]> accountMap() {
        Map<String, String[]> out = new LinkedHashMap<>();
        VoucherRules.ITEMS.forEach(i -> out.put(i.key(), new String[]{i.defaultCode(), i.defaultName()}));
        accountMapper.selectList(new LambdaQueryWrapper<VoucherAccountDO>()
                        .eq(VoucherAccountDO::getTenantId, PiStore.tenantId()))
                .forEach(a -> out.put(a.getItemKey(), new String[]{nzs(a.getAccountCode()), nzs(a.getAccountName())}));
        return out;
    }

    // ---------------------------------------------------------------- 导出

    /**
     * 导出一个月份的库存凭证（T+ 凭证导入格式）；收付款凭证暂不导出，见 {@link VoucherRules#exportable}。
     * 有业务项没设科目时不能导出；重复导出或库存核对不相符时需要 confirmed。
     */
    @Transactional(rollbackFor = Exception.class)
    public byte[] export(String month, boolean confirmed) {
        YearMonth m = parse(month);
        closedPeriod(m);
        VoucherMonthDO row = activeMonth(m);
        if (row == null) {
            throw new BizException(m + " 还没有凭证，请先生成凭证");
        }
        VoucherMonthDetailVO d = detail(month);
        List<VoucherMonthDetailVO.Voucher> rows = d.getVouchers().stream()
                .filter(v -> VoucherRules.exportable(v.getCategory())).toList();
        if (rows.isEmpty()) {
            throw new BizException(m + " 没有库存凭证可导出；收付款凭证等 T+ 导入格式确认后开放导出");
        }
        Set<String> lacking = new LinkedHashSet<>();
        rows.forEach(v -> v.getEntries().stream().filter(e -> !StringUtils.hasText(e.getAccountCode()))
                .forEach(e -> lacking.add(e.getItemName())));
        if (!lacking.isEmpty()) {
            throw BizException.of("VOUCHER_ACCOUNT_MISSING", "请先在科目设置里填写：" + String.join("、", lacking),
                    Map.of("items", new ArrayList<>(lacking), "accounts", List.of()));
        }
        List<String> reasons = new ArrayList<>();
        if (nz(row.getExportCount()) > 0) {
            reasons.add("上次由 " + nzs(row.getExportedByName()) + " 在 " + row.getExportedAt().toString().replace('T', ' ')
                    .substring(0, 16) + " 导出，重复导入会在 T+ 里重复记账");
        }
        if (d.getRecon().getDiff().signum() != 0) {
            reasons.add("凭证与库存账核对差 " + MoneyText.of(CNY, d.getRecon().getDiff()));
        }
        if (!reasons.isEmpty() && !confirmed) {
            throw BizException.of("VOUCHER_EXPORT_CONFIRM", String.join("；", reasons), Map.of("reasons", reasons));
        }
        byte[] file = tplusWorkbook(rows);
        Long operator = currentUser.resolve();
        voucherMapper.update(null, new LambdaUpdateWrapper<VoucherDO>()
                .eq(VoucherDO::getTenantId, PiStore.tenantId())
                .eq(VoucherDO::getPeriodMonth, m.toString())
                .eq(VoucherDO::getStatus, ACTIVE)
                .isNull(VoucherDO::getDeletedAt)
                .notIn(VoucherDO::getCategory, VoucherRules.CASH_CATEGORIES)
                .set(VoucherDO::getExportedAt, LocalDateTime.now())
                .set(VoucherDO::getUpdateTime, LocalDateTime.now()));
        monthMapper.update(null, new LambdaUpdateWrapper<VoucherMonthDO>()
                .eq(VoucherMonthDO::getTenantId, PiStore.tenantId())
                .eq(VoucherMonthDO::getId, row.getId())
                .set(VoucherMonthDO::getExportCount, nz(row.getExportCount()) + 1)
                .set(VoucherMonthDO::getExportedBy, operator)
                .set(VoucherMonthDO::getExportedByName, userName(operator))
                .set(VoucherMonthDO::getExportedAt, LocalDateTime.now())
                .set(VoucherMonthDO::getUpdateTime, LocalDateTime.now()));
        logService.recordOperateLog(MENU, "导出凭证", null, Map.of("month", m.toString(), "count", rows.size(),
                "exportCount", nz(row.getExportCount()) + 1));
        return file;
    }

    /**
     * T+ 凭证导入表。列以用户 T+ 版本的「凭证导入模板」为准（openspec inventory-vouchers design Open Questions），
     * 模板确定前先按常用列：凭证日期、凭证字、凭证号、摘要、科目编码、科目名称、借方金额、贷方金额、往来单位编码、往来单位名称。
     */
    private byte[] tplusWorkbook(List<VoucherMonthDetailVO.Voucher> vouchers) {
        Map<Long, VoucherSupplierVO> sup = suppliers(vouchers.stream().flatMap(v -> v.getEntries().stream())
                .filter(e -> Objects.equals(e.getPartnerType(), VoucherRules.PARTNER_SUPPLIER))
                .map(VoucherMonthDetailVO.Entry::getPartnerId).filter(Objects::nonNull).collect(Collectors.toSet()))
                .stream().collect(Collectors.toMap(VoucherSupplierVO::getSupplierId, Function.identity()));
        String[] head = {"凭证日期", "凭证字", "凭证号", "摘要", "科目编码", "科目名称", "借方金额", "贷方金额", "往来单位编码", "往来单位名称"};
        try (XSSFWorkbook wb = new XSSFWorkbook(); ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
            Sheet sheet = wb.createSheet("凭证");
            Row h = sheet.createRow(0);
            for (int i = 0; i < head.length; i++) {
                h.createCell(i).setCellValue(head[i]);
            }
            int r = 1;
            int no = 0;
            for (VoucherMonthDetailVO.Voucher v : vouchers) {
                no++;
                for (VoucherMonthDetailVO.Entry e : v.getEntries()) {
                    Row row = sheet.createRow(r++);
                    row.createCell(0).setCellValue(v.getVoucherDate().toString());
                    row.createCell(1).setCellValue("记");
                    row.createCell(2).setCellValue(no);
                    row.createCell(3).setCellValue(v.getSummary());
                    row.createCell(4).setCellValue(e.getAccountCode());
                    row.createCell(5).setCellValue(e.getAccountName());
                    if (e.getDebit() != null) {
                        row.createCell(6).setCellValue(e.getDebit().doubleValue());
                    }
                    if (e.getCredit() != null) {
                        row.createCell(7).setCellValue(e.getCredit().doubleValue());
                    }
                    VoucherSupplierVO s = Objects.equals(e.getPartnerType(), VoucherRules.PARTNER_SUPPLIER)
                            ? sup.get(e.getPartnerId()) : null;
                    if (s != null) {
                        row.createCell(8).setCellValue(StringUtils.hasText(s.getPartnerCode()) ? s.getPartnerCode() : nzs(s.getSupplierCode()));
                        row.createCell(9).setCellValue(nzs(s.getSupplierName()));
                    }
                }
            }
            wb.write(bos);
            return bos.toByteArray();
        } catch (IOException e) {
            throw new UncheckedIOException("生成业务凭证 Excel 失败", e);
        }
    }

    // ---------------------------------------------------------------- 工具

    private VoucherMonthDO activeMonth(YearMonth m) {
        return monthMapper.selectOne(new LambdaQueryWrapper<VoucherMonthDO>()
                .eq(VoucherMonthDO::getTenantId, PiStore.tenantId())
                .eq(VoucherMonthDO::getPeriodMonth, m.toString())
                .isNull(VoucherMonthDO::getDeletedAt)
                .last("LIMIT 1"));
    }

    private List<VoucherDO> activeVouchers(YearMonth m) {
        return voucherMapper.selectList(new LambdaQueryWrapper<VoucherDO>()
                .eq(VoucherDO::getTenantId, PiStore.tenantId())
                .eq(VoucherDO::getPeriodMonth, m.toString())
                .eq(VoucherDO::getStatus, ACTIVE)
                .isNull(VoucherDO::getDeletedAt)
                .orderByAsc(VoucherDO::getVoucherDate)
                .orderByAsc(VoucherDO::getId));
    }

    private Map<Long, List<VoucherEntryDO>> entries(List<VoucherDO> vouchers) {
        if (vouchers.isEmpty()) {
            return Map.of();
        }
        return entryMapper.selectList(new LambdaQueryWrapper<VoucherEntryDO>()
                        .eq(VoucherEntryDO::getTenantId, PiStore.tenantId())
                        .in(VoucherEntryDO::getVoucherId, vouchers.stream().map(VoucherDO::getId).toList())
                        .isNull(VoucherEntryDO::getDeletedAt)
                        .orderByAsc(VoucherEntryDO::getLineNo))
                .stream().collect(Collectors.groupingBy(VoucherEntryDO::getVoucherId));
    }

    private InvPeriodDO closedPeriod(YearMonth m) {
        InvPeriodDO p = periodMapper.selectOne(new LambdaQueryWrapper<InvPeriodDO>()
                .eq(InvPeriodDO::getTenantId, PiStore.tenantId())
                .eq(InvPeriodDO::getPeriodMonth, m.toString())
                .last("LIMIT 1"));
        if (p == null || !Objects.equals(p.getStatus(), InvConstants.PERIOD_CLOSED)) {
            throw new BizException(m + " 还没结账");
        }
        return p;
    }

    private static YearMonth parse(String month) {
        try {
            return YearMonth.parse(month);
        } catch (DateTimeParseException | NullPointerException e) {
            throw new BizException("月份格式应为 YYYY-MM", e);
        }
    }

    private String userName(Long operator) {
        return operator == null ? "系统" : Objects.requireNonNullElse(lookups.userNames(List.of(operator)).get(operator), "");
    }

    private static String marks(int n) {
        return String.join(",", java.util.Collections.nCopies(n, "?"));
    }

    private static BigDecimal money(BigDecimal v) {
        return (v == null ? BigDecimal.ZERO : v).setScale(2, java.math.RoundingMode.HALF_UP);
    }

    private static int nz(Integer v) {
        return v == null ? 0 : v;
    }

    private static String nzs(String v) {
        return v == null ? "" : v;
    }

    private static String trim(String v) {
        return v == null ? "" : v.trim();
    }
}
