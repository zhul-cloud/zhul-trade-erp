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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** spec system/bank-account（openspec fund-accounts）：资金账户三类、多币种、适用事业部、默认用途、脱敏、租户隔离 */
class BankAccountContractTest extends TenantContractSupport {

    private static final String API = "/api/v1/system/bank-accounts";
    private static final int TENANT_A = 99311;
    private static final int TENANT_B = 99312;

    @org.springframework.beans.factory.annotation.Autowired
    private com.zhul.erp.modules.system.service.BankAccountService bankAccounts;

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
                "tenant_bank_account", "department")) {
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
    void allUnitsAccount_isFallback_specificUnitAccountWins() throws Exception {
        // BUS-119：阿里巴巴适用全部事业部，制造网事业部的银行转账美元仍由 XT 指定，PI 带出 XT
        jdbc.update("insert into department (tenant_id, pid, name, level, status, is_business_unit) values (?, 0, '阿里国际站', 1, 1, 1)", TENANT_A);
        jdbc.update("insert into department (tenant_id, pid, name, level, status, is_business_unit) values (?, 0, '中国制造网', 1, 1, 1)", TENANT_A);
        int ali = jdbc.queryForObject("select min(id) from department where tenant_id = ?", Integer.class, TENANT_A);
        int mic = jdbc.queryForObject("select max(id) from department where tenant_id = ?", Integer.class, TENANT_A);
        String a = token("it_bank_admin", TENANT_A);
        // 先建「全部事业部」的账户，编号更小：原来按编号取最小，会抢走制造网事业部的默认
        Map<String, Object> all = company(List.of("USD"), "JPMorgan Chase Bank N.A., Singapore Branch", "10141740757803");
        all.put("receiveMethods", List.of("TT"));
        int allId = ok(call(json(post(API), write(all)), a)).path("id").asInt();
        Map<String, Object> xt = company(List.of("USD"), "DBS Bank (Hong Kong) Limited", "100123458318");
        xt.put("businessUnitIds", List.of(mic));
        xt.put("receiveMethods", List.of("TT"));
        int xtId = ok(call(json(post(API), write(xt)), a)).path("id").asInt();

        Map<String, Object> other = company(List.of("USD"), "Citibank", "6012342216");
        other.put("receiveMethods", List.of("TT"));
        assertTrue(fail(call(json(post(API), write(other)), a)).path("message").asText().contains("全部事业部"),
                "两个「全部事业部」账户仍然冲突");
        other.put("businessUnitIds", List.of(mic));
        assertTrue(fail(call(json(post(API), write(other)), a)).path("message").asText().contains("已由「DBS"),
                "指定的事业部重叠仍然冲突");

        Integer[] picked = new Integer[2];
        com.zhul.erp.framework.tenant.TenantContext.runAs(TENANT_A, () -> {
            picked[0] = bankAccounts.receiveDefault("TT", "USD", mic).getId();
            picked[1] = bankAccounts.receiveDefault("TT", "USD", ali).getId();
        });
        assertEquals(xtId, picked[0], "指定了该事业部的账户优先");
        assertEquals(allId, picked[1], "其他事业部用「全部事业部」的账户兜底");
    }

    @Test
    void payDefault_perBusinessUnit() throws Exception {
        // BUS-123：兴业个人卡是阿里国际站的私对私付款卡、招行个人卡是制造网的，两个事业部各设默认不冲突
        jdbc.update("insert into department (tenant_id, pid, name, level, status, is_business_unit) values (?, 0, '阿里国际站', 1, 1, 1)", TENANT_A);
        jdbc.update("insert into department (tenant_id, pid, name, level, status, is_business_unit) values (?, 0, '中国制造网', 1, 1, 1)", TENANT_A);
        int ali = jdbc.queryForObject("select min(id) from department where tenant_id = ?", Integer.class, TENANT_A);
        int mic = jdbc.queryForObject("select max(id) from department where tenant_id = ?", Integer.class, TENANT_A);
        String a = token("it_bank_admin", TENANT_A);
        Map<String, Object> cib = personalCard("兴业银行", "622908123456789012", List.of(ali));
        int cibId = ok(call(json(post(API), write(cib)), a)).path("id").asInt();
        Map<String, Object> cmb = personalCard("招商银行", "621483123456789012", List.of(mic));
        int cmbId = ok(call(json(post(API), write(cmb)), a)).path("id").asInt();

        Map<String, Object> dup = personalCard("建设银行", "621700123456789012", List.of(mic));
        assertEquals("「私对私 · 银行卡」（中国制造网）已由「招商银行 · 张总 ****9012」设为默认",
                fail(call(json(post(API), write(dup)), a)).path("message").asText(), "同一事业部仍只能有一个默认");
        dup.put("businessUnitIds", List.of());
        int allId = ok(call(json(post(API), write(dup)), a)).path("id").asInt();

        Integer[] picked = new Integer[3];
        com.zhul.erp.framework.tenant.TenantContext.runAs(TENANT_A, () -> {
            picked[0] = bankAccounts.payDefault("PRIV_BANK", ali).getId();
            picked[1] = bankAccounts.payDefault("PRIV_BANK", mic).getId();
            picked[2] = bankAccounts.payDefault("PRIV_BANK", null).getId();
        });
        assertEquals(cibId, picked[0]);
        assertEquals(cmbId, picked[1]);
        assertEquals(allId, picked[2], "不知道事业部时用「全部事业部」的默认");
    }

    @Test
    void delete_onlyUnusedAccounts() throws Exception {
        // BUS-122：没用过的账户可以删除（标为已删除，不再显示）；有期初或单据的只能停用
        String a = token("it_bank_admin", TENANT_A);
        int unused = ok(call(json(post(API), write(company(List.of("CNY"), "工商银行", "6222021234567890"))), a)).path("id").asInt();
        int opened = ok(call(json(post(API), write(company(List.of("CNY"), "农业银行", "6228481234567890"))), a)).path("id").asInt();
        jdbc.update("update fin_fund_account_currency set opening_balance = 100 where account_id = ?", opened);

        ok(call(delete(API + "/" + unused), a));
        JsonNode list = ok(call(get(API), a));
        assertEquals(1, list.size(), "删除的账户不再显示");
        assertEquals(2, jdbc.queryForObject("select status from tenant_bank_account where id = ?", Integer.class, unused),
                "只标为已删除，不物理删除");
        assertEquals("资金账户不存在", fail(call(delete(API + "/" + unused), a)).path("message").asText());
        assertEquals("这个账户已被期初余额用过，不能删除，可以停用", fail(call(delete(API + "/" + opened), a)).path("message").asText());
    }

    private static Map<String, Object> personalCard(String bank, String no, List<Integer> units) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("category", 2);
        m.put("payChannel", 1);
        m.put("currencyCodes", List.of("CNY"));
        m.put("bankName", bank);
        m.put("accountName", "张总");
        m.put("accountNo", no);
        m.put("businessUnitIds", units);
        m.put("payScenarios", List.of("PRIV_BANK"));
        return m;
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
