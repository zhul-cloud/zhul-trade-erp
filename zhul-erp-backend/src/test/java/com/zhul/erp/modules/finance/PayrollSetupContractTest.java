package com.zhul.erp.modules.finance;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** spec finance/payroll「薪资档案」「工资保密」、finance/sales-commission「职级表」「提成规则」；数字均为虚构 */
class PayrollSetupContractTest extends PayrollContractSupport {

    @Test
    void gradeTotalsAndDelete() throws Exception {
        JsonNode g = ok(call(json(post(PAY + "/grades"), write(grade("P1", "3000", "600", "400", "200", "800"))), admin));
        assertEquals(0, g.path("fixedWage").decimalValue().compareTo(new java.math.BigDecimal("4000")));
        assertEquals(0, g.path("maxWage").decimalValue().compareTo(new java.math.BigDecimal("5000")));
        assertTrue(fails(call(json(post(PAY + "/grades"), write(grade("P1", "1", "0", "0", "0", "0"))), admin)).contains("已存在"));

        long id = g.path("id").asLong();
        long emp = ok(call(json(post(PAY + "/employees"), write(employee("张三", null, position(unitA, id, 1, null)))), admin)).path("id").asLong();
        assertTrue(emp > 0);
        assertTrue(fails(call(delete(PAY + "/grades/" + id), admin)).contains("可以停用"));
        long unused = gradeId("P9");
        ok(call(delete(PAY + "/grades/" + unused), admin));
        assertEquals(1, ok(call(get(PAY + "/grades"), admin)).size());
    }

    /** 按代码字母分组、组内从高到低，与通道无关；停用的排最后 */
    @Test
    void gradesFromHighToLow() throws Exception {
        for (String code : List.of("P0", "P1", "T1", "M3", "P10", "M6", "M5")) {
            Map<String, Object> g = grade(code, "0", "0", "0", "0", "0");
            g.put("track", "M3".equals(code) ? 2 : 1);
            g.put("status", "P10".equals(code) ? 0 : 1);
            ok(call(json(post(PAY + "/grades"), write(g)), admin));
        }
        List<String> codes = new java.util.ArrayList<>();
        ok(call(get(PAY + "/grades"), admin)).forEach(g -> codes.add(g.path("code").asText()));
        assertEquals(List.of("M6", "M5", "M3", "P1", "P0", "T1", "P10"), codes);
    }

    @Test
    void performanceLine() throws Exception {
        assertEquals(0, new java.math.BigDecimal("0.75").compareTo(ok(call(get(PAY + "/settings"), admin)).path("performanceLine").decimalValue()));
        assertTrue(fails(call(json(put(PAY + "/settings"), write(Map.of("performanceLine", "0"))), admin)).contains("大于 0"));
        assertTrue(fails(call(json(put(PAY + "/settings"), write(Map.of("performanceLine", "1.01"))), admin)).contains("100%"));
        for (String v : List.of("1", "0.8")) {
            assertEquals(0, new java.math.BigDecimal(v).compareTo(ok(call(json(put(PAY + "/settings"),
                    write(Map.of("performanceLine", v))), admin)).path("performanceLine").decimalValue()));
        }
        String partner = partnerOfB();
        jdbc.update("delete from role_resource where role_code = ? and resource_id = 110276", PARTNER_ROLE);
        assertEquals(403, perform(json(put(PAY + "/settings"), write(Map.of("performanceLine", "0.5"))), partner).getStatus());
    }

    @Test
    void commissionRuleVersions() throws Exception {
        assertTrue(fails(saveRule("2026Q4", tier("0", "500000", "0"), tier("800000", null, "0.02"))).contains("50 万至 80 万"));
        ok(saveRule("2026Q4", tier("0", "200000", "0"), tier("200000", null, "0.01")));
        ok(saveRule("2027Q1", tier("0", null, "0.02")));
        // 同一季度再存一次是替换
        ok(saveRule("2026Q4", tier("0", null, "0.03")));
        JsonNode rules = ok(call(get(PAY + "/commission-rules"), admin));
        assertEquals(2, rules.size());
        assertEquals("2027Q1", rules.get(0).path("startQuarter").asText());
        assertEquals(1, rules.get(1).path("tiers").size());
    }

    @Test
    void accountNumberNeverReturnedOrLogged() throws Exception {
        long g = gradeId("M3");
        String body = write(employee("王五", null, position(unitA, g, 2, "2000"), position(unitB, g, 2, "1000")));
        String created = perform(json(post(PAY + "/employees"), body), admin).getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
        assertFalse(created.contains(ACCOUNT), created);
        assertTrue(created.contains("**** 1234"), created);
        String list = perform(get(PAY + "/employees"), admin).getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
        assertFalse(list.contains(ACCOUNT));
        String stored = jdbc.queryForObject("select payee_account from pay_employee where tenant_id = 0", String.class);
        assertFalse(stored.contains(ACCOUNT));
        assertEquals(0, jdbc.queryForObject("select count(*) from sys_log where content like ?",
                Integer.class, "%" + ACCOUNT + "%"));

        // 不填账号保存，原账号不变
        long id = jdbc.queryForObject("select id from pay_employee where tenant_id = 0", Long.class);
        JsonNode e = ok(call(get(PAY + "/employees/" + id), admin));
        Map<String, Object> again = employee("王五", null, position(unitA, g, 2, "2500"));
        again.remove("payeeAccount");
        ((Map<String, Object>) ((List<?>) again.get("positions")).get(0)).put("id", e.path("positions").get(0).path("id").asLong());
        JsonNode saved = ok(call(json(put(PAY + "/employees/" + id), write(again)), admin));
        assertEquals(1, saved.path("positions").size());
        assertEquals(stored, jdbc.queryForObject("select payee_account from pay_employee where id = ?", String.class, id));
    }

    @Test
    void employeeRules() throws Exception {
        long g = gradeId("P1");
        Map<String, Object> noUser = position(unitA, g, 1, null);
        noUser.put("commissionEnabled", true);
        assertTrue(fails(call(json(post(PAY + "/employees"), write(employee("张三", null, noUser))), admin)).contains("不能参与提成"));
        assertTrue(fails(call(json(post(PAY + "/employees"), write(employee("张三", null, position(unitA, g, 1, null),
                position(unitA, g, 2, "100")))), admin)).contains("只能有一个岗位"));
        assertTrue(fails(call(json(post(PAY + "/employees"), write(employee("张三", null, position(unitA, g, 2, null)))), admin))
                .contains("每月合计"));
        ok(call(json(post(PAY + "/employees"), write(employee("张三", ADMIN_USER, position(unitA, g, 1, null)))), admin));
        assertTrue(fails(call(json(post(PAY + "/employees"), write(employee("李四", ADMIN_USER, position(unitA, g, 1, null)))), admin))
                .contains("已关联其他薪资档案"));
    }

    @Test
    void partnerSeesOwnUnitOnly() throws Exception {
        long g = gradeId("M3");
        long both = ok(call(json(post(PAY + "/employees"), write(employee("王五", null, position(unitA, g, 2, "2000"),
                position(unitB, g, 2, "1000")))), admin)).path("id").asLong();
        long onlyA = ok(call(json(post(PAY + "/employees"), write(employee("赵六", null, position(unitA, g, 2, "3000")))), admin))
                .path("id").asLong();
        ok(call(json(post(PAY + "/employees"), write(employee("钱七", null, position(null, g, 2, "4000")))), admin));
        String partner = partnerOfB();
        JsonNode list = ok(call(get(PAY + "/employees"), partner));
        assertEquals(1, list.size());
        assertEquals(1, list.get(0).path("positions").size());
        assertEquals(unitB, list.get(0).path("positions").get(0).path("businessUnitId").asInt());
        assertTrue(fails(call(get(PAY + "/employees/" + onlyA), partner)).contains("无权查看"));
        assertTrue(fails(call(json(put(PAY + "/employees/" + both), write(employee("王五", null, position(unitA, g, 2, "9")))), partner))
                .contains("无权维护"));

        // 合伙人改自己事业部的岗位，不影响另一个事业部的
        Map<String, Object> mine = position(unitB, g, 2, "1500");
        mine.put("id", list.get(0).path("positions").get(0).path("id").asLong());
        ok(call(json(put(PAY + "/employees/" + both), write(employee("王五", null, mine))), partner));
        assertEquals(2, ok(call(get(PAY + "/employees/" + both), admin)).path("positions").size());

        // 没有菜单权限
        jdbc.update("delete from role_resource where role_code = ? and resource_id = 100142", PARTNER_ROLE);
        assertEquals(403, perform(get(PAY + "/employees"), partner).getStatus());
        assertEquals(403, perform(get(PAY + "/grades"), partner).getStatus());
    }
}
