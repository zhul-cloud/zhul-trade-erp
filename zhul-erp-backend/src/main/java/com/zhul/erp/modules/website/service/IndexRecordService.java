package com.zhul.erp.modules.website.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.common.result.ResultCode;
import com.zhul.erp.framework.security.SecurityUtils;
import com.zhul.erp.modules.product.entity.ProductBrandDO;
import com.zhul.erp.modules.product.entity.ProductDO;
import com.zhul.erp.modules.product.repository.ProductBrandMapper;
import com.zhul.erp.modules.product.repository.ProductMapper;
import com.zhul.erp.modules.website.constants.IndexConstants;
import com.zhul.erp.modules.website.constants.WebsiteConstants;
import com.zhul.erp.modules.website.dto.IndexBatchResultVO;
import com.zhul.erp.modules.website.dto.IndexEngineSetting;
import com.zhul.erp.modules.website.dto.IndexQuery;
import com.zhul.erp.modules.website.dto.IndexRecordVO;
import com.zhul.erp.modules.website.dto.IndexSettingVO;
import com.zhul.erp.modules.website.entity.WebsiteIndexRecordDO;
import com.zhul.erp.modules.website.entity.WebsiteProductDO;
import com.zhul.erp.modules.website.entity.WebsiteSiteDO;
import com.zhul.erp.modules.website.repository.WebsiteIndexRecordMapper;
import com.zhul.erp.modules.website.repository.WebsiteProductMapper;
import com.zhul.erp.modules.website.repository.WebsiteSiteMapper;
import com.zhul.erp.modules.website.support.IndexNowClient;
import com.zhul.erp.modules.website.support.IndexUrls;
import com.zhul.erp.modules.website.support.SiteSlug;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * 收录记录（规格「生成收录记录」「收录状态与人工操作」「超期未收录」「收录任务页」）。
 * <ul>
 *   <li>同一站点、同一链接（规范化后）、同一搜索引擎只有一条，由唯一键保证；生成时已存在的跳过，所以重复生成、同步更新都不会新增；</li>
 *   <li>「超期未收录」不存字段：已提交或已推送、按北京时间的日期算已经过去超过 14 天、仍未收录，查询时计算；</li>
 *   <li>事务边界：生成随调用方（发布回调、补生成、导入）的事务；人工操作一次请求一个事务。</li>
 * </ul>
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class IndexRecordService {

    /** 站点地图或发布结果里的一个页面 */
    public record UrlItem(String url, String lang, String type) {
    }

    /** 这次发布 IndexNow 推送了哪些链接、失败原因（成功为 null）；没有推送为 null */
    public record PushOutcome(Set<String> urls, String error) {
    }

    private final WebsiteIndexRecordMapper mapper;
    private final WebsiteSiteMapper siteMapper;
    private final WebsiteProductMapper websiteProductMapper;
    private final ProductMapper productMapper;
    private final ProductBrandMapper brandMapper;
    private final WebsiteSiteService sites;
    private final IndexSettingService settings;
    private final SiteSecrets secrets;
    private final IndexNowClient indexNow;
    private final ObjectMapper objectMapper;

    // ================================================================ 生成

    /**
     * 按收录设置为每个页面、每个跟踪这种语言的搜索引擎生成记录（已有的跳过）。返回新建条数。
     * 初始状态：Google 待提交；Bing、Yandex 这次推送成功的为已推送，失败的为推送失败，没有推送的为待提交。
     */
    public int generate(WebsiteSiteDO site, Collection<UrlItem> items, LocalDateTime online, PushOutcome push) {
        Map<String, IndexEngineSetting> cfg = settings.effective(site);
        Map<String, Long> products = productUrls(site.getId());
        Set<String> pushed = new HashSet<>();
        if (push != null) {
            for (String u : push.urls()) {
                String n = IndexUrls.normalize(u);
                if (n != null) {
                    pushed.add(n);
                }
            }
        }
        Map<String, UrlItem> unique = new LinkedHashMap<>();
        for (UrlItem i : items) {
            String n = IndexUrls.normalize(i.url());
            if (n != null && IndexUrls.belongsTo(n, site.getUrl())) {
                unique.putIfAbsent(n, i);
            }
        }
        if (unique.isEmpty()) {
            return 0;
        }
        Set<String> existing = new HashSet<>();
        List<String> hashes = unique.keySet().stream().map(IndexUrls::hash).toList();
        for (int from = 0; from < hashes.size(); from += 500) {
            for (WebsiteIndexRecordDO r : mapper.selectList(new LambdaQueryWrapper<WebsiteIndexRecordDO>()
                    .select(WebsiteIndexRecordDO::getUrlHash, WebsiteIndexRecordDO::getEngine)
                    .eq(WebsiteIndexRecordDO::getSiteId, site.getId())
                    .in(WebsiteIndexRecordDO::getUrlHash, hashes.subList(from, Math.min(hashes.size(), from + 500))))) {
                existing.add(r.getUrlHash() + "|" + r.getEngine());
            }
        }
        int created = 0;
        for (Map.Entry<String, UrlItem> e : unique.entrySet()) {
            String url = e.getKey();
            String hash = IndexUrls.hash(url);
            UrlItem item = e.getValue();
            String lang = StringUtils.hasText(item.lang()) ? item.lang() : IndexUrls.langOf(url, "en");
            Long wpId = products.get(url);
            String type = wpId != null ? IndexConstants.TYPE_PRODUCT : IndexUrls.pageType(item.type());
            for (IndexEngineSetting s : cfg.values()) {
                if (!Boolean.TRUE.equals(s.getEnabled()) || !s.getLangs().contains(lang)
                        || !existing.add(hash + "|" + s.getEngine())) {
                    continue;
                }
                WebsiteIndexRecordDO r = blank(site, url, hash, s.getEngine());
                r.setLang(lang);
                r.setPageType(type);
                r.setWebsiteProductId(wpId == null ? 0L : wpId);
                r.setOnlineTime(online);
                if (!IndexConstants.GOOGLE.equals(s.getEngine()) && push != null && pushed.contains(url)) {
                    if (push.error() == null) {
                        r.setStatus(IndexConstants.ST_PUSHED);
                        r.setPushTime(online);
                    } else {
                        r.setStatus(IndexConstants.ST_PUSH_FAILED);
                        r.setPushError(cut(push.error(), 300));
                    }
                }
                mapper.insert(r);
                created++;
            }
        }
        return created;
    }

    /**
     * 发布单完成（在发布回调的事务里）：按发布服务给出的新增页面生成；站点还没有链接清单时，
     * 用全部页面（只补没有记录的）；站点完全没有清单时，用这张发布单的商品上线链接。
     */
    public int onRelease(WebsiteSiteDO site, JsonNode result, List<String> releaseUrls, LocalDateTime online) {
        JsonNode urls = result.path("urls");
        List<UrlItem> items = new ArrayList<>();
        if (urls.isObject()) {
            JsonNode list = urls.path("added").isArray() ? urls.path("added") : urls.path("all");
            for (JsonNode u : list) {
                items.add(new UrlItem(u.path("url").asText(""), u.path("lang").asText(""), u.path("type").asText("")));
            }
        } else {
            for (String u : releaseUrls) {
                items.add(new UrlItem(u, "", IndexConstants.TYPE_PRODUCT));
            }
        }
        PushOutcome push = null;
        JsonNode in = result.path("indexNow");
        if (in.isObject()) {
            Set<String> pushed = new HashSet<>();
            in.path("urls").forEach(u -> pushed.add(u.asText()));
            push = new PushOutcome(pushed, in.hasNonNull("error") ? in.path("error").asText() : null);
        }
        int n = generate(site, items, online, push);
        log.info("发布单生成收录记录，siteId={}，页面数={}，新建={}", site.getId(), items.size(), n);
        return n;
    }

    /** 站点商品的上线链接（规范化）→ 站点商品ID */
    private Map<String, Long> productUrls(Long siteId) {
        Map<String, Long> out = new HashMap<>();
        for (WebsiteProductDO wp : websiteProductMapper.selectList(new LambdaQueryWrapper<WebsiteProductDO>()
                .select(WebsiteProductDO::getId, WebsiteProductDO::getLiveUrls)
                .eq(WebsiteProductDO::getSiteId, siteId).isNull(WebsiteProductDO::getDeletedAt))) {
            for (Object u : readMap(wp.getLiveUrls()).values()) {
                String n = IndexUrls.normalize(String.valueOf(u));
                if (n != null) {
                    out.put(n, wp.getId());
                }
            }
        }
        return out;
    }

    WebsiteIndexRecordDO blank(WebsiteSiteDO site, String url, String hash, String engine) {
        WebsiteIndexRecordDO r = new WebsiteIndexRecordDO();
        r.setTenantId(site.getTenantId());
        r.setSiteId(site.getId());
        r.setUrl(url);
        r.setUrlHash(hash);
        r.setEngine(engine);
        r.setStatus(IndexConstants.ST_PENDING);
        r.setPrevStatus(0);
        r.setLang("");
        r.setPageType(IndexConstants.TYPE_OTHER);
        r.setWebsiteProductId(0L);
        r.setSubmitBy("");
        r.setPushError("");
        r.setIndexedBy("");
        r.setLastCheckNote("");
        r.setRemark("");
        return r;
    }

    // ================================================================ 查询

    public PageResult<IndexRecordVO> page(IndexQuery q) {
        LambdaQueryWrapper<WebsiteIndexRecordDO> w = filter(q);
        if (w == null) {
            return PageResult.of(0L, List.of());
        }
        tab(w, q.getTab());
        w.orderByDesc(WebsiteIndexRecordDO::getUpdateTime).orderByDesc(WebsiteIndexRecordDO::getId);
        int page = q.getPage() == null || q.getPage() < 1 ? 1 : q.getPage();
        int size = q.getPageSize() == null ? 20 : Math.max(1, Math.min(200, q.getPageSize()));
        Page<WebsiteIndexRecordDO> p = mapper.selectPage(new Page<>(page, size), w);
        return PageResult.of(p.getTotal(), toVO(p.getRecords()));
    }

    /** 各页签的条数（按同样的筛选条件） */
    public Map<String, Long> counts(IndexQuery q) {
        Map<String, Long> out = new LinkedHashMap<>();
        for (String t : List.of("all", "google_pending", "confirm", "failed", "overdue", "indexed")) {
            LambdaQueryWrapper<WebsiteIndexRecordDO> w = filter(q);
            if (w == null) {
                out.put(t, 0L);
                continue;
            }
            tab(w, t);
            out.put(t, mapper.selectCount(w));
        }
        return out;
    }

    /** 本公司的站点（筛选用，只给 id 和名称） */
    public List<Map<String, Object>> siteOptions() {
        return siteMapper.selectList(new LambdaQueryWrapper<WebsiteSiteDO>()
                        .select(WebsiteSiteDO::getId, WebsiteSiteDO::getName).isNull(WebsiteSiteDO::getDeletedAt)
                        .orderByAsc(WebsiteSiteDO::getId))
                .stream().map(x -> Map.<String, Object>of("id", x.getId(), "name", x.getName())).toList();
    }

    /** 今天（北京时间）Google 已提交条数；指定站点时只算这个站点 */
    public long todaySubmitted(Long siteId) {
        return mapper.selectCount(new LambdaQueryWrapper<WebsiteIndexRecordDO>()
                .eq(WebsiteIndexRecordDO::getEngine, IndexConstants.GOOGLE)
                .eq(siteId != null, WebsiteIndexRecordDO::getSiteId, siteId)
                .ge(WebsiteIndexRecordDO::getSubmitTime, LocalDate.now().atStartOfDay())
                .isNull(WebsiteIndexRecordDO::getDeletedAt));
    }

    /** 一个商品在各站点的收录记录（发品详情） */
    public List<IndexRecordVO> ofProduct(Long productId) {
        List<Long> wpIds = websiteProductIds(productId);
        if (wpIds.isEmpty()) {
            return List.of();
        }
        return toVO(mapper.selectList(new LambdaQueryWrapper<WebsiteIndexRecordDO>()
                .in(WebsiteIndexRecordDO::getWebsiteProductId, wpIds).isNull(WebsiteIndexRecordDO::getDeletedAt)
                .orderByAsc(WebsiteIndexRecordDO::getUrl).orderByAsc(WebsiteIndexRecordDO::getId)));
    }

    /** 站点各搜索引擎的已收录、未收录、超期数 */
    public List<IndexSettingVO.Stat> stats(Long siteId) {
        List<IndexSettingVO.Stat> out = new ArrayList<>();
        for (String engine : IndexConstants.ENGINES) {
            IndexSettingVO.Stat s = new IndexSettingVO.Stat();
            s.setEngine(engine);
            s.setIndexed(mapper.selectCount(base(siteId, engine).eq(WebsiteIndexRecordDO::getStatus, IndexConstants.ST_INDEXED)));
            s.setNotIndexed(mapper.selectCount(base(siteId, engine).ne(WebsiteIndexRecordDO::getStatus, IndexConstants.ST_INDEXED)));
            LambdaQueryWrapper<WebsiteIndexRecordDO> o = base(siteId, engine);
            overdue(o);
            s.setOverdue(mapper.selectCount(o));
            out.add(s);
        }
        return out;
    }

    private LambdaQueryWrapper<WebsiteIndexRecordDO> base(Long siteId, String engine) {
        return new LambdaQueryWrapper<WebsiteIndexRecordDO>().eq(WebsiteIndexRecordDO::getSiteId, siteId)
                .eq(WebsiteIndexRecordDO::getEngine, engine).isNull(WebsiteIndexRecordDO::getDeletedAt);
    }

    /** 筛选条件；按商品筛选而商品没有站点页面时返回 null（结果为空） */
    private LambdaQueryWrapper<WebsiteIndexRecordDO> filter(IndexQuery q) {
        LambdaQueryWrapper<WebsiteIndexRecordDO> w = new LambdaQueryWrapper<WebsiteIndexRecordDO>()
                .isNull(WebsiteIndexRecordDO::getDeletedAt)
                .eq(q.getSiteId() != null, WebsiteIndexRecordDO::getSiteId, q.getSiteId())
                .eq(StringUtils.hasText(q.getEngine()), WebsiteIndexRecordDO::getEngine, q.getEngine())
                .eq(StringUtils.hasText(q.getLang()), WebsiteIndexRecordDO::getLang, q.getLang())
                .eq(StringUtils.hasText(q.getPageType()), WebsiteIndexRecordDO::getPageType, q.getPageType());
        if (q.getProductId() != null) {
            List<Long> wpIds = websiteProductIds(q.getProductId());
            if (wpIds.isEmpty()) {
                return null;
            }
            w.in(WebsiteIndexRecordDO::getWebsiteProductId, wpIds);
        }
        if (StringUtils.hasText(q.getKeyword())) {
            String kw = q.getKeyword().trim();
            String slug = SiteSlug.piece(kw);
            w.and(x -> {
                x.like(WebsiteIndexRecordDO::getUrl, kw);
                if (StringUtils.hasText(slug) && !slug.equals(kw)) {
                    x.or().like(WebsiteIndexRecordDO::getUrl, slug);
                }
            });
        }
        return w;
    }

    private void tab(LambdaQueryWrapper<WebsiteIndexRecordDO> w, String tab) {
        switch (tab == null ? "all" : tab) {
            case "google_pending" -> w.eq(WebsiteIndexRecordDO::getEngine, IndexConstants.GOOGLE)
                    .eq(WebsiteIndexRecordDO::getStatus, IndexConstants.ST_PENDING);
            case "confirm" -> w.in(WebsiteIndexRecordDO::getStatus, IndexConstants.ST_SUBMITTED, IndexConstants.ST_PUSHED);
            case "failed" -> w.eq(WebsiteIndexRecordDO::getStatus, IndexConstants.ST_PUSH_FAILED);
            case "overdue" -> overdue(w);
            case "indexed" -> w.eq(WebsiteIndexRecordDO::getStatus, IndexConstants.ST_INDEXED);
            default -> { }
        }
    }

    /** 超期未收录：已提交或已推送，提交或推送那天距今天超过 14 天 */
    static void overdue(LambdaQueryWrapper<WebsiteIndexRecordDO> w) {
        w.in(WebsiteIndexRecordDO::getStatus, IndexConstants.ST_SUBMITTED, IndexConstants.ST_PUSHED)
                .apply("COALESCE(submit_time, push_time) < {0}", overdueBefore(LocalDate.now()));
    }

    /** 早于这个时间提交或推送的算超期：今天往前 14 天的零点 */
    static LocalDateTime overdueBefore(LocalDate today) {
        return today.minusDays(IndexConstants.OVERDUE_DAYS).atStartOfDay();
    }

    /** 超期天数（按日期算）；没有超期返回 null */
    static Integer overdueDays(WebsiteIndexRecordDO r, LocalDate today) {
        if (!Objects.equals(r.getStatus(), IndexConstants.ST_SUBMITTED) && !Objects.equals(r.getStatus(), IndexConstants.ST_PUSHED)) {
            return null;
        }
        LocalDateTime base = r.getSubmitTime() != null ? r.getSubmitTime() : r.getPushTime();
        if (base == null) {
            return null;
        }
        long days = ChronoUnit.DAYS.between(base.toLocalDate(), today);
        return days > IndexConstants.OVERDUE_DAYS ? (int) days : null;
    }

    private List<Long> websiteProductIds(Long productId) {
        return websiteProductMapper.selectList(new LambdaQueryWrapper<WebsiteProductDO>().select(WebsiteProductDO::getId)
                .eq(WebsiteProductDO::getProductId, productId)).stream().map(WebsiteProductDO::getId).toList();
    }

    private List<IndexRecordVO> toVO(List<WebsiteIndexRecordDO> rows) {
        Map<Long, WebsiteSiteDO> siteById = new HashMap<>();
        Map<Long, String> property = new HashMap<>();
        Set<Long> wpIds = new HashSet<>();
        for (WebsiteIndexRecordDO r : rows) {
            siteById.computeIfAbsent(r.getSiteId(), siteMapper::selectById);
            if (r.getWebsiteProductId() != null && r.getWebsiteProductId() > 0) {
                wpIds.add(r.getWebsiteProductId());
            }
        }
        Map<Long, Long> productOfWp = new HashMap<>();
        Map<Long, ProductDO> productById = new HashMap<>();
        Map<Long, String> brandById = new HashMap<>();
        if (!wpIds.isEmpty()) {
            for (WebsiteProductDO wp : websiteProductMapper.selectList(new LambdaQueryWrapper<WebsiteProductDO>()
                    .select(WebsiteProductDO::getId, WebsiteProductDO::getProductId).in(WebsiteProductDO::getId, wpIds))) {
                productOfWp.put(wp.getId(), wp.getProductId());
            }
            if (!productOfWp.isEmpty()) {
                for (ProductDO p : productMapper.selectBatchIds(new HashSet<>(productOfWp.values()))) {
                    productById.put(p.getId(), p);
                    if (p.getBrandId() != null && !brandById.containsKey(p.getBrandId())) {
                        ProductBrandDO b = brandMapper.selectById(p.getBrandId());
                        brandById.put(p.getBrandId(), b == null ? "" : b.getBrandName());
                    }
                }
            }
        }
        LocalDate today = LocalDate.now();
        List<IndexRecordVO> out = new ArrayList<>(rows.size());
        for (WebsiteIndexRecordDO r : rows) {
            WebsiteSiteDO site = siteById.get(r.getSiteId());
            IndexRecordVO v = new IndexRecordVO();
            v.setId(r.getId());
            v.setSiteId(r.getSiteId());
            v.setSiteName(site == null ? "" : site.getName());
            v.setUrl(r.getUrl());
            v.setLang(r.getLang());
            v.setPageType(r.getPageType());
            v.setEngine(r.getEngine());
            v.setStatus(r.getStatus());
            v.setOverdueDays(overdueDays(r, today));
            Long pid = productOfWp.get(r.getWebsiteProductId());
            ProductDO p = pid == null ? null : productById.get(pid);
            if (p != null) {
                v.setProductId(p.getId());
                v.setModel(p.getMpnRaw());
                v.setBrandName(p.getBrandId() == null ? "" : brandById.getOrDefault(p.getBrandId(), ""));
            }
            v.setOnlineTime(r.getOnlineTime());
            v.setSubmitTime(r.getSubmitTime());
            v.setSubmitBy(r.getSubmitBy());
            v.setPushTime(r.getPushTime());
            v.setPushError(r.getPushError());
            v.setIndexedTime(r.getIndexedTime());
            v.setIndexedBy(r.getIndexedBy());
            v.setLastCheckTime(r.getLastCheckTime());
            v.setLastCheckNote(r.getLastCheckNote());
            v.setRemark(r.getRemark());
            if (site != null) {
                String prop = IndexConstants.GOOGLE.equals(r.getEngine())
                        ? property.computeIfAbsent(site.getId(), id -> settings.effective(site).get(IndexConstants.GOOGLE).getGscProperty())
                        : "";
                v.setInspectUrl(inspectUrl(r.getEngine(), site.getUrl(), prop, r.getUrl()));
            }
            v.setCreateTime(r.getCreateTime());
            v.setCreateBy(r.getCreateBy());
            v.setUpdateTime(r.getUpdateTime());
            v.setUpdateBy(r.getUpdateBy());
            out.add(v);
        }
        return out;
    }

    /**
     * 检查工具：Google 打开 Search Console 资源首页（网址检查页已改用加密 ID，按网址的深链接一律 404，UI-142），
     * 前端同时复制网址，在顶部搜索框粘贴检查；Bing 打开网址检查，Yandex 用 url: 搜索
     */
    public static String inspectUrl(String engine, String siteUrl, String property, String url) {
        return switch (engine) {
            case IndexConstants.GOOGLE -> "https://search.google.com/search-console?resource_id=" + enc(property);
            case IndexConstants.BING -> "https://www.bing.com/webmasters/urlinspection?siteUrl=" + enc(siteUrl.replaceAll("/+$", "") + "/")
                    + "&url=" + enc(url);
            default -> "https://yandex.com/search/?text=" + enc("url:" + url);
        };
    }

    // ================================================================ 人工操作

    /** 已提交：只对 Google 待提交的记录；可以批量 */
    @Transactional(rollbackFor = Exception.class)
    public IndexBatchResultVO submit(List<Long> ids) {
        String user = SecurityUtils.getCurrentUsername();
        LocalDateTime now = LocalDateTime.now();
        int done = 0;
        List<WebsiteIndexRecordDO> rows = load(ids);
        for (WebsiteIndexRecordDO r : rows) {
            if (!IndexConstants.GOOGLE.equals(r.getEngine()) || !Objects.equals(r.getStatus(), IndexConstants.ST_PENDING)) {
                continue;
            }
            r.setStatus(IndexConstants.ST_SUBMITTED);
            r.setSubmitTime(now);
            r.setSubmitBy(user);
            mapper.updateById(r);
            done++;
        }
        requireAny(ids.size(), done, "只有 Google 待提交的记录能标为已提交");
        log.info("收录标为已提交，条数={}", done);
        return new IndexBatchResultVO(done, ids.size() - done, null);
    }

    /** 已收录：任何未收录的记录；记下原状态供撤销 */
    @Transactional(rollbackFor = Exception.class)
    public IndexBatchResultVO indexed(List<Long> ids) {
        String user = SecurityUtils.getCurrentUsername();
        int done = 0;
        for (WebsiteIndexRecordDO r : load(ids)) {
            if (markIndexed(r, user, LocalDateTime.now())) {
                done++;
            }
        }
        requireAny(ids.size(), done, "这条记录已经是已收录");
        return new IndexBatchResultVO(done, ids.size() - done, null);
    }

    boolean markIndexed(WebsiteIndexRecordDO r, String by, LocalDateTime at) {
        if (Objects.equals(r.getStatus(), IndexConstants.ST_INDEXED)) {
            return false;
        }
        r.setPrevStatus(r.getStatus());
        r.setStatus(IndexConstants.ST_INDEXED);
        r.setIndexedTime(at);
        r.setIndexedBy(by);
        mapper.updateById(r);
        return true;
    }

    /** 撤销：已收录回到标记前的状态；已提交回到待提交（清掉提交人和时间） */
    @Transactional(rollbackFor = Exception.class)
    public void undo(Long id) {
        WebsiteIndexRecordDO r = one(id);
        LambdaUpdateWrapper<WebsiteIndexRecordDO> w = new LambdaUpdateWrapper<WebsiteIndexRecordDO>()
                .eq(WebsiteIndexRecordDO::getId, id).eq(WebsiteIndexRecordDO::getStatus, r.getStatus())
                .set(WebsiteIndexRecordDO::getUpdateTime, LocalDateTime.now())
                .set(WebsiteIndexRecordDO::getUpdateBy, SecurityUtils.getCurrentUsername());
        if (Objects.equals(r.getStatus(), IndexConstants.ST_INDEXED)) {
            w.set(WebsiteIndexRecordDO::getStatus, undoTarget(r)).set(WebsiteIndexRecordDO::getPrevStatus, 0)
                    .set(WebsiteIndexRecordDO::getIndexedTime, null).set(WebsiteIndexRecordDO::getIndexedBy, "");
        } else if (Objects.equals(r.getStatus(), IndexConstants.ST_SUBMITTED)) {
            w.set(WebsiteIndexRecordDO::getStatus, IndexConstants.ST_PENDING)
                    .set(WebsiteIndexRecordDO::getSubmitTime, null).set(WebsiteIndexRecordDO::getSubmitBy, "");
        } else {
            throw new BizException("只有已收录、已提交的记录能撤销");
        }
        if (mapper.update(null, w) == 0) {
            throw new BizException("记录刚被别人改过，请刷新后再试");
        }
    }

    /** 已收录撤回去的状态：记下的原状态；没有记下的（导入时就是已收录）按有没有提交、推送时间推断 */
    static int undoTarget(WebsiteIndexRecordDO r) {
        if (r.getPrevStatus() != null && r.getPrevStatus() > 0 && r.getPrevStatus() != IndexConstants.ST_INDEXED) {
            return r.getPrevStatus();
        }
        if (IndexConstants.GOOGLE.equals(r.getEngine())) {
            return r.getSubmitTime() != null ? IndexConstants.ST_SUBMITTED : IndexConstants.ST_PENDING;
        }
        return r.getPushTime() != null ? IndexConstants.ST_PUSHED : IndexConstants.ST_PENDING;
    }

    @Transactional(rollbackFor = Exception.class)
    public void remark(Long id, String remark) {
        String text = remark == null ? "" : remark.trim();
        if (text.length() > IndexConstants.MAX_REMARK) {
            throw new BizException("备注最多 " + IndexConstants.MAX_REMARK + " 字");
        }
        WebsiteIndexRecordDO r = one(id);
        r.setRemark(text);
        mapper.updateById(r);
    }

    /**
     * 重新推送：Bing、Yandex 推送失败或待提交的记录，按站点用 IndexNow 推送（每次最多 100 个链接）。
     * 推送在事务外进行，结果逐条写回。
     */
    public IndexBatchResultVO repush(List<Long> ids) {
        Map<Long, List<WebsiteIndexRecordDO>> bySite = new LinkedHashMap<>();
        int total = ids.size();
        for (WebsiteIndexRecordDO r : load(ids)) {
            if (!IndexConstants.GOOGLE.equals(r.getEngine())
                    && (Objects.equals(r.getStatus(), IndexConstants.ST_PUSH_FAILED) || Objects.equals(r.getStatus(), IndexConstants.ST_PENDING))) {
                bySite.computeIfAbsent(r.getSiteId(), k -> new ArrayList<>()).add(r);
            }
        }
        if (bySite.isEmpty()) {
            throw new BizException("只有 Bing、Yandex 推送失败或待提交的记录能重新推送");
        }
        int done = 0;
        String lastError = null;
        for (Map.Entry<Long, List<WebsiteIndexRecordDO>> e : bySite.entrySet()) {
            WebsiteSiteDO site = sites.get(e.getKey());
            String key = secrets.plain(site.getId()).get(WebsiteConstants.SECRET_INDEXNOW_KEY);
            if (!StringUtils.hasText(key)) {
                lastError = "站点「" + site.getName() + "」没有配置 IndexNow 密钥，请先在站点管理里填写";
                continue;
            }
            List<WebsiteIndexRecordDO> rows = e.getValue();
            for (int from = 0; from < rows.size(); from += IndexConstants.INDEXNOW_BATCH) {
                List<WebsiteIndexRecordDO> chunk = rows.subList(from, Math.min(rows.size(), from + IndexConstants.INDEXNOW_BATCH));
                List<String> urls = chunk.stream().map(WebsiteIndexRecordDO::getUrl).distinct().toList();
                String error = indexNow.push(site.getUrl(), key, urls);
                LocalDateTime now = LocalDateTime.now();
                for (WebsiteIndexRecordDO r : chunk) {
                    if (error == null) {
                        r.setStatus(IndexConstants.ST_PUSHED);
                        r.setPushTime(now);
                        r.setPushError("");
                        done++;
                    } else {
                        r.setStatus(IndexConstants.ST_PUSH_FAILED);
                        r.setPushError(cut(error, 300));
                        lastError = error;
                    }
                    mapper.updateById(r);
                }
            }
        }
        log.info("收录重新推送，成功={}，总数={}", done, total);
        if (done == 0 && lastError != null) {
            throw new BizException(lastError);
        }
        return new IndexBatchResultVO(done, total - done, lastError);
    }

    private List<WebsiteIndexRecordDO> load(List<Long> ids) {
        if (ids == null || ids.isEmpty() || ids.size() > IndexConstants.MAX_BATCH) {
            throw new BizException("一次最多处理 " + IndexConstants.MAX_BATCH + " 条");
        }
        return mapper.selectList(new LambdaQueryWrapper<WebsiteIndexRecordDO>().in(WebsiteIndexRecordDO::getId, ids)
                .isNull(WebsiteIndexRecordDO::getDeletedAt));
    }

    private WebsiteIndexRecordDO one(Long id) {
        WebsiteIndexRecordDO r = id == null ? null : mapper.selectById(id);
        if (r == null || r.getDeletedAt() != null) {
            throw new BizException(ResultCode.NOT_FOUND, "收录记录不存在");
        }
        return r;
    }

    /** 单条操作状态不允许时报错；批量时跳过不允许的，一条都没处理才报错 */
    private static void requireAny(int total, int done, String message) {
        if (done == 0 && total > 0) {
            throw new BizException(total == 1 ? message : "选中的记录都不能做这个操作：" + message);
        }
    }

    // ================================================================ 自动查询用

    /** Google 未收录（待提交、已提交）的记录，按最近检查时间从早到晚（没查过的在前） */
    public List<WebsiteIndexRecordDO> checkCandidates(Long siteId, int limit) {
        return mapper.selectList(new LambdaQueryWrapper<WebsiteIndexRecordDO>()
                .eq(WebsiteIndexRecordDO::getSiteId, siteId).eq(WebsiteIndexRecordDO::getEngine, IndexConstants.GOOGLE)
                .in(WebsiteIndexRecordDO::getStatus, IndexConstants.ST_PENDING, IndexConstants.ST_SUBMITTED)
                .isNull(WebsiteIndexRecordDO::getDeletedAt)
                .last("ORDER BY last_check_time IS NOT NULL, last_check_time ASC, id ASC LIMIT " + Math.max(1, limit)));
    }

    /** 写回一条查询结果：已收录的自动标为已收录，确认人为「自动检查」 */
    public boolean applyCheck(WebsiteIndexRecordDO r, boolean indexed, String note, LocalDateTime at) {
        r.setLastCheckTime(at);
        r.setLastCheckNote(cut(note, 200));
        if (indexed && markIndexed(r, IndexConstants.AUTO_CHECKER, at)) {
            return true;
        }
        mapper.updateById(r);
        return false;
    }

    // ================================================================ 工具

    private Map<String, Object> readMap(String json) {
        if (!StringUtils.hasText(json)) {
            return Map.of();
        }
        try {
            return objectMapper.readValue(json, new TypeReference<LinkedHashMap<String, Object>>() { });
        } catch (JsonProcessingException e) {
            return Map.of();
        }
    }

    private static String enc(String s) {
        return URLEncoder.encode(s == null ? "" : s, StandardCharsets.UTF_8);
    }

    static String cut(String s, int max) {
        return s == null ? "" : s.length() > max ? s.substring(0, max) : s;
    }
}
