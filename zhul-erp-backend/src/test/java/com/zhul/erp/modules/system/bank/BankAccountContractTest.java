package com.zhul.erp.modules.system.bank;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.support.TenantContractSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** spec system/bank-account（openspec fund-accounts）：资金账户三类、多币种、适用事业部、默认用途、脱敏、租户隔离 */
class BankAccountContractTest extends TenantContractSupport {

    private static final String API = "/api/v1/system/bank-accounts";
    private static final int TENANT_A = 99311;
    private static final int TENANT_B = 99312;

    @BeforeEach
    void setUp() {
        cleanup();
        loginAsAdmin("it_bank_admin");
    }

    @AfterEach
    void tearDown() {
        cleanup();
    }

    private void cleanup() {
        for (String t : List.of("fin_fund_account_currency", "fin_fund_account_bu", "fin_fund_account_default", "fin_fund_txn",
                "tenant_bank_account")) {
            jdbc.update("delete from " + t + " where tenant_id in (?, ?)", TENANT_A, TENANT_B);
        }
    }

    private static Map<String, Object> company(List<String> currencies, String bank, String no) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("category", 3);
        m.put("currencyCodes", currencies);
        m.put("bankName", bank);
        m.put("accountName", "Fuzhou Fouwell Technology Co., Ltd.");
        m.put("accountNo", no);
        m.put("swiftCode", "CHASSGSGXXX");
        m.put("country", "Singapore");
        return m;
    }

    @Test
    void multiCurrencyAccount_listMasked_optionsFull_tenantIsolated() throws Exception {
        String a = token("it_bank_admin", TENANT_A);
        Map<String, Object> body = company(List.of("USD", "EUR"), "JPMorgan Chase Bank N.A., Singapore Branch", "10141740757803");
        body.put("receiveMethods", List.of("TT"));
        JsonNode acc = ok(call(json(post(API), write(body)), a));
        assertEquals(2, acc.path("currencies").size(), "一个账户两个币种");
        assertEquals("TT", acc.path("receiveMethods").get(0).asText());
        assertEquals(3, acc.path("category").asInt());

        JsonNode list = ok(call(get(API), a));
        assertEquals("****7803", list.get(0).path("accountNoMasked").asText());
        assertTrue(list.get(0).path("accountNo").isMissingNode() || list.get(0).path("accountNo").isNull(), "列表不返回完整账号");
        assertEquals("10141740757803", ok(call(get(API + "/options"), a)).get(0).path("accountNo").asText(), "单据选项含完整账号");
        assertEquals(0, ok(call(get(API), token("it_bank_admin", TENANT_B))).size(), "租户隔离");
    }

    @Test
    void sameMethodCurrency_onlyOneDefault() throws Exception {
        String a = token("it_bank_admin", TENANT_A);
        Map<String, Object> first = company(List.of("USD"), "JPMorgan", "10141740757803");
        first.put("receiveMethods", List.of("TT"));
        ok(call(json(post(API), write(first)), a));
        Map<String, Object> second = company(List.of("USD", "CNY"), "Citibank", "6012342216");
        second.put("receiveMethods", List.of("TT"));
        assertTrue(fail(call(json(post(API), write(second)), a)).path("message").asText().contains("已由「JPMorgan"),
                "同一付款方式、同币种只能有一个默认账户");
        second.put("currencyCodes", List.of("CNY"));
        assertEquals("TT", ok(call(json(post(API), write(second)), a)).path("receiveMethods").get(0).asText(), "不同币种可以各有默认");
    }

    @Test
    void platformAccount_aliasRequired_defaultForPlatformMethod() throws Exception {
        String a = token("it_bank_admin", TENANT_A);
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("category", 1);
        p.put("currencyCodes", List.of("USD"));
        p.put("platformMethod", "ALIBABA_TA");
        p.put("receiveMethods", List.of("ALIBABA_TA"));
        assertEquals("请填写平台账户的名称，如「阿里巴巴」", fail(call(json(post(API), write(p)), a)).path("message").asText());
        p.put("alias", "阿里巴巴");
        JsonNode plat = ok(call(json(post(API), write(p)), a));
        assertEquals("阿里巴巴", plat.path("label").asText());
        assertEquals(4, plat.path("payChannel").asInt(), "平台账户的渠道为平台");
        assertEquals(1, ok(call(get(API + "/options"), a)).size(), "平台账户在单据选项里");

        Map<String, Object> bad = company(List.of("USD"), "中国银行", "591912346621");
        bad.put("payChannel", 2);
        assertEquals("支付宝、微信账户只能是个人账户", fail(call(json(post(API), write(bad)), a)).path("message").asText());
    }

    @Test
    void payScenarios_checkedAgainstCategoryAndChannel() throws Exception {
        String a = token("it_bank_admin", TENANT_A);
        Map<String, Object> corp = company(List.of("CNY"), "兴业银行", "117010100100123456");
        corp.put("payScenarios", List.of("PRIV_ALIPAY"));
        assertTrue(fail(call(json(post(API), write(corp)), a)).path("message").asText().contains("只能设在同渠道的个人账户"));
        corp.put("payScenarios", List.of("CORP", "REIMBURSE", "FX_IN"));
        assertEquals(3, ok(call(json(post(API), write(corp)), a)).path("payScenarios").size());

        Map<String, Object> alipay = new LinkedHashMap<>();
        alipay.put("category", 2);
        alipay.put("payChannel", 2);
        alipay.put("currencyCodes", List.of("CNY"));
        alipay.put("accountName", "张总");
        alipay.put("accountNo", "13800000000");
        alipay.put("payScenarios", List.of("REIMBURSE"));
        assertEquals("「报销」只能设在银行卡账户", fail(call(json(post(API), write(alipay)), a)).path("message").asText());
        alipay.put("payScenarios", List.of("PRIV_ALIPAY"));
        JsonNode ok = ok(call(json(post(API), write(alipay)), a));
        assertEquals("支付宝", ok.path("bankName").asText());
        assertEquals(2, ok.path("accountType").asInt(), "个人账户按对私记");
    }

    @Test
    void disableClearsDefaults_currencyWithOpeningCannotBeRemoved() throws Exception {
        String a = token("it_bank_admin", TENANT_A);
        Map<String, Object> body = company(List.of("USD", "CNY"), "JPMorgan", "10141740757803");
        body.put("receiveMethods", List.of("TT"));
        int id = ok(call(json(post(API), write(body)), a)).path("id").asInt();
        jdbc.update("update fin_fund_account_currency set opening_balance = 100 where account_id = ? and currency_code = 'CNY'", id);
        body.put("currencyCodes", List.of("USD"));
        assertEquals("CNY 已有期初余额或流水，不能去掉这个币种", fail(call(json(put(API + "/" + id), write(body)), a)).path("message").asText());

        ok(call(put(API + "/" + id + "/enabled").param("enabled", "false"), a));
        JsonNode row = ok(call(get(API), a)).get(0);
        assertFalse(row.path("enabled").asBoolean());
        assertEquals(0, row.path("receiveMethods").size(), "停用时默认用途一并清除");
    }
}
