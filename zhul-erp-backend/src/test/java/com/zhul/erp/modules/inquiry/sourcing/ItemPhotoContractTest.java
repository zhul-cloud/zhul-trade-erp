package com.zhul.erp.modules.inquiry.sourcing;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.common.constants.RedisKeyConstants;
import com.zhul.erp.modules.inquiry.InquiryContractSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** 型号实物图（spec inquiry/sourcing-quote「上传型号实物图」）：报价后可补传、权限、上限、素材库与通知 */
class ItemPhotoContractTest extends InquiryContractSupport {

    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D, 'I', 'H', 'D', 'R'};
    private static final long ADMIN_ID = 99000002L;
    private static final int OTHER_TENANT = 9008;

    private String admin;
    private String lin;
    private long inq;
    private long task;
    private long item;

    @BeforeEach
    void setUp() throws Exception {
        clean();
        loginAsAdmin("it_photo_admin");
        admin = token("it_photo_admin");
        lin = token("it_lin");
        long c = customer("Wingrid Rocha", "Brazil");
        inq = ok(call(json(post(INQ), "{\"customerId\":" + c + ",\"source\":1,\"rawContent\":\"rfq\"}"), admin)).path("id").asLong();
        ok(call(json(post(INQ + "/" + inq + "/confirm"), write(Map.of("rows", List.of(
                Map.of("brand", "Siemens", "category", "PLC", "confirmedModel", "ITP-100", "quantity", 2))))), admin));
        task = jdbc.queryForObject("select id from sourcing_task where customer_inquiry_id = ?", Long.class, inq);
        ok(call(json(post(BOARD + "/assign"), "{\"taskIds\":[" + task + "],\"assigneeId\":" + BUYER_LIN + "}"), admin));
        item = jdbc.queryForObject("select id from inquiry_item where sourcing_task_id = ?", Long.class, task);
    }

    @AfterEach
    void clean() {
        jdbc.update("delete from quotation_item where quotation_id in (select id from quotation where quotation_no = 'QTITPHOTO1')");
        jdbc.update("delete from quotation where quotation_no = 'QTITPHOTO1'");
        jdbc.update("delete from biz_attachment where owner_type = 'SOURCING_PHOTO'");
        jdbc.update("delete from media_item where category = 14");
        jdbc.update("delete from notification where node_code = 'SOURCING_PHOTO'");
        testUserTenant = 0;
    }

    @Test
    void quotedToCustomer_canStillAddPhotos_quoteUnchanged() throws Exception {
        JsonNode early = add(lin, upload(lin));
        assertEquals("型号回价后才能上传实物图", early.path("message").asText());
        assertFalse(myItem().path("photoEditable").asBoolean());

        price();
        // 已报给客户：回价锁定，实物图仍可补传
        jdbc.update("insert into quotation (tenant_id, quotation_no, customer_id, status) values (0, 'QTITPHOTO1', 0, 2)");
        long quotation = jdbc.queryForObject("select id from quotation where quotation_no = 'QTITPHOTO1'", Long.class);
        jdbc.update("insert into quotation_item (tenant_id, quotation_id, customer_inquiry_id, inquiry_item_id, model) values (0, ?, ?, ?, 'x')",
                quotation, inq, item);
        String before = snapshot();

        long a = upload(lin);
        long b = upload(lin);
        assertEquals(2, ok(add(lin, a, b)).size());
        assertEquals(before, snapshot(), "价格、回价附件、任务状态不变");
        JsonNode mine = myItem();
        assertTrue(mine.path("photoEditable").asBoolean());
        assertEquals(2, mine.path("photos").size());
        assertTrue(mine.path("photos").get(0).path("mine").asBoolean());

        JsonNode sales = ok(call(get(INQ + "/" + inq), admin)).path("items").get(0).path("photos");
        assertEquals(2, sales.size(), "业务员在询盘详情看到");
        assertFalse(sales.get(0).path("mine").asBoolean());
        assertEquals(200, perform(get("/api/v1/attachments/" + a + "/url"), admin).getStatus());

        // 素材库：询价实物图，可发客户，不默认用于发品
        assertEquals(List.of("14:1:0", "14:1:0"), media());
        ok(call(delete(photos() + "/" + a), lin));
        assertEquals(1, media().size(), "删除后移出素材库");
        assertEquals(1, myItem().path("photos").size());
    }

    @Test
    void onlyHandlerCanUpload_andOnlyOwnPhotosCanBeDeleted() throws Exception {
        price();
        long a = upload(lin);
        ok(add(lin, a));
        String jiang = token("it_jiang");
        assertTrue(add(jiang, upload(jiang)).path("code").asInt() != 0, "不是处理人不能传");
        assertEquals(200, perform(get("/api/v1/attachments/" + a + "/url"), lin).getStatus());

        jdbc.update("update biz_attachment set uploaded_by = ? where id = ?", BUYER_JIANG, a);
        assertEquals("只能删除自己上传的实物图", call(delete(photos() + "/" + a), lin).path("message").asText());
        assertEquals(1, myItem().path("photos").size());

        // 别的公司看不到
        testUserTenant = OTHER_TENANT;
        loginAsAdmin("it_photo_other");
        String other = jwtUtils.generateToken(Map.of("tenantId", OTHER_TENANT), "it_photo_other", 3600);
        redis.opsForValue().set(RedisKeyConstants.TOKEN_PREFIX + other, "1");
        assertTrue(call(get("/api/v1/attachments/" + a + "/url"), other).path("code").asInt() != 0);
        assertTrue(add(other, a).path("code").asInt() != 0);
    }

    @Test
    void outOfScopeUser_cannotOpenPhoto() throws Exception {
        price();
        long a = upload(lin);
        ok(add(lin, a));
        // 兼职采购能进「我的询价」，但不是这个任务的处理人，也看不到这张询盘
        assertEquals(403, perform(get("/api/v1/attachments/" + a + "/url"), token("it_wang")).getStatus());
    }

    @Test
    void limitTwentyPerModel_imagesOnly() throws Exception {
        price();
        JsonNode pdf = call(multipart("/api/v1/attachments").file(new MockMultipartFile("file", "a.pdf", "application/pdf", "%PDF-1.4".getBytes()))
                .param("ownerType", "SOURCING_PHOTO"), lin);
        assertTrue(pdf.path("code").asInt() != 0, "只收图片");
        List<Long> ids = new ArrayList<>();
        for (int i = 0; i < 20; i++) {
            ids.add(upload(lin));
        }
        assertEquals(20, ok(add(lin, ids.toArray(Long[]::new))).size());
        assertEquals("每个型号最多 20 张实物图", add(lin, upload(lin)).path("message").asText());
        assertEquals(20, myItem().path("photos").size(), "超出时整批不保存");
    }

    @Test
    void cancelledInquiry_isReadOnly_andDeletingItRemovesPhotosFromLibrary() throws Exception {
        price();
        long a = upload(lin);
        ok(add(lin, a));
        // 同一任务里还有型号没回价：取消后任务也取消，询盘才能删除
        jdbc.update("update sourcing_task set status = 2 where id = ?", task);
        ok(call(put(INQ + "/" + inq + "/cancel"), admin));
        assertTrue(add(lin, upload(lin)).path("code").asInt() != 0);
        assertTrue(call(delete(photos() + "/" + a), lin).path("code").asInt() != 0);
        assertEquals(1, media().size());
        ok(call(delete(INQ + "/" + inq), admin));
        assertEquals(0, media().size(), "询盘删除后移出素材库");
    }

    @Test
    void notifiesInquiryOwner_mergedAndNotSelf() throws Exception {
        price();
        ok(add(lin, upload(lin)));
        ok(add(lin, upload(lin)));
        assertEquals(1, jdbc.queryForObject("select count(*) from notification where node_code = 'SOURCING_PHOTO' and recipient_id = ?",
                Integer.class, ADMIN_ID), "同一询盘合并成一条");
        jdbc.update("delete from notification where node_code = 'SOURCING_PHOTO'");
        jdbc.update("update customer_inquiry set owner_id = ? where id = ?", BUYER_LIN, inq);
        ok(add(lin, upload(lin)));
        assertEquals(0, jdbc.queryForObject("select count(*) from notification where node_code = 'SOURCING_PHOTO'", Integer.class), "自己传的不通知自己");
    }

    private String photos() {
        return MY + "/" + task + "/items/" + item + "/photos";
    }

    private JsonNode add(String token, Long... ids) throws Exception {
        return call(json(post(photos()), write(Map.of("attachmentIds", List.of(ids)))), token);
    }

    private long upload(String token) throws Exception {
        return ok(call(multipart("/api/v1/attachments").file(new MockMultipartFile("file", "实物.png", "image/png", PNG))
                .param("ownerType", "SOURCING_PHOTO"), token)).path("id").asLong();
    }

    private JsonNode myItem() throws Exception {
        return ok(call(get(MY + "/" + task), lin)).path("items").get(0);
    }

    private void price() throws Exception {
        ok(call(json(put(MY + "/" + task + "/quotes"), write(Map.of("submit", true, "items", List.of(Map.of("itemId", item, "quotes",
                List.of(Map.of("channel", 2, "shopName", "明和电气", "unitPrice", 100, "itemCondition", 1, "leadTime", 1))))))), lin));
        assertEquals(3, jdbc.queryForObject("select status from sourcing_task where id = ?", Integer.class, task));
    }

    private String snapshot() {
        return jdbc.queryForList("select id, unit_price, status, update_time from sourcing_quote where inquiry_item_id = ? order by id", item)
                + "|" + jdbc.queryForMap("select status, update_time from sourcing_task where id = ?", task)
                + "|" + jdbc.queryForObject("select count(*) from biz_attachment where owner_type = 'SOURCING_QUOTE' and tenant_id = 0", Integer.class);
    }

    private List<String> media() {
        return jdbc.queryForList("select concat(category, ':', can_send, ':', for_listing) from media_item where source_table = 'biz_attachment' "
                + "and category = 14 and deleted_at is null", String.class);
    }
}
