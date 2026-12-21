package com.zhul.erp.modules.crm.chat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.common.constants.RedisKeyConstants;
import com.zhul.erp.common.utils.JwtUtils;
import com.zhul.erp.framework.storage.FileStorageService;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.aitask.service.AiOrchestratorClient;
import com.zhul.erp.modules.masterdata.customerprofile.service.CustomerMergeService;
import com.zhul.erp.support.IntegrationTestBase;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.test.context.TestSecurityContextHolder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** 聊天上传接口（openspec chat-upload tasks 2.2、2.5、2.6）；编排服务用模拟对象，回调走真实接口。聊天内容均为虚构 */
@AutoConfigureMockMvc
class ChatUploadContractTest extends IntegrationTestBase {

    private static final String BASE = "/api/v1/chat-uploads";
    private static final long SELF = 99000002L;
    private static final long OTHER = 99000003L;
    private static final long C1 = 99100021L;
    private static final long C2 = 99100022L;
    private static final long FOREIGN = 99100023L;
    private static final int MENU = 110226;
    private static final int RES_RECORD = 110227;
    private static final int RES_TEAM = 110228;
    private static final LocalDate TODAY = LocalDate.now();

    @Autowired private MockMvc mvc;
    @Autowired private JwtUtils jwtUtils;
    @Autowired private StringRedisTemplate redis;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private CustomerMergeService mergeService;
    @Autowired private FileStorageService files;
    @MockBean private AiOrchestratorClient orchestrator;
    @Value("${zhul.ai-task.callback-token}") private String callbackToken;

    private String token;

    @BeforeEach
    void setUp() {
        cleanup();
        seedAiConfig(0);
        customer(C1, 0, "Gulf Automation", SELF);
        customer(C2, 0, "Delta Trading", SELF);
        login("it_chat", MENU, RES_RECORD);
        when(orchestrator.submit(any(), anyLong(), any(), any())).thenReturn(new CompletableFuture<>());
    }

    @AfterEach
    void tearDown() {
        cleanup();
        removeAiConfig(0);
    }

    private void cleanup() {
        jdbc.update("delete from notification where tenant_id = 0 and node_code like 'CHAT_%'");
        jdbc.update("delete from ai_task where tenant_id = 0 and skill_id = 'chat-extract'");
        jdbc.update("delete from biz_attachment where tenant_id = 0 and owner_type = 'CHAT_UPLOAD'");
        jdbc.update("delete from customer_chat_message where tenant_id in (0, 77)");
        jdbc.update("delete from customer_chat_upload where tenant_id in (0, 77)");
        jdbc.update("delete from customer_followup where tenant_id = 0");
        jdbc.update("delete from customer_contact where tenant_id = 0");
        jdbc.update("delete from customer where tenant_id = 0 or id = ?", FOREIGN);
    }

    private void customer(long id, int tenant, String name, long owner) {
        jdbc.update("insert into customer (id, tenant_id, customer_code, name, country, owner_id) values (?, ?, ?, ?, 'Oman', ?)",
                id, tenant, "CU" + id, name, owner);
    }

    private void login(String username, int... resources) {
        loginWithResources(username, resources);
        token = jwtUtils.generateToken(Map.of("tenantId", 0), username, 3600);
        redis.opsForValue().set(RedisKeyConstants.TOKEN_PREFIX + token, "1");
    }

    private JsonNode call(MockHttpServletRequestBuilder request) throws Exception {
        request.header("Authorization", "Bearer " + token);
        return objectMapper.readTree(mvc.perform(request).andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    private int status(MockHttpServletRequestBuilder request) throws Exception {
        request.header("Authorization", "Bearer " + token);
        return mvc.perform(request).andReturn().getResponse().getStatus();
    }

    private static MockHttpServletRequestBuilder json(MockHttpServletRequestBuilder b, String body) {
        return b.contentType(MediaType.APPLICATION_JSON).content(body);
    }

    private static JsonNode ok(JsonNode res) {
        assertEquals(0, res.path("code").asInt(-1), res.toString());
        return res.path("data");
    }

    private static String error(JsonNode res) {
        assertNotEquals(0, res.path("code").asInt(0), res.toString());
        return res.path("message").asText();
    }

    private long count(String sql, Object... args) {
        return jdbc.queryForObject(sql, Long.class, args);
    }

    private List<Long> images(int n) throws Exception {
        ByteArrayOutputStream png = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(20, 3000, BufferedImage.TYPE_INT_RGB), "png", png);
        List<Long> ids = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            ids.add(ok(call(multipart("/api/v1/attachments").file(new MockMultipartFile("file", "s" + i + ".png", "image/png", png.toByteArray()))
                    .param("ownerType", "CHAT_UPLOAD"))).path("id").asLong());
        }
        return ids;
    }

    private JsonNode submit(long customerId, List<Long> imageIds, LocalDate shot, String key) throws Exception {
        return call(json(post(BASE), objectMapper.writeValueAsString(Map.of("customerId", customerId, "channel", 1,
                "imageIds", imageIds, "shotDate", shot.toString(), "idempotencyKey", key))));
    }

    private long submitted(int images) throws Exception {
        JsonNode d = ok(submit(C1, images(images), TODAY, UUID.randomUUID().toString()));
        assertEquals(1, d.path("status").asInt(), d.toString());
        return d.path("id").asLong();
    }

    private void callback(long uploadId, String body) throws Exception {
        // 真实回调没有登录；测试线程里留着上传人的登录时，会被当成操作者本人而不发通知
        TestSecurityContextHolder.clearContext();
        long taskId = count("select ai_task_id from customer_chat_upload where id = ?", uploadId);
        assertEquals(200, mvc.perform(post("/api/v1/ai-tasks/" + taskId + "/callback").header("X-AI-Callback-Token", callbackToken)
                .contentType(MediaType.APPLICATION_JSON).content(body)).andReturn().getResponse().getStatus());
    }

    private static String message(String from, String time, String text) {
        return "{\"kind\":\"message\",\"from\":\"" + from + "\",\"time\":\"" + time + "\",\"type\":\"text\",\"text\":\"" + text + "\"}";
    }

    private static String output(String contact, String... items) {
        return "{\"status\":\"success\",\"output\":{\"parts\":[{\"image\":1,\"isChat\":true,\"contact\":\"" + contact + "\",\"items\":["
                + String.join(",", items) + "]}]}}";
    }

    private static final String YESTERDAY = "{\"kind\":\"date\",\"text\":\"昨天\"}";

    private JsonNode detail(long id) throws Exception {
        return ok(call(get(BASE + "/" + id)));
    }

    private JsonNode save(long id, String body) throws Exception {
        return call(json(post(BASE + "/" + id + "/save"), body));
    }

    private JsonNode chats(long customerId) throws Exception {
        return ok(call(get(BASE + "/customers/" + customerId)));
    }

    // ---------------------------------------------------------------- 截图上传与识别

    @Test
    void image_recognizedReviewedSaved() throws Exception {
        List<Long> imgs = images(2);
        long id = ok(submit(C1, imgs, TODAY, "k-1")).path("id").asLong();
        assertEquals(id, ok(submit(C1, imgs, TODAY, "k-1")).path("id").asLong(), "重复提交返回同一次上传");
        ArgumentCaptor<String> input = ArgumentCaptor.forClass(String.class);
        verify(orchestrator, timeout(5000)).submit(eq("chat-extract"), anyLong(), input.capture(), any());
        JsonNode sent = objectMapper.readTree(input.getValue()).path("images");
        assertEquals(2, sent.size());
        assertTrue(sent.get(0).path("url").asText().startsWith("http"), sent.toString());

        callback(id, output("Gulf Automation", YESTERDAY, message("customer", "09:00", "Price for 10 pcs?"), message("me", "09:05", "USD 246")));
        assertEquals("Gulf Automation", jdbc.queryForObject("select biz_no from notification where node_code = 'CHAT_READY' and recipient_id = ?",
                String.class, SELF));
        JsonNode d = detail(id);
        assertEquals(2, d.path("status").asInt());
        assertTrue(d.path("review").path("contactMatched").asBoolean());
        assertEquals(TODAY.minusDays(1).toString(), d.path("review").path("messages").get(0).path("date").asText());
        assertEquals(0, chats(C1).path("total").asInt(), "没核对保存的不进聊天记录");
        assertEquals(1, chats(C1).path("others").size(), "自己没核对完的能继续");

        String edit = "{\"edits\":[{\"seq\":2,\"direction\":2,\"date\":\"" + TODAY.minusDays(1) + "\",\"time\":\"09:05\",\"content\":\"USD 264\"}]}";
        JsonNode r = ok(save(id, edit));
        assertEquals(2, r.path("savedCount").asInt());
        assertEquals(TODAY.minusDays(1) + " 09:00 客户：Price for 10 pcs?\n" + TODAY.minusDays(1) + " 09:05 我方：USD 264", r.path("transcript").asText());
        assertEquals(2, ok(save(id, edit)).path("savedCount").asInt(), "重复点击返回第一次的结果");
        assertEquals(2, count("select count(*) from customer_chat_message where customer_id = ?", C1));

        JsonNode c = chats(C1);
        assertEquals(2, c.path("total").asInt());
        JsonNode edited = c.path("messages").get(1);
        assertTrue(edited.path("edited").asBoolean());
        assertEquals("USD 246", edited.path("original").path("content").asText());
        assertEquals(imgs.get(0).longValue(), edited.path("attachmentId").asLong(), "能打开所在的原截图");
        assertEquals(1, c.path("uploads").get(0).path("editedCount").asInt());
        assertTrue(error(call(post(BASE + "/" + id + "/abandon"))).contains("处理过"), "已保存的不能放弃");
        assertTrue(error(call(post(BASE + "/" + id + "/retry"))).contains("不能重新识别"));
    }

    @Test
    void image_limits() throws Exception {
        List<Long> many = new ArrayList<>();
        for (long i = 1; i <= 21; i++) {
            many.add(i);
        }
        assertTrue(error(submit(C1, many, TODAY, "k")).contains("20"));
        assertTrue(error(submit(C1, images(1), TODAY.plusDays(1), "k")).contains("不能晚于今天"));
        String txt = error(call(multipart("/api/v1/attachments").file(new MockMultipartFile("file", "a.pdf", "application/pdf", "%PDF-1.4".getBytes()))
                .param("ownerType", "CHAT_UPLOAD")));
        assertTrue(txt.contains("JPG"), txt);
        assertEquals(0, count("select count(*) from customer_chat_upload where tenant_id = 0"));
    }

    @Test
    void image_keepsOriginalSize() throws Exception {
        long id = images(1).get(0);
        Map<String, Object> a = jdbc.queryForMap("select storage, file_key from biz_attachment where id = ?", id);
        Path f = files.download((String) a.get("storage"), (String) a.get("file_key"));
        assertEquals(3000, ImageIO.read(f.toFile()).getHeight(), "长截图不能缩小，否则看不清字");
        Files.delete(f);
    }

    @Test
    void permissionAndScope() throws Exception {
        long id = submitted(1);
        callback(id, output("", YESTERDAY, message("customer", "09:00", "hi")));
        long img = count("select id from biz_attachment where owner_type = 'CHAT_UPLOAD' and owner_id = ?", id);
        ok(call(get("/api/v1/attachments/" + img + "/url")));
        jdbc.update("update customer_chat_upload set uploader_id = ? where id = ?", OTHER, id);
        assertTrue(error(call(get(BASE + "/" + id))).contains("不是你上传的"));
        assertTrue(error(save(id, "{}")).contains("不是你上传的"));
        assertTrue(error(call(post(BASE + "/" + id + "/revoke"))).contains("不是你上传的"));
        assertNotEquals(0, call(get("/api/v1/attachments/" + img + "/url")).path("code").asInt(0), "没保存的截图只有上传人能看");
        jdbc.update("update customer_chat_upload set status = 3 where id = ?", id);
        ok(call(get("/api/v1/attachments/" + img + "/url")));

        customer(FOREIGN, 77, "Foreign", SELF);
        error(submit(FOREIGN, images(1), TODAY, "k-foreign"));
        error(call(get(BASE + "/customers/" + FOREIGN)));
        jdbc.update("update customer set owner_id = ? where id = ?", OTHER, C2);
        error(call(get(BASE + "/customers/" + C2)));
        error(submit(C2, images(1), TODAY, "k-c2"));

        login("it_chat_view", MENU);
        assertEquals(403, status(json(post(BASE + "/1/save"), "{}")));
        assertEquals(403, status(get(BASE + "/gaps/mine")));
        assertEquals(0, call(get(BASE + "/customers/" + C1)).path("code").asInt(-1), "能看客户的人能看聊天，不要求记跟进权限");
    }

    @Test
    void aiUnavailable_keptThenRetry() throws Exception {
        removeAiConfig(0);
        JsonNode d = ok(submit(C1, images(1), TODAY, "k-ai"));
        long id = d.path("id").asLong();
        assertEquals(4, d.path("status").asInt());
        assertEquals("AI_UNAVAILABLE", d.path("failCode").asText());
        assertEquals(1, d.path("fileIds").size(), "截图保留");
        seedAiConfig(0);
        assertEquals(1, ok(call(post(BASE + "/" + id + "/retry"))).path("status").asInt());
        long oldTask = count("select ai_task_id from customer_chat_upload where id = ?", id);
        callback(id, "{\"status\":\"failed\",\"error\":\"AI 处理超过 600 秒未完成\"}");
        d = detail(id);
        assertEquals(4, d.path("status").asInt());
        assertTrue(d.path("failReason").asText().contains("超时"), d.toString());
        assertEquals(1, count("select count(*) from notification where node_code = 'CHAT_FAILED' and recipient_id = ?", SELF));
        ok(call(post(BASE + "/" + id + "/retry")));
        assertNotEquals(oldTask, count("select ai_task_id from customer_chat_upload where id = ?", id));
    }

    @Test
    void notChatImage_droppedAndRetried_abandonedIgnoresLateResult() throws Exception {
        long id = submitted(2);
        callback(id, "{\"status\":\"success\",\"output\":{\"parts\":[{\"image\":1,\"isChat\":true,\"items\":[" + message("me", "09:00", "a")
                + "]},{\"image\":2,\"isChat\":false,\"items\":[]}]}}");
        JsonNode d = detail(id);
        assertEquals("NOT_CHAT", d.path("failCode").asText(), d.toString());
        assertEquals("[2]", d.path("failImages").toString());
        assertEquals(1, ok(call(post(BASE + "/" + id + "/retry").param("dropImages", "2"))).path("fileIds").size());
        ok(call(post(BASE + "/" + id + "/abandon")));
        callback(id, output("", YESTERDAY, message("me", "09:00", "late")));
        assertEquals(5, count("select status from customer_chat_upload where id = ?", id), "放弃后迟到的结果忽略");
    }

    // ---------------------------------------------------------------- 核对与保存

    @Test
    void save_missingDateDirectionAndContact() throws Exception {
        long id = submitted(1);
        callback(id, output("Ali Hassan", message("customer", "09:00", "a"), message("", "09:01", "b"), message("me", "09:02", "c")));
        JsonNode review = detail(id).path("review");
        assertFalse(review.path("contactMatched").asBoolean());
        assertEquals(1, review.path("groups").size());
        assertEquals("CHAT_CONTACT_MISMATCH", save(id, "{}").path("data").path("errorCode").asText());
        JsonNode missing = save(id, "{\"contactConfirmed\":true}");
        assertEquals("CHAT_INCOMPLETE", missing.path("data").path("errorCode").asText(), missing.toString());
        assertTrue(missing.path("message").asText().contains("3 条没有日期"));
        String day = TODAY.minusDays(3).toString();
        String body = "{\"contactConfirmed\":true,\"deleted\":[3],\"edits\":["
                + "{\"seq\":1,\"direction\":1,\"date\":\"" + day + "\",\"time\":\"09:00\",\"content\":\"a\"},"
                + "{\"seq\":2,\"direction\":%d,\"date\":\"" + day + "\",\"time\":\"09:01\",\"content\":\"b\"}]}";
        assertNotEquals(0, save(id, body.formatted(0)).path("code").asInt());
        assertEquals(2, ok(save(id, body.formatted(2))).path("savedCount").asInt());
        assertEquals(0, count("select edited_count from customer_chat_upload where id = ?", id), "补识别不出的内容不算改过");
        assertEquals(1, count("select deleted_count from customer_chat_upload where id = ?", id));
    }

    @Test
    void contactMatchedByPhone_andChangeCustomer() throws Exception {
        jdbc.update("insert into customer_contact (tenant_id, customer_id, name, whatsapp) values (0, ?, 'Omar', '+968 9000 0000')", C2);
        long id = submitted(1);
        callback(id, output("~om +968 90000000", YESTERDAY, message("customer", "09:00", "hi")));
        assertFalse(detail(id).path("review").path("contactMatched").asBoolean());
        JsonNode moved = ok(call(post(BASE + "/" + id + "/customer").param("customerId", String.valueOf(C2))));
        assertTrue(moved.path("review").path("contactMatched").asBoolean(), moved.toString());
        assertEquals("Delta Trading", moved.path("customerName").asText());
    }

    // ---------------------------------------------------------------- 导出文件、去重、撤销

    private JsonNode file(String text) throws Exception {
        return call(multipart(BASE + "/files").file(new MockMultipartFile("file", "chat.txt", "text/plain", text.getBytes(StandardCharsets.UTF_8))));
    }

    private long imported(String text) throws Exception {
        long fileId = ok(file(text)).path("fileId").asLong();
        return ok(call(json(post(BASE + "/imports"), "{\"customerId\":" + C1 + ",\"fileId\":" + fileId + ",\"mineName\":\"Mia\",\"idempotencyKey\":\""
                + UUID.randomUUID() + "\"}"))).path("id").asLong();
    }

    private static String line(int minute, String name, String text) {
        return "[25/11/2026, 10:%02d:00] %s: %s\n".formatted(minute, name, text);
    }

    @Test
    void file_dedupedAcrossUploads_revokeFreesKeys() throws Exception {
        String first = line(0, "Gulf Automation", "hi") + line(0, "Gulf Automation", "hi") + line(1, "Mia", "hello");
        JsonNode read = ok(file(first));
        assertTrue(read.path("needMine").asBoolean());
        assertEquals(3, read.path("count").asInt());
        assertEquals(0, count("select count(*) from customer_chat_upload where tenant_id = 0"), "只读取，不生成上传记录");
        long a = imported(first);
        assertEquals(3, ok(save(a, "{}")).path("savedCount").asInt(), "同一分钟说两次都保留");
        assertEquals("Mia", ok(file(first)).path("mineName").asText(), "记住本人的选择");

        long b = imported(first + line(5, "Gulf Automation", "new"));
        assertEquals(3, detail(b).path("review").path("skippedCount").asInt());
        JsonNode r = ok(save(b, "{}"));
        assertEquals(1, r.path("savedCount").asInt());
        assertEquals(3, r.path("skippedCount").asInt());
        long c = imported(first);
        JsonNode none = ok(save(c, "{}"));
        assertTrue(none.path("allDuplicate").asBoolean(), none.toString());
        assertEquals(5, count("select status from customer_chat_upload where id = ?", c));

        ok(call(post(BASE + "/" + a + "/revoke")));
        JsonNode chats = chats(C1);
        assertEquals(1, chats.path("total").asInt());
        assertEquals(6, chats.path("others").get(0).path("status").asInt(), "上传记录留着已撤销");
        assertNotEquals(0, call(post(BASE + "/" + a + "/revoke")).path("code").asInt(), "不能撤销两次");
        assertEquals(3, ok(save(imported(first), "{}")).path("savedCount").asInt(), "撤销后可以重新上传");
    }

    @Test
    void file_onlyCustomerSpeaking() throws Exception {
        long fileId = ok(file(line(0, "Gulf Automation", "hi") + line(1, "Gulf Automation", "anyone there?"))).path("fileId").asLong();
        String body = "{\"customerId\":" + C1 + ",\"fileId\":" + fileId + ",%s\"idempotencyKey\":\"only\"}";
        assertTrue(error(call(json(post(BASE + "/imports"), body.formatted("")))).contains("哪个是我们"));
        JsonNode d = ok(call(json(post(BASE + "/imports"), body.formatted("\"mineName\":\"\","))));
        assertEquals(1, d.path("review").path("messages").get(1).path("direction").asInt());
        assertEquals("Gulf Automation", d.path("review").path("contactName").asText());
    }

    @Test
    void file_unknownFormat_nothingSaved() throws Exception {
        JsonNode r = file("meeting notes");
        assertEquals("CHAT_FORMAT_UNKNOWN", r.path("data").path("errorCode").asText(), r.toString());
        assertEquals(0, count("select count(*) from biz_attachment where owner_type = 'CHAT_UPLOAD' and tenant_id = 0"));
    }

    @Test
    void untimedMessage_maybeDuplicate() throws Exception {
        long a = submitted(1);
        callback(a, output("", YESTERDAY, message("customer", "", "ok")));
        ok(save(a, "{}"));
        long b = submitted(1);
        callback(b, output("", YESTERDAY, message("customer", "", "ok"), message("me", "", "fine")));
        JsonNode lines = detail(b).path("review").path("messages");
        assertTrue(lines.get(0).path("maybeDuplicate").asBoolean());
        assertFalse(lines.get(1).path("maybeDuplicate").asBoolean());
        assertEquals(2, ok(save(b, "{}")).path("savedCount").asInt(), "由业务员决定，不自动跳过");
    }

    @Test
    void records_pagedFromLatest_andReachUpload() throws Exception {
        StringBuilder text = new StringBuilder();
        for (int i = 0; i < 45; i++) {
            text.append(line(i, i % 2 == 0 ? "Mia" : "Gulf Automation", "m" + i));
        }
        long id = imported(text.toString());
        ok(save(id, "{}"));
        JsonNode page = chats(C1);
        assertEquals(30, page.path("messages").size());
        assertEquals("m44", page.path("messages").get(29).path("content").asText(), "最新的在最下面");
        assertEquals("m14", ok(call(get(BASE + "/customers/" + C1).param("offset", "30"))).path("messages").get(14).path("content").asText());
        assertEquals(45, ok(call(get(BASE + "/customers/" + C1).param("uploadId", String.valueOf(id)))).path("messages").size());
        assertEquals(0, ok(call(get(BASE + "/customers/" + C1).param("channel", "2"))).path("total").asInt());
    }

    // ---------------------------------------------------------------- 跟进、待补聊天、合并客户

    private JsonNode record(long customerId, Long uploadId) throws Exception {
        return call(json(post("/api/v1/followups/records"), "{\"customerId\":" + customerId + ",\"situation\":1,\"nextAction\":\"回复交期\","
                + "\"nextActionDate\":\"" + TODAY.plusDays(2) + "\",\"channel\":1,\"idempotencyKey\":\"" + UUID.randomUUID() + "\""
                + (uploadId == null ? "" : ",\"chatUploadId\":" + uploadId) + "}"));
    }

    @Test
    void followup_linksSavedChat() throws Exception {
        long id = imported(line(0, "Gulf Automation", "hi") + line(1, "Mia", "hello"));
        assertTrue(error(record(C1, id)).contains("聊天不存在"), "没保存的不能关联");
        ok(save(id, "{}"));
        error(record(C2, id));
        ok(record(C1, id));
        String url = "/api/v1/followups/customers/" + C1 + "/records";
        JsonNode rec = ok(call(get(url))).path("records").get(0);
        assertEquals(id, rec.path("chatUploadId").asLong(), rec.toString());
        assertEquals(2, rec.path("chatCount").asInt());
        ok(call(post(BASE + "/" + id + "/revoke")));
        assertFalse(ok(call(get(url))).path("records").get(0).hasNonNull("chatUploadId"), "撤销后跟进还在，不再指向聊天");
    }

    @Test
    void gaps_windowScopeAndUpload() throws Exception {
        ok(record(C1, null));
        ok(record(C2, null));
        assertEquals(2, ok(call(get(BASE + "/gaps/mine"))).size());
        jdbc.update("update customer_followup set create_time = date_sub(curdate(), interval 30 day) where customer_id = ?", C1);
        jdbc.update("update customer_followup set create_time = date_sub(date_sub(curdate(), interval 30 day), interval 1 second) where customer_id = ?", C2);
        JsonNode g = ok(call(get(BASE + "/gaps/mine")));
        assertEquals(1, g.size(), "第 30 天零点算，再早不算");
        assertEquals(C1, g.get(0).path("customerId").asLong());
        assertEquals("客户给了反馈", g.get(0).path("lastText").asText());
        assertEquals(403, status(get(BASE + "/gaps/team")), "没有查看团队权限");
        jdbc.update("update customer set owner_id = ? where id = ?", OTHER, C1);
        assertEquals(0, ok(call(get(BASE + "/gaps/mine"))).size(), "看不到同事名下的");
        jdbc.update("update customer set owner_id = ? where id = ?", SELF, C1);
        login("it_chat_team", MENU, RES_RECORD, RES_TEAM);
        assertEquals(1, ok(call(get(BASE + "/gaps/team"))).size());
        ok(save(imported(line(0, "Gulf Automation", "hi") + line(1, "Mia", "hello")), "{}"));
        assertEquals(0, ok(call(get(BASE + "/gaps/team"))).size(), "上传后移出");
    }

    @Test
    void mergeCustomer_movesChats() throws Exception {
        String shared = line(0, "Gulf Automation", "hi") + line(0, "Mia", "hello");
        ok(save(imported(shared), "{}"));
        long other = imported(shared + line(1, "Mia", "price attached"));
        ok(call(post(BASE + "/" + other + "/customer").param("customerId", String.valueOf(C2))));
        assertEquals(3, ok(save(other, "{\"contactConfirmed\":true}")).path("savedCount").asInt());
        TenantContext.setTenantId(0);
        loginAsAdmin("it_chat_admin");
        mergeService.merge(C1, C2);
        TenantContext.clear();
        assertEquals(3, count("select count(*) from customer_chat_message where customer_id = ? and deleted_at is null", C1), "同一条只留一份");
        assertEquals(0, count("select count(*) from customer_chat_upload where customer_id = ?", C2));
    }
}
