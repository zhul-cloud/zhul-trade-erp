package com.zhul.erp.modules.video;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.framework.storage.FileStorageService;
import com.zhul.erp.modules.video.service.ShootVideoBackfill;
import com.zhul.erp.support.TenantContractSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockMultipartFile;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * openspec shoot-to-video：拍完自动建视频任务、追加并选用最新 8 张、超过 12 张删最旧的、排队中先不加、
 * 已通过提示有新素材、删掉的营销实拍同时移出、运营删掉的不加回来、营销实拍默认用于发品且不重复进素材库、启动补齐
 */
class ShootToVideoContractTest extends TenantContractSupport {

    private static final int A = 99793;
    private static final String BRAND = "ISVBrand";
    private static final String KEY_PREFIX = "isvbrand %";
    private static final String SHOOT = "/api/v1/warehouse/shoots";
    private static final String VIDEO = "/api/v1/video-tasks";
    private static final String FILE = "/api/v1/attachments";
    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D, 'I', 'H', 'D', 'R'};

    @Autowired
    private FileStorageService files;
    @Autowired
    private ShootVideoBackfill backfill;

    private long brand;
    private String a;

    @BeforeEach
    void seed() {
        cleanup();
        jdbc.update("insert into product_brand (tenant_id, brand_name, status) values (0, ?, 1)", BRAND);
        brand = jdbc.queryForObject("select id from product_brand where brand_name = ?", Long.class, BRAND);
        loginAsAdmin("it_shoot_video");
        a = token("it_shoot_video", A);
    }

    @AfterEach
    void cleanup() {
        for (Map<String, Object> r : jdbc.queryForList("select storage, file_key from biz_attachment where tenant_id = ? "
                + "and owner_type in ('SHOOT', 'VIDEO_TASK')", A)) {
            files.deleteQuietly((String) r.get("storage"), (String) r.get("file_key"), false);
        }
        String products = "(select id from product where brand_id in (select id from product_brand where brand_name = '" + BRAND + "'))";
        jdbc.update("delete from product_video_log where tenant_id = ?", A);
        jdbc.update("delete from product_video_material where tenant_id = ?", A);
        jdbc.update("delete from product_video_task where tenant_id = ?", A);
        jdbc.update("delete from listing_task where product_id in " + products);
        jdbc.update("delete from shoot_task where tenant_id = ?", A);
        jdbc.update("delete from purchase_receipt_item where tenant_id = ?", A);
        jdbc.update("delete from biz_attachment where tenant_id = ? and owner_type in ('SHOOT', 'VIDEO_TASK')", A);
        jdbc.update("delete from media_item where tenant_id = ?", A);
        jdbc.update("update product set merged_into_id = null where brand_id in (select id from product_brand where brand_name = ?)", BRAND);
        jdbc.update("delete from product where brand_id in (select id from product_brand where brand_name = ?)", BRAND);
        jdbc.update("delete from product_brand where brand_name = ?", BRAND);
    }

    @Test
    void shootDone_createsVideoTask_marketingForListing_notDuplicatedInLibrary() throws Exception {
        long p = product("S-1");
        long shoot = shootTask(p, "S-1");
        List<Long> photos = photos(shoot, 4);
        assertNull(videoOf(p), "拍摄没完成不建视频任务");

        photos.addAll(photos(shoot, 2));
        JsonNode d = videoOf(p);
        assertEquals("待生成", d.path("statusName").asText(), "拍完自动建「待生成」的视频任务");
        assertEquals(6, d.path("materials").size());
        for (JsonNode m : d.path("materials")) {
            assertTrue(m.path("fromShoot").asBoolean(), "标出来自实拍任务");
            assertTrue(m.path("used").asBoolean());
        }
        assertEquals(6, d.path("shotCount").asInt());
        assertEquals(6, count("select count(*) from media_item where tenant_id = ? and category = 9 and for_listing = 1 and deleted_at is null"),
                "营销实拍默认用于发品");
        assertEquals(0, count("select count(*) from media_item where tenant_id = ? and category = 12 and deleted_at is null"),
                "来自实拍的图片不再作为图片素材进素材库");
        assertEquals(6, files(d), "视频任务的图片指向营销实拍的同一个文件");

        // 实拍任务详情显示进入的视频任务
        JsonNode s = ok(call(get(SHOOT + "/" + shoot), a));
        assertEquals("待生成", s.path("video").path("statusName").asText());
        assertEquals(6, s.path("video").path("count").asInt());

        // 拍摄人员删掉一张：同时移出视频任务
        ok(call(delete(SHOOT + "/" + shoot + "/media/" + photos.get(0)), a));
        assertEquals(5, videoOf(p).path("materials").size());

        // 运营在视频任务里删掉一张：营销实拍还在；拍摄人员补传后只加补传的
        long copy = videoOf(p).path("materials").get(0).path("attachmentId").asLong();
        long taskId = videoOf(p).path("id").asLong();
        ok(call(delete(VIDEO + "/" + taskId + "/materials/" + copy), a));
        assertEquals(5, count("select count(*) from media_item where tenant_id = ? and category = 9 and deleted_at is null"),
                "视频任务里删掉不影响素材库里的营销实拍");
        photos(shoot, 1);
        JsonNode after = videoOf(p);
        assertEquals(5, after.path("materials").size(), "删掉的不加回来，只加补传的");
        assertEquals(1, count("select count(*) from product_video_task where tenant_id = ?"), "一个商品只有一个视频任务");
    }

    @Test
    void existingTask_appended_newestEightUsed_overTwelveDropsOldest() throws Exception {
        long p = product("S-2");
        long taskId = uploadImages(p, 6);
        long shoot = shootTask(p, "S-2");
        photos(shoot, 6);
        JsonNode d = videoOf(p);
        assertEquals(taskId, d.path("id").asLong(), "追加到已有任务");
        assertEquals(12, d.path("materials").size());
        assertEquals(8, d.path("usedCount").asInt(), "选用最新的 8 张");
        List<Boolean> used = new ArrayList<>();
        d.path("materials").forEach(m -> used.add(m.path("used").asBoolean()));
        assertEquals(List.of(false, false, false, false, true, true, true, true, true, true, true, true), used,
                "最早上传的 4 张改为不用于视频");

        // 已有 10 张时追加 6 张：删掉最旧的 4 张
        long p2 = product("S-3");
        uploadImages(p2, 10);
        photos(shootTask(p2, "S-3"), 6);
        JsonNode d2 = videoOf(p2);
        assertEquals(12, d2.path("materials").size(), "超过 12 张删最旧的");
        assertEquals(8, d2.path("usedCount").asInt());
        assertEquals(6, d2.path("shotCount").asInt());
        assertEquals(12, count("select count(*) from media_item where tenant_id = ? and category = 12 and deleted_at is null"),
                "删掉的运营图片同时移出素材库：两个任务各剩 6 张运营图片");
    }

    @Test
    void queued_waitsUntilDequeued_approved_showsNewMaterial() throws Exception {
        long p = product("S-4");
        long taskId = uploadImages(p, 4);
        jdbc.update("update product_video_task set status = 2, queued_at = now() where id = ?", taskId);
        long shoot = shootTask(p, "S-4");
        photos(shoot, 6);
        assertEquals(4, videoOf(p).path("materials").size(), "排队中先不加");
        ok(call(post(VIDEO + "/" + taskId + "/dequeue"), a));
        assertEquals(10, videoOf(p).path("materials").size(), "移出队列后补上");

        // 已通过：补拍后状态不变，提示有新素材
        jdbc.update("update product_video_task set status = 5, review_time = date_sub(now(), interval 1 hour) where id = ?", taskId);
        jdbc.update("update product_video_material set create_time = date_sub(now(), interval 2 hour) where task_id = ?", taskId);
        assertFalse(videoOf(p).path("newMaterial").asBoolean());
        photos(shoot, 2);
        JsonNode d = videoOf(p);
        assertEquals("已通过", d.path("statusName").asText(), "不自动重新生成");
        assertTrue(d.path("newMaterial").asBoolean(), "提示有新素材，可重新生成");
        assertTrue(ok(call(get(SHOOT + "/" + shoot), a)).path("video").path("newMaterial").asBoolean());
        JsonNode list = ok(call(json(post(VIDEO + "/page"), "{}"), a));
        assertTrue(list.path("records").get(0).path("newMaterial").asBoolean());
    }

    @Test
    void backfill_historicalShoots_once() throws Exception {
        long p = product("S-5");
        long shoot = shootTask(p, "S-5");
        // 上线前就拍完的：直接写数据，不经过上传接口
        for (int i = 0; i < 6; i++) {
            jdbc.update("insert into biz_attachment (tenant_id, owner_type, owner_id, kind, storage, file_key, url, file_name, file_size, "
                    + "content_type, uploaded_by) values (?, 'SHOOT', ?, 1, 'LOCAL', ?, '', ?, 1, 'image/png', 0)",
                    A, shoot, "tenant/" + A + "/shoot/x" + i + ".png", "p" + i + ".png");
        }
        jdbc.update("update shoot_task set status = 2 where id = ?", shoot);
        assertNull(videoOf(p));
        backfill.run(null);
        assertEquals(6, videoOf(p).path("materials").size(), "上线补齐建视频任务");
        backfill.run(null);
        assertEquals(6, videoOf(p).path("materials").size(), "再次启动不重复追加");
    }

    // ---------------------------------------------------------------- 工具

    private long product(String mpn) {
        jdbc.update("insert into product (tenant_id, brand_id, brand_key, mpn_raw, mpn_normalized, mpn_display, product_name, archive_status) "
                + "values (0, ?, ?, ?, ?, ?, ?, 2)", brand, "isv-" + brand, mpn, mpn.replace("-", "").toLowerCase(), mpn, "IT " + mpn);
        return jdbc.queryForObject("select id from product where brand_id = ? and mpn_raw = ?", Long.class, brand, mpn);
    }

    /** 来源入库单明细对应商品的待拍摄任务 */
    private long shootTask(long productId, String model) {
        jdbc.update("insert into purchase_receipt_item (tenant_id, receipt_id, product_id, brand, model) values (?, 0, ?, ?, ?)",
                A, productId, BRAND, model);
        long item = jdbc.queryForObject("select max(id) from purchase_receipt_item where tenant_id = ?", Long.class, A);
        jdbc.update("insert into shoot_task (tenant_id, receipt_id, receipt_item_id, brand, model, asset_key, status) values (?, 0, ?, ?, ?, ?, 1)",
                A, item, BRAND, model, (BRAND + " " + model).toLowerCase());
        return jdbc.queryForObject("select max(id) from shoot_task where tenant_id = ?", Long.class, A);
    }

    /** 拍摄人员上传 n 张营销实拍，返回附件 ID */
    private List<Long> photos(long shootTaskId, int n) throws Exception {
        List<Long> out = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            long img = ok(call(multipart(FILE).file(new MockMultipartFile("file", "p" + i + ".png", "image/png", PNG))
                    .param("ownerType", "SHOOT").param("ownerId", String.valueOf(shootTaskId)), a)).path("id").asLong();
            ok(call(json(post(SHOOT + "/" + shootTaskId + "/media"), write(Map.of("attachmentId", img))), a));
            out.add(img);
        }
        return out;
    }

    /** 运营在视频任务上传 n 张图片，返回任务 ID */
    private long uploadImages(long productId, int n) throws Exception {
        for (int i = 0; i < n; i++) {
            ok(call(multipart(VIDEO + "/products/" + productId + "/images")
                    .file(new MockMultipartFile("file", "img-" + i + ".png", "image/png", PNG)), a));
        }
        return ok(call(get(VIDEO + "/products/" + productId), a)).path("id").asLong();
    }

    private JsonNode videoOf(long productId) throws Exception {
        Long id = jdbc.query("select id from product_video_task where tenant_id = ? and product_id = ? and deleted_at is null",
                (rs, i) -> rs.getLong(1), A, productId).stream().findFirst().orElse(null);
        return id == null ? null : ok(call(get(VIDEO + "/" + id), a));
    }

    /** 视频任务的图片附件与营销实拍共用的文件数 */
    private int files(JsonNode d) {
        long id = d.path("id").asLong();
        return count("select count(*) from biz_attachment v join product_video_material m on m.attachment_id = v.id "
                + "join biz_attachment s on s.id = m.source_attachment_id and s.file_key = v.file_key "
                + "where v.tenant_id = ? and m.deleted_at is null and m.task_id = " + id);
    }

    private int count(String sql) {
        return jdbc.queryForObject(sql, Integer.class, A);
    }
}
