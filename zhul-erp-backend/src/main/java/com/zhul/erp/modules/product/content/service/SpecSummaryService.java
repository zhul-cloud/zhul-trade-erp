package com.zhul.erp.modules.product.content.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.aitask.constants.AiTaskStatus;
import com.zhul.erp.modules.aitask.dto.AiTaskVO;
import com.zhul.erp.modules.aitask.entity.AiTaskDO;
import com.zhul.erp.modules.aitask.repository.AiTaskMapper;
import com.zhul.erp.modules.aitask.service.AiTaskResultHandler;
import com.zhul.erp.modules.aitask.service.AiTaskService;
import com.zhul.erp.modules.inquiry.support.CurrentUserResolver;
import com.zhul.erp.modules.product.constants.ProductConstants;
import com.zhul.erp.modules.product.constants.ProductErrorCodes;
import com.zhul.erp.modules.product.content.constants.ContentConstants;
import com.zhul.erp.modules.product.content.dto.SpecSummaryAiVO;
import com.zhul.erp.modules.product.content.dto.SpecSummaryConfirmRequest;
import com.zhul.erp.modules.product.content.dto.SpecSummaryConfirmVO;
import com.zhul.erp.modules.product.content.entity.ProductLocaleDO;
import com.zhul.erp.modules.product.content.repository.ProductLocaleMapper;
import com.zhul.erp.modules.product.entity.ProductDO;
import com.zhul.erp.modules.product.entity.ProductSeriesDO;
import com.zhul.erp.modules.product.entity.ProductSpecificationDO;
import com.zhul.erp.modules.product.repository.ProductMapper;
import com.zhul.erp.modules.product.repository.ProductSeriesMapper;
import com.zhul.erp.modules.product.repository.ProductSpecificationMapper;
import com.zhul.erp.modules.website.support.SiteContentChanged;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.LocalDateTime;
import java.util.ArrayList;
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
 * 独立站一句话规格（openspec spec-summary-ai）：英文、俄文存共享商品库 product_locale（tenant 0），
 * 手工保存与确认 AI 结果共用同一套校验；AI 结果只存在 AI 任务里，人确认后才写入。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class SpecSummaryService implements AiTaskResultHandler {

    public static final String AI_SKILL = "spec-summary";
    /** 每句最长字符数（与编排服务 SPEC_SUMMARY_MAX 一致） */
    public static final int MAX_LENGTH = 300;
    public static final int MAX_PRODUCTS = 20;
    /** AI 结果完成后多久内可以确认写入 */
    static final int EXPIRE_HOURS = 24;
    private static final List<String> LANGS = ContentConstants.MARKETING_LANGS;

    private final ProductMapper productMapper;
    private final ProductSeriesMapper seriesMapper;
    private final ProductSpecificationMapper specificationMapper;
    private final ProductLocaleMapper localeMapper;
    private final ContentTaskService taskService;
    private final AiTaskService aiTaskService;
    private final AiTaskMapper aiTaskMapper;
    private final CurrentUserResolver currentUser;
    private final ApplicationEventPublisher events;
    private final ObjectMapper objectMapper;

    // ---------------------------------------------------------------- 手工保存

    /** 保存一种语言的一句话规格；text 为空表示删除这一句 */
    @Transactional(rollbackFor = Exception.class)
    public void save(Long productId, String lang, String text) {
        if (!LANGS.contains(lang)) {
            throw new BizException("只能修改英文或俄文一句话规格");
        }
        ProductDO product = product(productId);
        String clean = normalize(text);
        if (clean.isEmpty()) {
            localeMapper.update(null, new LambdaUpdateWrapper<ProductLocaleDO>()
                    .eq(ProductLocaleDO::getProductId, product.getId())
                    .eq(ProductLocaleDO::getLang, lang)
                    .set(ProductLocaleDO::getSpecSummary, "")
                    .set(ProductLocaleDO::getUpdateTime, LocalDateTime.now()));
        } else {
            String error = check(clean);
            if (error != null) {
                throw new BizException(error);
            }
            write(product.getId(), lang, clean);
        }
        events.publishEvent(SiteContentChanged.product(product.getId()));
    }

    // ---------------------------------------------------------------- AI 补写

    /** 提交一个 AI 任务处理这一批商品；页面轮询结果 */
    public SpecSummaryAiVO submitAi(List<Long> productIds) {
        List<Long> ids = productIds == null ? List.of()
                : new ArrayList<>(new LinkedHashSet<>(productIds.stream().filter(Objects::nonNull).toList()));
        if (ids.isEmpty()) {
            throw new BizException("请选择商品");
        }
        if (ids.size() > MAX_PRODUCTS) {
            throw new BizException("一次最多补写 " + MAX_PRODUCTS + " 个商品，请分批");
        }
        Map<Long, ProductDO> products = products(ids);
        for (Long id : ids) {
            if (!products.containsKey(id)) {
                throw BizException.of(ProductErrorCodes.PRODUCT_NOT_FOUND, "商品不存在：" + id);
            }
        }
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("products", ids.stream().map(id -> aiInput(products.get(id))).toList());
        AiTaskVO task;
        try {
            task = aiTaskService.createAndSubmit(AI_SKILL, objectMapper.writeValueAsString(input), currentUser.resolve());
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("一句话规格 AI 输入序列化失败", e);
        }
        SpecSummaryAiVO vo = new SpecSummaryAiVO();
        vo.setTaskId(task.getId());
        vo.setStatus(task.getStatus());
        return vo;
    }

    /** 只能看自己提交的；完成后按当前数据返回原句和 AI 新句 */
    public SpecSummaryAiVO aiResult(Long taskId) {
        AiTaskDO task = ownTask(taskId);
        SpecSummaryAiVO vo = new SpecSummaryAiVO();
        vo.setTaskId(task.getId());
        vo.setStatus(task.getStatus());
        vo.setErrorMessage(task.getErrorMessage());
        if (!Objects.equals(task.getStatus(), AiTaskStatus.COMPLETED)) {
            return vo;
        }
        vo.setExpired(expired(task));
        Map<Long, JsonNode> out = output(task);
        Map<Long, ProductDO> products = products(out.keySet());
        Map<Long, String> brands = taskService.brandNames(products.values().stream()
                .map(ProductDO::getBrandId).filter(Objects::nonNull).collect(Collectors.toCollection(HashSet::new)));
        Map<Long, Map<String, String>> current = current(products.keySet());
        for (Map.Entry<Long, JsonNode> e : out.entrySet()) {
            ProductDO p = products.get(e.getKey());
            if (p == null) {
                continue;   // 商品已删除
            }
            SpecSummaryAiVO.Item item = new SpecSummaryAiVO.Item();
            item.setProductId(p.getId());
            item.setBrand(brands.getOrDefault(p.getBrandId(), ""));
            item.setModel(p.getMpnRaw());
            Map<String, String> cur = current.getOrDefault(p.getId(), Map.of());
            item.setCurrentEn(cur.get("en"));
            item.setCurrentRu(cur.get("ru"));
            item.setEn(usable(e.getValue().path("en").asText("")));
            item.setRu(usable(e.getValue().path("ru").asText("")));
            item.setBasis(e.getValue().path("basis").asText(""));
            vo.getItems().add(item);
        }
        return vo;
    }

    /** 确认写入：逐行校验，不通过的行返回原因，其余照写 */
    @Transactional(rollbackFor = Exception.class)
    public SpecSummaryConfirmVO confirm(Long taskId, List<SpecSummaryConfirmRequest.Row> rows) {
        AiTaskDO task = ownTask(taskId);
        if (!Objects.equals(task.getStatus(), AiTaskStatus.COMPLETED)) {
            throw new BizException("AI 还没写好，不能确认");
        }
        if (expired(task)) {
            throw new BizException("AI 结果已超过 " + EXPIRE_HOURS + " 小时，请重新补写");
        }
        Set<Long> allowed = output(task).keySet();
        Map<Long, ProductDO> products = products(allowed);
        SpecSummaryConfirmVO vo = new SpecSummaryConfirmVO();
        Set<Long> written = new LinkedHashSet<>();
        for (SpecSummaryConfirmRequest.Row row : rows) {
            SpecSummaryConfirmVO.Row r = new SpecSummaryConfirmVO.Row();
            r.setProductId(row.getProductId());
            vo.getRows().add(r);
            if (!allowed.contains(row.getProductId()) || !products.containsKey(row.getProductId())) {
                r.setMessage("商品不在这次补写的范围内");
                continue;
            }
            String en = normalize(row.getEn());
            String ru = normalize(row.getRu());
            if (en.isEmpty() && ru.isEmpty()) {
                r.setMessage("没有可写入的句子");
                continue;
            }
            String error = en.isEmpty() ? null : check(en);
            if (error == null && !ru.isEmpty()) {
                error = check(ru);
            }
            if (error != null) {
                r.setMessage(error);
                continue;
            }
            if (!en.isEmpty()) {
                write(row.getProductId(), "en", en);
            }
            if (!ru.isEmpty()) {
                write(row.getProductId(), "ru", ru);
            }
            r.setOk(true);
            written.add(row.getProductId());
        }
        vo.setWritten(written.size());
        if (!written.isEmpty()) {
            events.publishEvent(SiteContentChanged.products(written));
        }
        log.info("一句话规格 AI 结果写入，taskId={}, written={}, rows={}", taskId, written.size(), rows.size());
        return vo;
    }

    @Override
    public boolean supports(String skillId) {
        return AI_SKILL.equals(skillId);
    }

    /** 结果由页面轮询时读取，人确认后写入，这里不做后续动作 */
    @Override
    public void handle(AiTaskDO task) {
        log.info("一句话规格 AI 补写结束，taskId={}, status={}", task.getId(), task.getStatus());
    }

    // ---------------------------------------------------------------- 校验

    /** 去掉换行与多余空白 */
    static String normalize(String text) {
        return text == null ? "" : String.join(" ", text.trim().split("\\s+")).trim();
    }

    /** 返回不通过的原因，通过时为 null */
    static String check(String text) {
        if (!StringUtils.hasText(text)) {
            return "一句话规格不能是空白";
        }
        if (text.length() > MAX_LENGTH) {
            return "一句话规格不能超过 " + MAX_LENGTH + " 个字符（现在 " + text.length() + " 个）";
        }
        if (hasChinese(text)) {
            return "一句话规格不能含中文";
        }
        return null;
    }

    static boolean hasChinese(String text) {
        return text != null && text.codePoints().anyMatch(c -> Character.UnicodeScript.of(c) == Character.UnicodeScript.HAN);
    }

    private static String usable(String text) {
        String s = normalize(text);
        return check(s) == null ? s : "";
    }

    // ---------------------------------------------------------------- 内部

    private void write(Long productId, String lang, String text) {
        ProductLocaleDO row = localeMapper.selectOne(new LambdaQueryWrapper<ProductLocaleDO>()
                .eq(ProductLocaleDO::getProductId, productId)
                .eq(ProductLocaleDO::getLang, lang));
        if (row == null) {
            row = new ProductLocaleDO();
            row.setTenantId(ProductConstants.PLATFORM_TENANT_ID);
            row.setProductId(productId);
            row.setLang(lang);
            row.setSpecSummary(text);
            localeMapper.insert(row);
        } else {
            row.setSpecSummary(text);
            row.setUpdateTime(LocalDateTime.now());
            localeMapper.updateById(row);
        }
    }

    private ProductDO product(Long productId) {
        ProductDO p = productId == null ? null : products(List.of(productId)).get(productId);
        if (p == null) {
            throw BizException.of(ProductErrorCodes.PRODUCT_NOT_FOUND, "商品不存在");
        }
        return p;
    }

    /** 共享商品库里未删除的商品 */
    private Map<Long, ProductDO> products(java.util.Collection<Long> ids) {
        if (ids.isEmpty()) {
            return Map.of();
        }
        return productMapper.selectList(new LambdaQueryWrapper<ProductDO>()
                        .eq(ProductDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                        .in(ProductDO::getId, ids)
                        .isNull(ProductDO::getDeletedAt))
                .stream().collect(Collectors.toMap(ProductDO::getId, Function.identity()));
    }

    /** 商品 → 语言 → 一句话规格 */
    private Map<Long, Map<String, String>> current(Set<Long> productIds) {
        Map<Long, Map<String, String>> out = new HashMap<>();
        if (productIds.isEmpty()) {
            return out;
        }
        for (ProductLocaleDO l : localeMapper.selectList(new LambdaQueryWrapper<ProductLocaleDO>()
                .in(ProductLocaleDO::getProductId, productIds)
                .in(ProductLocaleDO::getLang, LANGS))) {
            if (StringUtils.hasText(l.getSpecSummary())) {
                out.computeIfAbsent(l.getProductId(), k -> new HashMap<>()).put(l.getLang(), l.getSpecSummary());
            }
        }
        return out;
    }

    private Map<String, Object> aiInput(ProductDO p) {
        Set<Long> brandIds = new HashSet<>();
        brandIds.add(p.getBrandId());
        Set<Long> categoryIds = new HashSet<>();
        categoryIds.add(p.getCategoryId());
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("productId", p.getId());
        m.put("brand", taskService.brandNames(brandIds).getOrDefault(p.getBrandId(), ""));
        m.put("model", p.getMpnRaw());
        m.put("category", taskService.categoryNames(categoryIds).getOrDefault(p.getCategoryId(), ""));
        ProductSeriesDO series = p.getSeriesId() == null ? null : seriesMapper.selectById(p.getSeriesId());
        m.put("series", series == null ? "" : series.getSeriesName());
        m.put("name", Objects.toString(p.getProductName(), ""));
        m.put("identity", Objects.toString(p.getShortDescription(), ""));
        m.put("summaryZh", Objects.toString(p.getSpecSummary(), ""));
        List<Map<String, String>> specs = new ArrayList<>();
        for (ProductSpecificationDO s : specificationMapper.selectList(new LambdaQueryWrapper<ProductSpecificationDO>()
                .eq(ProductSpecificationDO::getTenantId, ProductConstants.PLATFORM_TENANT_ID)
                .eq(ProductSpecificationDO::getProductId, p.getId())
                .eq(ProductSpecificationDO::getLang, ContentConstants.FACTS_LANG)
                .isNull(ProductSpecificationDO::getDeletedAt)
                .orderByAsc(ProductSpecificationDO::getSortOrder))) {
            String value = Objects.toString(s.getSpecValue(), "")
                    + (StringUtils.hasText(s.getSpecUnit()) ? " " + s.getSpecUnit() : "");
            String evidence = Objects.toString(s.getEvidence(), "");
            if (s.getVerified() != null && s.getVerified() == 1) {
                evidence = evidence.isEmpty() ? "已核实" : evidence + "（已核实）";
            }
            specs.add(Map.of("label", Objects.toString(s.getSpecLabel(), ""), "value", value.trim(), "evidence", evidence));
        }
        m.put("specs", specs);
        return m;
    }

    private AiTaskDO ownTask(Long taskId) {
        AiTaskDO task = taskId == null ? null : aiTaskMapper.selectById(taskId);
        if (task == null || task.getDeletedAt() != null || !AI_SKILL.equals(task.getSkillId())
                || !Objects.equals(task.getTenantId(), TenantContext.getTenantId())
                || !Objects.equals(task.getRequestedBy(), currentUser.resolve())) {
            throw BizException.of(ProductErrorCodes.AI_TASK_NOT_FOUND, "AI 补写任务不存在");
        }
        return task;
    }

    private static boolean expired(AiTaskDO task) {
        LocalDateTime done = task.getCompletedAt() != null ? task.getCompletedAt() : task.getUpdateTime();
        return done != null && done.isBefore(LocalDateTime.now().minusHours(EXPIRE_HOURS));
    }

    /** 商品编号 → AI 结果（按输出顺序） */
    private Map<Long, JsonNode> output(AiTaskDO task) {
        Map<Long, JsonNode> out = new LinkedHashMap<>();
        try {
            JsonNode root = task.getOutput() == null ? null : objectMapper.readTree(task.getOutput());
            if (root != null) {
                for (JsonNode n : root.path("items")) {
                    if (n.path("productId").canConvertToLong()) {
                        out.putIfAbsent(n.path("productId").asLong(), n);
                    }
                }
            }
        } catch (JsonProcessingException e) {
            log.warn("一句话规格 AI 结果不是 JSON，taskId={}", task.getId());
        }
        return out;
    }
}
