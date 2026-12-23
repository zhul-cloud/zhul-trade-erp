package com.zhul.erp.modules.masterdata;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.common.constants.RedisKeyConstants;
import com.zhul.erp.common.utils.JwtUtils;
import com.zhul.erp.support.IntegrationTestBase;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * 公海客户（spec master-data/customer-pool，openspec feedback-1116-batch2）：放入公海的权限、公海列表不受数据范围限制、
 * 认领与并发认领、公海客户只读、全部客户与建档统计不含公海客户。
 * 测试账号 99000002（姓名 IT）；另一个业务员 99000031（张伟）。非管理员没有配置数据权限，范围为「仅本人」。
 */
@AutoConfigureMockMvc
class CustomerPoolContractTest extends IntegrationTestBase {

    private static final String BASE = "/api/v1/masterdata/customers";
    private static final long SELF = 99000002L;
    private static final long OTHER = 99000031L;
    private static final int MENU_CUSTOMER = 100061;
    private static final int RES_EDIT = 110142;
    private static final int RES_TRANSFER = 110145;

    @Autowired private MockMvc mvc;
    @Autowired private JwtUtils jwtUtils;
    @Autowired private StringRedisTemplate redis;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private com.zhul.erp.modules.sales.service.SalesOrderService salesOrderService;
    @Autowired private com.zhul.erp.modules.inquiry.customerinquiry.service.CustomerInquiryService inquiryService;

    @BeforeEach
    void setUp() {
        cleanup();
        jdbc.update("insert into user_basic (id, tenant_id, name, username, role_code, status) values (?, 0, '张伟', 'it_pool_zw', '', 1)",
                OTHER);
    }

    @AfterEach
    void tearDown() {
        cleanup();
    }

    private void cleanup() {
        jdbc.update("delete from followup_item where tenant_id = 0");
        jdbc.update("delete from customer_contact where tenant_id = 0");
        jdbc.update("delete from customer_field_source where tenant_id = 0");
        jdbc.update("delete from customer where tenant_id = 0");
        jdbc.update("delete from user_basic where id = ?", OTHER);
    }

    private String token(String username) {
        String token = jwtUtils.generateToken(Map.of("tenantId", 0), username, 3600);
        redis.opsForValue().set(RedisKeyConstants.TOKEN_PREFIX + token, "1");
        return token;
    }

    private JsonNode call(MockHttpServletRequestBuilder r, String token) throws Exception {
        r.header("Authorization", "Bearer " + token);
        return objectMapper.readTree(mvc.perform(r).andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    private JsonNode ok(JsonNode res) {
        assertEquals(0, res.path("code").asInt(), res.toString());
        return res.path("data");
    }

    private static MockHttpServletRequestBuilder json(MockHttpServletRequestBuilder b, Object body) throws Exception {
        return b.contentType(MediaType.APPLICATION_JSON).content(new ObjectMapper().writeValueAsString(body));
    }

    /** 直接建客户（不经接口，避免触发其他保存逻辑），负责人为 owner */
    private long customer(String name, long owner) {
        jdbc.update("insert into customer (tenant_id, customer_code, name, name_key, name_cn, country, owner_id, status) "
                + "values (0, ?, ?, ?, '', 'Germany', ?, 1)", "ITP" + System.nanoTime() % 1000000, name,
                name.toLowerCase().replace(" ", ""), owner);
        return jdbc.queryForObject("select max(id) from customer where tenant_id = 0", Long.class);
    }

    private static List<Long> ids(JsonNode records) {
        List<Long> out = new ArrayList<>();
        records.forEach(r -> out.add(r.path("id").asLong()));
        return out;
    }

    @Test
    void salesman_putsOwnCustomer_poolVisibleToAll_readOnly_claim() throws Exception {
        loginWithResources("it_pool_li", MENU_CUSTOMER, RES_EDIT);
        String li = token("it_pool_li");
        long mine = customer("Pool Mine GmbH", SELF);
        long others = customer("Pool Others GmbH", OTHER);

        // 不是负责人也没有转移权限：不能放入
        JsonNode denied = call(json(post(BASE + "/pool"), Map.of("ids", List.of(others), "reason", "长期无回复")), li);
        assertTrue(denied.path("message").asText().contains("只有负责人或有客户转移权限的人"), denied.toString());
        // 原因必填
        assertEquals(400, mvc.perform(json(post(BASE + "/pool"), Map.of("ids", List.of(mine), "reason", " "))
                .header("Authorization", "Bearer " + li)).andReturn().getResponse().getStatus());

        ok(call(json(post(BASE + "/pool"), Map.of("ids", List.of(mine), "reason", "长期无回复：半年没回")), li));
        Map<String, Object> row = jdbc.queryForMap("select owner_id, in_pool, last_owner_id, pool_by, pool_reason from customer where id = ?", mine);
        assertEquals(0L, ((Number) row.get("owner_id")).longValue());
        assertEquals(1, ((Number) row.get("in_pool")).intValue());
        assertEquals(SELF, ((Number) row.get("last_owner_id")).longValue());
        assertEquals(SELF, ((Number) row.get("pool_by")).longValue());
        JsonNode again = call(json(post(BASE + "/pool"), Map.of("ids", List.of(mine), "reason", "x")), li);
        assertTrue(again.path("message").asText().contains("已在公海"), again.toString());

        // 「仅本人」的业务员也能看公海列表与公海客户详情
        jdbc.update("update customer set in_pool = 1, owner_id = 0, last_owner_id = ?, pool_reason = '不是目标客户' where id = ?", OTHER, others);
        JsonNode pool = ok(call(get(BASE + "/pool"), li));
        assertEquals(List.of(mine, others).stream().sorted().toList(), ids(pool.path("records")).stream().sorted().toList());
        JsonNode first = pool.path("records").get(0);
        assertTrue(first.path("inPool").asBoolean());
        JsonNode detail = ok(call(get(BASE + "/" + others + "/detail"), li));
        assertTrue(detail.path("inPool").asBoolean());
        assertEquals("张伟", detail.path("lastOwnerName").asText());
        // 认领前只读
        JsonNode edit = call(json(put(BASE + "/" + mine), Map.of("name", "Pool Mine GmbH", "country", "Germany",
                "customerRole", 2, "currency", "USD", "status", 1)), li);
        assertTrue(edit.path("message").asText().contains("在公海"), edit.toString());

        // 认领：成为负责人，离开公海
        ok(call(post(BASE + "/" + others + "/claim"), li));
        Map<String, Object> claimed = jdbc.queryForMap("select owner_id, in_pool from customer where id = ?", others);
        assertEquals(SELF, ((Number) claimed.get("owner_id")).longValue());
        assertEquals(0, ((Number) claimed.get("in_pool")).intValue());
        assertEquals(List.of(mine), ids(ok(call(get(BASE + "/pool"), li)).path("records")));

        // 别人先认领了：提示已被谁认领
        jdbc.update("update customer set in_pool = 0, owner_id = ? where id = ?", OTHER, mine);
        JsonNode late = call(post(BASE + "/" + mine + "/claim"), li);
        assertEquals("已被 张伟 认领", late.path("message").asText(), late.toString());
    }

    @Test
    void transferPermission_putsOthersCustomer_allCustomersExcludePool_cannotTransferPool() throws Exception {
        loginAsAdmin("it_pool_admin");
        String admin = token("it_pool_admin");
        long a = customer("Pool Alpha GmbH", OTHER);
        long b = customer("Pool Beta GmbH", OTHER);

        ok(call(json(post(BASE + "/pool"), Map.of("ids", List.of(a), "reason", "业务员离职")), admin));
        assertEquals(OTHER, jdbc.queryForObject("select last_owner_id from customer where id = ?", Long.class, a));

        List<Long> all = ids(ok(call(get(BASE + "/page").param("pageSize", "50"), admin)).path("records"));
        assertTrue(all.contains(b));
        assertFalse(all.contains(a), "全部客户不含公海客户");
        assertEquals(1, ok(call(get(BASE + "/profile-counts"), admin)).path("all").asLong(), "建档统计不含公海客户");

        JsonNode transfer = call(json(post(BASE + "/transfer"), Map.of("ids", List.of(a), "ownerId", OTHER)), admin);
        assertTrue(transfer.path("message").asText().contains("要先认领"), transfer.toString());
    }

    /** 建档数量随列表筛选（如业务员）变化，但不随建档状态本身变化 */
    @Test
    void profileCountsFollowListFilters() throws Exception {
        loginAsAdmin("it_pool_admin");
        String admin = token("it_pool_admin");
        long done = customer("Pool Done GmbH", OTHER);
        customer("Pool Pending GmbH", OTHER);
        customer("Pool Mine GmbH", SELF);
        jdbc.update("update customer set profile_mask = 31 where id = ?", done);

        JsonNode other = ok(call(get(BASE + "/profile-counts").param("ownerId", String.valueOf(OTHER)), admin));
        assertEquals(2, other.path("all").asLong());
        assertEquals(1, other.path("done").asLong());
        assertEquals(1, other.path("pending").asLong());
        JsonNode pendingTab = ok(call(get(BASE + "/profile-counts").param("ownerId", String.valueOf(OTHER))
                .param("profileStatus", "pending"), admin));
        assertEquals(2, pendingTab.path("all").asLong(), "切到「待完善」页签，各页签数量不变");
        assertEquals(1, ok(call(get(BASE + "/profile-counts").param("ownerId", String.valueOf(SELF)), admin))
                .path("all").asLong());
    }

    /** audit SEC-024：没有客户管理菜单的人看不到公海客户详情，有菜单的能看 */
    @Test
    void poolSortsByBizGradeAndPotential_defaultByPoolTime() throws Exception {
        // change customer-pool-grade-contact-translate：公海按经营等级、潜力评级排序，口径同客户列表；不传时按放入时间倒序
        loginWithResources("it_pool_li", MENU_CUSTOMER, RES_EDIT);
        String li = token("it_pool_li");
        long b = customer("Grade B GmbH", OTHER);
        long s = customer("Grade S GmbH", OTHER);
        long none = customer("No Deal GmbH", OTHER);
        jdbc.update("update customer set in_pool = 1, owner_id = 0, biz_grade = 3, potential_rating = 2, pool_at = NOW() - INTERVAL 3 DAY where id = ?", b);
        jdbc.update("update customer set in_pool = 1, owner_id = 0, biz_grade = 1, potential_rating = 1, pool_at = NOW() - INTERVAL 2 DAY where id = ?", s);
        jdbc.update("update customer set in_pool = 1, owner_id = 0, biz_grade = 0, potential_rating = 3, pool_at = NOW() - INTERVAL 1 DAY where id = ?", none);

        assertEquals(List.of(s, b, none), ids(ok(call(get(BASE + "/pool?sortField=bizGrade&sortOrder=asc"), li)).path("records")));
        assertEquals(List.of(none, b, s), ids(ok(call(get(BASE + "/pool?sortField=potentialRating&sortOrder=desc"), li)).path("records")));
        assertEquals(List.of(none, s, b), ids(ok(call(get(BASE + "/pool"), li)).path("records")));
    }

    @Test
    void poolDetailNeedsCustomerMenu() throws Exception {
        long c = customer("Pool Gamma GmbH", 0);
        jdbc.update("update customer set in_pool = 1 where id = ?", c);

        loginWithResources("it_pool_wh", RES_EDIT);
        JsonNode denied = call(get(BASE + "/" + c + "/detail"), token("it_pool_wh"));
        assertTrue(denied.path("code").asInt() != 0, "没有客户管理菜单不能看公海客户：" + denied);
        loginWithResources("it_pool_li", MENU_CUSTOMER);
        assertTrue(ok(call(get(BASE + "/" + c + "/detail"), token("it_pool_li"))).path("inPool").asBoolean());
    }

    /** audit BUS-086：公海客户不能经接口新建手动订单或询盘 */
    @Test
    void poolCustomer_newDocumentsRejected() {
        long c = customer("Pool Delta GmbH", 0);
        jdbc.update("update customer set in_pool = 1 where id = ?", c);
        loginAsAdmin("it_pool_admin");
        com.zhul.erp.framework.tenant.TenantContext.setTenantId(0);
        com.zhul.erp.modules.sales.dto.CreateOrderRequest order = new com.zhul.erp.modules.sales.dto.CreateOrderRequest();
        order.setCustomerId(c);
        com.zhul.erp.common.exception.BizException e1 = org.junit.jupiter.api.Assertions.assertThrows(
                com.zhul.erp.common.exception.BizException.class, () -> salesOrderService.create(order));
        assertTrue(e1.getMessage().contains("在公海"), e1.getMessage());
        com.zhul.erp.modules.inquiry.customerinquiry.dto.SubmitCustomerInquiryRequest inquiry =
                new com.zhul.erp.modules.inquiry.customerinquiry.dto.SubmitCustomerInquiryRequest();
        inquiry.setCustomerId(c);
        com.zhul.erp.common.exception.BizException e2 = org.junit.jupiter.api.Assertions.assertThrows(
                com.zhul.erp.common.exception.BizException.class, () -> inquiryService.submit(inquiry));
        assertTrue(e2.getMessage().contains("在公海"), e2.getMessage());
    }

    private void toPool(long id, String reason) {
        jdbc.update("update customer set in_pool = 1, owner_id = 0, last_owner_id = ?, pool_at = now(), pool_reason = ? where id = ?",
                OTHER, reason, id);
    }

    /** 建单的客户选择框：带关键词并传 includePool 才返回公海客户，排在自己的客户后面（openspec feedback-1223-flow） */
    @Test
    void picker_includePool_afterOwnCustomers() throws Exception {
        loginWithResources("it_pool_li", MENU_CUSTOMER);
        String li = token("it_pool_li");
        long pooled = customer("Picker Delta GmbH", OTHER);
        long mine = customer("Picker Mine GmbH", SELF);
        long others = customer("Picker Others GmbH", OTHER);
        toPool(pooled, "长期无回复");
        // 其他租户的公海客户不返回
        jdbc.update("insert into customer (tenant_id, customer_code, name, name_key, name_cn, country, owner_id, status, in_pool) "
                + "values (99123, 'ITPX', 'Picker Foreign GmbH', 'pickerforeigngmbh', '', 'Germany', 0, 1, 1)");
        try {
            assertEquals(List.of(mine), ids(ok(call(get(BASE + "?keyword=Picker"), li))));
            assertEquals(List.of(mine), ids(ok(call(get(BASE + "?includePool=true"), li))).stream()
                    .filter(x -> x == mine || x == pooled || x == others).toList(), "没有关键词时不列公海客户");
            JsonNode list = ok(call(get(BASE + "?keyword=Picker&includePool=true"), li));
            assertEquals(List.of(mine, pooled), ids(list));
            assertFalse(list.get(0).path("inPool").asBoolean());
            JsonNode p = list.get(1);
            assertTrue(p.path("inPool").asBoolean() && p.path("claimable").asBoolean(), p.toString());
            assertEquals("张伟", p.path("lastOwnerName").asText());
            assertEquals("长期无回复", p.path("poolReason").asText());
        } finally {
            jdbc.update("delete from customer where tenant_id = 99123");
        }
    }

    /** 看不到客户管理的账号，选择框里也不出现公海客户 */
    @Test
    void picker_withoutCustomerMenu_noPool() throws Exception {
        long pooled = customer("Picker Delta GmbH", OTHER);
        toPool(pooled, "长期无回复");
        loginWithResources("it_pool_wh", RES_EDIT);
        assertEquals(List.of(), ids(ok(call(get(BASE + "?keyword=Picker&includePool=true"), token("it_pool_wh")))));
    }

    /** 查重命中公海客户：提示在公海并带认领信息；命中别人名下的客户时返回内容不变 */
    @Test
    void duplicate_inPool_returnsClaimInfo() throws Exception {
        loginWithResources("it_pool_li", MENU_CUSTOMER, RES_EDIT);
        String li = token("it_pool_li");
        long pooled = customer("Dup Delta GmbH", OTHER);
        // name_key 去掉公司后缀
        jdbc.update("update customer set name_key = 'dupdelta', email_key = 'dup@delta.com' where id = ?", pooled);
        toPool(pooled, "长期无回复");

        JsonNode create = call(json(post(BASE), Map.of("name", "DUP Delta", "country", "Germany")), li);
        assertEquals("该客户在公海，上一任负责人：张伟，放入原因：长期无回复", create.path("message").asText(), create.toString());
        JsonNode detail = create.path("data").path("detail");
        assertEquals(pooled, detail.path("existingId").asLong());
        assertTrue(detail.path("inPool").asBoolean() && detail.path("claimable").asBoolean(), detail.toString());
        assertFalse(detail.path("selectable").asBoolean());
        assertEquals("Dup Delta GmbH", detail.path("displayName").asText());

        // 认领后再新建：命中自己的客户，可以直接选用
        ok(call(post(BASE + "/" + pooled + "/claim"), li));
        JsonNode mine = call(json(post(BASE), Map.of("name", "DUP Delta", "country", "Germany")), li);
        assertEquals("该客户已存在，负责业务员：IT", mine.path("message").asText());
        assertTrue(mine.path("data").path("detail").path("selectable").asBoolean());
        assertTrue(mine.path("data").path("detail").path("inPool").isMissingNode(), mine.toString());

        // 别人名下的客户：只返回负责人
        jdbc.update("update customer set owner_id = ? where id = ?", OTHER, pooled);
        JsonNode others = call(json(post(BASE), Map.of("name", "DUP Delta", "country", "Germany")), li);
        assertEquals("该客户已存在，负责业务员：张伟", others.path("message").asText());
        assertFalse(others.path("data").path("detail").path("selectable").asBoolean());
    }

    /** 没有客户管理菜单：只提示在公海，不带上一任负责人和放入原因 */
    @Test
    void duplicate_inPool_withoutMenu_hidesDetail() throws Exception {
        long pooled = customer("Dup Delta GmbH", OTHER);
        jdbc.update("update customer set name_key = 'dupdelta' where id = ?", pooled);
        toPool(pooled, "长期无回复");
        loginWithResources("it_pool_wh", RES_EDIT);
        JsonNode res = call(json(post(BASE), Map.of("name", "DUP Delta", "country", "Germany")), token("it_pool_wh"));
        assertEquals("该客户已在公海，请联系业务员认领", res.path("message").asText(), res.toString());
        assertFalse(res.path("data").path("detail").path("claimable").asBoolean());
        assertTrue(res.path("data").path("detail").path("lastOwnerName").isMissingNode());
    }
}
