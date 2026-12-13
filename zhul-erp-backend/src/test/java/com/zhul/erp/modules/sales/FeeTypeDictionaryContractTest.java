package com.zhul.erp.modules.sales;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.system.service.DictItemService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.ClassPathResource;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** openspec fee-type-dictionary（BUS-114）：费用行选类型、对客名称、复制带类型、采购方向由类型决定、字典保护、历史归类 */
class FeeTypeDictionaryContractTest extends SalesContractSupport {

    private static final String DICT = "/api/v1/system/dict-items";

    @Autowired
    private DictItemService dictItemService;

    @BeforeEach
    void banks() {
        bankAccount("USD");
    }

    @AfterEach
    void cleanDict() {
        jdbc.update("delete from dict_item where item_code like 'IT\\_%'");
        jdbc.update("delete from quotation_fee where tenant_id = 1001");
    }

    private static Map<String, Object> fee(String code, String label, String name, String amount) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("feeCode", code);
        m.put("feeLabel", label);
        m.put("feeName", name);
        m.put("amount", amount);
        m.put("feeType", 1);
        return m;
    }

    private static Map<String, Object> collection(String name, String amount) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("feeName", name);
        m.put("amount", amount);
        m.put("feeType", 2);
        return m;
    }

    private static void fee(JsonNode f, String code, String label, String name) {
        assertEquals(code, f.path("feeCode").asText(), f.toString());
        assertEquals(label, f.path("feeLabel").asText(), f.toString());
        assertEquals(name, f.path("feeName").asText(), f.toString());
    }

    @Test
    void piFees_typeAndCustomerName_otherNeedsLabel_copiedToOrder() throws Exception {
        long c = customer("FEE TYPE BUYER", "India");
        JsonNode pi = ok(createPi(quotationItemIds(quotation(c, 2, "USD", null, l("6ES7214-1AG40-0XB0", 1, "5000", "1000")))));
        long id = pi.path("id").asLong();
        JsonNode defaults = pi.path("version").path("fees");
        assertEquals(2, defaults.size(), "没有来源费用时默认两行");
        fee(defaults.get(0), "SHIPPING", "运费", "Shipping Cost");
        fee(defaults.get(1), "BANK_CHARGE", "银行手续费", "Bank Charge");

        Map<String, Object> body = saveBody(pi);
        body.put("bankAccountId", jdbc.queryForObject("select min(id) from tenant_bank_account where tenant_id = 0", Integer.class));
        body.put("fees", List.of(fee("OTHER", " ", "Packing Charge", "20")));
        assertEquals("请填写费用名称", fail(savePi(id, body)).path("message").asText());
        body.put("fees", List.of(fee("NOPE", null, "X", "20")));
        assertEquals("费用类型「NOPE」不存在，请重新选择", fail(savePi(id, body)).path("message").asText());

        body.put("fees", List.of(fee("SHIPPING", null, "Shipping Cost by DHL", "85"), fee("OTHER", "包装费", "Packing Charge", "20"),
                collection("Other Charges", "50")));
        JsonNode saved = ok(savePi(id, body)).path("version").path("fees");
        fee(saved.get(0), "SHIPPING", "运费", "Shipping Cost by DHL");
        fee(saved.get(1), "OTHER", "包装费", "Packing Charge");
        fee(saved.get(2), "", "", "Other Charges");

        // 运费类型停用后：这张 PI 原有的运费行照常能保存；没有用过的单据不能再选（spec「费用类型的维护限制」）
        jdbc.update("update dict_item set status = 0 where dict_type = 'sales_fee_type' and item_code = 'SHIPPING'");
        try {
            ok(savePi(id, body));
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("customerId", c);
            m.put("currencyCode", "USD");
            m.put("items", List.of(Map.of("productId", manualProduct("FEE-OFF"), "quantity", 1, "unitPrice", "100", "costPrice", "300")));
            m.put("fees", List.of(fee("SHIPPING", null, null, "40")));
            assertEquals("费用类型「运费」已停用，请重新选择", fail(call(json(post(SO), write(m)), admin)).path("message").asText());
        } finally {
            jdbc.update("update dict_item set status = 1 where dict_type = 'sales_fee_type' and item_code = 'SHIPPING'");
        }

        ok(send(id));
        ok(uploadSlip(id, "1155.00", LocalDate.now().toString(), admin));
        long so = ok(call(json(post(PI + "/" + id + "/convert"), "{}"), admin)).path("id").asLong();
        JsonNode orderFees = ok(call(get(SO + "/" + so), admin)).path("fees");
        fee(orderFees.get(0), "SHIPPING", "运费", "Shipping Cost by DHL");
        fee(orderFees.get(1), "OTHER", "包装费", "Packing Charge");
        fee(orderFees.get(2), "", "", "Other Charges");
    }

    @Test
    void quotationFeesCopiedToPi_withType() throws Exception {
        long c = customer("FEE COPY BUYER", "India");
        long q = quotation(c, 2, "USD", null, l("6ES7214-1AG40-0XB0", 1, "5000", "1000"));
        jdbc.update("insert into quotation_fee (tenant_id, quotation_id, fee_name, fee_code, fee_label, amount, sort_order) "
                + "values (0, ?, 'Shipping Cost by DHL', 'SHIPPING', '运费', 60, 1)", q);
        JsonNode fees = ok(createPi(quotationItemIds(q))).path("version").path("fees");
        assertEquals(1, fees.size());
        fee(fees.get(0), "SHIPPING", "运费", "Shipping Cost by DHL");
    }

    @Test
    void manualOrderFees_typed_legacyNameInferred_logUsesLabel() throws Exception {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("customerId", customer("FEE MANUAL BUYER", "US"));
        m.put("currencyCode", "USD");
        m.put("items", List.of(Map.of("productId", manualProduct("FEE-M1"), "quantity", 1, "unitPrice", "100", "costPrice", "300")));
        Map<String, Object> legacy = new LinkedHashMap<>(Map.of("feeName", "bank Cost", "amount", "30"));
        m.put("fees", List.of(fee("SHIPPING", null, null, "40"), legacy));
        JsonNode so = ok(call(json(post(SO), write(m)), admin));
        fee(so.path("fees").get(0), "SHIPPING", "运费", "Shipping Cost");
        fee(so.path("fees").get(1), "BANK_CHARGE", "银行手续费", "bank Cost");

        Map<String, Object> edit = new LinkedHashMap<>();
        edit.put("fees", List.of(fee("BANK_CHARGE", null, "Bank Charge", "35")));
        edit.put("reason", "客户改为只付手续费");
        edit.put("expectedTotal", "170");
        ok(call(json(put(SO + "/" + so.path("id").asLong() + "/fees"), write(edit)), admin));
        String log = jdbc.queryForObject("select content from sys_log where operation = '修改订单费用' order by id desc limit 1", String.class);
        // 日志写中文名，对客名称不同时括号带上（只改对客名称也算修改）
        assertTrue(log.contains("银行手续费（Bank Charge） USD 35.00") && log.contains("运费（Shipping Cost） USD 40.00"), log);
    }

    @Test
    void purchaseFees_directionFromType_otherNeedsName_legacyInferred() throws Exception {
        long c = customer("FEE PO BUYER", "India");
        long pi = sentPi(quotationItemIds(quotation(c, 2, "USD", null, l("6ES7214-1AG40-0XB0", 2, "500", "1000"))), null);
        ok(uploadSlip(pi, "2000.00", LocalDate.now().toString(), admin));
        long so = ok(call(json(post(PI + "/" + pi + "/convert"), "{}"), admin)).path("id").asLong();
        long po = generate(supplier("费用类型供应商", null), requirementIds(so), admin);
        Map<String, Object> body = poBody(po(po, admin), "500");

        Map<String, Object> otherFee = new LinkedHashMap<>(Map.of("feeCode", "OTHER_FEE", "amount", "8"));
        body.put("fees", List.of(otherFee));
        assertEquals("请填写费用名称", fail(savePo(po, body, admin)).path("message").asText());

        List<Map<String, Object>> fees = new ArrayList<>();
        fees.add(new LinkedHashMap<>(Map.of("feeCode", "SHIPPING", "amount", "30")));
        // 传了类型以类型方向为准：旧字段 feeType 写费用也按优惠算
        fees.add(new LinkedHashMap<>(Map.of("feeCode", "PLATFORM_DISCOUNT", "feeType", 1, "amount", "5")));
        fees.add(new LinkedHashMap<>(Map.of("feeCode", "OTHER_DISCOUNT", "feeName", "店铺满减", "amount", "10")));
        fees.add(new LinkedHashMap<>(Map.of("feeName", "邮费", "feeType", 1, "amount", "12")));
        body.put("fees", fees);
        ok(savePo(po, body, admin));
        JsonNode saved = po(po, admin).path("fees");
        fee(saved.get(0), "SHIPPING", "运费", "运费");
        assertEquals(1, saved.get(0).path("feeType").asInt());
        fee(saved.get(1), "PLATFORM_DISCOUNT", "平台优惠", "平台优惠");
        assertEquals(2, saved.get(1).path("feeType").asInt());
        fee(saved.get(2), "OTHER_DISCOUNT", "店铺满减", "店铺满减");
        assertEquals(2, saved.get(2).path("feeType").asInt());
        fee(saved.get(3), "SHIPPING", "运费", "运费");
        // 货款 1000 + 费用 30 + 12 − 优惠 5 − 10
        money("1027", po(po, admin).path("totalAmount"));
    }

    private int typeId(String dictType) {
        return jdbc.queryForObject("select id from dict_type where dict_type = ? and tenant_id = 0", Integer.class, dictType);
    }

    private int itemId(String dictType, String code) {
        return jdbc.queryForObject("select id from dict_item where dict_type = ? and item_code = ? and deleted_at is null", Integer.class, dictType, code);
    }

    private Map<String, Object> item(String dictType, String code, String name, String value, int status) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("dictTypeId", typeId(dictType));
        m.put("itemCode", code);
        m.put("itemName", name);
        m.put("itemValue", value);
        m.put("sortOrder", 5);
        m.put("isDefault", 0);
        m.put("status", status);
        return m;
    }

    @Test
    void dictGuards() throws Exception {
        assertEquals("请选择方向（费用或优惠）",
                fail(call(json(post(DICT), write(item("purchase_fee_type", "IT_PACK", "包装费", "", 1))), admin)).path("message").asText());
        ok(call(json(post(DICT), write(item("purchase_fee_type", "IT_PACK", "包装费", "1", 1))), admin));
        assertEquals("已有名为「运费」的费用类型",
                fail(call(json(post(DICT), write(item("sales_fee_type", "IT_SHIP", "运费", "", 1))), admin)).path("message").asText());

        int supplier = itemId("purchase_fee_type", "SUPPLIER_DISCOUNT");
        assertEquals("内置费用类型的方向不能改", fail(call(json(put(DICT + "/" + supplier),
                write(item("purchase_fee_type", "SUPPLIER_DISCOUNT", "供应商优惠", "1", 1))), admin)).path("message").asText());
        int other = itemId("sales_fee_type", "OTHER");
        assertEquals("「其他」用来手填名称，不能停用", fail(call(json(put(DICT + "/" + other),
                write(item("sales_fee_type", "OTHER", "其他", "OTHER", 0))), admin)).path("message").asText());
        assertEquals("「其他」用来手填名称，不能删除", fail(call(delete(DICT + "/" + other), admin)).path("message").asText());
        assertEquals("内置费用类型只能停用，不能删除",
                fail(call(delete(DICT + "/" + itemId("sales_fee_type", "SHIPPING")), admin)).path("message").asText());

        // 公司自己加的类型被本公司费用行用过：只能停用
        int typeId = typeId("sales_fee_type");
        jdbc.update("insert into dict_item (tenant_id, dict_type_id, dict_type, item_code, item_name, item_name_en, item_value, sort_order, is_default, status) "
                + "values (1001, ?, 'sales_fee_type', 'IT_INSURANCE', '保险费', 'Insurance', 'IT_INSURANCE', 3, 0, 1)", typeId);
        int insurance = itemId("sales_fee_type", "IT_INSURANCE");
        jdbc.update("insert into quotation_fee (tenant_id, quotation_id, fee_name, fee_code, fee_label, amount, sort_order) "
                + "values (1001, 0, 'Insurance', 'IT_INSURANCE', '保险费', 10, 1)");
        BizException e = assertThrows(BizException.class, () -> TenantContext.runAs(1001, () -> dictItemService.delete(insurance)));
        assertEquals("这个类型已被 1 行费用使用，只能停用", e.getMessage());
    }

    /** 迁移 V1.5.88 的回填 SQL（spec「历史费用行归类」的场景） */
    @Test
    void backfillRules() throws Exception {
        String[][] sales = {{"Shipping Cost by DHL", "SHIPPING", "运费"}, {" dhl ", "SHIPPING", "运费"}, {"Air Freight", "SHIPPING", "运费"},
                {"DHL Express", "SHIPPING", "运费"}, {"国际运费", "SHIPPING", "运费"}, {"Groups fee", "OTHER", "Groups fee"},
                {"TT bank charge / alibaba link(3%)", "BANK_CHARGE", "银行手续费"}, {"Packing Fee", "OTHER", "Packing Fee"}};
        for (String[] s : sales) {
            jdbc.update("insert into quotation_fee (tenant_id, quotation_id, fee_name, amount, sort_order) values (0, 0, ?, 1, 1)", s[0]);
        }
        Object[][] purchase = {{"邮费", 1, "SHIPPING", "运费"}, {"信用卡", 1, "CARD_FEE", "信用卡手续费"}, {"信用卡", 2, "CARD_DISCOUNT", "信用卡优惠"},
                {"平台", 2, "PLATFORM_DISCOUNT", "平台优惠"}, {"供应商让利", 2, "SUPPLIER_DISCOUNT", "供应商优惠"}, {"品牌：", 2, "OTHER_DISCOUNT", "品牌："},
                {"包装费", 1, "OTHER_FEE", "包装费"}};
        for (Object[] p : purchase) {
            jdbc.update("insert into purchase_order_fee (tenant_id, po_id, fee_name, fee_type, amount, sort_order) values (0, 0, ?, ?, 1, 1)", p[0], p[1]);
        }
        String sql = new String(new ClassPathResource("db/migration/V1.5.88__fee_type_dictionary.sql").getInputStream().readAllBytes(),
                StandardCharsets.UTF_8);
        for (String stmt : sql.split(";")) {
            String s = stmt.replaceAll("(?m)^--.*$", "").trim();
            if (s.startsWith("UPDATE")) {
                jdbc.update(s);
            }
        }
        for (String[] s : sales) {
            Map<String, Object> r = jdbc.queryForMap("select fee_code, fee_label, fee_name from quotation_fee where quotation_id = 0 and fee_name = ?", s[0]);
            assertEquals(s[1], r.get("fee_code"), s[0]);
            assertEquals(s[2], r.get("fee_label"), s[0]);
            assertEquals(s[0], r.get("fee_name"), "对客名称不变");
        }
        for (Object[] p : purchase) {
            Map<String, Object> r = jdbc.queryForMap("select fee_code, fee_label from purchase_order_fee where po_id = 0 and fee_name = ? and fee_type = ?", p[0], p[1]);
            assertEquals(p[2], r.get("fee_code"), String.valueOf(p[0]));
            assertEquals(p[3], r.get("fee_label"), String.valueOf(p[0]));
        }
        jdbc.update("delete from quotation_fee where quotation_id = 0");
        jdbc.update("delete from purchase_order_fee where po_id = 0");
    }
}
