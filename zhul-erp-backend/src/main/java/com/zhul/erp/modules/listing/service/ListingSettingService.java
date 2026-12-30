package com.zhul.erp.modules.listing.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.security.PermissionChecker;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.attachment.service.AttachmentService;
import com.zhul.erp.modules.listing.constants.ListingConstants;
import com.zhul.erp.modules.listing.dto.ListingAttributeDTO;
import com.zhul.erp.modules.listing.dto.ListingSettingVO;
import com.zhul.erp.modules.listing.entity.ListingCategoryMapDO;
import com.zhul.erp.modules.listing.entity.ListingPackageDefaultDO;
import com.zhul.erp.modules.listing.entity.ListingPlatformAttributeDO;
import com.zhul.erp.modules.listing.entity.ListingPlatformCategoryDO;
import com.zhul.erp.modules.listing.entity.ListingStoreTemplateDO;
import com.zhul.erp.modules.listing.repository.ListingCategoryMapMapper;
import com.zhul.erp.modules.listing.repository.ListingPackageDefaultMapper;
import com.zhul.erp.modules.listing.repository.ListingPlatformAttributeMapper;
import com.zhul.erp.modules.listing.repository.ListingPlatformCategoryMapper;
import com.zhul.erp.modules.listing.repository.ListingStoreTemplateMapper;
import com.zhul.erp.modules.listing.support.ListingJson;
import com.zhul.erp.modules.listing.support.ListingPrice;
import com.zhul.erp.modules.listing.support.ListingSheetBuilder;
import com.zhul.erp.modules.listing.support.ListingTemplate;
import com.zhul.erp.modules.product.constants.ProductConstants;
import com.zhul.erp.modules.product.content.support.MarketingPlatform;
import com.zhul.erp.modules.product.entity.ProductBrandDO;
import com.zhul.erp.modules.product.entity.ProductCategoryDO;
import com.zhul.erp.modules.product.repository.ProductBrandMapper;
import com.zhul.erp.modules.product.repository.ProductCategoryMapper;
import com.zhul.erp.modules.quotation.constants.QuotationConstants;
import com.zhul.erp.modules.system.service.DictItemService;
import com.zhul.erp.modules.system.service.LogService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.util.StringUtils;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/** 发品设置：平台类目与属性、品类对应、店铺模板、默认包装（spec product/listing-sheet） */
@Slf4j
@Service
@RequiredArgsConstructor
public class ListingSettingService {

    public static final List<MarketingPlatform> PLATFORMS = List.of(MarketingPlatform.ALIBABA, MarketingPlatform.MIC);
    private static final String DICTIONARY = "listing/platform-dictionary.json";
    /** 还没有平台类目资料的品类：先建待补的类目，等运营补齐 */
    private static final List<String> PENDING = List.of("servo_motor", "servo_drive");
    private static final String LOG_MENU = "发品设置";
    private static final TypeReference<List<ListingAttributeDTO.Option>> OPTIONS = new TypeReference<>() {
    };
    private static final TypeReference<ListingTemplate> TEMPLATE = new TypeReference<>() {
    };

    private final ListingPlatformCategoryMapper categoryMapper;
    private final ListingPlatformAttributeMapper attributeMapper;
    private final ListingCategoryMapMapper mapMapper;
    private final ListingStoreTemplateMapper templateMapper;
    private final ListingPackageDefaultMapper packageMapper;
    private final ProductCategoryMapper erpCategoryMapper;
    private final ProductBrandMapper brandMapper;
    private final DictItemService dictItemService;
    private final AttachmentService attachments;
    private final PermissionChecker perm;
    private final LogService logService;
    private final ListingJson json;
    private final ObjectMapper objectMapper;
    private final TransactionTemplate tx;
    private final ListingSheetStore sheets;

    // ================================================================ 查看

    public ListingSettingVO get() {
        seed();
        ListingSettingVO vo = new ListingSettingVO();
        vo.setCanEdit(perm.has(ListingConstants.PERM_SETTING));
        List<ListingPlatformCategoryDO> categories = categories();
        Map<Long, Long> counts = attributeCounts();
        List<ListingCategoryMapDO> maps = mapMapper.selectList(new LambdaQueryWrapper<ListingCategoryMapDO>()
                .eq(ListingCategoryMapDO::getTenantId, tenant()).isNull(ListingCategoryMapDO::getDeletedAt).orderByAsc(ListingCategoryMapDO::getId));
        Map<Long, ProductCategoryDO> erp = erpCategories(maps.stream().map(ListingCategoryMapDO::getErpCategoryId).toList());
        Map<Long, String> names = names(erp);
        // 二级排在所属一级后面
        maps = maps.stream().sorted(Comparator.comparing((ListingCategoryMapDO m) -> Objects.requireNonNullElse(parentId(erp, m), m.getErpCategoryId()))
                .thenComparing(m -> parentId(erp, m) != null)).toList();
        Map<Long, ListingPlatformCategoryDO> byId = categories.stream().collect(Collectors.toMap(ListingPlatformCategoryDO::getId, Function.identity()));
        Set<Long> brandIds = new LinkedHashSet<>();
        for (MarketingPlatform p : PLATFORMS) {
            ListingSettingVO.Platform v = new ListingSettingVO.Platform();
            v.setPlatform(p.code());
            v.setLabel(p.label());
            v.setMaxTiers(ListingSheetBuilder.maxTiers(p.code()));
            categories.stream().filter(c -> c.getPlatform().equals(p.code())).forEach(c -> {
                ListingSettingVO.Category x = new ListingSettingVO.Category();
                x.setId(c.getId());
                x.setPath(c.getPath());
                x.setReady(c.getStatus() == 1);
                x.setAttributeCount(counts.getOrDefault(c.getId(), 0L).intValue());
                v.getCategories().add(x);
            });
            ListingTemplate t = template(p.code());
            for (ListingCategoryMapDO m : maps) {
                if (!m.getPlatform().equals(p.code())) {
                    continue;
                }
                String name = names.getOrDefault(m.getErpCategoryId(), "已删除的品类");
                ListingSettingVO.Mapping x = new ListingSettingVO.Mapping();
                x.setErpCategoryId(m.getErpCategoryId());
                x.setErpCategoryName(name);
                x.setParentId(parentId(erp, m));
                x.setCategoryId(m.getCategoryId());
                v.getMappings().add(x);
                ListingPlatformCategoryDO c = byId.get(m.getCategoryId());
                if (c == null || c.getStatus() != 1) {
                    vo.getGaps().add(new ListingSettingVO.Gap(name + "：" + p.label() + "缺属性表", "category", p.code(), m.getErpCategoryId()));
                } else if (t.groupOf(chain(m.getErpCategoryId(), x.getParentId())) == null) {
                    v.getMissing().add("店内分组（" + name + "）");
                }
            }
            v.setTemplate(t);
            v.setCompanyImages(attachments.listOf(AttachmentService.LISTING_STORE, templateId(p.code())));
            v.getMissing().addAll(0, missing(p.code(), t));
            if (!v.getMissing().isEmpty()) {
                vo.getGaps().add(new ListingSettingVO.Gap(p.label() + "店铺模板：" + String.join("、", v.getMissing()), "template", p.code(), null));
            }
            brandIds.addAll(t.getBrandIds());
            vo.getPlatforms().add(v);
        }
        packages(vo, maps, erp, names);
        if (!brandIds.isEmpty()) {
            brandMapper.selectBatchIds(brandIds).forEach(b -> vo.getBrands().add(new ListingSettingVO.Option(b.getId(), b.getBrandName())));
        }
        dictItemService.intLabels(QuotationConstants.DICT_CONDITION).forEach((k, n) -> {
            if (k != QuotationConstants.CONDITION_TO_CONFIRM) {
                vo.getConditions().add(new ListingSettingVO.Option(k.longValue(), n));
            }
        });
        return vo;
    }

    private static Long parentId(Map<Long, ProductCategoryDO> erp, ListingCategoryMapDO m) {
        ProductCategoryDO c = erp.get(m.getErpCategoryId());
        return c == null || topLevel(c) ? null : c.getParentId();
    }

    private static List<Long> chain(Long id, Long parentId) {
        return parentId == null ? List.of(id) : List.of(id, parentId);
    }

    private void packages(ListingSettingVO vo, List<ListingCategoryMapDO> maps, Map<Long, ProductCategoryDO> erp, Map<Long, String> names) {
        Map<Long, ListingPackageDefaultDO> rows = packageMapper.selectList(new LambdaQueryWrapper<ListingPackageDefaultDO>()
                        .eq(ListingPackageDefaultDO::getTenantId, tenant()).isNull(ListingPackageDefaultDO::getDeletedAt))
                .stream().collect(Collectors.toMap(ListingPackageDefaultDO::getErpCategoryId, Function.identity()));
        Map<Long, Long> parents = new LinkedHashMap<>();
        maps.forEach(m -> parents.put(m.getErpCategoryId(), parentId(erp, m)));
        for (Map.Entry<Long, Long> e : parents.entrySet()) {
            Long id = e.getKey();
            ListingSettingVO.PackageDefault x = new ListingSettingVO.PackageDefault();
            x.setErpCategoryId(id);
            x.setErpCategoryName(names.getOrDefault(id, "已删除的品类"));
            x.setParentId(e.getValue());
            ListingPackageDefaultDO d = rows.get(id);
            if (d != null) {
                x.setWeightKg(d.getWeightKg());
                x.setLengthCm(d.getLengthCm());
                x.setWidthCm(d.getWidthCm());
                x.setHeightCm(d.getHeightCm());
            } else if (!rows.containsKey(e.getValue())) {
                vo.getGaps().add(new ListingSettingVO.Gap(x.getErpCategoryName() + "：默认包装", "package", null, id));
            }
            vo.getPackages().add(x);
        }
    }

    /** 店铺模板没填的必填项 */
    static List<String> missing(String platform, ListingTemplate t) {
        Map<String, Boolean> has = new LinkedHashMap<>();
        boolean alibaba = ListingSheetBuilder.ALIBABA.equals(platform);
        has.put("店铺名称", StringUtils.hasText(t.getStoreName()));
        has.put("计量单位", StringUtils.hasText(t.getUnit()));
        if (alibaba) {
            has.put("售卖方式", StringUtils.hasText(t.getSaleMode()));
        }
        has.put("运费模板", StringUtils.hasText(t.getFreightTemplate()));
        has.put(alibaba ? "发货地" : "港口", StringUtils.hasText(t.getShipFrom()));
        has.put("发货期", !t.getLeads().isEmpty());
        has.put("样品", StringUtils.hasText(t.getSamples()));
        if (!alibaba) {
            has.put("支付方式", !t.getPayments().isEmpty());
        }
        return has.entrySet().stream().filter(e -> !e.getValue()).map(Map.Entry::getKey).collect(Collectors.toCollection(ArrayList::new));
    }

    public List<ListingAttributeDTO> attributes(Long categoryId) {
        requireCategory(categoryId);
        return attributeRows(categoryId).stream().map(this::dto).toList();
    }

    // ================================================================ 供发品单使用

    public ListingPlatformCategoryDO findCategory(Long id) {
        ListingPlatformCategoryDO c = id == null ? null : categoryMapper.selectById(id);
        return c == null || c.getDeletedAt() != null || !Objects.equals(c.getTenantId(), tenant()) ? null : c;
    }

    /** 品类和它的上级，近的在前；品类对应、默认包装、店内分组、公司介绍都按这个顺序找 */
    public List<Long> withParent(Long erpCategoryId) {
        ProductCategoryDO c = erpCategoryId == null ? null : erpCategoryMapper.selectById(erpCategoryId);
        return c == null ? List.of() : topLevel(c) ? List.of(c.getId()) : List.of(c.getId(), c.getParentId());
    }

    private static boolean topLevel(ProductCategoryDO c) {
        return c.getParentId() == null || c.getParentId() == 0;
    }

    /** 这个品类（没有时看上级）在这个平台对应的类目；没有设置时为 null */
    public ListingPlatformCategoryDO mapped(String platform, Long erpCategoryId) {
        return withParent(erpCategoryId).stream().map(id -> mapRow(platform, id)).filter(Objects::nonNull).findFirst()
                .map(m -> findCategory(m.getCategoryId())).orElse(null);
    }

    public ListingTemplate template(String platform) {
        ListingStoreTemplateDO row = templateRow(platform);
        return json.read(row == null ? null : row.getContent(), TEMPLATE, ListingTemplate::new).normalize();
    }

    public Long templateId(String platform) {
        ListingStoreTemplateDO row = templateRow(platform);
        return row == null ? 0L : row.getId();
    }

    public ListingSheetBuilder.Pack packageOf(List<Long> erpCategoryIds) {
        ListingPackageDefaultDO d = erpCategoryIds.stream().map(this::packageRow).filter(Objects::nonNull).findFirst().orElse(null);
        return d == null ? null : new ListingSheetBuilder.Pack(d.getWeightKg(), d.getLengthCm(), d.getWidthCm(), d.getHeightCm());
    }

    /** 可用的属性定义：停用的选项不再用于填写 */
    public List<ListingSheetBuilder.Attribute> definitions(Long categoryId) {
        return attributeRows(categoryId).stream().map(a -> new ListingSheetBuilder.Attribute(a.getAttrKey(), a.getLabel(), a.getControl(),
                a.getRequired() == 1, options(a).stream().filter(o -> !o.isDisabled()).map(ListingAttributeDTO.Option::getValue).toList(),
                a.getMaxLength(), a.getHint(), a.getMatchSpecs(), a.getSourceType())).toList();
    }

    // ================================================================ 修改

    /** 新建或改名平台类目；返回类目 ID */
    @Transactional(rollbackFor = Exception.class)
    public Long saveCategory(Long id, String platform, String path) {
        requirePlatform(platform);
        String p = path == null ? "" : path.trim();
        if (p.isEmpty() || p.length() > 300) {
            throw new BizException("请填写平台类目路径，最长 300 个字符");
        }
        boolean used = categories().stream().anyMatch(c -> c.getPlatform().equals(platform) && c.getPath().equals(p) && !c.getId().equals(id));
        if (used) {
            throw new BizException("这个平台类目已经有了");
        }
        ListingPlatformCategoryDO row;
        if (id == null) {
            row = new ListingPlatformCategoryDO();
            row.setTenantId(tenant());
            row.setPlatform(platform);
            row.setCategoryKey("c" + System.currentTimeMillis());
            row.setPath(p);
            row.setStatus(0);
            categoryMapper.insert(row);
        } else {
            row = requireCategory(id);
            row.setPath(p);
            categoryMapper.updateById(row);
            refreshStatus(id);
        }
        logService.recordOperateLog(LOG_MENU, "保存平台类目", null, Map.of("platform", platform, "path", p));
        return row.getId();
    }

    /** 新增或修改属性；停用或删掉的选项用在已审核、未发布的发品单里时，退回待审核 */
    @Transactional(rollbackFor = Exception.class)
    public List<ListingAttributeDTO> saveAttribute(Long categoryId, ListingAttributeDTO dto) {
        requireCategory(categoryId);
        List<ListingPlatformAttributeDO> rows = attributeRows(categoryId);
        boolean text = "text".equals(dto.getControl());
        List<ListingAttributeDTO.Option> options = text ? List.of() : dto.getOptions();
        if (!text && options.stream().allMatch(ListingAttributeDTO.Option::isDisabled)) {
            throw new BizException("单选、多选至少要有一个没停用的选项");
        }
        if (new HashSet<>(options.stream().map(ListingAttributeDTO.Option::getValue).toList()).size() != options.size()) {
            throw new BizException("选项有重复");
        }
        ListingPlatformAttributeDO row = dto.getId() == null ? new ListingPlatformAttributeDO()
                : rows.stream().filter(r -> r.getId().equals(dto.getId())).findFirst().orElseThrow(() -> new BizException("属性不存在"));
        if (rows.stream().anyMatch(r -> r.getLabel().equals(dto.getLabel().trim()) && !r.getId().equals(dto.getId()))) {
            throw new BizException("这个类目已经有同名属性");
        }
        ListingAttributeDTO before = dto.getId() == null ? null : dto(row);
        row.setLabel(dto.getLabel().trim());
        row.setControl(dto.getControl());
        row.setRequired(dto.isRequired() ? 1 : 0);
        // 选项保留平台原文，不改大小写和空格
        row.setOptions(json.write(options));
        row.setMaxLength(dto.getMaxLength());
        row.setHint(dto.getHint() == null ? "" : dto.getHint().trim());
        row.setMatchSpecs(dto.getMatchSpecs() == null ? "" : dto.getMatchSpecs().trim());
        row.setSourceType(dto.getSourceType() == null ? "spec" : dto.getSourceType());
        if (dto.getId() == null) {
            row.setTenantId(tenant());
            row.setCategoryId(categoryId);
            row.setAttrKey("a" + System.currentTimeMillis());
            row.setSortOrder(rows.stream().mapToInt(ListingPlatformAttributeDO::getSortOrder).max().orElse(0) + 10);
            attributeMapper.insert(row);
        } else {
            attributeMapper.updateById(row);
            if (dto.getMaxLength() == null) {
                attributeMapper.update(null, new LambdaUpdateWrapper<ListingPlatformAttributeDO>().eq(ListingPlatformAttributeDO::getId, row.getId())
                        .set(ListingPlatformAttributeDO::getMaxLength, null));
            }
            Set<String> live = options.stream().filter(o -> !o.isDisabled()).map(ListingAttributeDTO.Option::getValue).collect(Collectors.toSet());
            Set<String> gone = before.getOptions().stream().filter(o -> !o.isDisabled()).map(ListingAttributeDTO.Option::getValue)
                    .filter(v -> !live.contains(v)).collect(Collectors.toSet());
            if (!gone.isEmpty()) {
                sheets.reopenByOption(categoryId, ListingSheetBuilder.ATTR + row.getAttrKey(), row.getLabel(), gone);
            }
        }
        refreshStatus(categoryId);
        logService.recordOperateLog(LOG_MENU, "保存平台属性", before, dto);
        return attributes(categoryId);
    }

    @Transactional(rollbackFor = Exception.class)
    public List<ListingAttributeDTO> removeAttribute(Long categoryId, Long id) {
        requireCategory(categoryId);
        ListingPlatformAttributeDO row = attributeRows(categoryId).stream().filter(r -> r.getId().equals(id)).findFirst()
                .orElseThrow(() -> new BizException("属性不存在"));
        attributeMapper.update(null, new LambdaUpdateWrapper<ListingPlatformAttributeDO>().eq(ListingPlatformAttributeDO::getId, id)
                .setSql("deleted_at = NOW()"));
        refreshStatus(categoryId);
        logService.recordOperateLog(LOG_MENU, "删除平台属性", dto(row), null);
        return attributes(categoryId);
    }

    /** 设置品类对应的平台类目；categoryId 为空表示取消对应，这个品类恢复用复制助手 */
    @Transactional(rollbackFor = Exception.class)
    public void saveMapping(String platform, Long erpCategoryId, Long categoryId) {
        requirePlatform(platform);
        ProductCategoryDO erp = erpCategoryId == null ? null : erpCategoryMapper.selectById(erpCategoryId);
        if (erp == null || erp.getDeletedAt() != null) {
            throw new BizException("请选择品类");
        }
        ListingCategoryMapDO row = mapRow(platform, erpCategoryId);
        if (categoryId == null) {
            if (row != null) {
                mapMapper.update(null, new LambdaUpdateWrapper<ListingCategoryMapDO>().eq(ListingCategoryMapDO::getId, row.getId())
                        .setSql("deleted_at = NOW()"));
            }
        } else {
            ListingPlatformCategoryDO c = requireCategory(categoryId);
            if (!c.getPlatform().equals(platform)) {
                throw new BizException("平台类目不属于这个平台");
            }
            if (row == null) {
                insertMap(platform, erpCategoryId, categoryId);
            } else {
                row.setCategoryId(categoryId);
                mapMapper.updateById(row);
            }
        }
        Map<String, Object> after = new HashMap<>();
        after.put("platform", platform);
        after.put("erpCategory", erp.getCategoryNameZh());
        after.put("categoryId", categoryId);
        logService.recordOperateLog(LOG_MENU, "设置品类对应", null, after);
    }

    @Transactional(rollbackFor = Exception.class)
    public void saveTemplate(String platform, ListingTemplate t) {
        requirePlatform(platform);
        t.normalize();
        check(platform, t);
        ListingStoreTemplateDO row = templateRow(platform);
        ListingTemplate before = template(platform);
        List<Long> images = t.getCompanyImages();
        if (row == null) {
            row = new ListingStoreTemplateDO();
            row.setTenantId(tenant());
            row.setPlatform(platform);
            row.setContent(json.write(t));
            templateMapper.insert(row);
        } else {
            row.setContent(json.write(t));
            templateMapper.updateById(row);
        }
        attachments.sync(AttachmentService.LISTING_STORE, row.getId(), images);
        logService.recordOperateLog(LOG_MENU, "保存店铺模板", before, t);
    }

    private void check(String platform, ListingTemplate t) {
        String tiers = ListingPrice.check(t.rules(), ListingSheetBuilder.maxTiers(platform));
        if (tiers != null) {
            throw new BizException("阶梯价" + tiers);
        }
        if (t.getLeads().size() > 3) {
            throw new BizException("发货期最多 3 档");
        }
        int before = 0;
        for (ListingTemplate.Lead l : t.getLeads()) {
            if (l.getMaxQty() == null || l.getDays() == null || l.getMaxQty() <= before || l.getDays() < 1) {
                throw new BizException("发货期的数量上限要逐档增加，天数要大于 0");
            }
            before = l.getMaxQty();
        }
        checkGroups(t);
        checkIntros(t);
        for (String v : new String[] {t.getStoreName(), t.getUnit(), t.getSaleMode(), t.getFreightTemplate(), t.getShipFrom(), t.getSamples()}) {
            if (v != null && v.length() > 100) {
                throw new BizException("店铺名称、运费模板等最长 100 个字符");
            }
        }
        Integer c = t.getItemCondition();
        if (c == null || c == QuotationConstants.CONDITION_TO_CONFIRM || !dictItemService.intLabels(QuotationConstants.DICT_CONDITION).containsKey(c)) {
            throw new BizException("请选择默认成色");
        }
        if (!t.getBrandIds().isEmpty()) {
            Set<Long> found = brandMapper.selectBatchIds(t.getBrandIds()).stream().map(ProductBrandDO::getId).collect(Collectors.toSet());
            if (!found.containsAll(t.getBrandIds())) {
                throw new BizException("授权品牌里有不存在的品牌");
            }
        }
    }

    private void checkGroups(ListingTemplate t) {
        Set<String> ids = new HashSet<>();
        checkNames(t.getGroupTree(), ids);
        for (ListingTemplate.Group g : t.getGroupTree()) {
            checkNames(g.getChildren(), ids);
            if (g.getChildren().stream().anyMatch(c -> !c.getChildren().isEmpty())) {
                throw new BizException("店内分组最多两级");
            }
        }
        List<Long> gone = t.getGroupIds().entrySet().stream().filter(e -> !ids.contains(e.getValue())).map(Map.Entry::getKey).toList();
        if (!gone.isEmpty()) {
            throw new BizException("正在使用的分组不能删除，先给这些品类换一个分组：" + String.join("、", erpNames(gone).values()));
        }
    }

    private static void checkNames(List<ListingTemplate.Group> list, Set<String> ids) {
        if (list.size() > 100) {
            throw new BizException("同一级分组最多 100 个");
        }
        Set<String> names = new HashSet<>();
        for (ListingTemplate.Group g : list) {
            if (!StringUtils.hasText(g.getName()) || g.getName().length() > 100) {
                throw new BizException("分组名称要填写，最长 100 个字符");
            }
            g.setName(g.getName().trim());
            if (!names.add(g.getName().toLowerCase(Locale.ROOT))) {
                throw new BizException("同一级已经有分组「" + g.getName() + "」");
            }
            if (!StringUtils.hasText(g.getId()) || g.getId().length() > 40 || !ids.add(g.getId())) {
                throw new BizException("分组数据无效，请刷新后重试");
            }
        }
    }

    private void checkIntros(ListingTemplate t) {
        List<ListingTemplate.Intro> list = t.getIntros();
        if (list.size() > 20) {
            throw new BizException("公司介绍最多 20 份");
        }
        Set<String> ids = new HashSet<>();
        Set<String> names = new HashSet<>();
        Set<Long> used = new HashSet<>();
        for (ListingTemplate.Intro i : list) {
            if (!StringUtils.hasText(i.getName()) || i.getName().length() > 50) {
                throw new BizException("公司介绍的名称要填写，最长 50 个字符");
            }
            i.setName(i.getName().trim());
            if (!names.add(i.getName())) {
                throw new BizException("已经有公司介绍「" + i.getName() + "」");
            }
            if (!StringUtils.hasText(i.getId()) || i.getId().length() > 40 || !ids.add(i.getId())) {
                throw new BizException("公司介绍数据无效，请刷新后重试");
            }
            if (!StringUtils.hasText(i.getText())) {
                throw new BizException("请填写「" + i.getName() + "」的英文正文");
            }
            if (i.getText().length() > 2000) {
                throw new BizException("「" + i.getName() + "」最长 2000 个字符，现在 " + i.getText().length() + " 个");
            }
            List<Long> repeated = i.getCategoryIds().stream().filter(c -> !used.add(c)).toList();
            if (!repeated.isEmpty()) {
                throw new BizException("一个品类只能对应一份公司介绍：" + String.join("、", erpNames(repeated).values()));
            }
        }
        if (!list.isEmpty() && list.stream().filter(ListingTemplate.Intro::isFallback).count() != 1) {
            throw new BizException("要有一份默认的公司介绍");
        }
    }

    @Transactional(rollbackFor = Exception.class)
    public void savePackage(Long erpCategoryId, BigDecimal weight, BigDecimal length, BigDecimal width, BigDecimal height) {
        if (erpNames(List.of(erpCategoryId)).isEmpty()) {
            throw new BizException("品类不存在");
        }
        checkPack(weight, length, width, height);
        ListingPackageDefaultDO row = packageRow(erpCategoryId);
        boolean add = row == null;
        if (add) {
            row = new ListingPackageDefaultDO();
            row.setTenantId(tenant());
            row.setErpCategoryId(erpCategoryId);
        }
        row.setWeightKg(weight.setScale(3, RoundingMode.HALF_UP));
        row.setLengthCm(length.setScale(2, RoundingMode.HALF_UP));
        row.setWidthCm(width.setScale(2, RoundingMode.HALF_UP));
        row.setHeightCm(height.setScale(2, RoundingMode.HALF_UP));
        if (add) {
            packageMapper.insert(row);
        } else {
            packageMapper.updateById(row);
        }
        logService.recordOperateLog(LOG_MENU, "保存默认包装", null, Map.of("erpCategoryId", erpCategoryId, "weightKg", weight,
                "lengthCm", length, "widthCm", width, "heightCm", height));
    }

    static void checkPack(BigDecimal weight, BigDecimal length, BigDecimal width, BigDecimal height) {
        for (BigDecimal v : new BigDecimal[] {weight, length, width, height}) {
            if (v == null || v.compareTo(new BigDecimal("0.01")) < 0 || v.compareTo(new BigDecimal("10000")) > 0) {
                throw new BizException("毛重和长宽高都要填，在 0.01–10000 之间");
            }
        }
    }

    // ================================================================ 内置字典

    /** 公司第一次打开发品设置时写入内置字典；之后各公司自行维护 */
    void seed() {
        if (categoryMapper.selectCount(new LambdaQueryWrapper<ListingPlatformCategoryDO>().eq(ListingPlatformCategoryDO::getTenantId, tenant())) > 0) {
            return;
        }
        try {
            tx.executeWithoutResult(s -> writeDictionary());
            log.info("写入发品内置字典，tenantId={}", tenant());
        } catch (DuplicateKeyException e) {
            // 两个人同时第一次打开：另一个请求已经写好
            log.info("发品内置字典已由另一个请求写入，tenantId={}", tenant());
        }
    }

    private void writeDictionary() {
        JsonNode root = dictionary();
        Map<String, Long> erp = erpCategoryMapper.selectList(new LambdaQueryWrapper<ProductCategoryDO>()
                        .eq(ProductCategoryDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                        .in(ProductCategoryDO::getCategoryCode, List.of("plc_cpu", "hmi_panel", "vfd", "servo_motor", "servo_drive"))
                        .isNull(ProductCategoryDO::getDeletedAt))
                .stream().collect(Collectors.toMap(ProductCategoryDO::getCategoryCode, ProductCategoryDO::getId, (a, b) -> a));
        for (MarketingPlatform p : PLATFORMS) {
            JsonNode node = root.path("platforms").path(p.code());
            Map<String, Long> ids = new HashMap<>();
            for (JsonNode c : node.path("categories")) {
                Long id = insertCategory(p.code(), c.path("key").asText(), c.path("path").asText(), 1);
                ids.put(c.path("key").asText(), id);
                int sort = 0;
                for (JsonNode a : c.path("attributes")) {
                    sort += 10;
                    insertAttribute(id, a, sort, root.path("origin"));
                }
            }
            node.path("map").fields().forEachRemaining(e -> {
                if (erp.containsKey(e.getKey())) {
                    insertMap(p.code(), erp.get(e.getKey()), ids.get(e.getValue().asText()));
                }
            });
            for (String code : PENDING) {
                if (erp.containsKey(code)) {
                    insertMap(p.code(), erp.get(code), insertCategory(p.code(), code, "", 0));
                }
            }
        }
    }

    private JsonNode dictionary() {
        try (InputStream in = new ClassPathResource(DICTIONARY).getInputStream()) {
            return objectMapper.readTree(in);
        } catch (IOException e) {
            throw new UncheckedIOException("读取发品内置字典失败", e);
        }
    }

    private Long insertCategory(String platform, String key, String path, int status) {
        ListingPlatformCategoryDO row = new ListingPlatformCategoryDO();
        row.setTenantId(tenant());
        row.setPlatform(platform);
        row.setCategoryKey(key);
        row.setPath(path);
        row.setStatus(status);
        categoryMapper.insert(row);
        return row.getId();
    }

    private void insertAttribute(Long categoryId, JsonNode a, int sort, JsonNode origin) {
        ListingPlatformAttributeDO row = new ListingPlatformAttributeDO();
        row.setTenantId(tenant());
        row.setCategoryId(categoryId);
        row.setAttrKey(a.path("key").asText());
        row.setLabel(a.path("label").asText());
        row.setControl(a.path("control").asText());
        row.setRequired(a.path("required").asBoolean() ? 1 : 0);
        List<ListingAttributeDTO.Option> options = new ArrayList<>();
        (a.path("options").isTextual() ? origin : a.path("options")).forEach(o -> options.add(new ListingAttributeDTO.Option(o.asText(), false)));
        row.setOptions(json.write(options));
        row.setMaxLength(a.has("maxLength") ? a.path("maxLength").asInt() : null);
        row.setHint(a.path("hint").asText(""));
        row.setMatchSpecs(a.path("match").asText(""));
        row.setSourceType(a.path("source").asText("spec"));
        row.setSortOrder(sort);
        attributeMapper.insert(row);
    }

    private void insertMap(String platform, Long erpCategoryId, Long categoryId) {
        ListingCategoryMapDO row = new ListingCategoryMapDO();
        row.setTenantId(tenant());
        row.setPlatform(platform);
        row.setErpCategoryId(erpCategoryId);
        row.setCategoryId(categoryId);
        mapMapper.insert(row);
    }

    // ================================================================ 工具

    private static int tenant() {
        return TenantContext.getTenantId();
    }

    private static void requirePlatform(String platform) {
        if (PLATFORMS.stream().noneMatch(p -> p.code().equals(platform))) {
            throw new BizException("平台无效");
        }
    }

    private ListingPlatformCategoryDO requireCategory(Long id) {
        ListingPlatformCategoryDO c = findCategory(id);
        if (c == null) {
            throw new BizException("平台类目不存在");
        }
        return c;
    }

    /** 有路径和至少一个属性才算可用 */
    private void refreshStatus(Long categoryId) {
        ListingPlatformCategoryDO c = requireCategory(categoryId);
        int status = StringUtils.hasText(c.getPath()) && !attributeRows(categoryId).isEmpty() ? 1 : 0;
        categoryMapper.update(null, new LambdaUpdateWrapper<ListingPlatformCategoryDO>().eq(ListingPlatformCategoryDO::getId, categoryId)
                .set(ListingPlatformCategoryDO::getStatus, status));
    }

    private List<ListingPlatformCategoryDO> categories() {
        return categoryMapper.selectList(new LambdaQueryWrapper<ListingPlatformCategoryDO>().eq(ListingPlatformCategoryDO::getTenantId, tenant())
                .isNull(ListingPlatformCategoryDO::getDeletedAt).orderByAsc(ListingPlatformCategoryDO::getId));
    }

    private Map<Long, Long> attributeCounts() {
        return attributeMapper.selectList(new LambdaQueryWrapper<ListingPlatformAttributeDO>().select(ListingPlatformAttributeDO::getCategoryId)
                        .eq(ListingPlatformAttributeDO::getTenantId, tenant()).isNull(ListingPlatformAttributeDO::getDeletedAt))
                .stream().collect(Collectors.groupingBy(ListingPlatformAttributeDO::getCategoryId, Collectors.counting()));
    }

    private List<ListingPlatformAttributeDO> attributeRows(Long categoryId) {
        return attributeMapper.selectList(new LambdaQueryWrapper<ListingPlatformAttributeDO>().eq(ListingPlatformAttributeDO::getCategoryId, categoryId)
                .eq(ListingPlatformAttributeDO::getTenantId, tenant()).isNull(ListingPlatformAttributeDO::getDeletedAt)
                .orderByAsc(ListingPlatformAttributeDO::getSortOrder).orderByAsc(ListingPlatformAttributeDO::getId));
    }

    private ListingCategoryMapDO mapRow(String platform, Long erpCategoryId) {
        return mapMapper.selectOne(new LambdaQueryWrapper<ListingCategoryMapDO>().eq(ListingCategoryMapDO::getTenantId, tenant())
                .eq(ListingCategoryMapDO::getPlatform, platform).eq(ListingCategoryMapDO::getErpCategoryId, erpCategoryId)
                .isNull(ListingCategoryMapDO::getDeletedAt));
    }

    private ListingStoreTemplateDO templateRow(String platform) {
        return templateMapper.selectOne(new LambdaQueryWrapper<ListingStoreTemplateDO>().eq(ListingStoreTemplateDO::getTenantId, tenant())
                .eq(ListingStoreTemplateDO::getPlatform, platform).isNull(ListingStoreTemplateDO::getDeletedAt));
    }

    private ListingPackageDefaultDO packageRow(Long erpCategoryId) {
        return erpCategoryId == null ? null : packageMapper.selectOne(new LambdaQueryWrapper<ListingPackageDefaultDO>()
                .eq(ListingPackageDefaultDO::getTenantId, tenant()).eq(ListingPackageDefaultDO::getErpCategoryId, erpCategoryId)
                .isNull(ListingPackageDefaultDO::getDeletedAt));
    }

    private Map<Long, ProductCategoryDO> erpCategories(List<Long> ids) {
        return ids.isEmpty() ? Map.of() : erpCategoryMapper.selectBatchIds(new LinkedHashSet<>(ids)).stream()
                .collect(Collectors.toMap(ProductCategoryDO::getId, Function.identity()));
    }

    private Map<Long, String> erpNames(List<Long> ids) {
        return names(erpCategories(ids));
    }

    private static Map<Long, String> names(Map<Long, ProductCategoryDO> rows) {
        return rows.values().stream().filter(c -> c.getDeletedAt() == null)
                .collect(Collectors.toMap(ProductCategoryDO::getId, c -> StringUtils.hasText(c.getCategoryNameZh()) ? c.getCategoryNameZh() : c.getCategoryName()));
    }

    private List<ListingAttributeDTO.Option> options(ListingPlatformAttributeDO a) {
        return json.read(a.getOptions(), OPTIONS, ArrayList::new);
    }

    private ListingAttributeDTO dto(ListingPlatformAttributeDO a) {
        ListingAttributeDTO d = new ListingAttributeDTO();
        d.setId(a.getId());
        d.setLabel(a.getLabel());
        d.setControl(a.getControl());
        d.setRequired(a.getRequired() == 1);
        d.setOptions(options(a));
        d.setMaxLength(a.getMaxLength());
        d.setHint(a.getHint());
        d.setMatchSpecs(a.getMatchSpecs());
        d.setSourceType(a.getSourceType());
        return d;
    }
}
