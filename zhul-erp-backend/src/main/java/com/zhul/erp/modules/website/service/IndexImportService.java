package com.zhul.erp.modules.website.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.security.SecurityUtils;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.website.constants.IndexConstants;
import com.zhul.erp.modules.website.dto.IndexEngineSetting;
import com.zhul.erp.modules.website.entity.WebsiteIndexRecordDO;
import com.zhul.erp.modules.website.entity.WebsiteSiteDO;
import com.zhul.erp.modules.website.repository.WebsiteIndexRecordMapper;
import com.zhul.erp.modules.website.support.IndexUrls;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.util.StringUtils;

import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * 导入 llm-wiki 的追踪表（规格「导入现有追踪表」，design 第 4 条）。
 * <ul>
 *   <li>解析 Markdown 表格：第一行表头、第二行分隔线；表头去掉空格后按列名识别，不看列的位置；</li>
 *   <li>状态对照：未提交→待提交，已提交→已提交，已确认收录、已确认→已收录，Bing 和 Yandex 的未确认→已推送；对应不上的列出来不导入；</li>
 *   <li>已有记录只往前更新（待提交→已提交/已推送→已收录），不会把已收录改回未收录；没有记录的新建；</li>
 *   <li>预览把解析结果放在 Redis（300 秒），确认时按 token 执行，这时再和当前记录比较一次。事务边界：确认一次一个事务。</li>
 * </ul>
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class IndexImportService {

    private static final int MAX_CONTENT = 2 * 1024 * 1024;
    private static final int MAX_SKIPPED_SHOWN = 200;
    private static final DateTimeFormatter MINUTE = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");

    /** 表里的一行（已规范化链接、对照好状态） */
    public record Row(int line, String url, String type, int status, LocalDateTime submitTime, LocalDateTime indexedTime,
                      LocalDateTime onlineTime, String remark) {
    }

    /** 跳过的一行 */
    public record Skip(int line, String url, String reason) {
    }

    public record Parsed(List<Row> rows, List<Skip> skipped) {
    }

    /** 预览：更新、新建、不变、跳过，加上更新后各状态的条数和跳过的行 */
    public record Preview(String token, int total, int update, int create, int unchanged, int skip,
                          Map<String, Integer> updateByStatus, Map<String, Integer> createByStatus, List<Skip> skipped) {
    }

    private record Plan(Long siteId, String engine, List<Row> rows, List<Skip> skipped) {
    }

    private final WebsiteSiteService sites;
    private final IndexSettingService settings;
    private final IndexRecordService records;
    private final WebsiteIndexRecordMapper mapper;
    private final StringRedisTemplate redis;
    private final ObjectMapper objectMapper;
    private final TransactionTemplate tx;

    public Preview preview(Long siteId, String engine, String content) {
        WebsiteSiteDO site = sites.get(siteId);
        if (!IndexConstants.ENGINES.contains(engine)) {
            throw new BizException("搜索引擎不正确");
        }
        if (!StringUtils.hasText(content) || content.length() > MAX_CONTENT) {
            throw new BizException("请上传不超过 2MB 的 Markdown 追踪表");
        }
        Parsed p = parse(content, engine, site.getUrl());
        if (p.rows().isEmpty() && p.skipped().isEmpty()) {
            throw new BizException("文件里没有找到追踪表：需要包含「URL」列和状态列的 Markdown 表格");
        }
        String token = UUID.randomUUID().toString().replace("-", "");
        Plan plan = new Plan(siteId, engine, p.rows(), p.skipped());
        try {
            redis.opsForValue().set(key(token), objectMapper.writeValueAsString(plan), Duration.ofSeconds(IndexConstants.IMPORT_TTL_SECONDS));
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("导入预览序列化失败", e);
        }
        return apply(site, plan, token, false);
    }

    public Preview confirm(String token) {
        String text = token == null || !token.matches("[0-9a-f]{32}") ? null : redis.opsForValue().get(key(token));
        if (text == null) {
            throw new BizException("预览已过期，请重新选择文件");
        }
        Plan plan;
        try {
            plan = objectMapper.readValue(text, Plan.class);
        } catch (JsonProcessingException e) {
            throw new BizException("预览已过期，请重新选择文件");
        }
        WebsiteSiteDO site = sites.get(plan.siteId());
        Preview out = tx.execute(s -> apply(site, plan, token, true));
        redis.delete(key(token));
        log.info("导入追踪表，siteId={}，engine={}，更新={}，新建={}", site.getId(), plan.engine(), out.update(), out.create());
        return out;
    }

    private Preview apply(WebsiteSiteDO site, Plan plan, String token, boolean write) {
        Map<String, WebsiteIndexRecordDO> existing = new HashMap<>();
        for (WebsiteIndexRecordDO r : mapper.selectList(new LambdaQueryWrapper<WebsiteIndexRecordDO>()
                .eq(WebsiteIndexRecordDO::getSiteId, site.getId()).eq(WebsiteIndexRecordDO::getEngine, plan.engine())
                .isNull(WebsiteIndexRecordDO::getDeletedAt))) {
            existing.put(r.getUrlHash(), r);
        }
        IndexEngineSetting cfg = settings.effective(site).get(plan.engine());
        String defaultLang = cfg.getLangs().isEmpty() ? "en" : cfg.getLangs().get(0);
        String user = SecurityUtils.getCurrentUsername();
        LocalDateTime now = LocalDateTime.now();
        int update = 0;
        int create = 0;
        int unchanged = 0;
        Map<String, Integer> byStatus = new LinkedHashMap<>();
        Map<String, Integer> createByStatus = new LinkedHashMap<>();
        for (Row row : plan.rows()) {
            String hash = IndexUrls.hash(row.url());
            WebsiteIndexRecordDO r = existing.get(hash);
            if (r == null) {
                create++;
                createByStatus.merge(String.valueOf(row.status()), 1, Integer::sum);
                if (write) {
                    r = records.blank(site, row.url(), hash, plan.engine());
                    r.setLang(IndexUrls.langOf(row.url(), defaultLang));
                    r.setPageType(row.type());
                    r.setOnlineTime(row.onlineTime() != null ? row.onlineTime() : now);
                    r.setRemark(IndexRecordService.cut(row.remark(), IndexConstants.MAX_REMARK));
                    fill(r, row, user, now);
                    mapper.insert(r);
                    existing.put(hash, r);
                }
                continue;
            }
            if (rank(row.status()) <= rank(r.getStatus())) {
                unchanged++;
                continue;
            }
            update++;
            byStatus.merge(String.valueOf(row.status()), 1, Integer::sum);
            if (write) {
                if (row.status() == IndexConstants.ST_INDEXED) {
                    r.setPrevStatus(r.getStatus());
                }
                if (!StringUtils.hasText(r.getRemark()) && StringUtils.hasText(row.remark())) {
                    r.setRemark(IndexRecordService.cut(row.remark(), IndexConstants.MAX_REMARK));
                }
                fill(r, row, user, now);
                mapper.updateById(r);
            }
        }
        List<Skip> shown = plan.skipped().size() > MAX_SKIPPED_SHOWN ? plan.skipped().subList(0, MAX_SKIPPED_SHOWN) : plan.skipped();
        return new Preview(token, plan.rows().size() + plan.skipped().size(), update, create, unchanged, plan.skipped().size(),
                byStatus, createByStatus, shown);
    }

    /** 按表里的状态和日期写入；没有日期的提交、推送时间用上线时间，确认时间用现在 */
    private static void fill(WebsiteIndexRecordDO r, Row row, String user, LocalDateTime now) {
        r.setStatus(row.status());
        LocalDateTime online = r.getOnlineTime() != null ? r.getOnlineTime() : now;
        if (row.submitTime() != null) {
            r.setSubmitTime(row.submitTime());
        }
        switch (row.status()) {
            case IndexConstants.ST_SUBMITTED -> {
                if (r.getSubmitTime() == null) {
                    r.setSubmitTime(online);
                }
                if (!StringUtils.hasText(r.getSubmitBy())) {
                    r.setSubmitBy(user);
                }
            }
            case IndexConstants.ST_PUSHED -> {
                if (r.getPushTime() == null) {
                    r.setPushTime(row.onlineTime() != null ? row.onlineTime() : online);
                }
            }
            case IndexConstants.ST_INDEXED -> {
                r.setIndexedTime(row.indexedTime() != null ? row.indexedTime() : now);
                r.setIndexedBy(user);
            }
            default -> { }
        }
    }

    /** 只往前走：待提交 < 推送失败 < 已提交、已推送 < 已收录 */
    static int rank(Integer status) {
        if (status == null) {
            return 0;
        }
        return switch (status) {
            case IndexConstants.ST_PUSH_FAILED -> 1;
            case IndexConstants.ST_SUBMITTED, IndexConstants.ST_PUSHED -> 2;
            case IndexConstants.ST_INDEXED -> 3;
            default -> 0;
        };
    }

    // ================================================================ 解析

    /** 解析第一张含「URL」列的表格 */
    static Parsed parse(String content, String engine, String siteUrl) {
        List<Row> rows = new ArrayList<>();
        List<Skip> skipped = new ArrayList<>();
        String[] lines = content.split("\\r?\\n", -1);
        Map<String, Integer> col = null;
        boolean inTable = false;
        for (int i = 0; i < lines.length; i++) {
            String line = lines[i].trim();
            if (!line.startsWith("|")) {
                if (inTable && col != null) {
                    break;
                }
                inTable = false;
                continue;
            }
            List<String> cells = cells(line);
            if (!inTable) {
                inTable = true;
                Map<String, Integer> head = header(cells);
                if (head.containsKey("url")) {
                    col = head;
                    // 下一行是分隔线
                    i++;
                } else {
                    inTable = false;
                }
                continue;
            }
            if (col == null || separator(cells)) {
                continue;
            }
            int no = i + 1;
            String raw = get(cells, col.get("url"));
            String url = IndexUrls.normalize(raw);
            if (url == null) {
                skipped.add(new Skip(no, raw, "不是网址"));
                continue;
            }
            if (!IndexUrls.belongsTo(url, siteUrl)) {
                skipped.add(new Skip(no, raw, "不是这个站点的网址"));
                continue;
            }
            String st = get(cells, col.get("status")).replace(" ", "");
            Integer status = status(st, engine);
            if (status == null) {
                skipped.add(new Skip(no, raw, st.isEmpty() ? "没有状态" : "状态「" + st + "」对应不上"));
                continue;
            }
            rows.add(new Row(no, url, IndexUrls.trackerType(get(cells, col.get("type"))), status,
                    date(get(cells, col.get("submit"))), date(get(cells, col.get("indexed"))),
                    date(get(cells, col.get("online"))), get(cells, col.get("remark"))));
        }
        return new Parsed(rows, skipped);
    }

    /** 表头：去掉空格后匹配列名 */
    private static Map<String, Integer> header(List<String> cells) {
        Map<String, Integer> out = new HashMap<>();
        for (int i = 0; i < cells.size(); i++) {
            String h = cells.get(i).replace(" ", "").replace("　", "");
            switch (h.toUpperCase(java.util.Locale.ROOT)) {
                case "URL", "链接" -> out.put("url", i);
                default -> { }
            }
            switch (h) {
                case "类型" -> out.put("type", i);
                case "提交状态", "收录确认状态" -> out.put("status", i);
                case "提交日期" -> out.put("submit", i);
                case "收录确认日期", "确认日期" -> out.put("indexed", i);
                case "上线日期" -> out.put("online", i);
                case "创建时间" -> out.putIfAbsent("online", i);
                case "备注" -> out.put("remark", i);
                default -> { }
            }
        }
        return out;
    }

    static Integer status(String s, String engine) {
        // 「待重新提交（内容已更新）」：页面改过，要重新到 Search Console 请求编入索引
        if (s.startsWith("待重新提交")) {
            return IndexConstants.GOOGLE.equals(engine) ? IndexConstants.ST_PENDING : null;
        }
        return switch (s) {
            case "未提交" -> IndexConstants.ST_PENDING;
            case "已提交" -> IndexConstants.ST_SUBMITTED;
            case "已确认收录", "已确认", "已收录" -> IndexConstants.ST_INDEXED;
            case "未确认" -> IndexConstants.GOOGLE.equals(engine) ? null : IndexConstants.ST_PUSHED;
            default -> null;
        };
    }

    /** 日期：YYYY-MM-DD 或 YYYY-MM-DD HH:mm；空、「—」或格式不对为 null */
    static LocalDateTime date(String s) {
        String t = s == null ? "" : s.trim();
        try {
            if (t.matches("\\d{4}-\\d{2}-\\d{2}")) {
                return LocalDate.parse(t).atStartOfDay();
            }
            if (t.matches("\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}")) {
                return LocalDateTime.parse(t, MINUTE);
            }
        } catch (DateTimeParseException e) {
            return null;
        }
        return null;
    }

    private static List<String> cells(String line) {
        String body = line.substring(1);
        if (body.endsWith("|")) {
            body = body.substring(0, body.length() - 1);
        }
        List<String> out = new ArrayList<>();
        for (String c : body.split("\\|", -1)) {
            out.add(c.trim());
        }
        return out;
    }

    private static boolean separator(List<String> cells) {
        return cells.stream().allMatch(c -> c.matches("[\\s:-]*")) && cells.stream().anyMatch(c -> c.contains("-"));
    }

    private static String get(List<String> cells, Integer i) {
        return i == null || i >= cells.size() ? "" : cells.get(i);
    }

    private static String key(String token) {
        return IndexConstants.IMPORT_KEY + Objects.requireNonNull(TenantContext.getTenantId()) + ":" + token;
    }
}
