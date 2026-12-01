package com.zhul.erp.modules.product.content.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.product.constants.ProductConstants;
import com.zhul.erp.modules.product.content.constants.ContentConstants;
import com.zhul.erp.modules.product.content.dto.ContentConfirmVO;
import com.zhul.erp.modules.product.content.dto.ContentFileRequest;
import com.zhul.erp.modules.product.content.dto.ContentPreviewVO;
import com.zhul.erp.modules.product.content.entity.ProductFactNoteDO;
import com.zhul.erp.modules.product.content.entity.ProductKeywordDO;
import com.zhul.erp.modules.product.content.entity.ProductKeywordUseDO;
import com.zhul.erp.modules.product.content.entity.ProductSeoFaqDO;
import com.zhul.erp.modules.product.content.repository.ProductFactNoteMapper;
import com.zhul.erp.modules.product.content.repository.ProductKeywordMapper;
import com.zhul.erp.modules.product.content.repository.ProductKeywordUseMapper;
import com.zhul.erp.modules.product.content.repository.ProductSeoFaqMapper;
import com.zhul.erp.modules.product.content.support.ContentDraft;
import com.zhul.erp.modules.product.content.support.ContentMarkdownParser;
import com.zhul.erp.modules.product.content.support.ContentSection;
import com.zhul.erp.modules.product.content.support.ContentV2Parser;
import com.zhul.erp.modules.product.content.support.FactFields;
import com.zhul.erp.modules.product.content.support.MarketingPlatform;
import com.zhul.erp.modules.product.entity.ProductApplicationDO;
import com.zhul.erp.modules.product.entity.ProductBrandDO;
import com.zhul.erp.modules.product.entity.ProductCustomsDO;
import com.zhul.erp.modules.product.entity.ProductLogisticsDO;
import com.zhul.erp.modules.product.entity.ProductDO;
import com.zhul.erp.modules.product.entity.ProductDocumentDO;
import com.zhul.erp.modules.product.entity.ProductFaqDO;
import com.zhul.erp.modules.product.entity.ProductReferencePriceDO;
import com.zhul.erp.modules.product.entity.ProductRelationshipDO;
import com.zhul.erp.modules.product.entity.ProductSpecificationDO;
import com.zhul.erp.modules.product.service.ProductFaqService;
import com.zhul.erp.modules.product.repository.ProductApplicationMapper;
import com.zhul.erp.modules.product.repository.ProductBrandMapper;
import com.zhul.erp.modules.product.repository.ProductCustomsMapper;
import com.zhul.erp.modules.product.repository.ProductLogisticsMapper;
import com.zhul.erp.modules.product.repository.ProductDocumentMapper;
import com.zhul.erp.modules.product.repository.ProductFaqMapper;
import com.zhul.erp.modules.product.repository.ProductMapper;
import com.zhul.erp.modules.product.repository.ProductReferencePriceMapper;
import com.zhul.erp.modules.product.repository.ProductRelationshipMapper;
import com.zhul.erp.modules.product.repository.ProductSpecificationMapper;
import com.zhul.erp.modules.product.support.BrandResolver;
import com.zhul.erp.modules.product.support.MpnNormalizer;
import com.zhul.erp.modules.product.content.entity.ProductLocaleDO;
import com.zhul.erp.modules.product.content.repository.ProductLocaleMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.util.StringUtils;

import java.nio.charset.StandardCharsets;
import java.util.LinkedHashSet;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Locale;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 内容包上传：解析预览（不落库）与确认写入（逐项独立事务）。
 * 一个文件一般是一项；商品内容规范 v2 的营销文件拆成「关键词库 + 各平台」多项，确认时按此顺序逐项写入。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ContentImportService {

    private final BrandResolver brandResolver;
    private final ProductBrandMapper brandMapper;
    private final ProductMapper productMapper;
    private final ProductSpecificationMapper specificationMapper;
    private final ProductApplicationMapper applicationMapper;
    private final ProductDocumentMapper documentMapper;
    private final ProductRelationshipMapper relationshipMapper;
    private final ProductSeoFaqMapper faqMapper;
    private final ProductFaqMapper productFaqMapper;
    private final ContentWriter writer;
    private final PlatformTransactionManager transactionManager;
    private final PlatformSettingService platformSettings;
    private final ProductKeywordMapper keywordMapper;
    private final ProductKeywordUseMapper keywordUseMapper;
    private final ProductFactNoteMapper factNoteMapper;
    private final ProductLogisticsMapper logisticsMapper;
    private final ProductCustomsMapper customsMapper;
    private final ProductReferencePriceMapper referencePriceMapper;
    private final ProductFaqService productFaqService;
    private final ProductLocaleMapper localeMapper;

    private static final Map<Integer, String> TIER_LABELS = Map.of(ContentConstants.TIER_CORE, "核心",
            ContentConstants.TIER_MAIN, "主要", ContentConstants.TIER_LONG_TAIL, "长尾");
    private static final Map<String, String> IDENTITY_LABELS = Map.of(ContentV2Parser.NAME_ZH, "中文名称",
            ContentV2Parser.NAME_EN, "英文名称", ContentV2Parser.SERIES, "系列");
    private static final Map<String, String> SEO_LABELS = Map.of(ContentV2Parser.SEO_TITLE, "SEO 标题",
            ContentV2Parser.META_DESCRIPTION, "SEO 描述", ContentV2Parser.H1, "H1", ContentV2Parser.URL_SLUG, "URL 别名",
            ContentV2Parser.SPEC_SUMMARY, "一句话规格");

    /** 一项的预览结果 + 写入需要的解析结果与原文（只在服务端内部使用） */
    private record Analyzed(ContentPreviewVO vo, Map<ContentSection, ContentDraft.Block> writable, ContentDraft draft,
                            String content) {
    }

    /** expectedType：本入口只接收的包类型（facts 资料任务、marketing 营销任务），走错入口的文件不能确认 */
    public List<ContentPreviewVO> preview(ContentFileRequest req, String expectedType) {
        return analyze(req, expectedType).stream().map(Analyzed::vo).toList();
    }

    public ContentConfirmVO confirm(ContentFileRequest req, String expectedType) {
        return confirm(req, expectedType, ContentConstants.SOURCE_MANUAL);
    }

    /** source：上传记录的来源（手动上传、AI 生成） */
    public ContentConfirmVO confirm(ContentFileRequest req, String expectedType, int source) {
        TransactionTemplate tx = new TransactionTemplate(transactionManager);
        tx.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
        ContentConfirmVO result = new ContentConfirmVO();
        List<Analyzed> analyzed = analyze(req, expectedType);
        for (int i = 0; i < analyzed.size(); i++) {
            Analyzed a = analyzed.get(i);
            ContentPreviewVO vo = a.vo();
            ContentConfirmVO.Item item = new ContentConfirmVO.Item();
            item.setFileName(vo.getFileName());
            item.setType(vo.getType());
            item.setProductId(vo.getProductId());
            item.setProductLabel(vo.getProductLabel());
            item.setLang(vo.getLang());
            item.setPlatform(vo.getPlatform());
            item.setPart(vo.getPart());
            if (!vo.isConfirmable()) {
                item.setMessage(firstProblem(vo));
            } else {
                try {
                    MarketingPlatform platform = MarketingPlatform.of(vo.getPlatform());
                    item.setMessage(tx.execute(s -> writer.write(vo.getProductId(), platform, a.draft(),
                            a.writable(), vo.getFileName(), a.content(), source)));
                    item.setSuccess(true);
                } catch (BizException e) {
                    item.setMessage(e.getMessage());
                } catch (DataAccessException e) {
                    log.error("内容包写入失败，fileName={}, productId={}", vo.getFileName(), vo.getProductId(), e);
                    item.setMessage("写入失败，请稍后重试");
                }
            }
            if (item.isSuccess()) {
                result.setSucceeded(result.getSucceeded() + 1);
            } else {
                result.setFailed(result.getFailed() + 1);
            }
            result.getItems().add(item);
        }
        result.setApprovedFaqs(approveFaqs(result));
        return result;
    }

    /**
     * 资料包写入成功的商品，待审核的技术问答随之审核通过（openspec content-ai-batch-hs，所有上传入口与 AI 结果确认都适用）；
     * 资料本身仍为「资料待核」。各商品独立事务，某个失败只记日志、不影响已写入的内容。
     */
    private int approveFaqs(ContentConfirmVO result) {
        Set<Long> products = new LinkedHashSet<>();
        result.getItems().stream()
                .filter(i -> i.isSuccess() && ContentConstants.TYPE_FACTS.equals(i.getType()) && i.getProductId() != null)
                .forEach(i -> products.add(i.getProductId()));
        int approved = 0;
        for (Long productId : products) {
            try {
                approved += productFaqService.approveAllPending(productId);
            } catch (BizException e) {
                log.warn("技术问答自动审核跳过，productId={}，原因={}", productId, e.getMessage());
            }
        }
        return approved;
    }

    private List<Analyzed> analyze(ContentFileRequest req, String expectedType) {
        List<Analyzed> result = new ArrayList<>();
        Map<String, String> seen = new HashMap<>();
        for (int index = 0; index < req.getFiles().size(); index++) {
            List<Analyzed> items = analyzeFile(req.getFiles().get(index), req.getProductId(), expectedType);
            pickHints(items);
            for (Analyzed a : items) {
                ContentPreviewVO vo = a.vo();
                vo.setFileIndex(index);
                if (vo.getProductId() != null && vo.getLang() != null) {
                    String key = vo.getProductId() + ":" + vo.getType() + ":" + vo.getPlatform() + ":" + vo.getPart()
                            + ":" + vo.getLang();
                    String first = seen.putIfAbsent(key, vo.getFileName());
                    if (first != null) {
                        vo.getErrors().add("与「" + first + "」是同一商品的同一个包（同平台、同语言），只能保留一个");
                        vo.setConfirmable(false);
                    }
                }
                result.add(a);
            }
        }
        return result;
    }

    private List<Analyzed> analyzeFile(ContentFileRequest.ContentFile file, Long onlyProductId, String expectedType) {
        String content = file.getContent() == null ? "" : file.getContent();
        if (content.getBytes(StandardCharsets.UTF_8).length > ContentConstants.MAX_FILE_BYTES) {
            ContentPreviewVO vo = new ContentPreviewVO();
            vo.setFileName(file.getFileName());
            vo.getErrors().add("文件超过 1MB");
            return List.of(new Analyzed(vo, Map.of(), new ContentDraft(), content));
        }
        List<Analyzed> items = new ArrayList<>();
        for (ContentDraft draft : ContentV2Parser.parseAll(content)) {
            items.add(analyzeDraft(file, draft, content, onlyProductId, expectedType));
        }
        return items;
    }

    private Analyzed analyzeDraft(ContentFileRequest.ContentFile file, ContentDraft draft, String content,
                                  Long onlyProductId, String expectedType) {
        ContentPreviewVO vo = new ContentPreviewVO();
        vo.setFileName(file.getFileName());
        applyEdits(draft, file.getEdits());
        if (Integer.valueOf(2).equals(draft.getSchema())) {
            ContentV2Parser.resolveSources(draft);
        }
        vo.setBrand(draft.getBrand());
        vo.setModel(draft.getModel());
        vo.setLang(draft.getLang());
        vo.setType(draft.getType());
        vo.setPlatform(draft.getPlatform());
        vo.setSchema(draft.getSchema());
        vo.setPart(draft.getPart());
        vo.getErrors().addAll(draft.getErrors());
        if (draft.getErrors().isEmpty() && expectedType != null && !expectedType.equals(draft.getType())) {
            vo.getErrors().add(ContentConstants.TYPE_FACTS.equals(expectedType)
                    ? "营销包请到运营管理 → 营销任务上传" : "资料包请到运营管理 → 资料任务上传");
        }
        MarketingPlatform platform = ContentConstants.TYPE_MARKETING.equals(draft.getType())
                ? MarketingPlatform.of(draft.getPlatform()) : null;
        if (platform != null && !platformSettings.enabled().contains(platform)) {
            vo.getErrors().add("本公司没有启用" + platform.label() + "，不能确认（可在平台设置里启用）");
        }
        vo.getNotes().addAll(draft.getNotes());

        ProductDO product = draft.getErrors().isEmpty() ? match(draft, vo) : null;
        if (product != null && onlyProductId != null && !onlyProductId.equals(product.getId())) {
            vo.getErrors().add("不是本商品的文件（文件是 " + vo.getProductLabel() + "）");
            product = null;
        }
        if (product != null && platform == MarketingPlatform.SITE) {
            String note = specSummaryNote(product.getId(), draft);
            if (note != null) {
                vo.getNotes().add(note);
            }
        }
        Set<ContentSection> skip = skipSet(draft, file.getSkip());
        Map<ContentSection, ContentDraft.Block> writable = new EnumMap<>(ContentSection.class);
        boolean blockErrors = false;
        for (ContentDraft.Block b : draft.getBlocks().values()) {
            ContentPreviewVO.BlockVO bv = toBlockVO(b, draft);
            bv.setSkipped(skip.contains(b.getSection()));
            bv.setEdited(file.getEdits() != null && file.getEdits().containsKey(bv.getSection()));
            if (product != null) {
                bv.getHints().addAll(hints(b, product, draft, platform));
            }
            // 去重、截断等提示排在写入方式说明之后（第一条是写入方式）
            bv.getHints().addAll(b.getNotes());
            if (!bv.isSkipped()) {
                if (b.getErrors().isEmpty()) {
                    writable.put(b.getSection(), b);
                } else {
                    blockErrors = true;
                }
            }
            vo.getBlocks().add(bv);
        }
        if (vo.getErrors().isEmpty() && !blockErrors && writable.isEmpty()) {
            vo.getErrors().add("没有可写入的内容");
        }
        vo.setConfirmable(product != null && vo.getErrors().isEmpty() && !blockErrors);
        return new Analyzed(vo, writable, draft, content);
    }

    /** 独立站营销内容没写 Spec Summary、商品也还没有该语言一句话规格时提醒（不影响确认，openspec spec-summary-ai） */
    private String specSummaryNote(Long productId, ContentDraft draft) {
        String lang = draft.getLang();
        if (!ContentConstants.MARKETING_LANGS.contains(lang)) {
            return null;
        }
        ContentDraft.Block seo = draft.getBlocks().get(ContentSection.SEO_FIELDS);
        if (seo != null && StringUtils.hasText(seo.getFields().get(ContentV2Parser.SPEC_SUMMARY))) {
            return null;
        }
        Long existing = localeMapper.selectCount(new LambdaQueryWrapper<ProductLocaleDO>()
                .eq(ProductLocaleDO::getProductId, productId)
                .eq(ProductLocaleDO::getLang, lang)
                .isNotNull(ProductLocaleDO::getSpecSummary)
                .ne(ProductLocaleDO::getSpecSummary, ""));
        if (existing > 0) {
            return null;
        }
        return "ru".equals(lang)
                ? "没有写 Spec Summary，这个商品还没有俄文一句话规格，俄文页会显示英文"
                : "没有写 Spec Summary，这个商品还没有英文一句话规格，独立站发布会被拦下";
    }

    /**
     * 选用关键词不在关键词库里时提示会补进总库：同一文件有关键词库项（且要写入）时对照它，否则对照本公司现有总库。
     */
    private void pickHints(List<Analyzed> items) {
        Set<String> fileLibrary = null;
        for (Analyzed a : items) {
            ContentDraft.Block lib = a.writable().get(ContentSection.KEYWORD_LIBRARY);
            if (lib != null) {
                fileLibrary = new HashSet<>();
                for (ContentDraft.KeywordRow k : lib.getKeywords()) {
                    fileLibrary.add(k.keyword().strip().toLowerCase(Locale.ROOT));
                }
            }
        }
        for (Analyzed a : items) {
            ContentDraft.Block picks = a.writable().get(ContentSection.KEYWORD_PICKS);
            if (picks == null || a.vo().getProductId() == null) {
                continue;
            }
            Set<String> library = fileLibrary;
            if (library == null) {
                library = new HashSet<>();
                for (ProductKeywordDO k : keywordMapper.selectList(new LambdaQueryWrapper<ProductKeywordDO>()
                        .select(ProductKeywordDO::getKeywordKey)
                        .eq(ProductKeywordDO::getTenantId, TenantContext.getTenantId())
                        .eq(ProductKeywordDO::getProductId, a.vo().getProductId())
                        .isNull(ProductKeywordDO::getDeletedAt))) {
                    library.add(k.getKeywordKey());
                }
            }
            final Set<String> lib = library;
            List<String> missing = picks.getPicks().stream()
                    .filter(p -> !lib.contains(p.strip().toLowerCase(Locale.ROOT))).toList();
            if (missing.isEmpty()) {
                continue;
            }
            String key = blockKey(a.draft(), ContentSection.KEYWORD_PICKS);
            a.vo().getBlocks().stream().filter(b -> b.getSection().equals(key)).findFirst().ifPresent(b ->
                    b.getHints().add(missing.size() + " 个词不在关键词库里，会按主要档补进总库：" + String.join("、", missing)));
        }
    }

    /** 块键：v2 营销文件拆出的项为「部分:章节名」，其他为章节名 */
    static String blockKey(ContentDraft draft, ContentSection section) {
        return draft.getPart() == null ? section.name() : draft.getPart() + ":" + section.name();
    }

    /** 块键 → 本项的章节；不是本项的键返回空 */
    private static ContentSection sectionOf(ContentDraft draft, String key) {
        if (key == null) {
            return null;
        }
        String prefix = draft.getPart() == null ? "" : draft.getPart() + ":";
        if (!key.startsWith(prefix) || draft.getPart() == null && key.contains(":")) {
            return null;
        }
        return section(key.substring(prefix.length()));
    }

    private static void applyEdits(ContentDraft draft, Map<String, String> edits) {
        if (edits == null) {
            return;
        }
        boolean v2 = Integer.valueOf(2).equals(draft.getSchema());
        for (Map.Entry<String, String> e : edits.entrySet()) {
            ContentSection section = sectionOf(draft, e.getKey());
            if (section == null) {
                continue;
            }
            ContentDraft.Block block = v2 ? ContentV2Parser.parseBlock(section, e.getValue())
                    : ContentMarkdownParser.parseBlock(section, e.getValue());
            if (block.count() == 0 && block.getErrors().isEmpty()) {
                draft.getBlocks().remove(section);
                draft.getNotes().add("「" + section.label() + "」改成了空，已跳过");
            } else {
                draft.getBlocks().put(section, block);
            }
        }
    }

    /** 按品牌（名称或别名）+ 归一化型号找商品 */
    private ProductDO match(ContentDraft draft, ContentPreviewVO vo) {
        Long brandId = brandResolver.resolve(draft.getBrand());
        if (brandId == null) {
            vo.getErrors().add("找不到品牌「" + draft.getBrand() + "」");
            return null;
        }
        String mpn = MpnNormalizer.normalize(draft.getModel());
        ProductDO product = mpn.isEmpty() ? null : productMapper.selectOne(new LambdaQueryWrapper<ProductDO>()
                .eq(ProductDO::getArchiveStatus, ProductConstants.ARCHIVE_DONE)
                .eq(ProductDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                .eq(ProductDO::getBrandId, brandId)
                .eq(ProductDO::getMpnNormalized, mpn)
                .isNull(ProductDO::getDeletedAt)
                .last("LIMIT 1"));
        if (product == null) {
            vo.getErrors().add("找不到商品：" + draft.getBrand() + " / " + draft.getModel());
            return null;
        }
        ProductBrandDO brand = brandMapper.selectById(brandId);
        vo.setProductId(product.getId());
        vo.setProductLabel((brand == null ? draft.getBrand() : brand.getBrandName()) + " · "
                + (StringUtils.hasText(product.getMpnDisplay()) ? product.getMpnDisplay() : product.getMpnRaw()));
        return product;
    }

    private static ContentPreviewVO.BlockVO toBlockVO(ContentDraft.Block b, ContentDraft draft) {
        ContentSection s = b.getSection();
        boolean v2 = Integer.valueOf(2).equals(draft.getSchema());
        ContentPreviewVO.BlockVO bv = new ContentPreviewVO.BlockVO();
        bv.setSection(blockKey(draft, s));
        bv.setLabel(s.label());
        bv.setTarget(s.shared() ? ContentConstants.TARGET_SHARED : ContentConstants.TARGET_COMPANY);
        bv.setRaw(b.getRaw());
        bv.setText(b.getText());
        bv.setCount(b.count());
        bv.getErrors().addAll(b.getErrors());
        switch (s) {
            case SPECS -> {
                if (v2) {
                    bv.setColumns(List.of("项目", "数值及单位", "条件/范围", "证据状态", "来源"));
                    b.getSpecs().forEach(r -> bv.getRows().add(List.of(r.label(), r.value(), r.condition(), r.evidence(),
                            r.sourceNote())));
                } else {
                    bv.setColumns(List.of("字段", "内容", "单位"));
                    b.getSpecs().forEach(r -> bv.getRows().add(List.of(r.label(), r.value(), r.unit())));
                }
            }
            case IDENTITY -> {
                bv.setColumns(List.of("项目", "内容"));
                b.getFields().forEach((k, v) -> bv.getRows().add(List.of(IDENTITY_LABELS.get(k), v)));
            }
            case UNKNOWNS -> {
                bv.setColumns(List.of("项目", "当前状态", "对发布的影响"));
                b.getNotesRows().forEach(r -> bv.getRows().add(List.of(r.item(), r.status(), r.impact())));
            }
            case CONFLICTS -> {
                bv.setColumns(List.of("要点", "说明"));
                b.getNotesRows().forEach(r -> bv.getRows().add(List.of(r.item(), r.impact())));
            }
            case SOURCES -> {
                bv.setColumns(List.of("编号", "发布者及范围", "链接"));
                b.getSources().forEach(r -> bv.getRows().add(List.of(r.code(), r.name(), r.link())));
            }
            case KEYWORD_LIBRARY -> {
                bv.setColumns(List.of("档位", "关键词", "分类", "搜索意图", "事实依据"));
                b.getKeywords().forEach(r -> bv.getRows().add(List.of(TIER_LABELS.get(r.tier()), r.keyword(),
                        r.category(), r.intent(), r.basis())));
            }
            case LISTING_PRICES -> {
                bv.setColumns(List.of("价格类别", "平台/网站", "成色", "参考价格（USD）", "来源原价", "来源链接"));
                b.getListings().forEach(r -> bv.getRows().add(List.of(r.category(), r.platform(), r.condition(),
                        r.priceUsd().toPlainString(), r.sourcePrice(), r.linkUrl())));
            }
            case CARD_PRICE -> {
                ContentDraft.CardPriceRow r = b.getCardPrice();
                if (r != null) {
                    bv.setColumns(List.of("字段", "内容"));
                    bv.getRows().add(List.of("币种", r.currency()));
                    bv.getRows().add(List.of("参考价（原币）", r.priceOriginal().toPlainString()));
                    bv.getRows().add(List.of("汇率（原币 → 人民币）", r.exchangeRate() == null ? "未知" : r.exchangeRate().toPlainString()));
                    bv.getRows().add(List.of("价格来源", r.priceSource() == null ? "未知" : r.priceSource()));
                    bv.getRows().add(List.of("取价日期", r.priceDate() == null ? "未知" : r.priceDate().toString()));
                }
            }
            case KEYWORD_PICKS -> {
                bv.setColumns(List.of("选用关键词"));
                b.getPicks().forEach(r -> bv.getRows().add(List.of(r)));
            }
            case TITLE -> {
                if (!b.getTitles().isEmpty()) {
                    bv.setColumns(List.of("标题", "角度"));
                    for (int i = 0; i < b.getTitles().size(); i++) {
                        ContentDraft.TitleRow t = b.getTitles().get(i);
                        bv.getRows().add(List.of(t.title(), (i == 0 ? "推荐" : "备选") + (t.angle().isEmpty() ? ""
                                : " · " + t.angle())));
                    }
                }
            }
            case ATTRIBUTES -> {
                bv.setColumns(List.of("属性", "值"));
                b.getPairs().forEach(r -> bv.getRows().add(List.of(r.name(), r.value())));
            }
            case ALT_TEXTS -> {
                bv.setColumns(List.of("图片", "说明文字"));
                b.getPairs().forEach(r -> bv.getRows().add(List.of(r.name(), r.value())));
            }
            case SEO_FIELDS -> {
                bv.setColumns(List.of("字段", "内容"));
                b.getFields().forEach((k, v) -> bv.getRows().add(List.of(SEO_LABELS.get(k), v)));
            }
            case POSTS, VIDEOS -> {
                bv.setColumns(List.of("渠道", "角度", "原文"));
                b.getPosts().forEach(r -> bv.getRows().add(List.of(r.channel(), r.label(), r.text())));
            }
            case APPS -> {
                bv.setColumns(v2 ? List.of("", "场景", "描述") : List.of("图标", "标题", "描述"));
                b.getApps().forEach(r -> bv.getRows().add(List.of(r.icon(), r.title(), r.description())));
            }
            case COMPAT -> {
                bv.setColumns(List.of("原型号", "兼容说明"));
                b.getCompat().forEach(r -> bv.getRows().add(List.of(r.model(), r.note())));
            }
            case FAQ, TECH_FAQ -> {
                bv.setColumns(List.of("问题", "答案"));
                b.getFaqs().forEach(r -> bv.getRows().add(List.of(r.question(), r.answer())));
            }
            case DOCS -> {
                bv.setColumns(List.of("标题", "地址"));
                b.getDocs().forEach(r -> bv.getRows().add(List.of(r.title(), r.url())));
            }
            case LOGISTICS, CUSTOMS -> {
                bv.setColumns(List.of("字段", "内容"));
                b.getFields().forEach((k, v) -> bv.getRows().add(List.of(FactFields.LABELS.get(k), v)));
            }
            case KEYWORDS -> {
                bv.setColumns(List.of("关键词", "档位"));
                b.getKeywords().forEach(r -> bv.getRows().add(List.of(r.keyword(), TIER_LABELS.get(r.tier()))));
            }
            case SELLING_POINTS -> {
                bv.setColumns(List.of("卖点"));
                b.getPoints().forEach(r -> bv.getRows().add(List.of(r)));
            }
            default -> {
                // 文本块用 text 展示
            }
        }
        return bv;
    }

    /** 写入方式说明：对照商品现有数据，告诉运营哪些会保留、哪些会替换 */
    private List<String> hints(ContentDraft.Block b, ProductDO product, ContentDraft draft, MarketingPlatform platform) {
        String lang = draft.getLang();
        List<String> hints = new ArrayList<>();
        Long productId = product.getId();
        switch (b.getSection()) {
            case SPECS -> {
                Set<String> verified = new HashSet<>();
                specificationMapper.selectList(new LambdaQueryWrapper<ProductSpecificationDO>()
                                .select(ProductSpecificationDO::getSpecLabel)
                                .eq(ProductSpecificationDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                                .eq(ProductSpecificationDO::getProductId, productId)
                                .eq(ProductSpecificationDO::getLang, lang)
                                .eq(ProductSpecificationDO::getVerified, 1)
                                .isNull(ProductSpecificationDO::getDeletedAt))
                        .forEach(s -> verified.add(ContentWriter.key(s.getSpecLabel())));
                hints.add("替换未核实的中文规格");
                b.getSpecs().stream().filter(r -> verified.contains(ContentWriter.key(r.label())))
                        .forEach(r -> hints.add("「" + r.label() + "」已核实，保留原值"));
            }
            case APPS -> {
                Set<String> verified = new HashSet<>();
                applicationMapper.selectList(new LambdaQueryWrapper<ProductApplicationDO>()
                                .select(ProductApplicationDO::getTitle)
                                .eq(ProductApplicationDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                                .eq(ProductApplicationDO::getProductId, productId)
                                .eq(ProductApplicationDO::getLang, lang)
                                .eq(ProductApplicationDO::getVerified, 1)
                                .isNull(ProductApplicationDO::getDeletedAt))
                        .forEach(s -> verified.add(ContentWriter.key(s.getTitle())));
                hints.add("替换未核实的中文应用场景");
                b.getApps().stream().filter(r -> verified.contains(ContentWriter.key(r.title())))
                        .forEach(r -> hints.add("「" + r.title() + "」已核实，保留原值"));
            }
            case DOCS -> {
                Set<String> urls = new HashSet<>();
                documentMapper.selectList(new LambdaQueryWrapper<ProductDocumentDO>()
                                .select(ProductDocumentDO::getFileUrl)
                                .eq(ProductDocumentDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                                .eq(ProductDocumentDO::getProductId, productId)
                                .isNull(ProductDocumentDO::getDeletedAt))
                        .forEach(d -> urls.add(d.getFileUrl().trim()));
                long dup = b.getDocs().stream().filter(d -> urls.contains(d.url().trim())).count();
                hints.add("按地址合并，不删除已有资料" + (dup > 0 ? "；" + dup + " 条地址已存在，不重复写入" : ""));
            }
            case COMPAT -> {
                Set<String> keys = new HashSet<>();
                relationshipMapper.selectList(new LambdaQueryWrapper<ProductRelationshipDO>()
                                .select(ProductRelationshipDO::getRelatedMpn)
                                .eq(ProductRelationshipDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                                .eq(ProductRelationshipDO::getProductId, productId)
                                .eq(ProductRelationshipDO::getRelationshipType, ContentConstants.RELATIONSHIP_COMPATIBLE)
                                .isNull(ProductRelationshipDO::getDeletedAt))
                        .forEach(r -> keys.add(ContentWriter.compatKey(r.getRelatedMpn())));
                long dup = b.getCompat().stream().filter(c -> keys.contains(ContentWriter.compatKey(c.model()))).count();
                hints.add("写为「兼容」型号关系，不删除已有关系" + (dup > 0 ? "；" + dup + " 条已有，只更新说明" : ""));
            }
            case FAQ -> {
                if (platform != MarketingPlatform.SITE) {
                    hints.add("替换本公司" + (platform == null ? "" : platform.label()) + "的 FAQ");
                    break;
                }
                Long existing = faqMapper.selectCount(new LambdaQueryWrapper<ProductSeoFaqDO>()
                        .eq(ProductSeoFaqDO::getTenantId, TenantContext.getTenantId())
                        .eq(ProductSeoFaqDO::getProductId, productId)
                        .eq(ProductSeoFaqDO::getLang, lang)
                        .isNull(ProductSeoFaqDO::getDeletedAt));
                hints.add(existing > 0 ? "替换本公司该语言现有 " + existing + " 条 FAQ" : "写入本公司 FAQ");
            }
            case TECH_FAQ -> {
                Set<String> questions = new HashSet<>();
                productFaqMapper.selectList(new LambdaQueryWrapper<ProductFaqDO>()
                                .select(ProductFaqDO::getQuestion)
                                .eq(ProductFaqDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                                .eq(ProductFaqDO::getProductId, productId)
                                .isNull(ProductFaqDO::getDeletedAt))
                        .forEach(f -> questions.add(ContentWriter.key(f.getQuestion())));
                long dup = b.getFaqs().stream().filter(f -> questions.contains(ContentWriter.key(f.question()))).count();
                hints.add("写入共享商品库，随资料包审核通过，所有公司可见" + (dup > 0 ? "；" + dup + " 条问题已有，不重复写入" : ""));
            }
            case SERIES -> {
                if (product.getSeriesId() != null) {
                    hints.add("商品已有系列，保留");
                } else if (writer.findSeries(product.getBrandId(), b.getText()) == null) {
                    hints.add("系列库里没有「" + b.getText() + "」，不会写入");
                } else {
                    hints.add("写入系列");
                }
            }
            case LOGISTICS -> {
                ProductLogisticsDO row = logisticsMapper.selectOne(new LambdaQueryWrapper<ProductLogisticsDO>()
                        .eq(ProductLogisticsDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                        .eq(ProductLogisticsDO::getProductId, productId)
                        .isNull(ProductLogisticsDO::getDeletedAt));
                hints.add(fillHint(b, row == null ? Map.of() : logisticsValues(row)));
            }
            case CUSTOMS -> {
                ProductCustomsDO row = customsMapper.selectOne(new LambdaQueryWrapper<ProductCustomsDO>()
                        .eq(ProductCustomsDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                        .eq(ProductCustomsDO::getProductId, productId)
                        .isNull(ProductCustomsDO::getDeletedAt));
                hints.add(fillHint(b, row == null ? Map.of() : customsValues(row)));
            }
            case KEYWORDS -> hints.add("合并进本公司关键词总库（同词档位取最高），并整份替换" + platform.label() + "的选用");
            case KEYWORD_LIBRARY -> {
                Map<String, String> existing = new HashMap<>();
                keywordMapper.selectList(new LambdaQueryWrapper<ProductKeywordDO>()
                                .select(ProductKeywordDO::getId, ProductKeywordDO::getKeywordKey)
                                .eq(ProductKeywordDO::getTenantId, TenantContext.getTenantId())
                                .eq(ProductKeywordDO::getProductId, productId)
                                .isNull(ProductKeywordDO::getDeletedAt))
                        .forEach(k -> existing.put(k.getKeywordKey(), String.valueOf(k.getId())));
                Set<String> incoming = new HashSet<>();
                b.getKeywords().forEach(k -> incoming.add(k.keyword().strip().toLowerCase(Locale.ROOT)));
                List<Long> dropped = existing.entrySet().stream().filter(e -> !incoming.contains(e.getKey()))
                        .map(e -> Long.valueOf(e.getValue())).toList();
                long droppedUses = dropped.isEmpty() ? 0 : keywordUseMapper.selectCount(
                        new LambdaQueryWrapper<ProductKeywordUseDO>()
                                .eq(ProductKeywordUseDO::getTenantId, TenantContext.getTenantId())
                                .in(ProductKeywordUseDO::getKeywordId, dropped)
                                .isNull(ProductKeywordUseDO::getDeletedAt));
                hints.add(existing.isEmpty() ? "写入本公司关键词总库" : "整份替换本公司关键词总库（现有 "
                        + existing.size() + " 个）" + (dropped.isEmpty() ? "" : "；去掉 " + dropped.size() + " 个词"
                        + (droppedUses > 0 ? "，各平台对它们的 " + droppedUses + " 个选用一并去掉" : "")));
            }
            case KEYWORD_PICKS -> hints.add("整份替换本公司" + platform.label() + "的选用关键词");
            case IDENTITY -> hints.add("只补空：商品名称为空时写入名称，商品没有系列时按系列库匹配写入；英文名称不单独保存");
            case UNKNOWNS, CONFLICTS -> {
                Long existing = factNoteMapper.selectCount(new LambdaQueryWrapper<ProductFactNoteDO>()
                        .eq(ProductFactNoteDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                        .eq(ProductFactNoteDO::getProductId, productId)
                        .eq(ProductFactNoteDO::getKind, b.getSection() == ContentSection.UNKNOWNS ? 1 : 2)
                        .isNull(ProductFactNoteDO::getDeletedAt));
                hints.add("整份替换该商品的资料待确认项（" + b.getSection().label() + "，现有 " + existing + " 项），所有公司共用");
            }
            case LISTING_PRICES -> {
                hints.add("整份替换该商品的平台参考价（公开挂牌价，所有公司共用），不是成交价或报价");
                ContentDraft.Block card = draft.getBlocks().get(ContentSection.CARD_PRICE);
                if (card != null && card.getCardPrice() != null) {
                    hints.add("商品卡片的平台参考价按「商品平台参考价」写入");
                } else {
                    ContentDraft.CardPriceRow derived = ContentWriter.cardPriceFromListings(b.getListings(), writer.usdRate());
                    if (derived != null) {
                        hints.add("同时生成商品卡片的平台参考价：取" + (b.getListings().stream()
                                .anyMatch(r -> ContentWriter.isNewCondition(r.condition())) ? "全新" : "所有")
                                + "挂牌价里的最低价 USD " + derived.priceOriginal().toPlainString()
                                + (derived.priceSource() == null ? "" : "（" + derived.priceSource() + "）")
                                + (derived.exchangeRate() == null ? "，系统没有美元汇率" : "，系统美元汇率 "
                                + derived.exchangeRate().toPlainString()));
                        hints.addAll(cardPriceHints(derived, productId, draft.getUpdated()));
                    }
                }
            }
            case CARD_PRICE -> hints.addAll(cardPriceHints(b.getCardPrice(), productId, draft.getUpdated()));
            case SOURCES -> {
                long local = b.getSources().stream().filter(x -> !ContentWriter.isWebLink(x.link())).count();
                hints.add("网页链接按地址并入技术资料，不删除已有资料" + (local > 0 ? "；本地路径 " + local + " 条不导入" : ""));
            }
            default -> hints.add("替换");
        }
        return hints;
    }

    /** 商品平台参考价：合并已有值后写入什么（未知值保留现有、汇率缺失为未计算） */
    private List<String> cardPriceHints(ContentDraft.CardPriceRow r, Long productId, String updated) {
        if (r == null) {
            // 块有错误时没有解析结果，先改错
            return List.of();
        }
        ProductReferencePriceDO existing = referencePriceMapper.selectOne(new LambdaQueryWrapper<ProductReferencePriceDO>()
                .eq(ProductReferencePriceDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                .eq(ProductReferencePriceDO::getProductId, productId)
                .isNull(ProductReferencePriceDO::getDeletedAt));
        ContentWriter.CardPrice p = ContentWriter.resolveCardPrice(r, existing, updated);
        List<String> hints = new ArrayList<>();
        hints.add("写入商品卡片的平台参考价（所有公司共用），" + (existing == null ? "商品还没有平台参考价" : "替换现有 "
                + existing.getCurrencyCode() + " " + existing.getPriceOriginal().toPlainString()) + "；不影响公开挂牌价");
        hints.add("人民币参考价：" + (p.priceCny() == null ? "未计算（没有汇率）" : p.priceCny().toPlainString())
                + (p.rateKept() ? "（汇率未知，沿用现有 " + p.exchangeRate().toPlainString() + "）" : ""));
        if (p.sourceKept()) {
            hints.add("价格来源未知，保留现有「" + p.priceSource() + "」");
        }
        hints.add(p.priceDate() == null ? "取价日期未知，不填" : "取价日期 " + p.priceDate() + switch (p.dateFrom()) {
            case "updated" -> "（表内没有，取 frontmatter 的 updated）";
            case "现有" -> "（未知，保留现有）";
            default -> "";
        });
        return hints;
    }

    /** 只补空字段：列出商品上已有值、会保留的字段 */
    private static String fillHint(ContentDraft.Block b, Map<String, Object> current) {
        List<String> kept = b.getFields().keySet().stream()
                .filter(k -> current.get(k) != null && !"".equals(current.get(k)))
                .map(FactFields.LABELS::get).toList();
        return "只补空字段" + (kept.isEmpty() ? "" : "；已有值保留：" + String.join("、", kept));
    }

    private static Map<String, Object> logisticsValues(ProductLogisticsDO r) {
        Map<String, Object> m = new HashMap<>();
        m.put(FactFields.NET_WEIGHT, r.getNetWeightKg());
        m.put(FactFields.GROSS_WEIGHT, r.getGrossWeightKg());
        m.put(FactFields.LENGTH, r.getLengthMm());
        m.put(FactFields.WIDTH, r.getWidthMm());
        m.put(FactFields.HEIGHT, r.getHeightMm());
        m.put(FactFields.PACKAGE_TYPE, r.getPackageType());
        m.put(FactFields.PACKAGE_QUANTITY, r.getPackageQuantity());
        m.put(FactFields.SHIPPING_NOTE, r.getShippingNote());
        return m;
    }

    private static Map<String, Object> customsValues(ProductCustomsDO r) {
        Map<String, Object> m = new HashMap<>();
        m.put(FactFields.HS_CODE, r.getHsCode());
        m.put(FactFields.ORIGIN, r.getOriginCountry());
        m.put(FactFields.NAME_CN, r.getCustomsNameCn());
        m.put(FactFields.NAME_EN, r.getCustomsNameEn());
        return m;
    }

    private static Set<ContentSection> skipSet(ContentDraft draft, List<String> names) {
        Set<ContentSection> set = new HashSet<>();
        if (names != null) {
            for (String n : names) {
                ContentSection s = sectionOf(draft, n);
                if (s != null) {
                    set.add(s);
                }
            }
        }
        return set;
    }

    private static ContentSection section(String name) {
        for (ContentSection s : ContentSection.values()) {
            if (s.name().equals(name)) {
                return s;
            }
        }
        return null;
    }

    private static String firstProblem(ContentPreviewVO vo) {
        if (!vo.getErrors().isEmpty()) {
            return vo.getErrors().get(0);
        }
        for (ContentPreviewVO.BlockVO b : vo.getBlocks()) {
            if (!b.isSkipped() && !b.getErrors().isEmpty()) {
                return b.getLabel() + "：" + b.getErrors().get(0) + "（修改或跳过后再确认）";
            }
        }
        return "不能确认";
    }
}
