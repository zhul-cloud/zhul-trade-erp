package com.zhul.erp.modules.finance;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.modules.sales.SalesContractSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** 工资管理契约测试公共部分：两个事业部、只看其中一个的合伙人、虚构的职级与员工（平台租户 0） */
abstract class PayrollContractSupport extends SalesContractSupport {

    protected static final String PAY = "/api/v1/finance/payroll";
    protected static final String ACCOUNT = "6200000000001234";
    protected static final long PARTNER = 99000043L;
    protected static final String PARTNER_ROLE = "IT_PAY_PTNR";
    private static final String[] TABLES = {"pay_sheet_order", "pay_setting", "pay_sheet_line", "pay_sheet", "pay_position", "pay_employee", "pay_commission_tier",
            "pay_commission_rule", "pay_grade"};

    protected int unitA;
    protected int unitB;

    @BeforeEach
    void setUpPayroll() {
        cleanupPayroll();
        unitA = unit("IT-工资-事业部甲");
        unitB = unit("IT-工资-事业部乙");
    }

    @AfterEach
    void cleanupPayroll() {
        for (String t : TABLES) {
            jdbc.update("delete from " + t + " where tenant_id = 0");
        }
        jdbc.update("delete from role_org where role_code = ?", PARTNER_ROLE);
        jdbc.update("delete from role_resource where role_code = ?", PARTNER_ROLE);
        jdbc.update("delete from role where code = ?", PARTNER_ROLE);
        jdbc.update("delete from account where id = ?", PARTNER);
        jdbc.update("delete from user_basic where id = ?", PARTNER);
        jdbc.update("delete from department where tenant_id = 0 and name like 'IT-%'");
    }

    private int unit(String name) {
        jdbc.update("insert into department (tenant_id, pid, name, level, status, is_business_unit, bu_start_month) "
                + "values (0, 0, ?, 1, 1, 1, '2026-01-01')", name);
        int id = jdbc.queryForObject("select max(id) from department where tenant_id = 0", Integer.class);
        jdbc.update("update department set code = ? where id = ?", "DP" + id, id);
        return id;
    }

    /** 事业部乙的合伙人：有工资管理的全部按钮，数据范围只有事业部乙 */
    protected String partnerOfB() {
        jdbc.update("insert into role (tenant_id, code, name, permission_scope, status, workbench_template) "
                + "values (0, ?, '合伙人', 2, 1, 'boss')", PARTNER_ROLE);
        jdbc.update("insert into role_org (role_code, org_code) values (?, ?)", PARTNER_ROLE, "DP" + unitB);
        jdbc.update("insert into role_resource (role_code, resource_id, resource_code) select ?, id, code from resource "
                + "where id in (100142, 110274, 110275, 110276)", PARTNER_ROLE);
        jdbc.update("insert into user_basic (id, tenant_id, name, username, role_code, dept_id, status) "
                + "values (?, 0, '陈合伙人', 'it_pay_partner', ?, ?, 1)", PARTNER, PARTNER_ROLE, unitB);
        jdbc.update("insert into account (id, tenant_id, user_id, username, admin_flag) values (?, 0, ?, 'it_pay_partner', 0)", PARTNER, PARTNER);
        return token("it_pay_partner");
    }

    protected static String fails(JsonNode res) {
        assertTrue(res.path("code").asInt(-1) != 0, "应当失败：" + res);
        return res.path("message").asText();
    }

    protected static Map<String, Object> grade(String code, String base, String overtime, String secrecy, String attendance, String cap) {
        Map<String, Object> m = new HashMap<>();
        m.put("code", code);
        m.put("name", "示例职务");
        m.put("track", 1);
        m.put("baseWage", base);
        m.put("overtimeAllowance", overtime);
        m.put("secrecyWage", secrecy);
        m.put("fullAttendance", attendance);
        m.put("performanceCap", cap);
        return m;
    }

    /** 建一个职级（月工资 4,200：基本 3000、加班 600、保密 400、全勤 200，没有绩效） */
    protected long gradeId(String code) throws Exception {
        return ok(call(json(post(PAY + "/grades"), write(grade(code, "3000", "600", "400", "200", "0"))), admin)).path("id").asLong();
    }

    protected static Map<String, Object> position(Integer unit, long gradeId, int mode, String fixed) {
        Map<String, Object> m = new HashMap<>();
        m.put("businessUnitId", unit);
        m.put("gradeId", gradeId);
        m.put("payMode", mode);
        m.put("fixedWage", fixed);
        m.put("startMonth", "2026-01");
        return m;
    }

    @SafeVarargs
    protected static Map<String, Object> employee(String name, Long userId, Map<String, Object>... positions) {
        Map<String, Object> m = new HashMap<>();
        m.put("name", name);
        m.put("userId", userId);
        m.put("employmentType", 1);
        m.put("hireDate", "2026-01-01");
        m.put("payeeChannel", 3);
        m.put("payeeName", name);
        m.put("payeeAccount", ACCOUNT);
        m.put("payeeBank", "示例银行");
        m.put("positions", new ArrayList<>(Arrays.asList(positions)));
        return m;
    }

    protected static Map<String, Object> tier(String from, String to, String full) {
        Map<String, Object> m = new HashMap<>();
        m.put("salesFrom", from);
        m.put("salesTo", to);
        m.put("fullRate", full);
        m.put("partRate", full);
        return m;
    }

    /** 门槛 20%，低于时全职减 0.4%、兼职减 0.8% */
    @SafeVarargs
    protected final JsonNode saveRule(String quarter, Map<String, Object>... tiers) throws Exception {
        return call(json(post(PAY + "/commission-rules"), write(Map.of("startQuarter", quarter, "marginThreshold", "0.2",
                "fullCut", "0.004", "partCut", "0.008", "tiers", List.of(tiers)))), admin);
    }
}
