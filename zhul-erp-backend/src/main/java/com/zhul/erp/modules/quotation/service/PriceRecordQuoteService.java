package com.zhul.erp.modules.quotation.service;

import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.document.constants.DocTypes;
import com.zhul.erp.modules.document.service.DocumentTemplateService;
import com.zhul.erp.modules.document.support.TextTemplateEngine;
import com.zhul.erp.modules.inquiry.constants.InquiryConstants;
import com.zhul.erp.modules.inquiry.sourcing.entity.SourcingQuoteDO;
import com.zhul.erp.modules.inquiry.sourcing.repository.SourcingQuoteMapper;
import com.zhul.erp.modules.product.support.BrandResolver;
import com.zhul.erp.modules.quotation.constants.QuotationConstants;
import com.zhul.erp.modules.quotation.dto.PriceRecordQuoteRequest;
import com.zhul.erp.modules.quotation.dto.PriceRecordQuoteVO;
import com.zhul.erp.modules.quotation.entity.QuotationDO;
import com.zhul.erp.modules.quotation.entity.QuotationItemDO;
import com.zhul.erp.modules.quotation.support.PricingSettings;
import com.zhul.erp.modules.quotation.support.QuotationPricing;
import com.zhul.erp.modules.quotation.support.QuotationRenderModels;
import com.zhul.erp.modules.quotation.support.QuotationStore;
import com.zhul.erp.modules.quotation.support.QuoteTextOptions;
import com.zhul.erp.modules.system.service.ExchangeRateService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;

/**
 * 按询价记录直接生成文字报价（openspec feedback-1217 第 6 条）：只算价和生成文字，不保存、不生成报价单。
 * 售价 = 采购成本价 ÷ (1 − 毛利率) ÷ 系统汇率，精度同 {@link QuotationPricing}（两位小数 HALF_UP）。
 */
@Service
@RequiredArgsConstructor
public class PriceRecordQuoteService {

    /** 默认毛利率（%） */
    private static final BigDecimal DEFAULT_MARGIN = BigDecimal.TEN;

    private final SourcingQuoteMapper quoteMapper;
    private final ExchangeRateService exchangeRateService;
    private final PricingSettings pricingSettings;
    private final QuotationStore store;
    private final DocumentTemplateService templateService;
    private final BrandResolver brandResolver;

    public PriceRecordQuoteVO quote(Long recordId, PriceRecordQuoteRequest req) {
        SourcingQuoteDO s = quoteMapper.selectById(recordId);
        if (s == null || s.getDeletedAt() != null || !Objects.equals(s.getStatus(), InquiryConstants.QUOTE_SUBMITTED)) {
            throw new BizException("询价记录不存在");
        }
        if (Objects.equals(s.getNoStock(), 1) || s.getUnitPriceCny() == null) {
            throw new BizException("这条询价记录没有价格，不能报价");
        }
        String currency = StringUtils.hasText(req.getCurrencyCode()) ? req.getCurrencyCode().trim().toUpperCase(Locale.ROOT)
                : QuotationConstants.DEFAULT_CURRENCY;
        ExchangeRateService.Snapshot rate = exchangeRateService.require(currency);
        int quantity = req.getQuantity() == null ? 1 : req.getQuantity();
        BigDecimal cost = s.getUnitPriceCny();
        QuotationPricing.Result price = QuotationPricing.calculate(new QuotationPricing.Input(cost, quantity, rate.rate(),
                req.getUnitPrice() != null ? QuotationPricing.MODE_PRICE : QuotationPricing.MODE_MARGIN,
                req.getMarginRate() == null ? DEFAULT_MARGIN : req.getMarginRate(), null, req.getUnitPrice()));

        QuotationRenderModels.Labels labels = store.labels();
        int ownCondition = s.getItemCondition() == null ? 0 : s.getItemCondition();
        List<Integer> conditions = store.enabledCodes(QuotationConstants.DICT_CONDITION);
        int condition = QuoteTextOptions.condition(req.getCondition(),
                conditions.contains(ownCondition) ? ownCondition : InquiryConstants.CONDITION_NEW, conditions);
        List<Integer> leadOrder = store.enabledCodes(QuotationConstants.DICT_LEAD_TIME);

        QuotationItemDO line = new QuotationItemDO();
        line.setModel(s.getModel());
        line.setBrand(s.getBrand());
        line.setQuantity(quantity);
        line.setUnitPrice(price.unitPrice());
        line.setAmount(price.amount());
        line.setItemCondition(ownCondition);
        line.setLeadTime(s.getLeadTime() == null ? 0 : s.getLeadTime());
        line.setWarranty(QuotationConstants.DEFAULT_WARRANTY);
        line.setNoStock(0);
        QuotationDO header = new QuotationDO();
        header.setCurrencyCode(currency);
        DocumentTemplateService.Resolved tpl = templateService.resolveDefault(DocTypes.TEXT_QUOTE);

        // 红线按询价记录自己的货况取，不随「报价货况」变
        BigDecimal floor = QuotationPricing.suggest(ownCondition, cost, pricingSettings.load(TenantContext.getTenantId()),
                labels.conditions()).floorRate();
        PriceRecordQuoteVO vo = new PriceRecordQuoteVO();
        vo.setText(TextTemplateEngine.render(tpl.text(), QuotationRenderModels.build(header,
                QuoteTextOptions.apply(List.of(line), condition, QuoteTextOptions.leadTime(req.getLeadTime(), leadOrder),
                        leadOrder, Map.of()),
                List.of(), null, null, labels, null).withBrands(brandResolver::displayNames)));
        vo.setCurrencyCode(currency);
        vo.setCurrencySymbol(QuotationRenderModels.symbol(currency));
        vo.setUnitPrice(price.unitPrice());
        vo.setCostPrice(cost);
        vo.setExchangeRate(rate.rate());
        vo.setRateTime(rate.rateTime());
        vo.setMarginRate(price.marginRate());
        vo.setFloorMargin(floor);
        vo.setBelowFloor(QuotationPricing.belowFloor(price.marginRate(), floor));
        vo.setConditionName(labels.conditions().get(ownCondition));
        vo.setCondition(condition);
        return vo;
    }
}
