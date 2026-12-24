package com.zhul.erp.modules.quotation.support;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.security.DataScopeResolver;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.inquiry.sourcing.entity.SourcingQuoteDO;
import com.zhul.erp.modules.inquiry.sourcing.repository.SourcingQuoteMapper;
import com.zhul.erp.modules.masterdata.constants.CustomerConstants;
import com.zhul.erp.modules.quotation.constants.QuotationConstants;
import com.zhul.erp.modules.quotation.dto.SaveQuotationRequest;
import com.zhul.erp.modules.quotation.entity.QuotationDO;
import com.zhul.erp.modules.quotation.entity.QuotationFeeDO;
import com.zhul.erp.modules.quotation.entity.QuotationItemDO;
import com.zhul.erp.modules.quotation.entity.QuotationVersionDO;
import com.zhul.erp.modules.quotation.repository.QuotationFeeMapper;
import com.zhul.erp.modules.quotation.repository.QuotationItemMapper;
import com.zhul.erp.modules.quotation.repository.QuotationMapper;
import com.zhul.erp.modules.quotation.repository.QuotationVersionMapper;
import com.zhul.erp.modules.system.service.DictItemService;
import com.zhul.erp.modules.system.service.ExchangeRateService;
import com.zhul.erp.modules.system.service.FeeTypeResolver;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.BeanUtils;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/** 报价单读取（按数据范围）与「把编辑内容套到报价单上」（保存与预览共用，只改内存对象） */
@Component
@RequiredArgsConstructor
public class QuotationStore {

    private static final BigDecimal MAX_AMOUNT = new BigDecimal("10000000000");

    private final QuotationMapper quotationMapper;
    private final QuotationItemMapper itemMapper;
    private final QuotationFeeMapper feeMapper;
    private final QuotationVersionMapper versionMapper;
    private final SourcingQuoteMapper sourcingQuoteMapper;
    private final DataScopeResolver dataScopeResolver;
    private final DictItemService dictItemService;
    private final ExchangeRateService exchangeRateService;
    private final FeeTypeResolver feeTypes;
    private final CostTaker costTaker;

    /** 当前用户数据范围内的报价单（按报价单创建人） */
    public QuotationDO visible(Long id) {
        QuotationDO q = id == null ? null : quotationMapper.selectById(id);
        if (q == null || q.getDeletedAt() != null || !Objects.equals(q.getTenantId(), tenantId())
                || !dataScopeResolver.current().canSee(q.getOwnerId())) {
            throw new BizException("报价单不存在");
        }
        return q;
    }

    public QuotationDO requireDraft(Long id) {
        QuotationDO q = visible(id);
        if (q.getStatus() != QuotationConstants.STATUS_DRAFT) {
            throw new BizException(notEditable(q));
        }
        return q;
    }

    private static String notEditable(QuotationDO q) {
        return q.getStatus() == QuotationConstants.STATUS_SENT
                ? "报价单已发送，需要改价请点「修改（出新版本）」"
                : "报价单已" + QuotationConstants.STATUS_NAMES.get(q.getStatus()) + "，不能再修改";
    }

    /**
     * 正在编辑的内容：header 为表头（修改中的新版本时是叠加了版本表头的副本），version 为空表示草稿报价单本身。
     * 新增的型号行、费用行用 versionNo 与 current 作为版本号与当前版本标记。
     */
    public record Edit(QuotationDO header, int versionNo, QuotationVersionDO version) {
        public boolean revision() {
            return version != null;
        }

        public int current() {
            return version == null ? 1 : 0;
        }
    }

    /** 可编辑的目标：草稿报价单，或已发送报价单修改中的新版本 */
    public Edit editable(Long id) {
        QuotationDO q = visible(id);
        if (q.getStatus() == QuotationConstants.STATUS_DRAFT) {
            return new Edit(q, q.getCurrentVersionNo(), null);
        }
        if (q.getStatus() == QuotationConstants.STATUS_SENT && q.getEditingVersionNo() != null) {
            QuotationVersionDO v = version(id, q.getEditingVersionNo());
            return new Edit(overlay(q, v), v.getVersionNo(), v);
        }
        throw new BizException(notEditable(q));
    }

    /** 把编辑后的表头写回：草稿写报价单，新版本写版本表 */
    public void saveHeader(Edit e) {
        if (!e.revision()) {
            quotationMapper.updateById(e.header());
            return;
        }
        QuotationVersionDO v = e.version();
        copyHeader(e.header(), v);
        versionMapper.updateById(v);
    }

    /** 要查看的版本：不指定时为修改中的版本，没有时为当前版本；已放弃的版本不能查看 */
    public record View(QuotationDO header, int versionNo, List<QuotationItemDO> items, List<QuotationFeeDO> fees) {
    }

    public View view(Long id, Integer versionNo) {
        QuotationDO q = visible(id);
        int no = versionNo != null ? versionNo : q.getEditingVersionNo() != null ? q.getEditingVersionNo() : q.getCurrentVersionNo();
        if (no == q.getCurrentVersionNo()) {
            return new View(q, no, items(id), fees(id));
        }
        QuotationVersionDO v = versionMapper.selectOne(new LambdaQueryWrapper<QuotationVersionDO>()
                .eq(QuotationVersionDO::getQuotationId, id)
                .eq(QuotationVersionDO::getVersionNo, no)
                .ne(QuotationVersionDO::getStatus, QuotationConstants.VERSION_ABANDONED)
                .isNull(QuotationVersionDO::getDeletedAt));
        if (v == null) {
            throw new BizException("版本不存在");
        }
        return new View(overlay(q, v), no, items(id, no), fees(id, no));
    }

    public QuotationVersionDO version(Long quotationId, int versionNo) {
        QuotationVersionDO v = versionMapper.selectOne(new LambdaQueryWrapper<QuotationVersionDO>()
                .eq(QuotationVersionDO::getQuotationId, quotationId)
                .eq(QuotationVersionDO::getVersionNo, versionNo)
                .isNull(QuotationVersionDO::getDeletedAt));
        if (v == null) {
            throw new BizException("版本不存在");
        }
        return v;
    }

    /** 未放弃的版本，按版本号升序 */
    public List<QuotationVersionDO> versions(Long quotationId) {
        return versionMapper.selectList(new LambdaQueryWrapper<QuotationVersionDO>()
                .eq(QuotationVersionDO::getQuotationId, quotationId)
                .ne(QuotationVersionDO::getStatus, QuotationConstants.VERSION_ABANDONED)
                .isNull(QuotationVersionDO::getDeletedAt)
                .orderByAsc(QuotationVersionDO::getVersionNo));
    }

    /** 报价单表头叠加版本表头后的副本（不落库） */
    public static QuotationDO overlay(QuotationDO q, QuotationVersionDO v) {
        QuotationDO h = new QuotationDO();
        BeanUtils.copyProperties(q, h);
        h.setExchangeRate(v.getExchangeRate());
        h.setRateTime(v.getRateTime());
        h.setIncoterm(v.getIncoterm());
        h.setIncotermPlace(v.getIncotermPlace());
        h.setValidUntil(v.getValidUntil());
        h.setRemark(v.getRemark());
        h.setItemAmount(v.getItemAmount());
        h.setFeeAmount(v.getFeeAmount());
        h.setTotalAmount(v.getTotalAmount());
        h.setTotalAmountCny(v.getTotalAmountCny());
        h.setNetProfit(v.getNetProfit());
        h.setNetProfitCny(v.getNetProfitCny());
        h.setMarginRate(v.getMarginRate());
        return h;
    }

    /** 表头的版本相关字段：报价单 → 版本 */
    public static void copyHeader(QuotationDO from, QuotationVersionDO to) {
        to.setExchangeRate(from.getExchangeRate());
        to.setRateTime(from.getRateTime());
        to.setIncoterm(from.getIncoterm());
        to.setIncotermPlace(from.getIncotermPlace());
        to.setValidUntil(from.getValidUntil());
        to.setRemark(from.getRemark());
        to.setItemAmount(from.getItemAmount());
        to.setFeeAmount(from.getFeeAmount());
        to.setTotalAmount(from.getTotalAmount());
        to.setTotalAmountCny(from.getTotalAmountCny());
        to.setNetProfit(from.getNetProfit());
        to.setNetProfitCny(from.getNetProfitCny());
        to.setMarginRate(from.getMarginRate());
    }

    /** 当前版本的型号行 */
    public List<QuotationItemDO> items(Long quotationId) {
        return itemMapper.selectList(new LambdaQueryWrapper<QuotationItemDO>()
                .eq(QuotationItemDO::getQuotationId, quotationId)
                .eq(QuotationItemDO::getIsCurrent, 1)
                .isNull(QuotationItemDO::getDeletedAt)
                .orderByAsc(QuotationItemDO::getLineNo)
                .orderByAsc(QuotationItemDO::getId));
    }

    public List<QuotationItemDO> items(Long quotationId, int versionNo) {
        return itemMapper.selectList(new LambdaQueryWrapper<QuotationItemDO>()
                .eq(QuotationItemDO::getQuotationId, quotationId)
                .eq(QuotationItemDO::getVersionNo, versionNo)
                .isNull(QuotationItemDO::getDeletedAt)
                .orderByAsc(QuotationItemDO::getLineNo)
                .orderByAsc(QuotationItemDO::getId));
    }

    /** 当前版本的费用行 */
    public List<QuotationFeeDO> fees(Long quotationId) {
        return feeMapper.selectList(new LambdaQueryWrapper<QuotationFeeDO>()
                .eq(QuotationFeeDO::getQuotationId, quotationId)
                .eq(QuotationFeeDO::getIsCurrent, 1)
                .isNull(QuotationFeeDO::getDeletedAt)
                .orderByAsc(QuotationFeeDO::getSortOrder)
                .orderByAsc(QuotationFeeDO::getId));
    }

    public List<QuotationFeeDO> fees(Long quotationId, int versionNo) {
        return feeMapper.selectList(new LambdaQueryWrapper<QuotationFeeDO>()
                .eq(QuotationFeeDO::getQuotationId, quotationId)
                .eq(QuotationFeeDO::getVersionNo, versionNo)
                .isNull(QuotationFeeDO::getDeletedAt)
                .orderByAsc(QuotationFeeDO::getSortOrder)
                .orderByAsc(QuotationFeeDO::getId));
    }

    public QuotationRenderModels.Labels labels() {
        return new QuotationRenderModels.Labels(
                dictItemService.intLabels(QuotationConstants.DICT_CONDITION),
                dictItemService.intEnLabels(QuotationConstants.DICT_CONDITION),
                dictItemService.intLabels(QuotationConstants.DICT_LEAD_TIME),
                dictItemService.intEnLabels(QuotationConstants.DICT_LEAD_TIME));
    }

    /** 启用的字典码值，按字典顺序（平台与本公司的同码值只取第一个） */
    public List<Integer> enabledCodes(String dictType) {
        return dictItemService.listByDictType(dictType).stream()
                .filter(d -> Objects.equals(d.getStatus(), 1))
                .map(d -> d.getItemValue() == null || !d.getItemValue().trim().matches("\\d{1,9}")
                        ? null : Integer.valueOf(d.getItemValue().trim()))
                .filter(Objects::nonNull).distinct().toList();
    }

    /** 采购回价 ID → 采购报的货期；已删除的回价不返回 */
    public Map<Long, Integer> purchaseLeadTimes(List<Long> costQuoteIds) {
        List<Long> ids = costQuoteIds.stream().filter(Objects::nonNull).distinct().toList();
        if (ids.isEmpty()) {
            return Map.of();
        }
        Map<Long, Integer> out = new java.util.HashMap<>();
        for (SourcingQuoteDO s : sourcingQuoteMapper.selectList(new LambdaQueryWrapper<SourcingQuoteDO>()
                .select(SourcingQuoteDO::getId, SourcingQuoteDO::getLeadTime)
                .in(SourcingQuoteDO::getId, ids)
                .isNull(SourcingQuoteDO::getDeletedAt))) {
            out.put(s.getId(), s.getLeadTime() == null ? 0 : s.getLeadTime());
        }
        return out;
    }

    /** 采购回价 ID → 采购填的备注（只在系统内显示）；没有备注、已删除的不返回 */
    public Map<Long, String> purchaseNotes(List<Long> costQuoteIds) {
        List<Long> ids = costQuoteIds.stream().filter(Objects::nonNull).distinct().toList();
        if (ids.isEmpty()) {
            return Map.of();
        }
        Map<Long, String> out = new java.util.HashMap<>();
        for (SourcingQuoteDO s : sourcingQuoteMapper.selectList(new LambdaQueryWrapper<SourcingQuoteDO>()
                .select(SourcingQuoteDO::getId, SourcingQuoteDO::getNote)
                .in(SourcingQuoteDO::getId, ids)
                .isNull(SourcingQuoteDO::getDeletedAt))) {
            if (s.getNote() != null && !s.getNote().isBlank()) {
                out.put(s.getId(), s.getNote().trim());
            }
        }
        return out;
    }

    /** 编辑结果：调整后的型号行（按请求顺序）、被删掉的行、新的费用行 */
    public record Applied(List<QuotationItemDO> items, List<QuotationItemDO> removed, List<QuotationFeeDO> fees) {
    }

    /**
     * 把编辑内容套到报价单及其型号行上（修改传入的对象），并重算每行与合计。
     * 币种变化时按新币种取当前系统汇率；型号行只能修改已有行（新增型号走「追加型号」）。
     */
    public Applied apply(QuotationDO q, int versionNo, List<QuotationItemDO> existing, SaveQuotationRequest req) {
        String currency = req.getCurrencyCode().trim().toUpperCase(Locale.ROOT);
        if (!CustomerConstants.CURRENCIES.contains(currency)) {
            throw new BizException("不支持的币种：" + req.getCurrencyCode());
        }
        if (!currency.equals(q.getCurrencyCode())) {
            if (q.getStatus() != QuotationConstants.STATUS_DRAFT) {
                throw new BizException("新版本不能改币种，要换币种请「复制为新报价单」");
            }
            ExchangeRateService.Snapshot rate = exchangeRateService.require(currency);
            q.setCurrencyCode(currency);
            q.setExchangeRate(rate.rate());
            q.setRateTime(rate.rateTime());
        }
        q.setIncoterm(trim(req.getIncoterm()));
        q.setIncotermPlace(trim(req.getIncotermPlace()));
        q.setValidUntil(req.getValidUntil());
        q.setRemark(trim(req.getRemark()));

        Map<Long, QuotationItemDO> byId = existing.stream().collect(Collectors.toMap(QuotationItemDO::getId, Function.identity()));
        Set<Long> seen = new HashSet<>();
        Set<Integer> leadTimes = dictItemService.intLabels(QuotationConstants.DICT_LEAD_TIME).keySet();
        Set<Long> wasNoStock = existing.stream().filter(i -> Objects.equals(i.getNoStock(), 1)).map(QuotationItemDO::getId)
                .collect(Collectors.toSet());
        Set<Long> taken = takeNewCosts(q, byId, req);
        List<QuotationItemDO> items = new ArrayList<>(req.getItems().size());
        int lineNo = 1;
        for (SaveQuotationRequest.Item r : req.getItems()) {
            QuotationItemDO item = byId.get(r.getId());
            if (item == null || !seen.add(r.getId())) {
                throw new BizException("型号行不存在或重复，请刷新后再试");
            }
            String label = "第 " + lineNo + " 行（" + item.getModel() + "）";
            item.setLineNo(lineNo++);
            item.setDescription(trim(r.getDescription()));
            item.setDescriptionEn(trim(r.getDescriptionEn()));
            int lead = r.getLeadTime() != null ? r.getLeadTime() : taken.contains(item.getId()) ? item.getLeadTime() : 0;
            if (lead != 0 && !leadTimes.contains(lead)) {
                throw new BizException(label + "：货期不存在");
            }
            item.setLeadTime(lead);
            item.setWarranty(r.getWarranty() == null || r.getWarranty().isBlank() ? QuotationConstants.DEFAULT_WARRANTY : r.getWarranty().trim());
            if (r.getCustomerNote() != null) {
                item.setCustomerNote(r.getCustomerNote().trim());
            }
            item.setQuantity(r.getQuantity());
            if (r.getReplacementModel() != null) {
                item.setReplacementModel(r.getReplacementModel().trim());
            }
            if (r.getNoStockReason() != null && Objects.equals(item.getNoStock(), 1)) {
                if (r.getNoStockReason() < QuotationConstants.NO_STOCK_OUT || r.getNoStockReason() > QuotationConstants.NO_STOCK_OTHER) {
                    throw new BizException(label + "：无货原因不存在");
                }
                item.setNoStockReason(r.getNoStockReason());
            }
            if (r.getNoStockNote() != null) {
                item.setNoStockNote(r.getNoStockNote().trim());
            }
            int mode = item.getCostPrice() == null ? QuotationPricing.MODE_PRICE : r.getPricingMode();
            item.setPricingMode(mode);
            item.setMarginRate(r.getMarginRate());
            item.setMarkupAmount(r.getMarkupAmount());
            BigDecimal price = r.getUnitPrice();
            if (taken.contains(item.getId()) && wasNoStock.contains(item.getId()) && mode == QuotationPricing.MODE_PRICE
                    && (price == null || price.signum() == 0) && item.getSuggestedMargin() != null) {
                // 原来按无货报、没有填售价：有货后按建议毛利率定价
                item.setPricingMode(QuotationPricing.MODE_MARGIN);
                item.setMarginRate(item.getSuggestedMargin());
                mode = QuotationPricing.MODE_MARGIN;
            }
            if (mode == QuotationPricing.MODE_PRICE && price == null) {
                price = BigDecimal.ZERO;
            }
            if (price != null && price.compareTo(MAX_AMOUNT) >= 0) {
                throw new BizException(label + "：售价过大，请检查");
            }
            item.setUnitPrice(price);
            try {
                QuotationCalculator.applyLine(item, q.getExchangeRate());
            } catch (BizException e) {
                throw new BizException(label + "：" + e.getMessage(), e);
            }
            requireNoStockDetail(item, label);
            items.add(item);
        }
        List<QuotationItemDO> removed = existing.stream().filter(i -> !seen.contains(i.getId())).toList();
        List<QuotationFeeDO> fees = new ArrayList<>();
        int sort = 1;
        // 这个版本原有的类型：已停用也照常能保存
        java.util.Set<String> kept = fees(q.getId(), versionNo).stream().map(QuotationFeeDO::getFeeCode)
                .collect(java.util.stream.Collectors.toSet());
        for (SaveQuotationRequest.Fee f : req.getFees() == null ? List.<SaveQuotationRequest.Fee>of() : req.getFees()) {
            FeeTypeResolver.Sales type = feeTypes.sales(f.getFeeCode(), f.getFeeLabel(), f.getFeeName(), kept);
            if (f.getAmount().signum() < 0) {
                throw new BizException("费用「" + type.label() + "」金额不能为负");
            }
            if (f.getAmount().compareTo(MAX_AMOUNT) >= 0) {
                throw new BizException("费用「" + type.label() + "」金额过大，请检查");
            }
            QuotationFeeDO fee = new QuotationFeeDO();
            fee.setTenantId(q.getTenantId());
            fee.setQuotationId(q.getId());
            fee.setVersionNo(versionNo);
            fee.setIsCurrent(versionNo == q.getCurrentVersionNo() ? 1 : 0);
            fee.setFeeName(type.name());
            fee.setFeeCode(type.code());
            fee.setFeeLabel(type.label());
            fee.setAmount(f.getAmount());
            fee.setSortOrder(sort++);
            fees.add(fee);
        }
        QuotationCalculator.applyTotals(q, items, fees);
        return new Applied(items, removed, fees);
    }

    /** 取用新成本价：只接受型号当前的采购成本价，返回取用了的行 ID */
    private Set<Long> takeNewCosts(QuotationDO q, Map<Long, QuotationItemDO> byId, SaveQuotationRequest req) {
        Map<Long, Long> wanted = new java.util.LinkedHashMap<>();
        for (SaveQuotationRequest.Item r : req.getItems()) {
            QuotationItemDO line = byId.get(r.getId());
            if (line != null && r.getCostQuoteId() != null && !r.getCostQuoteId().equals(line.getCostQuoteId())) {
                wanted.put(line.getId(), r.getCostQuoteId());
            }
        }
        if (wanted.isEmpty()) {
            return Set.of();
        }
        List<QuotationItemDO> lines = wanted.keySet().stream().map(byId::get).toList();
        Map<Long, CostTaker.NewCost> costs = costTaker.changed(lines);
        for (QuotationItemDO line : lines) {
            CostTaker.NewCost c = costs.get(line.getId());
            if (c == null || !c.quote().getId().equals(wanted.get(line.getId())) || !costTaker.lock(c.quote().getId())) {
                throw new BizException(line.getModel() + "：采购成本价又更新了，请按最新的成本价重新取用");
            }
        }
        costTaker.take(lines, costs, q.getTenantId());
        return wanted.keySet();
    }

    /** 无货行：选「停产有替代型号」要填替代型号，选「其他」要填英文说明 */
    private static void requireNoStockDetail(QuotationItemDO item, String label) {
        if (!QuotationRenderModels.isNoStockLine(item)) {
            return;
        }
        Integer reason = item.getNoStockReason();
        if (Objects.equals(reason, QuotationConstants.NO_STOCK_REPLACEMENT) && trim(item.getReplacementModel()).isEmpty()) {
            throw new BizException(label + "：无货原因为「停产有替代型号」，请填写替代型号");
        }
        if (Objects.equals(reason, QuotationConstants.NO_STOCK_OTHER)) {
            String note = trim(item.getNoStockNote());
            if (note.isEmpty()) {
                throw new BizException(label + "：无货原因为「其他」，请填写给客户看的英文说明");
            }
            if (note.codePoints().anyMatch(c -> c >= 0x4E00 && c <= 0x9FFF)) {
                throw new BizException(label + "：无货说明会发给客户，请用英文填写");
            }
        }
    }

    private static String trim(String s) {
        return s == null ? "" : s.trim();
    }

    private static int tenantId() {
        Integer t = TenantContext.getTenantId();
        return t == null ? 0 : t;
    }
}
