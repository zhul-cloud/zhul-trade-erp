package com.zhul.erp.modules.website.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.website.constants.IndexConstants;
import com.zhul.erp.modules.website.constants.WebsiteConstants;
import com.zhul.erp.modules.website.dto.IndexEngineSetting;
import com.zhul.erp.modules.website.dto.IndexSettingRequest;
import com.zhul.erp.modules.website.dto.IndexSettingVO;
import com.zhul.erp.modules.website.dto.SiteLanguage;
import com.zhul.erp.modules.website.entity.WebsiteIndexSettingDO;
import com.zhul.erp.modules.website.entity.WebsiteSiteDO;
import com.zhul.erp.modules.website.repository.WebsiteIndexSettingMapper;
import com.zhul.erp.modules.website.support.GscClient;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * 收录设置（规格「收录设置」）：每个站点每个搜索引擎一行，没有保存过的按默认值（全部跟踪；Google、Bing 英文，Yandex 俄文）。
 * 语言只能从站点启用的语言里选；Search Console 服务账号密钥加密存进站点凭据表，只返回是否已配置和邮箱。
 * 修改只影响以后生成的记录。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class IndexSettingService {

    private static final Pattern PROPERTY = Pattern.compile("^(sc-domain:[a-z0-9.-]{3,190}|https?://[^\\s]{3,190}/)$");
    private static final int MAX_KEY = 16 * 1024;

    private final WebsiteIndexSettingMapper mapper;
    private final WebsiteSiteService sites;
    private final SiteSecrets secrets;
    private final GscClient gsc;
    private final ObjectMapper objectMapper;

    /** 生效的设置：站点每个搜索引擎（没保存过的用默认值），语言已去掉站点没有启用的 */
    public Map<String, IndexEngineSetting> effective(WebsiteSiteDO site) {
        List<String> siteLangs = sites.languagesOf(site).stream().map(SiteLanguage::code).toList();
        Map<String, WebsiteIndexSettingDO> saved = rows(site.getId());
        Map<String, IndexEngineSetting> out = new LinkedHashMap<>();
        for (String engine : IndexConstants.ENGINES) {
            WebsiteIndexSettingDO row = saved.get(engine);
            IndexEngineSetting s = new IndexEngineSetting();
            s.setEngine(engine);
            if (row == null) {
                s.setEnabled(true);
                String def = IndexConstants.DEFAULT_LANG.get(engine);
                s.setLangs(siteLangs.contains(def) ? List.of(def) : List.of());
                s.setGscProperty(IndexConstants.GOOGLE.equals(engine) ? "sc-domain:" + host(site.getUrl()) : "");
            } else {
                s.setEnabled(row.getEnabled() != null && row.getEnabled() == 1);
                s.setLangs(readLangs(row.getLangs()).stream().filter(siteLangs::contains).toList());
                s.setGscProperty(row.getGscProperty());
            }
            out.put(engine, s);
        }
        return out;
    }

    public IndexSettingVO view(Long siteId) {
        WebsiteSiteDO site = sites.get(siteId);
        IndexSettingVO v = new IndexSettingVO();
        v.setSiteId(siteId);
        v.setSiteLangs(sites.languagesOf(site).stream().map(SiteLanguage::code).toList());
        v.setEngines(new ArrayList<>(effective(site).values()));
        WebsiteIndexSettingDO g = rows(siteId).get(IndexConstants.GOOGLE);
        v.setGscConfigured(secrets.configured(siteId, IndexConstants.SECRET_GSC));
        v.setGscAccount(Boolean.TRUE.equals(v.getGscConfigured()) && g != null ? g.getGscAccount() : "");
        v.setIndexNowConfigured(secrets.configured(siteId, WebsiteConstants.SECRET_INDEXNOW_KEY));
        if (g != null) {
            v.setLastError(g.getLastError());
            v.setLastErrorTime(g.getLastErrorTime());
            v.setLastRunTime(g.getLastRunTime());
            v.setLastRunNote(g.getLastRunNote());
        }
        return v;
    }

    @Transactional(rollbackFor = Exception.class)
    public IndexSettingVO save(Long siteId, IndexSettingRequest req) {
        WebsiteSiteDO site = sites.get(siteId);
        List<String> siteLangs = sites.languagesOf(site).stream().map(SiteLanguage::code).toList();
        Map<String, WebsiteIndexSettingDO> saved = rows(siteId);
        Map<String, IndexEngineSetting> byEngine = new HashMap<>(4);
        for (IndexEngineSetting s : req.getEngines()) {
            if (s == null || !IndexConstants.ENGINES.contains(s.getEngine())) {
                throw new BizException("搜索引擎不正确");
            }
            byEngine.put(s.getEngine(), s);
        }
        for (IndexEngineSetting s : byEngine.values()) {
            List<String> langs = s.getLangs() == null ? List.of() : s.getLangs().stream().distinct().toList();
            for (String l : langs) {
                if (!siteLangs.contains(l)) {
                    throw new BizException("站点没有启用语言「" + l + "」");
                }
            }
            boolean enabled = Boolean.TRUE.equals(s.getEnabled());
            if (enabled && langs.isEmpty()) {
                throw new BizException(name(s.getEngine()) + "至少要跟踪一种语言");
            }
            String property = IndexConstants.GOOGLE.equals(s.getEngine()) && s.getGscProperty() != null
                    ? s.getGscProperty().trim() : "";
            if (!property.isEmpty() && !PROPERTY.matcher(property).matches()) {
                throw new BizException("Search Console 资源格式不对，应为 sc-domain:域名 或以 / 结尾的网址");
            }
            WebsiteIndexSettingDO row = saved.get(s.getEngine());
            boolean isNew = row == null;
            if (isNew) {
                row = blank(site, s.getEngine());
            }
            row.setEnabled(enabled ? 1 : 0);
            row.setLangs(json(langs));
            row.setGscProperty(property);
            if (isNew) {
                mapper.insert(row);
            } else {
                mapper.updateById(row);
            }
        }
        if (Boolean.TRUE.equals(req.getRemoveGscKey())) {
            secrets.remove(siteId, IndexConstants.SECRET_GSC);
            updateGoogle(site, w -> w.set(WebsiteIndexSettingDO::getGscAccount, "")
                    .set(WebsiteIndexSettingDO::getLastError, "").set(WebsiteIndexSettingDO::getLastErrorTime, null));
        } else if (StringUtils.hasText(req.getGscKey())) {
            if (req.getGscKey().length() > MAX_KEY) {
                throw new BizException("服务账号密钥太长");
            }
            String email = gsc.accountEmail(req.getGscKey());
            if (email == null) {
                throw new BizException("不是有效的服务账号密钥：请上传 Google Cloud 下载的 JSON 密钥文件");
            }
            secrets.save(TenantContext.getTenantId(), siteId, IndexConstants.SECRET_GSC, req.getGscKey());
            String shown = email.length() > 200 ? email.substring(0, 200) : email;
            updateGoogle(site, w -> w.set(WebsiteIndexSettingDO::getGscAccount, shown)
                    .set(WebsiteIndexSettingDO::getLastError, "").set(WebsiteIndexSettingDO::getLastErrorTime, null));
        }
        log.info("保存收录设置，siteId={}", siteId);
        return view(siteId);
    }

    /** 自动查询的结果：出错时记录错误，成功时清空错误（定时任务在站点所属公司的上下文里调用） */
    public void recordRun(WebsiteSiteDO site, String note, String error) {
        LocalDateTime now = LocalDateTime.now();
        updateGoogle(site, w -> {
            w.set(WebsiteIndexSettingDO::getLastRunTime, now).set(WebsiteIndexSettingDO::getLastRunNote, cut(note, 200));
            if (error == null) {
                w.set(WebsiteIndexSettingDO::getLastError, "").set(WebsiteIndexSettingDO::getLastErrorTime, null);
            } else {
                w.set(WebsiteIndexSettingDO::getLastError, cut(error, 300)).set(WebsiteIndexSettingDO::getLastErrorTime, now);
            }
        });
    }

    /** Google 一行（没有就按默认值建一行）再更新 */
    private void updateGoogle(WebsiteSiteDO site, java.util.function.Consumer<LambdaUpdateWrapper<WebsiteIndexSettingDO>> fn) {
        WebsiteIndexSettingDO g = rows(site.getId()).get(IndexConstants.GOOGLE);
        if (g == null) {
            IndexEngineSetting def = effective(site).get(IndexConstants.GOOGLE);
            g = blank(site, IndexConstants.GOOGLE);
            g.setEnabled(1);
            g.setLangs(json(def.getLangs()));
            g.setGscProperty(def.getGscProperty());
            mapper.insert(g);
        }
        LambdaUpdateWrapper<WebsiteIndexSettingDO> w = new LambdaUpdateWrapper<WebsiteIndexSettingDO>()
                .eq(WebsiteIndexSettingDO::getId, g.getId()).set(WebsiteIndexSettingDO::getUpdateTime, LocalDateTime.now());
        fn.accept(w);
        mapper.update(null, w);
    }

    private WebsiteIndexSettingDO blank(WebsiteSiteDO site, String engine) {
        WebsiteIndexSettingDO row = new WebsiteIndexSettingDO();
        row.setTenantId(site.getTenantId());
        row.setSiteId(site.getId());
        row.setEngine(engine);
        row.setGscProperty("");
        row.setGscAccount("");
        row.setLastError("");
        row.setLastRunNote("");
        return row;
    }

    private Map<String, WebsiteIndexSettingDO> rows(Long siteId) {
        Map<String, WebsiteIndexSettingDO> out = new HashMap<>(4);
        for (WebsiteIndexSettingDO r : mapper.selectList(new LambdaQueryWrapper<WebsiteIndexSettingDO>()
                .eq(WebsiteIndexSettingDO::getSiteId, siteId))) {
            out.put(r.getEngine(), r);
        }
        return out;
    }

    private List<String> readLangs(String json) {
        if (!StringUtils.hasText(json)) {
            return List.of();
        }
        try {
            return objectMapper.readValue(json, new TypeReference<List<String>>() { });
        } catch (JsonProcessingException e) {
            return List.of();
        }
    }

    private String json(Object v) {
        try {
            return objectMapper.writeValueAsString(v);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("收录设置序列化失败", e);
        }
    }

    static String host(String url) {
        return url.replaceFirst("^https?://", "").replaceFirst(":\\d+$", "").replaceFirst("/.*$", "");
    }

    static String name(String engine) {
        return switch (engine) {
            case IndexConstants.GOOGLE -> "Google ";
            case IndexConstants.BING -> "Bing ";
            default -> "Yandex ";
        };
    }

    private static String cut(String s, int max) {
        return s == null ? "" : s.length() > max ? s.substring(0, max) : s;
    }
}
