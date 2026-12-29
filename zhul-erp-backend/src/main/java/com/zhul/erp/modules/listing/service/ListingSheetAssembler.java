package com.zhul.erp.modules.listing.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.core.type.TypeReference;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.attachment.dto.AttachmentVO;
import com.zhul.erp.modules.attachment.service.AttachmentService;
import com.zhul.erp.modules.listing.constants.ListingConstants;
import com.zhul.erp.modules.listing.dto.ListingMediaVO;
import com.zhul.erp.modules.listing.dto.ListingPackVO;
import com.zhul.erp.modules.listing.dto.ListingPriceVO;
import com.zhul.erp.modules.listing.entity.ListingPlatformCategoryDO;
import com.zhul.erp.modules.listing.entity.ListingSheetDO;
import com.zhul.erp.modules.listing.entity.ListingTaskDO;
import com.zhul.erp.modules.listing.repository.ListingPriceMapper;
import com.zhul.erp.modules.listing.support.ListingJson;
import com.zhul.erp.modules.listing.support.ListingPrice;
import com.zhul.erp.modules.listing.support.ListingSheetBuilder;
import com.zhul.erp.modules.listing.support.ListingSheetBuilder.AiValue;
import com.zhul.erp.modules.listing.support.ListingSheetBuilder.Built;
import com.zhul.erp.modules.listing.support.ListingSheetBuilder.Pack;
import com.zhul.erp.modules.listing.support.ListingSpecs;
import com.zhul.erp.modules.listing.support.ListingTemplate;
import com.zhul.erp.modules.product.constants.ProductConstants;
import com.zhul.erp.modules.product.content.constants.ContentConstants;
import com.zhul.erp.modules.product.content.service.ContentTaskService;
import com.zhul.erp.modules.product.entity.ProductBrandDO;
import com.zhul.erp.modules.product.entity.ProductCategoryDO;
import com.zhul.erp.modules.product.entity.ProductCustomsDO;
import com.zhul.erp.modules.product.entity.ProductDO;
import com.zhul.erp.modules.product.entity.ProductLogisticsDO;
import com.zhul.erp.modules.product.entity.ProductReferencePriceDO;
import com.zhul.erp.modules.product.entity.ProductSpecificationDO;
import com.zhul.erp.modules.product.repository.ProductBrandMapper;
import com.zhul.erp.modules.product.repository.ProductCustomsMapper;
import com.zhul.erp.modules.product.repository.ProductLogisticsMapper;
import com.zhul.erp.modules.product.repository.ProductCategoryMapper;
import com.zhul.erp.modules.product.repository.ProductMapper;
import com.zhul.erp.modules.product.repository.ProductReferencePriceMapper;
import com.zhul.erp.modules.product.repository.ProductSpecificationMapper;
import com.zhul.erp.modules.quotation.constants.QuotationConstants;
import com.zhul.erp.modules.quotation.support.PricingSettings;
import com.zhul.erp.modules.quotation.support.QuotationPricing;
import com.zhul.erp.modules.system.service.DictItemService;
import com.zhul.erp.modules.system.service.ExchangeRateService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Date;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/** 取齐一张发品单要用的资料，交给 {@link ListingSheetBuilder} 组装 */
@Component
@RequiredArgsConstructor
public class ListingSheetAssembler {

    static final TypeReference<Map<String, AiValue>> AI_VALUES = new TypeReference<>() {
    };
    static final TypeReference<Map<String, String>> CONFIRMS = new TypeReference<>() {
    };

    static final int MAX_SIMILAR = 3;

    private final ListingSettingService settings;
    private final ProductCategoryMapper erpCategoryMapper;
    private final ListingTaskService tasks;
    private final ListingImages images;
    private final ListingPriceMapper priceMapper;
    private final ListingJson json;
    private final ContentTaskService contentTasks;
    private final ProductMapper productMapper;
    private final ProductBrandMapper brandMapper;
    private final ProductSpecificationMapper specificationMapper;
    private final ProductCustomsMapper customsMapper;
    private final ProductLogisticsMapper logisticsMapper;
    private final ProductReferencePriceMapper referenceMapper;
    private final PricingSettings pricingSettings;
    private final ExchangeRateService rates;
    private final DictItemService dictItemService;
    private final AttachmentService attachments;

    public record Assembly(Built built, ListingPriceVO price, List<ListingMediaVO> media, String identity, String categoryPath,
                           ListingTemplate template, ListingImages.State images, List<Long> companyImages, String introId) {
        public String storeName() {
            return template.getStoreName();
        }
    }

    public Assembly build(ListingTaskDO task, ListingSheetDO sheet, Long categoryId) {
        String platform = task.getPlatform();
        ProductDO p = product(task.getProductId());
        ProductBrandDO brand = p.getBrandId() == null ? null : brandMapper.selectById(p.getBrandId());
        ListingPlatformCategoryDO category = settings.findCategory(categoryId);
        if (category == null) {
            throw new BizException("平台类目不存在，请到发品设置重新选择");
        }
        ListingTemplate template = settings.template(platform);
        Map<String, List<String>> overrides = json.read(sheet.getOverrides(), ListingSheetLookup.VALUES, HashMap::new);
        ProductCustomsDO customs = customsMapper.selectOne(new LambdaQueryWrapper<ProductCustomsDO>()
                .eq(ProductCustomsDO::getProductId, p.getId()).isNull(ProductCustomsDO::getDeletedAt).last("LIMIT 1"));
        ProductLogisticsDO logistics = logistics(p.getId());
        String condition = dictItemService.intLabels(QuotationConstants.DICT_CONDITION).getOrDefault(template.getItemCondition(), "");

        ListingImages.State state = images.state(sheet.getImages());
        ListingTaskService.SiteMedia media = tasks.siteMedia(task);
        String refBrand = media.reference() ? task.getRefBrand() : brand == null ? "" : brand.getBrandName();
        String refModel = media.reference() ? task.getRefModel() : p.getMpnRaw();
        List<ListingMediaVO> list = images.list(platform, media.items(), media.reference(), refBrand, refModel, state);

        Priced priced = price(p.getId(), template.getItemCondition(), condition, overrides);
        Map<String, Object> stock = priceMapper.stock(p.getId(), condition);
        ListingSheetBuilder.Source source = new ListingSheetBuilder.Source(platform, category.getPath(), category.getStatus() == 1,
                overrides.containsKey(ListingSheetLookup.CATEGORY), p.getCategoryId(), categoryName(p.getCategoryId()),
                settings.definitions(category.getId()), p.getMpnRaw(), brand == null ? "" : brand.getBrandName(),
                p.getBrandId() != null && template.getBrandIds().contains(p.getBrandId()),
                customs == null ? null : customs.getOriginCountry(), customs == null ? null : customs.getHsCode(),
                logistics != null && Objects.equals(logistics.getIsDangerous(), 1), specs(p.getId()),
                contentTasks.productContent(p.getId()).getPlatformContents().get(platform), template,
                template.getGroups().get(p.getCategoryId()), condition, measured(logistics), settings.packageOf(p.getCategoryId()),
                new ListingSheetBuilder.Stock(number(stock.get("exact_qty")).intValue(), number(stock.get("blank_qty")).intValue()),
                new ListingSheetBuilder.Media(list.stream().filter(m -> !m.isVideo() && m.getName() != null).map(ListingMediaVO::getName).sorted().toList(),
                        list.stream().filter(ListingMediaVO::isVideo).map(ListingMediaVO::getName).toList(),
                        list.stream().map(ListingMediaVO::getGalleryName).filter(Objects::nonNull).sorted().toList(), state.getGallery() != null,
                        media.reference(),
                        list.isEmpty() ? "还没有发品素材，先补素材或选择参考素材" : null),
                priced.base(), priced.floorRate(), overrides, json.read(sheet.getAiValues(), AI_VALUES, HashMap::new),
                json.read(sheet.getConfirms(), CONFIRMS, HashMap::new));
        Built built = ListingSheetBuilder.build(source);
        List<Long> company = attachments.listOf(AttachmentService.LISTING_STORE, settings.templateId(platform)).stream().map(AttachmentVO::getId).toList();
        return new Assembly(built, priceVo(priced, built, overrides), list, identity(p), category.getPath(), template, state, company,
                introId(template, overrides, p.getCategoryId()));
    }

    /** 型号、品牌、品类：审核后变了就要重审 */
    public static String identity(ProductDO p) {
        return p.getMpnRaw() + "|" + p.getBrandId() + "|" + p.getCategoryId();
    }

    public ProductDO product(Long id) {
        ProductDO p = productMapper.selectById(id);
        if (p == null || p.getDeletedAt() != null) {
            throw new BizException("商品不存在");
        }
        return p;
    }

    private static String introId(ListingTemplate t, Map<String, List<String>> overrides, Long erpCategoryId) {
        List<String> chosen = overrides.get(ListingSheetBuilder.COMPANY_INTRO);
        ListingTemplate.Intro i = chosen == null || chosen.isEmpty() ? null : t.intro(chosen.get(0));
        i = i == null ? t.introOf(erpCategoryId) : i;
        return i == null ? null : i.getId();
    }

    private String categoryName(Long id) {
        ProductCategoryDO c = id == null ? null : erpCategoryMapper.selectById(id);
        return c == null ? "" : StringUtils.hasText(c.getCategoryNameZh()) ? c.getCategoryNameZh() : c.getCategoryName();
    }

    /** 类似产品和它可以作依据的规格 */
    public record Similar(String model, List<ListingSpecs.Spec> specs) {
    }

    /** 同品牌同品类、有规格的已建档商品，最像的在前：先同系列，再看型号开头相同的长度；最多 {@value #MAX_SIMILAR} 个 */
    public List<Similar> similar(ProductDO p) {
        if (p.getBrandId() == null || p.getCategoryId() == null) {
            return List.of();
        }
        List<ProductDO> rows = productMapper.selectList(new LambdaQueryWrapper<ProductDO>()
                .select(ProductDO::getId, ProductDO::getMpnRaw, ProductDO::getSeriesId)
                .eq(ProductDO::getBrandId, p.getBrandId()).eq(ProductDO::getCategoryId, p.getCategoryId()).ne(ProductDO::getId, p.getId())
                .in(ProductDO::getOwnerTenantId, ProductConstants.PLATFORM_TENANT_ID, TenantContext.getTenantId())
                .eq(ProductDO::getArchiveStatus, ProductConstants.ARCHIVE_DONE).isNull(ProductDO::getDeletedAt)
                .exists("select 1 from product_specification s where s.product_id = product.id and s.lang = {0} and s.deleted_at is null",
                        ContentConstants.FACTS_LANG)
                .orderByDesc(ProductDO::getId));
        return rows.stream().sorted(Comparator.<ProductDO, Boolean>comparing(x -> p.getSeriesId() == null || !p.getSeriesId().equals(x.getSeriesId()))
                        .thenComparing(x -> -samePrefix(p.getMpnRaw(), x.getMpnRaw()))).limit(MAX_SIMILAR * 3L)
                .map(x -> new Similar(x.getMpnRaw(), specs(x.getId()))).filter(x -> !x.specs().isEmpty()).limit(MAX_SIMILAR).toList();
    }

    private static int samePrefix(String a, String b) {
        int n = 0;
        while (n < a.length() && n < b.length() && Character.toLowerCase(a.charAt(n)) == Character.toLowerCase(b.charAt(n))) {
            n++;
        }
        return n;
    }

    /** 可以作依据的规格，按资料顺序 */
    public List<ListingSpecs.Spec> specs(Long productId) {
        return specificationMapper.selectList(new LambdaQueryWrapper<ProductSpecificationDO>()
                        .eq(ProductSpecificationDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                        .eq(ProductSpecificationDO::getProductId, productId).eq(ProductSpecificationDO::getLang, ContentConstants.FACTS_LANG)
                        .isNull(ProductSpecificationDO::getDeletedAt).orderByAsc(ProductSpecificationDO::getSortOrder)
                        .orderByAsc(ProductSpecificationDO::getId))
                .stream().map(s -> new ListingSpecs.Spec(s.getId(), s.getSpecLabel(), s.getSpecValue(), s.getSpecUnit(), s.getEvidence()))
                .filter(ListingSpecs.Spec::usable).toList();
    }

    /** 实测包装：毛重和包装长宽高齐全才算，不用净重、本体尺寸代替；毫米换算厘米保留 2 位（HALF_UP） */
    public Pack measured(Long productId) {
        return measured(logistics(productId));
    }

    private static Pack measured(ProductLogisticsDO l) {
        if (l == null) {
            return null;
        }
        BigDecimal[] v = {l.getGrossWeightKg(), l.getPackageLengthMm(), l.getPackageWidthMm(), l.getPackageHeightMm()};
        for (BigDecimal x : v) {
            if (x == null || x.signum() <= 0) {
                return null;
            }
        }
        return new Pack(v[0], cm(v[1]), cm(v[2]), cm(v[3]));
    }

    private static BigDecimal cm(BigDecimal mm) {
        return mm.movePointLeft(1).setScale(2, RoundingMode.HALF_UP);
    }

    static ListingPackVO packVo(Pack p) {
        if (p == null) {
            return null;
        }
        List<String> t = p.texts();
        return new ListingPackVO(t.get(0), t.get(1), t.get(2), t.get(3));
    }

    private ProductLogisticsDO logistics(Long productId) {
        return logisticsMapper.selectOne(new LambdaQueryWrapper<ProductLogisticsDO>()
                .eq(ProductLogisticsDO::getProductId, productId).isNull(ProductLogisticsDO::getDeletedAt).last("LIMIT 1"));
    }

    // ================================================================ 价格

    private record Priced(ListingPrice.Base base, BigDecimal floorRate) {
    }

    private Priced price(Long productId, int condition, String conditionName, Map<String, List<String>> overrides) {
        LocalDateTime since = LocalDate.now().minusDays(ListingConstants.PRICE_DAYS).atStartOfDay();
        Map<String, Object> sale = priceMapper.lastSale(productId, condition, since.toLocalDate());
        String doc = "销售订单";
        if (sale == null) {
            sale = priceMapper.lastQuotation(productId, condition, since);
            doc = "报价单";
        }
        Map<String, Object> cost = priceMapper.lowestCost(productId, condition, since);
        String kind = "询价最低价";
        if (cost == null) {
            cost = priceMapper.lastBatch(productId, conditionName);
            kind = "最近入库";
        }
        ProductReferencePriceDO ref = referenceMapper.selectOne(new LambdaQueryWrapper<ProductReferencePriceDO>()
                .eq(ProductReferencePriceDO::getProductId, productId).isNull(ProductReferencePriceDO::getDeletedAt).last("LIMIT 1"));
        ExchangeRateService.Snapshot usd = rates.find("USD");
        ListingPrice.Cost c = cost == null ? null : new ListingPrice.Cost(number(cost.get("cost")), kind, date(cost.get("doc_date")));
        QuotationPricing.Suggestion margin = QuotationPricing.suggest(condition, c == null ? null : c.unitCny(),
                pricingSettings.load(TenantContext.getTenantId()), dictItemService.intLabels(QuotationConstants.DICT_CONDITION));
        List<String> manual = overrides.get(ListingSheetBuilder.PRICE_BASE);
        ListingPrice.Base base = ListingPrice.base(manual == null || manual.isEmpty() ? null : new BigDecimal(manual.get(0)),
                sale == null ? null : new ListingPrice.Sale(money(number(sale.get("unit_price")), (String) sale.get("currency_code")), doc,
                        (String) sale.get("doc_no"), date(sale.get("doc_date"))),
                c, margin, ref == null ? null : new ListingPrice.Reference(money(ref.getPriceOriginal(), ref.getCurrencyCode()),
                        ref.getPriceSource(), ref.getPriceDate()),
                usd == null ? null : new ListingPrice.Usd(usd.rate(), usd.rateTime()));
        return new Priced(base, margin.floorRate());
    }

    private ListingPrice.Money money(BigDecimal amount, String currency) {
        ExchangeRateService.Snapshot r = rates.find(currency);
        return new ListingPrice.Money(amount, currency, r == null ? null : r.rate());
    }

    private static ListingPriceVO priceVo(Priced priced, Built built, Map<String, List<String>> overrides) {
        ListingPrice.Base b = priced.base();
        ListingPriceVO vo = new ListingPriceVO();
        vo.setAmount(text(b.amount()));
        vo.setSource(b.source());
        vo.setOriginal(text(b.original()));
        vo.setOriginalCurrency(b.currency());
        vo.setOriginalRate(text(b.rate()));
        vo.setUsdRate(text(b.usdRate()));
        vo.setUsdRateTime(b.usdRateTime());
        vo.setCostCny(text(b.costCny()));
        vo.setMarginRate(text(b.marginRate()));
        vo.setFloorRate(text(priced.floorRate()));
        vo.setDocType(b.docType());
        vo.setDocNo(b.docNo());
        vo.setDate(b.date());
        List<String> reason = overrides.get(ListingSheetBuilder.PRICE_REASON);
        vo.setReason(reason == null || reason.isEmpty() ? null : reason.get(0));
        for (ListingPrice.Tier t : built.tiers()) {
            ListingPriceVO.Tier x = new ListingPriceVO.Tier();
            x.setMinQty(t.minQty());
            x.setDiscount(text(t.discount()));
            x.setPrice(text(t.price()));
            x.setMarginRate(text(t.marginRate()));
            x.setBelowFloor(t.belowFloor());
            vo.getTiers().add(x);
        }
        return vo;
    }

    private static String text(BigDecimal v) {
        return v == null ? null : v.toPlainString();
    }

    private static BigDecimal number(Object o) {
        return o instanceof BigDecimal b ? b : new BigDecimal(String.valueOf(o));
    }

    private static LocalDate date(Object o) {
        if (o instanceof LocalDate d) {
            return d;
        }
        if (o instanceof LocalDateTime t) {
            return t.toLocalDate();
        }
        return o instanceof Timestamp t ? t.toLocalDateTime().toLocalDate() : o instanceof Date d ? d.toLocalDate() : null;
    }
}
