package com.zhul.erp.modules.website.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.framework.storage.FileStorageService;
import com.zhul.erp.framework.storage.StorageArea;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.framework.tenant.TenantScope;
import com.zhul.erp.modules.attachment.entity.BizAttachmentDO;
import com.zhul.erp.modules.attachment.repository.BizAttachmentMapper;
import com.zhul.erp.modules.media.service.MediaIndexer;
import com.zhul.erp.modules.product.entity.ProductBrandDO;
import com.zhul.erp.modules.product.entity.ProductDO;
import com.zhul.erp.modules.product.repository.ProductBrandMapper;
import com.zhul.erp.modules.product.repository.ProductMapper;
import com.zhul.erp.modules.system.migration.service.LocalMultipartFile;
import com.zhul.erp.framework.storage.VideoTranscoder;
import com.zhul.erp.modules.website.entity.WebsiteProductDO;
import com.zhul.erp.modules.website.entity.WebsiteSiteDO;
import com.zhul.erp.modules.website.repository.WebsiteProductMapper;
import com.zhul.erp.modules.website.repository.WebsiteSiteMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 老站点导入的素材（BUS-117）：导入现有商品时发品任务直接标为已发布，但站点上的图片、视频没有进素材库，
 * 发品详情显示没有素材，以后从 ERP 重新发布还会把站点上的图清掉。这里把站点商品原内容（original_content）里的
 * photos、videos 从站点下载，存进本公司型号素材目录，作为「图片素材」「视频素材」默认用于发品。
 * <p>
 * 定时任务每次处理少量站点商品；已下载过的（有 SITE_IMPORT 附件）、本型号已有发品素材的不处理。
 * 下载在事务外进行，每个文件单独入库；整件失败的在本次运行期间不再重试，避免每轮重复下载。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class SiteImportMediaService {

    static final int BATCH = 5;
    private static final long IMAGE_MAX = 10L * 1024 * 1024;
    private static final long VIDEO_MAX = 95L * 1024 * 1024;
    private static final Map<String, String> TYPES = Map.of("jpg", "image/jpeg", "jpeg", "image/jpeg", "png", "image/png",
            "webp", "image/webp", "mp4", "video/mp4");

    private final JdbcTemplate jdbc;
    private final WebsiteProductMapper productMapper;
    private final WebsiteSiteMapper siteMapper;
    private final ProductMapper products;
    private final ProductBrandMapper brands;
    private final BizAttachmentMapper attachments;
    private final FileStorageService files;
    private final MediaIndexer indexer;
    private final ObjectMapper json;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(20))
            .followRedirects(HttpClient.Redirect.NORMAL).build();
    private final Set<Long> failed = ConcurrentHashMap.newKeySet();

    /** 同一时间只跑一批：定时任务与手动调用同时进来时，后来的等前一批跑完再查待处理，同一件不会下载两遍 */
    @Scheduled(fixedDelay = 600_000L, initialDelay = 120_000L)
    public synchronized void run() {
        List<WebsiteProductDO> todo = TenantScope.platform(() -> pending(BATCH));
        for (WebsiteProductDO wp : todo) {
            TenantContext.runAs(wp.getTenantId(), () -> importOne(wp));
        }
    }

    /** 待处理的站点商品：导入的、已发布的独立站任务、本型号没有发品素材、还没下载过（平台范围，手写租户条件） */
    List<WebsiteProductDO> pending(int limit) {
        List<Long> ids = jdbc.queryForList("SELECT wp.id FROM website_product wp "
                + "JOIN listing_task l ON l.id = wp.listing_task_id AND l.tenant_id = wp.tenant_id AND l.deleted_at IS NULL AND l.status IN (2, 5) "
                + "WHERE wp.imported_at IS NOT NULL AND wp.deleted_at IS NULL AND wp.original_content LIKE '%\"src\"%' "
                + "AND NOT EXISTS (SELECT 1 FROM biz_attachment a WHERE a.tenant_id = wp.tenant_id AND a.owner_type = ? AND a.owner_id = wp.id) "
                + "AND NOT EXISTS (SELECT 1 FROM media_item m WHERE m.tenant_id = wp.tenant_id AND m.asset_key = l.asset_key "
                + "AND m.for_listing = 1 AND m.kind IN (1, 2) AND m.deleted_at IS NULL) "
                + "ORDER BY wp.id LIMIT ?", Long.class, MediaIndexer.SITE_IMPORT, limit + failed.size());
        List<Long> todo = ids.stream().filter(id -> !failed.contains(id)).limit(limit).toList();
        return todo.isEmpty() ? List.of() : productMapper.selectBatchIds(todo);
    }

    /** 一件站点商品：逐个下载登记，至少成功一个就建索引 */
    void importOne(WebsiteProductDO wp) {
        WebsiteSiteDO site = siteMapper.selectById(wp.getSiteId());
        ProductDO p = products.selectById(wp.getProductId());
        if (site == null || p == null || !StringUtils.hasText(p.getMpnRaw())) {
            failed.add(wp.getId());
            return;
        }
        ProductBrandDO b = p.getBrandId() == null ? null : brands.selectById(p.getBrandId());
        String brand = b == null ? "" : b.getBrandName();
        int ok = 0;
        // 素材库按登记先后倒序显示、发布时按这个顺序排：倒着登记，站点上的第一张（主图）仍排第一
        List<String> srcs = sources(wp.getOriginalContent());
        Collections.reverse(srcs);
        for (String src : srcs) {
            String url = absolute(site.getUrl(), src);
            if (url != null && save(wp, brand, p.getMpnRaw(), url)) {
                ok++;
            }
        }
        if (ok == 0) {
            failed.add(wp.getId());
            log.warn("老站点素材没有下载成功，websiteProductId={}，slug={}", wp.getId(), wp.getSlug());
            return;
        }
        indexer.indexSiteImport(wp.getId(), wp.getTenantId(), brand, p.getMpnRaw());
        log.info("老站点素材已登记为发品素材，websiteProductId={}，文件数={}", wp.getId(), ok);
    }

    /** 原内容里的图片在前（按站点顺序）、视频在后 */
    List<String> sources(String originalContent) {
        List<String> out = new ArrayList<>();
        if (!StringUtils.hasText(originalContent)) {
            return out;
        }
        try {
            JsonNode root = json.readTree(originalContent);
            for (String field : List.of("photos", "videos")) {
                for (JsonNode n : root.path(field)) {
                    String src = n.path("src").asText("");
                    if (StringUtils.hasText(src) && !out.contains(src)) {
                        out.add(src);
                    }
                }
            }
        } catch (IOException e) {
            log.warn("站点商品原内容不是有效 JSON，跳过素材导入", e);
        }
        return out;
    }

    /** 站点相对地址补上站点网址（站点网址由管理员配置） */
    static String absolute(String siteUrl, String src) {
        if (src.startsWith("https://")) {
            return src;
        }
        if (src.startsWith("/") && siteUrl != null && (siteUrl.startsWith("https://") || siteUrl.startsWith("http://"))) {
            return siteUrl.replaceAll("/+$", "") + src;
        }
        return null;
    }

    private boolean save(WebsiteProductDO wp, String brand, String model, String url) {
        String name = url.substring(url.lastIndexOf('/') + 1);
        String ext = name.contains(".") ? name.substring(name.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT) : "";
        String type = TYPES.get(ext);
        if (type == null) {
            return false;
        }
        boolean video = type.startsWith("video/");
        Path temp = null;
        try {
            temp = Files.createTempFile("site-", "." + ext);
            HttpResponse<Path> res = http.send(HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofMinutes(3)).GET().build(),
                    HttpResponse.BodyHandlers.ofFile(temp));
            long size = Files.size(temp);
            if (res.statusCode() != 200 || size == 0 || size > (video ? VIDEO_MAX : IMAGE_MAX)) {
                log.warn("老站点素材跳过，status={}，size={}，url={}", res.statusCode(), size, url);
                return false;
            }
            FileStorageService.StoredFile s = files.storeForModel(StorageArea.MEDIA, wp.getTenantId(), brand, model,
                    new LocalMultipartFile(temp, name, type), ext);
            BizAttachmentDO a = new BizAttachmentDO();
            a.setTenantId(wp.getTenantId());
            a.setOwnerType(MediaIndexer.SITE_IMPORT);
            a.setOwnerId(wp.getId());
            a.setKind(video ? 2 : 1);
            a.setStorage(s.storage());
            a.setFileKey(s.fileKey());
            a.setUrl("");
            a.setFileName(s.fileName());
            a.setFileSize(s.fileSize());
            a.setContentType(s.contentType());
            a.setProcessingStatus(VideoTranscoder.NONE);
            a.setUploadedBy(0L);
            attachments.insert(a);
            return true;
        } catch (IOException | IllegalArgumentException e) {
            log.warn("老站点素材下载失败，url={}", url, e);
            return false;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return false;
        } finally {
            if (temp != null) {
                try {
                    Files.deleteIfExists(temp);
                } catch (IOException e) {
                    log.warn("删除临时文件失败，path={}", temp, e);
                }
            }
        }
    }
}
