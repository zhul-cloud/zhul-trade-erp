package com.zhul.erp.modules.system;

import com.fasterxml.jackson.databind.JsonNode;
import com.zhul.erp.modules.inquiry.InquiryContractSupport;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * spec system/navigation：按部门分组的侧边栏、调整后权限不变；inquiry/sourcing-quote「兼职采购账号」。
 * 侧边栏口径同前端 toProLayoutMenu：菜单树去掉按钮与隐藏节点，只保留 /api/v1/auth/menus 里的路径。
 */
class NavigationContractTest extends InquiryContractSupport {

    private Map<String, List<String>> sidebar(String token) throws Exception {
        Set<String> allowed = new HashSet<>();
        ok(call(get("/api/v1/auth/menus"), token)).forEach(n -> allowed.add(n.asText()));
        List<JsonNode> roots = new ArrayList<>();
        ok(call(get("/api/v1/system/menus"), token)).forEach(roots::add);
        Map<String, List<String>> out = new LinkedHashMap<>();
        for (JsonNode g : visible(roots, allowed)) {
            List<String> children = new ArrayList<>();
            List<JsonNode> kids = new ArrayList<>();
            g.path("children").forEach(kids::add);
            visible(kids, allowed).forEach(c -> children.add(c.path("name").asText()));
            out.put(g.path("name").asText(), children);
        }
        return out;
    }

    private static List<JsonNode> visible(List<JsonNode> nodes, Set<String> allowed) {
        return nodes.stream()
                .filter(n -> n.path("type").asInt() != 3 && n.path("isHidden").asInt() != 1 && allowed.contains(n.path("path").asText()))
                .sorted((a, b) -> Integer.compare(a.path("sort").asInt(), b.path("sort").asInt()))
                .toList();
    }

    @Test
    void partTimerSeesOnlyWorkbenchAndMyQuotes() throws Exception {
        String pt = token("it_wang");
        assertEquals(Map.of("工作台", List.of(), "采购管理", List.of("我的询价")), sidebar(pt), "兼职看板并入工作台的采购员看板");
        assertEquals(403, perform(json(post("/api/v1/inquiry/customer-inquiries/page"), "{}"), pt).getStatus(), "兼职采购不能访问询盘单");
    }

    @Test
    void salesAndBuyerKeepTheirPagesUnderDepartmentGroups() throws Exception {
        loginWithResources("it_nav_sales", 100001, 100053, 100051, 100073, 100078, 100079, 100056);
        Map<String, List<String>> sales = sidebar(token("it_nav_sales"));
        assertEquals(List.of("工作台", "销售管理", "采购管理"), new ArrayList<>(sales.keySet()));
        assertEquals(List.of("商机管理", "询盘管理", "报价管理", "形式发票", "销售订单"), sales.get("销售管理"));
        assertEquals(List.of("询价记录"), sales.get("采购管理"));
        assertEquals(200, perform(json(post("/api/v1/inquiry/customer-inquiries/page"), "{}"), token("it_nav_sales")).getStatus(), "调整后仍能访问");

        loginWithResources("it_nav_buyer", 100055, 100056, 100087, 100088, 100089, 100062);
        assertEquals(Map.of("采购管理", List.of("我的询价", "询价记录", "采购需求", "采购订单", "发货跟踪", "供应商库")), sidebar(token("it_nav_buyer")));
    }

    @Test
    void builtInWarehouseRoleSeesOnlyWorkbenchAndWarehouse() throws Exception {
        jdbc.update("insert into user_basic (id, tenant_id, name, username, role_code, status) values (99000042, 0, '仓库', 'it_nav_wh', 'ROLE_WH', 1)");
        jdbc.update("insert into account (id, tenant_id, user_id, username, admin_flag) values (99000042, 0, 99000042, 'it_nav_wh', 0)");
        try {
            Map<String, List<String>> wh = sidebar(token("it_nav_wh"));
            assertEquals(List.of("工作台", "仓库管理", "财务管理", "运营管理"), new ArrayList<>(wh.keySet()));
            assertEquals(List.of("素材管理"), wh.get("运营管理"), "验货和拍摄时参考素材");
            assertEquals(List.of("报销管理"), wh.get("财务管理"), "仓库垫付国内快递运费，要提交报销");
            assertEquals(List.of("采购入库", "销售出库", "退货入库", "其他出库", "库存查询", "库存流水", "库存台账", "实拍任务"), wh.get("仓库管理"),
                    "仓库档案只给租户管理员");
        } finally {
            jdbc.update("delete from account where id = 99000042");
            jdbc.update("delete from user_basic where id = 99000042");
        }
    }

    @Test
    void adminSeesDepartmentGroupsWithoutPlaceholders() throws Exception {
        loginAsAdmin("it_nav_admin");
        Map<String, List<String>> all = sidebar(token("it_nav_admin"));
        assertEquals(List.of("工作台", "销售管理", "采购管理", "供应链管理", "仓库管理", "物流管理", "财务管理", "商品管理", "运营管理", "统计分析", "业务设置",
                "系统管理", "租户管理"), new ArrayList<>(all.keySet()));
        assertEquals(List.of("商品档案", "品牌管理", "品类管理", "系列管理"), all.get("商品管理"), "商品管理只放基础资料");
        assertEquals(List.of("供应链跟进", "覆盖矩阵"), all.get("供应链管理"));
        assertEquals(List.of("商品候选", "资料任务", "营销任务", "视频任务", "发品任务", "发品设置", "收录任务", "素材管理", "站点管理"), all.get("运营管理"), "运营人员处理的任务");
        assertEquals(List.of("销售统计", "询价统计", "砍价统计", "利润统计", "经营统计", "商机统计"), all.get("统计分析"), "只读统计统一在这里");
        assertEquals(List.of("客户跟进", "每日复盘", "线索管理", "商机管理", "客户管理", "询盘管理", "报价管理", "形式发票", "销售订单", "交付跟进", "销售退货", "售后管理"), all.get("销售管理"));
        assertEquals(List.of("询价分配", "我的询价", "询价记录", "采购需求", "采购订单", "发货跟踪", "采购退货", "供应商库"), all.get("采购管理"));
        assertEquals(List.of("采购入库", "销售出库", "退货入库", "其他出库", "库存查询", "库存流水", "库存台账", "仓库档案", "实拍任务"), all.get("仓库管理"));
        assertEquals(List.of("出运管理", "运费账单", "货代管理"), all.get("物流管理"));
        assertEquals(List.of("应收管理", "收款管理", "退款管理", "余额管理", "结汇管理", "资金余额", "转账管理", "应付管理", "付款管理", "报销管理", "费用管理", "工资管理", "兼职结算", "其他收入",
                "成本调整", "库存月结", "业务凭证"), all.get("财务管理"));
        assertEquals(List.of("定价策略", "汇率设置", "资金账户", "单据模板", "编号规则", "快递时效", "AI 设置", "国家资料", "通知接收人"), all.get("业务设置"));
        assertEquals(List.of("用户管理", "角色管理", "部门管理", "岗位管理", "菜单管理", "字典管理", "系统设置", "操作日志", "登录日志"), all.get("系统管理"));
        assertEquals(List.of("租户列表", "套餐管理"), all.get("租户管理"));
    }

    @Test
    void warehouseAndLogisticsHaveDistinctSort() throws Exception {
        loginAsAdmin("it_nav_sort");
        Map<String, Integer> sort = new HashMap<>();
        ok(call(get("/api/v1/system/menus"), token("it_nav_sort")))
                .forEach(n -> sort.put(n.path("name").asText(), n.path("sort").asInt()));
        assertTrue(sort.get("仓库管理") < sort.get("物流管理"), "一级菜单排序号不重复，物流管理排在仓库管理之后");
    }
}
