package com.zhul.erp.modules.inquiry;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.aitask.service.AiOrchestratorClient;
import com.zhul.erp.modules.inquiry.customerinquiry.service.CustomerInquiryService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.mock.web.MockMultipartFile;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * 铭牌图片（spec inquiry/inquiry-intake「铭牌图片」、inquiry/sourcing-quote「采购查看铭牌图片」、
 * inquiry/sourcing-task「询价分配查看铭牌图片」、product/media-library「素材来源与分类」）
 */
class InquiryNameplateContractTest extends InquiryContractSupport {

    private static final long ADMIN_ID = 99000002L;
    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D, 'I', 'H', 'D', 'R'};
    private static final byte[] PDF = "%PDF-1.4 fake".getBytes();

    @Autowired private CustomerInquiryService inquiryService;
    @MockBean private AiOrchestratorClient orchestrator;

    private String admin;

    @AfterEach
    void clearMedia() {
        jdbc.update("delete from media_item where tenant_id = 0 and source_table = 'customer_inquiry_attachment'");
    }

    private String upload(String name, byte[] bytes, String type) throws Exception {
        return ok(call(multipart(INQ + "/attachments").file(new MockMultipartFile("file", name, type, bytes)), admin)).path("fileKey").asText();
    }

    private static String refs(String field, List<String> keys) {
        List<String> parts = new ArrayList<>();
        for (int i = 0; i < keys.size(); i++) {
            parts.add("{\"fileKey\":\"" + keys.get(i) + "\",\"fileName\":\"" + field + (i + 1) + ".png\"}");
        }
        return ",\"" + field + "\":[" + String.join(",", parts) + "]";
    }

    private JsonNode submit(long customerId, String body) throws Exception {
        return call(json(post(INQ), "{\"customerId\":" + customerId + ",\"source\":1" + body + "}"), admin);
    }

    private static Map<String, Object> row(String brand, String model, List<Long> plates) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("brand", brand);
        m.put("category", "PLC");
        m.put("confirmedModel", model);
        m.put("quantity", 2);
        m.put("nameplateIds", plates);
        return m;
    }

    private List<Long> plateIds(long inquiryId) {
        return jdbc.queryForList("select id from customer_inquiry_attachment where customer_inquiry_id = ? and kind = 2 order by sort, id",
                Long.class, inquiryId);
    }

    private long itemId(long inquiryId, int lineNo) {
        return jdbc.queryForObject("select id from inquiry_item where customer_inquiry_id = ? and line_no = ?", Long.class, inquiryId, lineNo);
    }

    private List<String> media(long attachmentId) {
        return jdbc.queryForList("select asset_key from media_item where source_table = 'customer_inquiry_attachment' and source_id = ? "
                + "and deleted_at is null order by asset_key", String.class, attachmentId);
    }

    /** 询盘单：一个询盘附件、三张铭牌图片，AI 给出对应关系后进入待确认 */
    private long parsedInquiry(String output) throws Exception {
        long c = customer("Ahmed Trading", "UAE");
        String chat = upload("chat.png", PNG, "image/png");
        List<String> plates = List.of(upload("a.png", PNG, "image/png"), upload("b.png", PNG, "image/png"), upload("c.png", PNG, "image/png"));
        long id = ok(submit(c, ",\"rawContent\":\"see photos\"" + refs("attachments", List.of(chat)) + refs("nameplates", plates))).path("id").asLong();
        jdbc.update("insert into ai_task (tenant_id, skill_id, status, output, requested_by) values (0, 'inquiry-parse-and-split', 3, ?, ?)", output, ADMIN_ID);
        long task = jdbc.queryForObject("select max(id) from ai_task", Long.class);
        jdbc.update("update customer_inquiry set status = 2, ai_task_id = ? where id = ?", task, id);
        // 真实回调按任务所属租户处理（AiTaskServiceImpl.handleCallback）
        TenantContext.setTenantId(0);
        inquiryService.applyParseSuccess(task, output);
        return id;
    }

    private static final String OUTPUT = """
            {"groups":[{"brand":"Siemens","category":"PLC","items":[
              {"originalModel":"6ES7214-1AG40-0XB0","confirmedModel":"6ES7214-1AG40-0XB0","confidence":1,"quantity":2,"unit":"个","nameplates":[1]},
              {"originalModel":"6AV2123-2GB03-0AX0","confirmedModel":"6AV2123-2GB03-0AX0","confidence":1,"quantity":2,"unit":"个","nameplates":[2,1]},
              {"originalModel":"6ES7231-4HD32-0XB0","confidence":1,"quantity":1,"unit":"个","nameplates":[9]}
            ]},{"brand":"Omron","category":"传感器","items":[
              {"originalModel":"E3Z-D61","confirmedModel":"E3Z-D61","confidence":1,"quantity":1,"unit":"个"}
            ]}]}""";

    @Test
    void submit_nameplatesOnly_typeAndCount() throws Exception {
        loginAsAdmin("it_np_admin");
        admin = token("it_np_admin");
        long c = customer("Ahmed Trading", "UAE");
        String png = upload("a.png", PNG, "image/png");
        JsonNode created = ok(submit(c, refs("nameplates", List.of(png))));
        long id = created.path("id").asLong();
        JsonNode detail = ok(call(get(INQ + "/" + id), admin));
        assertEquals(0, detail.path("attachments").size(), "铭牌图片不算询盘附件");
        assertEquals(1, detail.path("nameplates").size());
        assertEquals(0, detail.path("nameplates").path(0).path("inquiryItemId").asLong());

        // 客户发来的铭牌是 PDF 时也能收（2026-11-11 用户反馈）
        String pdf = upload("plate.pdf", PDF, "application/pdf");
        JsonNode withPdf = ok(submit(c, refs("nameplates", List.of(pdf))));
        JsonNode pdfDetail = ok(call(get(INQ + "/" + withPdf.path("id").asLong()), admin));
        assertEquals(1, pdfDetail.path("nameplates").size(), "PDF 铭牌按铭牌保存");
        String csv = upload("list.csv", "model,qty\nA,1".getBytes(), "text/csv");
        assertEquals("铭牌只支持 JPG、PNG、PDF", submit(c, refs("nameplates", List.of(csv))).path("message").asText());
        List<String> many = new ArrayList<>();
        for (int i = 0; i < 21; i++) {
            many.add(png);
        }
        assertTrue(submit(c, refs("nameplates", many)).path("message").asText().contains("铭牌图片最多 20 张"));
    }

    @Test
    void parse_sendsNumberedNameplates() throws Exception {
        loginAsAdmin("it_np_admin");
        admin = token("it_np_admin");
        when(orchestrator.submit(any(), anyLong(), any(), any())).thenReturn(new CompletableFuture<>());
        long c = customer("Ahmed Trading", "UAE");
        String chat = upload("chat.png", PNG, "image/png");
        List<String> plates = List.of(upload("a.png", PNG, "image/png"), upload("b.png", PNG, "image/png"));
        long id = ok(submit(c, refs("attachments", List.of(chat)) + refs("nameplates", plates))).path("id").asLong();
        ok(call(post(INQ + "/" + id + "/start-parse"), admin));
        ArgumentCaptor<String> input = ArgumentCaptor.forClass(String.class);
        verify(orchestrator, timeout(5000)).submit(eq("inquiry-parse-and-split"), anyLong(), input.capture(), any());
        JsonNode files = objectMapper.readTree(input.getValue()).path("attachments");
        assertEquals(3, files.size());
        assertEquals("attachment", files.path(0).path("role").asText());
        assertEquals("nameplate", files.path(1).path("role").asText());
        assertEquals("1", files.path(1).path("no").asText());
        assertEquals("2", files.path(2).path("no").asText());
    }

    @Test
    void parse_sendsSpreadsheetAsLinkWithNameAndSize() throws Exception {
        loginAsAdmin("it_np_admin");
        admin = token("it_np_admin");
        when(orchestrator.submit(any(), anyLong(), any(), any())).thenReturn(new CompletableFuture<>());
        long c = customer("Ahmed Trading", "UAE");
        byte[] csv = "model,qty\n6ES7214-1AG40-0XB0,2\n".getBytes();
        String sheet = ok(call(multipart(INQ + "/attachments").file(new MockMultipartFile("file", "清单.csv", "text/csv", csv)), admin))
                .path("fileKey").asText();
        long id = ok(submit(c, ",\"rawContent\":\"please quote\",\"attachments\":[{\"fileKey\":\"" + sheet
                + "\",\"fileName\":\"清单.csv\"}]")).path("id").asLong();
        ok(call(post(INQ + "/" + id + "/start-parse"), admin));
        ArgumentCaptor<String> input = ArgumentCaptor.forClass(String.class);
        verify(orchestrator, timeout(5000)).submit(eq("inquiry-parse-and-split"), anyLong(), input.capture(), any());
        JsonNode sent = objectMapper.readTree(input.getValue());
        assertEquals("please quote", sent.path("rawContent").asText(), "Excel、CSV 不再抽成文字拼进正文");
        JsonNode file = sent.path("attachments").path(0);
        assertEquals("csv", file.path("ext").asText());
        assertEquals("清单.csv", file.path("name").asText());
        assertEquals(csv.length, file.path("size").asInt());
        assertTrue(file.path("url").asText().startsWith("http"), "以临时链接交给编排服务下载");
    }

    @Test
    void draft_returnsUnparsedParts() throws Exception {
        loginAsAdmin("it_np_admin");
        admin = token("it_np_admin");
        long id = parsedInquiry("""
                {"groups":[{"brand":"Siemens","category":"PLC","items":[
                  {"originalModel":"6ES7214-1AG40-0XB0","confirmedModel":"6ES7214-1AG40-0XB0","confidence":1,"quantity":2,"unit":"个"}]}],
                 "unparsed":[{"file":"清单.pdf","range":"第 15 页","reason":"页面损坏，无法读取"}]}""");
        JsonNode unparsed = ok(call(get(INQ + "/" + id + "/draft"), admin)).path("unparsed");
        assertEquals(1, unparsed.size());
        assertEquals("清单.pdf", unparsed.path(0).path("file").asText());
        assertEquals("第 15 页", unparsed.path(0).path("range").asText());
        assertEquals("页面损坏，无法读取", unparsed.path(0).path("reason").asText());

        long plain = parsedInquiry(OUTPUT);
        assertEquals(0, ok(call(get(INQ + "/" + plain + "/draft"), admin)).path("unparsed").size(), "没有未解析部分时为空");
    }

    @Test
    void detail_showsParseProgressWhileParsing() throws Exception {
        loginAsAdmin("it_np_admin");
        admin = token("it_np_admin");
        long c = customer("Ahmed Trading", "UAE");
        long id = ok(submit(c, ",\"rawContent\":\"big rfq\"")).path("id").asLong();
        jdbc.update("insert into ai_task (tenant_id, skill_id, status, requested_by, progress_done, progress_total, "
                + "progress_stage, last_progress_at) values (0, 'inquiry-parse-and-split', 2, ?, 5, 12, 'extract', now())",
                ADMIN_ID);
        long task = jdbc.queryForObject("select max(id) from ai_task", Long.class);
        jdbc.update("update customer_inquiry set status = 2, ai_task_id = ? where id = ?", task, id);

        JsonNode inquiry = ok(call(get(INQ + "/" + id), admin)).path("inquiry");
        assertEquals(5, inquiry.path("parseProgressDone").asInt());
        assertEquals(12, inquiry.path("parseProgressTotal").asInt());
        assertEquals("extract", inquiry.path("parseProgressStage").asText());

        jdbc.update("update ai_task set progress_total = 0, progress_done = 0, progress_stage = 'read' where id = ?", task);
        JsonNode reading = ok(call(get(INQ + "/" + id), admin)).path("inquiry");
        assertEquals("read", reading.path("parseProgressStage").asText(), "读取附件阶段还没切批，也显示阶段");
        assertEquals(0, reading.path("parseProgressTotal").asInt());

        jdbc.update("update ai_task set progress_total = 0, progress_done = 0, progress_stage = '' where id = ?", task);
        JsonNode none = ok(call(get(INQ + "/" + id), admin)).path("inquiry").path("parseProgressTotal");
        assertTrue(none.isNull() || none.isMissingNode(), "不分批时不显示进度");
    }

    @Test
    void detail_showsConnectionFailoverOfParse() throws Exception {
        loginAsAdmin("it_np_admin");
        admin = token("it_np_admin");
        long c = customer("Ahmed Trading", "UAE");
        long id = ok(submit(c, ",\"rawContent\":\"big rfq\"")).path("id").asLong();
        jdbc.update("insert into ai_task (tenant_id, skill_id, status, requested_by, used_connection) "
                + "values (0, 'inquiry-parse-and-split', 3, ?, 'api:claude')", ADMIN_ID);
        long task = jdbc.queryForObject("select max(id) from ai_task", Long.class);
        jdbc.update("update customer_inquiry set ai_task_id = ? where id = ?", task, id);

        JsonNode plain = ok(call(get(INQ + "/" + id), admin));
        assertTrue(plain.path("parseFailovers").isNull() || plain.path("parseFailovers").isMissingNode(),
                "没有切换时不提示");

        jdbc.update("update ai_task set used_connection = 'api:openai', failovers = ? where id = ?",
                "[{\"connection\":\"api:claude\",\"reason\":\"quota\",\"at\":1800000000}]", task);
        JsonNode switched = ok(call(get(INQ + "/" + id), admin));
        assertEquals("api:openai", switched.path("parseUsedConnection").asText());
        assertEquals("api:claude", switched.path("parseFailovers").get(0).path("connection").asText());
        assertEquals("quota", switched.path("parseFailovers").get(0).path("reason").asText());
    }

    @Test
    void confirm_savesAiMatches_relinkAndMedia() throws Exception {
        loginAsAdmin("it_np_admin");
        admin = token("it_np_admin");
        long id = parsedInquiry(OUTPUT);
        List<Long> p = plateIds(id);

        JsonNode draft = ok(call(get(INQ + "/" + id + "/draft"), admin));
        assertEquals(3, draft.path("nameplates").size());
        assertEquals(1, draft.path("attachments").size());
        JsonNode rows = draft.path("rows");
        assertEquals(List.of(p.get(0)), ids(rows.path(0).path("nameplateIds")));
        assertEquals(List.of(p.get(1)), ids(rows.path(1).path("nameplateIds")), "同一张图被多行引用时只给第一行");
        assertEquals(List.of(), ids(rows.path(2).path("nameplateIds")), "越界编号忽略");

        // 业务员把第 3 张留作未对应，第 2 行删掉不确认
        ok(call(json(post(INQ + "/" + id + "/confirm"), write(Map.of("rows", List.of(
                row("Siemens", "6ES7214-1AG40-0XB0", List.of(p.get(0))),
                row("Siemens", "6ES7231-4HD32-0XB0", List.of(p.get(1))),
                row("Omron", "E3Z-D61", List.of()))))), admin));
        long item1 = itemId(id, 1);
        long item2 = itemId(id, 2);
        JsonNode detail = ok(call(get(INQ + "/" + id), admin));
        assertEquals(item1, detail.path("nameplates").path(0).path("inquiryItemId").asLong());
        assertEquals(item2, detail.path("nameplates").path(1).path("inquiryItemId").asLong());
        assertEquals(0, detail.path("nameplates").path(2).path("inquiryItemId").asLong());

        assertEquals(List.of("siemens 6es7214-1ag40-0xb0"), media(p.get(0)), "对应型号的铭牌只进那个型号");
        assertEquals(3, media(p.get(2)).size(), "未对应的铭牌标全部型号");
        long chat = jdbc.queryForObject("select id from customer_inquiry_attachment where customer_inquiry_id = ? and kind = 1", Long.class, id);
        assertEquals(3, media(chat).size(), "询盘附件仍标全部型号");

        String logSql = "select count(*) from sys_log where operation = '改铭牌图片对应型号'";
        int logs = jdbc.queryForObject(logSql, Integer.class);
        ok(call(json(put(INQ + "/" + id + "/nameplates/" + p.get(0)), "{\"inquiryItemId\":" + item2 + "}"), admin));
        assertEquals(List.of("siemens 6es7231-4hd32-0xb0"), media(p.get(0)));
        assertEquals(logs + 1, jdbc.queryForObject(logSql, Integer.class));
        ok(call(json(put(INQ + "/" + id + "/nameplates/" + p.get(0)), "{\"inquiryItemId\":0}"), admin));
        assertEquals(0L, jdbc.queryForObject("select inquiry_item_id from customer_inquiry_attachment where id = ?", Long.class, p.get(0)));

        long other = parsedInquiry(OUTPUT);
        ok(call(json(post(INQ + "/" + other + "/confirm"), write(Map.of("rows", List.of(row("Siemens", "6ES7214-1AG40-0XB0", List.of()))))), admin));
        assertEquals("型号不属于这张询盘单", call(json(put(INQ + "/" + id + "/nameplates/" + p.get(0)),
                "{\"inquiryItemId\":" + itemId(other, 1) + "}"), admin).path("message").asText());
        assertEquals("铭牌图片不存在", call(json(put(INQ + "/" + id + "/nameplates/" + chat), "{\"inquiryItemId\":" + item1 + "}"), admin)
                .path("message").asText());
        jdbc.update("update customer_inquiry set status = 10 where id = ?", id);
        assertEquals("已取消的询盘不能修改", call(json(put(INQ + "/" + id + "/nameplates/" + p.get(0)), "{\"inquiryItemId\":" + item1 + "}"), admin)
                .path("message").asText());
    }

    /** audit BUS-059：待确认时删掉一张铭牌，AI 结果里的编号仍对应 AI 当时看到的图，删掉的图不再挂到型号上；重新解析时编号不变 */
    @Test
    void draft_afterRemovingPlate_keepsAiNumbering() throws Exception {
        loginAsAdmin("it_np_admin");
        admin = token("it_np_admin");
        long id = parsedInquiry(OUTPUT);
        List<Long> p = plateIds(id);
        jdbc.update("update customer_inquiry_attachment set deleted_at = now() where id = ?", p.get(0));

        JsonNode rows = ok(call(get(INQ + "/" + id + "/draft"), admin)).path("rows");
        assertEquals(List.of(), ids(rows.path(0).path("nameplateIds")), "编号 1 是已删掉的图，不再挂到型号上");
        assertEquals(List.of(p.get(1)), ids(rows.path(1).path("nameplateIds")), "编号 2 仍是原来的第 2 张");
        assertEquals(List.of(), ids(rows.path(2).path("nameplateIds")));

        when(orchestrator.submit(any(), anyLong(), any(), any())).thenReturn(new CompletableFuture<>());
        ok(call(post(INQ + "/" + id + "/retry-parse"), admin));
        ArgumentCaptor<String> input = ArgumentCaptor.forClass(String.class);
        verify(orchestrator, timeout(5000)).submit(eq("inquiry-parse-and-split"), anyLong(), input.capture(), any());
        List<String> nos = new ArrayList<>();
        objectMapper.readTree(input.getValue()).path("attachments").forEach(f -> {
            if ("nameplate".equals(f.path("role").asText())) {
                nos.add(f.path("no").asText());
            }
        });
        assertEquals(List.of("1", "2"), nos, "删掉的图不再发送，重新解析时其余铭牌重新编号");
    }

    @Test
    void purchasers_seeOnlyTheirTaskPlates() throws Exception {
        loginAsAdmin("it_np_admin");
        admin = token("it_np_admin");
        long id = parsedInquiry(OUTPUT);
        List<Long> p = plateIds(id);
        // 第 1 张对应西门子型号、第 2 张对应欧姆龙型号、第 3 张未对应
        ok(call(json(post(INQ + "/" + id + "/confirm"), write(Map.of("rows", List.of(
                row("Siemens", "6ES7214-1AG40-0XB0", List.of(p.get(0))),
                row("Omron", "E3Z-D61", List.of(p.get(1))))))), admin));
        long siemensTask = jdbc.queryForObject("select sourcing_task_id from inquiry_item where id = ?", Long.class, itemId(id, 1));
        long omronTask = jdbc.queryForObject("select sourcing_task_id from inquiry_item where id = ?", Long.class, itemId(id, 2));
        ok(call(json(post(BOARD + "/assign"), "{\"taskIds\":[" + siemensTask + "],\"assigneeId\":" + PART_TIMER + "}"), admin));
        ok(call(json(post(BOARD + "/assign"), "{\"taskIds\":[" + omronTask + "],\"assigneeId\":" + BUYER_LIN + "}"), admin));
        long chat = jdbc.queryForObject("select id from customer_inquiry_attachment where customer_inquiry_id = ? and kind = 1", Long.class, id);

        String wang = token("it_wang");
        JsonNode mine = ok(call(get(MY + "/" + siemensTask + "/nameplates"), wang));
        assertEquals(1, mine.path("items").size(), "兼职采购也能看到");
        assertEquals(itemId(id, 1), mine.path("items").path(0).path("itemId").asLong());
        assertEquals(p.get(0), mine.path("items").path(0).path("files").path(0).path("id").asLong());
        assertEquals(1, mine.path("unmatched").size());
        assertEquals(p.get(2), mine.path("unmatched").path(0).path("id").asLong());
        assertTrue(ok(call(get(MY + "/" + siemensTask + "/nameplates/" + p.get(0) + "/url"), wang)).path("url").asText().length() > 0);
        assertTrue(ok(call(get(MY + "/" + siemensTask + "/nameplates/" + p.get(2) + "/url"), wang)).path("url").asText().length() > 0);
        assertEquals("铭牌图片不存在", call(get(MY + "/" + siemensTask + "/nameplates/" + p.get(1) + "/url"), wang).path("message").asText(),
                "别的任务的型号对应的图");
        assertEquals("铭牌图片不存在", call(get(MY + "/" + siemensTask + "/nameplates/" + chat + "/url"), wang).path("message").asText(),
                "询盘附件采购看不到");
        assertEquals("询价任务不存在", call(get(MY + "/" + omronTask + "/nameplates"), wang).path("message").asText(),
                "不是自己的任务");

        JsonNode board = ok(call(get("/api/v1/inquiry/sourcing-board/tasks/" + omronTask + "/nameplates"), admin));
        assertEquals(p.get(1), board.path("items").path(0).path("files").path(0).path("id").asLong());
        assertEquals(403, perform(get("/api/v1/inquiry/sourcing-board/tasks/" + omronTask + "/nameplates"), token("it_lin")).getStatus(),
                "没有询价分配菜单");
    }

    @Test
    void update_andAppend_keepNameplatesSeparate() throws Exception {
        loginAsAdmin("it_np_admin");
        admin = token("it_np_admin");
        long id = parsedInquiry(OUTPUT);
        List<Long> p = plateIds(id);
        ok(call(json(post(INQ + "/" + id + "/confirm"), write(Map.of("rows", List.of(row("Siemens", "6ES7214-1AG40-0XB0", List.of(p.get(0))))))), admin));
        long chat = jdbc.queryForObject("select id from customer_inquiry_attachment where customer_inquiry_id = ? and kind = 1", Long.class, id);

        // 修改：删掉第 3 张铭牌，补传一张（不解析，先未对应）
        String added = upload("d.png", PNG, "image/png");
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("source", 1);
        body.put("inquiryDate", jdbc.queryForObject("select inquiry_date from customer_inquiry where id = ?", String.class, id));
        body.put("quoteDeadline", jdbc.queryForObject("select quote_deadline from customer_inquiry where id = ?", String.class, id));
        body.put("keepAttachmentIds", List.of(chat, p.get(0), p.get(1)));
        body.put("nameplates", List.of(Map.of("fileKey", added, "fileName", "d.png")));
        ok(call(json(put(INQ + "/" + id), write(body)), admin));
        JsonNode detail = ok(call(get(INQ + "/" + id), admin));
        assertEquals(1, detail.path("attachments").size());
        assertEquals(3, detail.path("nameplates").size());
        assertEquals(itemId(id, 1), detail.path("nameplates").path(0).path("inquiryItemId").asLong(), "保留的铭牌对应关系不变");
        assertEquals("d.png", detail.path("nameplates").path(2).path("fileName").asText());
        assertEquals(0, detail.path("nameplates").path(2).path("inquiryItemId").asLong());

        // 追加型号：只对应这次追加的铭牌图片
        String extra = upload("e.png", PNG, "image/png");
        long appendId = ok(call(json(post(INQ + "/" + id + "/appends"),
                "{\"manual\":true" + refs("nameplates", List.of(extra)) + "}"), admin)).path("id").asLong();
        JsonNode draft = ok(call(get(INQ + "/" + id + "/appends/" + appendId + "/draft"), admin));
        assertEquals(1, draft.path("nameplates").size(), "追加确认页只列这次追加的铭牌");
        long extraId = draft.path("nameplates").path(0).path("id").asLong();
        ok(call(json(post(INQ + "/" + id + "/appends/" + appendId + "/confirm"), write(Map.of("rows", List.of(
                row("Omron", "E3Z-D61", List.of(extraId, p.get(1))))))), admin));
        assertEquals(itemId(id, 2), jdbc.queryForObject("select inquiry_item_id from customer_inquiry_attachment where id = ?", Long.class, extraId));
        assertEquals(0L, jdbc.queryForObject("select inquiry_item_id from customer_inquiry_attachment where id = ?", Long.class, p.get(1)),
                "不是这次追加的铭牌不能在追加确认时对应");
    }

    // ---------------------------------------------------------------- 识别附件中的铭牌图片（openspec feedback-1224）

    private static String items(String... rows) {
        return "\"groups\":[{\"brand\":\"Siemens\",\"category\":\"PLC\",\"items\":[" + String.join(",", rows) + "]}]";
    }

    private static String item(String model, Integer... plates) {
        return "{\"originalModel\":\"" + model + "\",\"confirmedModel\":\"" + model + "\",\"confidence\":1,\"quantity\":2,\"unit\":\"个\",\"nameplates\":"
                + List.of(plates) + "}";
    }

    /** 真实提交一次解析，返回发给 AI 的附件：文件名 → 「用途#编号」 */
    private Map<String, String> startParse(long id, String action) throws Exception {
        clearInvocations(orchestrator);
        when(orchestrator.submit(any(), anyLong(), any(), any())).thenReturn(new CompletableFuture<>());
        ok(call(post(INQ + "/" + id + action), admin));
        ArgumentCaptor<String> input = ArgumentCaptor.forClass(String.class);
        verify(orchestrator, timeout(5000)).submit(eq("inquiry-parse-and-split"), anyLong(), input.capture(), any());
        Map<String, String> sent = new LinkedHashMap<>();
        objectMapper.readTree(input.getValue()).path("attachments")
                .forEach(f -> sent.put(f.path("name").asText(), f.path("role").asText() + "#" + f.path("no").asText()));
        return sent;
    }

    private void reply(String table, long id, String output) {
        long task = jdbc.queryForObject("select ai_task_id from " + table + " where id = ?", Long.class, id);
        jdbc.update("update ai_task set status = 3, output = ? where id = ?", output, task);
        TenantContext.setTenantId(0);
        inquiryService.applyParseSuccess(task, output);
    }

    private long attachment(long inquiryId, String name) {
        return jdbc.queryForObject("select id from customer_inquiry_attachment where customer_inquiry_id = ? and file_name = ?", Long.class,
                inquiryId, name);
    }

    private int kind(long inquiryId, String name) {
        return jdbc.queryForObject("select kind from customer_inquiry_attachment where id = ?", Integer.class, attachment(inquiryId, name));
    }

    private long inquiryWith(int attachments, int nameplates) throws Exception {
        List<String> files = new ArrayList<>();
        List<String> plates = new ArrayList<>();
        for (int i = 0; i < attachments; i++) {
            files.add(upload("f" + i + ".png", PNG, "image/png"));
        }
        for (int i = 0; i < nameplates; i++) {
            plates.add(upload("p" + i + ".png", PNG, "image/png"));
        }
        return ok(submit(customer("Ahmed Trading", "UAE"), ",\"rawContent\":\"see photos\"" + refs("attachments", files) + refs("nameplates", plates)))
                .path("id").asLong();
    }

    private JsonNode move(long id, String name, boolean nameplate, String token) throws Exception {
        return call(json(put(INQ + "/" + id + "/attachments/" + attachment(id, name) + "/kind"), "{\"nameplate\":" + nameplate + "}"), token);
    }

    private static final String NOT_PLATE = "只有不超过 10MB 的 JPG、PNG 图片可以转为铭牌图片";

    @Test
    void parse_movesAttachmentImagesJudgedAsNameplates() throws Exception {
        loginAsAdmin("it_np_admin");
        admin = token("it_np_admin");
        long id = inquiryWith(4, 1);
        assertEquals(Map.of("nameplates1.png", "nameplate#1", "attachments1.png", "attachment#2", "attachments2.png", "attachment#3",
                "attachments3.png", "attachment#4", "attachments4.png", "attachment#5"), startParse(id, "/start-parse"));

        // 2 对应型号，4 是铭牌但对不上型号，3 是清单截图（被型号引用但没判为铭牌），5 是名片
        reply("customer_inquiry", id, "{" + items(item("6ES7214", 1, 2), item("6AV2123", 3)) + ",\"nameplateImages\":[4,2,9]}");
        JsonNode draft = ok(call(get(INQ + "/" + id + "/draft"), admin));
        assertEquals(3, draft.path("nameplates").size());
        assertEquals(2, draft.path("attachments").size());
        Map<Long, Boolean> ai = new LinkedHashMap<>();
        draft.path("nameplates").forEach(n -> ai.put(n.path("id").asLong(), n.path("aiNameplate").asBoolean()));
        assertEquals(Map.of(attachment(id, "nameplates1.png"), false, attachment(id, "attachments1.png"), true,
                attachment(id, "attachments3.png"), true), ai);
        assertEquals(List.of(attachment(id, "nameplates1.png"), attachment(id, "attachments1.png")), ids(draft.path("rows").path(0).path("nameplateIds")));
        assertEquals(List.of(), ids(draft.path("rows").path(1).path("nameplateIds")), "清单截图留在询盘附件，不对应型号");
        assertEquals(1, kind(id, "attachments2.png"));
        assertEquals(1, kind(id, "attachments4.png"));

        // 待确认时又补传、删除，编号不错位
        jdbc.update("update customer_inquiry_attachment set deleted_at = now() where id = ?", attachment(id, "nameplates1.png"));
        assertEquals(List.of(attachment(id, "attachments1.png")),
                ids(ok(call(get(INQ + "/" + id + "/draft"), admin)).path("rows").path(0).path("nameplateIds")));

        // 转回询盘附件后重新解析：不再让 AI 判断，仍在询盘附件
        ok(move(id, "attachments1.png", false, admin));
        Map<String, String> sent = startParse(id, "/retry-parse");
        assertEquals("attachment#", sent.get("attachments1.png"));
        assertEquals("nameplate#1", sent.get("attachments3.png"));
        reply("customer_inquiry", id, "{" + items(item("6ES7214", 1)) + ",\"nameplateImages\":[1,2,3,4,5]}");
        assertEquals(1, kind(id, "attachments1.png"));
        assertEquals(List.of(attachment(id, "attachments3.png")),
                ids(ok(call(get(INQ + "/" + id + "/draft"), admin)).path("rows").path(0).path("nameplateIds")), "对应关系按新结果给出");
    }

    @Test
    void parse_keepsAttachmentsThatCannotMove() throws Exception {
        loginAsAdmin("it_np_admin");
        admin = token("it_np_admin");
        long id = inquiryWith(5, 0);
        jdbc.update("update customer_inquiry_attachment set file_size = ? where id = ?", 10 * 1024 * 1024 + 1, attachment(id, "attachments1.png"));
        jdbc.update("update customer_inquiry_attachment set file_size = ? where id = ?", 10 * 1024 * 1024, attachment(id, "attachments2.png"));
        Map<String, String> sent = startParse(id, "/start-parse");
        assertEquals("attachment#", sent.get("attachments1.png"), "超过 10MB 的不判断");
        assertEquals("attachment#1", sent.get("attachments2.png"));

        // 解析期间删除、人工调整过的不动；铭牌图片还剩 1 个位置，按编号先后移
        jdbc.update("update customer_inquiry_attachment set deleted_at = now() where id = ?", attachment(id, "attachments2.png"));
        ok(move(id, "attachments3.png", true, admin));
        ok(move(id, "attachments3.png", false, admin));
        for (int i = 0; i < 19; i++) {
            jdbc.update("insert into customer_inquiry_attachment (tenant_id, customer_inquiry_id, append_id, kind, file_name, file_key, content_type, file_size, sort) "
                    + "select tenant_id, customer_inquiry_id, append_id, 2, ?, file_key, content_type, 16, 100 from customer_inquiry_attachment where id = ?",
                    "old" + i, attachment(id, "attachments1.png"));
        }
        reply("customer_inquiry", id, "{" + items(item("6ES7214", 4)) + ",\"nameplateImages\":[1,2,3,4]}");
        assertEquals(List.of(1, 1, 1, 2, 1), List.of(kind(id, "attachments1.png"), kind(id, "attachments2.png"), kind(id, "attachments3.png"),
                kind(id, "attachments4.png"), kind(id, "attachments5.png")), "满 20 个后其余留在询盘附件");
        assertEquals("铭牌图片最多 20 张", move(id, "attachments5.png", true, admin).path("message").asText());
    }

    @Test
    void parse_withoutValidJudgement_stillSucceeds() throws Exception {
        loginAsAdmin("it_np_admin");
        admin = token("it_np_admin");
        for (String judged : new String[] {"", ",\"nameplateImages\":null", ",\"nameplateImages\":\"1\"", ",\"nameplateImages\":[\"1\",1.5,null,{}]"}) {
            long id = inquiryWith(1, 0);
            startParse(id, "/start-parse");
            reply("customer_inquiry", id, "{" + items(item("6ES7214", 1)) + judged + "}");
            assertEquals(3, jdbc.queryForObject("select status from customer_inquiry where id = ?", Integer.class, id), judged);
            assertEquals(1, kind(id, "attachments1.png"), judged);
            assertEquals(List.of(), ids(ok(call(get(INQ + "/" + id + "/draft"), admin)).path("rows").path(0).path("nameplateIds")));
        }
    }

    @Test
    void append_movesOnlyItsOwnImages() throws Exception {
        loginAsAdmin("it_np_admin");
        admin = token("it_np_admin");
        long id = parsedInquiry(OUTPUT);
        ok(call(json(post(INQ + "/" + id + "/confirm"), write(Map.of("rows", List.of(row("Siemens", "6ES7214-1AG40-0XB0", List.of()))))), admin));
        when(orchestrator.submit(any(), anyLong(), any(), any())).thenReturn(new CompletableFuture<>());
        String photo = upload("x.png", PNG, "image/png");
        long append = ok(call(json(post(INQ + "/" + id + "/appends"), "{\"attachments\":[{\"fileKey\":\"" + photo + "\",\"fileName\":\"extra.png\"}]}"), admin))
                .path("id").asLong();
        verify(orchestrator, timeout(5000)).submit(eq("inquiry-parse-and-split"), anyLong(), any(), any());
        reply("customer_inquiry_append", append, "{" + items(item("6AV2123", 1)) + ",\"nameplateImages\":[1]}");

        assertEquals(1, kind(id, "attachments1.png"), "录入时的附件不受追加影响");
        JsonNode draft = ok(call(get(INQ + "/" + id + "/appends/" + append + "/draft"), admin));
        assertEquals(1, draft.path("nameplates").size());
        assertTrue(draft.path("nameplates").path(0).path("aiNameplate").asBoolean());
        assertEquals(0, draft.path("attachments").size());
        assertEquals(List.of(attachment(id, "extra.png")), ids(draft.path("rows").path(0).path("nameplateIds")));

        // 追加确认之前，采购看不到也打不开这次追加的铭牌图片
        long task = jdbc.queryForObject("select min(id) from sourcing_task where customer_inquiry_id = ?", Long.class, id);
        assertFalse(boardPlates(task).contains("extra.png"));
        assertNotEquals(0, call(get("/api/v1/inquiry/sourcing-board/tasks/" + task + "/nameplates/" + attachment(id, "extra.png") + "/url"), admin)
                .path("code").asInt());
        jdbc.update("update customer_inquiry_append set status = 4 where id = ?", append);
        assertTrue(boardPlates(task).contains("extra.png"));
    }

    private String boardPlates(long task) throws Exception {
        return ok(call(get("/api/v1/inquiry/sourcing-board/tasks/" + task + "/nameplates"), admin)).toString();
    }

    @Test
    void autoConfirm_linksMovedNameplates() throws Exception {
        loginAsAdmin("it_np_admin");
        admin = token("it_np_admin");
        TenantContext.setTenantId(0);
        inquiryService.setAutoConfirmHours(1);
        try {
            long id = inquiryWith(2, 0);
            startParse(id, "/start-parse");
            reply("customer_inquiry", id, "{" + items(item("6ES7214", 2)) + ",\"nameplateImages\":[2]}");
            jdbc.update("update customer_inquiry set auto_confirm_at = date_sub(now(), interval 1 minute) where id = ?", id);
            TenantContext.runAs(0, () -> inquiryService.autoConfirm(id));
            assertEquals(itemId(id, 1), jdbc.queryForObject("select inquiry_item_id from customer_inquiry_attachment where id = ?", Long.class,
                    attachment(id, "attachments2.png")));
        } finally {
            TenantContext.setTenantId(0);
            inquiryService.setAutoConfirmHours(0);
        }
    }

    /** 固定编号上线前提交的解析：按位置换算，改归类后其余铭牌的对应关系不错位，也不自动移动 */
    @Test
    void move_onParseSubmittedBeforeNumbering_keepsMapping() throws Exception {
        loginAsAdmin("it_np_admin");
        admin = token("it_np_admin");
        long id = parsedInquiry(OUTPUT.replaceFirst("\\{", "{\"nameplateImages\":[1],"));
        List<Long> p = plateIds(id);
        assertEquals(3, p.size(), "没有编号的不自动移动");

        ok(move(id, "attachments1.png", true, admin));
        JsonNode rows = ok(call(get(INQ + "/" + id + "/draft"), admin)).path("rows");
        assertEquals(List.of(p.get(0)), ids(rows.path(0).path("nameplateIds")));
        assertEquals(List.of(p.get(1)), ids(rows.path(1).path("nameplateIds")));
        ok(move(id, "nameplates1.png", false, admin));
        rows = ok(call(get(INQ + "/" + id + "/draft"), admin)).path("rows");
        assertEquals(List.of(), ids(rows.path(0).path("nameplateIds")));
        assertEquals(List.of(p.get(1)), ids(rows.path(1).path("nameplateIds")));
    }

    @Test
    void move_afterConfirm_visibilityMediaLogAndLimits() throws Exception {
        loginAsAdmin("it_np_admin");
        admin = token("it_np_admin");
        long id = parsedInquiry(OUTPUT);
        ok(call(json(post(INQ + "/" + id + "/confirm"), write(Map.of("rows", List.of(
                row("Siemens", "6ES7214-1AG40-0XB0", List.of(plateIds(id).get(0))), row("Omron", "E3Z-D61", List.of()))))), admin));
        long task = jdbc.queryForObject("select sourcing_task_id from inquiry_item where id = ?", Long.class, itemId(id, 1));
        ok(call(json(post(BOARD + "/assign"), "{\"taskIds\":[" + task + "],\"assigneeId\":" + BUYER_LIN + "}"), admin));
        String lin = token("it_lin");
        long plate = attachment(id, "nameplates1.png");
        long chat = attachment(id, "attachments1.png");
        String plateUrl = MY + "/" + task + "/nameplates/" + plate + "/url";
        String chatUrl = MY + "/" + task + "/nameplates/" + chat + "/url";
        ok(call(get(plateUrl), lin));
        assertEquals("铭牌图片不存在", call(get(chatUrl), lin).path("message").asText());

        int logs = jdbc.queryForObject("select count(*) from sys_log where operation in ('转为铭牌图片', '转为询盘附件')", Integer.class);
        ok(move(id, "nameplates1.png", false, admin));
        assertEquals("铭牌图片不存在", call(get(plateUrl), lin).path("message").asText(), "转回询盘附件后采购看不到");
        assertEquals(0L, jdbc.queryForObject("select inquiry_item_id from customer_inquiry_attachment where id = ?", Long.class, plate), "解除对应");
        assertEquals(2, media(plate).size(), "素材按未对应标全部型号");
        ok(move(id, "attachments1.png", true, admin));
        ok(move(id, "attachments1.png", true, admin));
        ok(call(get(chatUrl), lin));
        ok(call(json(put(INQ + "/" + id + "/nameplates/" + chat), "{\"inquiryItemId\":" + itemId(id, 2) + "}"), admin));
        assertEquals("铭牌图片不存在", call(get(chatUrl), lin).path("message").asText(), "对应了别的任务的型号");
        assertEquals(logs + 2, jdbc.queryForObject("select count(*) from sys_log where operation in ('转为铭牌图片', '转为询盘附件')", Integer.class),
                "重复转换不再写日志");

        jdbc.update("update customer_inquiry_attachment set file_size = ? where id = ?", 10 * 1024 * 1024 + 1, plate);
        assertEquals(NOT_PLATE, move(id, "nameplates1.png", true, admin).path("message").asText());
        jdbc.update("update customer_inquiry_attachment set file_size = 16, file_key = replace(file_key, '.png', '.pdf') where id = ?", plate);
        assertEquals(NOT_PLATE, move(id, "nameplates1.png", true, admin).path("message").asText(), "PDF 不能转");
        assertTrue(move(id, "attachments1.png", false, lin).path("code").asInt() != 0, "采购不能修改询盘");
        long other = inquiryWith(1, 0);
        assertEquals("附件不存在，请刷新后再试", call(json(put(INQ + "/" + other + "/attachments/" + chat + "/kind"), "{\"nameplate\":false}"), admin)
                .path("message").asText());

        jdbc.update("update customer_inquiry set status = 10 where id = ?", id);
        assertEquals("已取消的询盘不能修改", move(id, "attachments1.png", false, admin).path("message").asText());
        jdbc.update("update customer_inquiry set migrated = 1 where id = ?", other);
        assertTrue(move(other, "attachments1.png", true, admin).path("code").asInt() != 0, "历史迁移的询盘不能转换");
        assertEquals(1, kind(other, "attachments1.png"));
    }

    private static List<Long> ids(JsonNode arr) {
        List<Long> list = new ArrayList<>();
        arr.forEach(n -> list.add(n.asLong()));
        return list;
    }
}
