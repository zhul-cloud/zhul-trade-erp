package com.zhul.erp.modules.system;

import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.system.dto.UserOptionVO;
import com.zhul.erp.modules.system.service.UserService;
import com.zhul.erp.modules.system.support.UserDuty;
import com.zhul.erp.support.IntegrationTestBase;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** openspec feedback-1217：业务员下拉只列能建销售订单的人，采购员下拉只列能下采购单的人 */
class UserDutyOptionsContractTest extends IntegrationTestBase {

    private static final int TENANT = 99000064;
    private static final int OTHER_TENANT = 99000065;
    private static final int RES_SALES = 110185;
    private static final int RES_PURCHASE = 110189;

    @Autowired private UserService userService;

    @BeforeEach
    void users() {
        cleanup();
        role("ITDUTY_S", RES_SALES);
        role("ITDUTY_P", RES_PURCHASE);
        role("ITDUTY_B", RES_SALES, RES_PURCHASE);
        user(1, TENANT, "业务甲", "ITDUTY_S", 1);
        user(2, TENANT, "采购乙", "ITDUTY_P", 1);
        user(3, TENANT, "主管丙", "ITDUTY_B", 1);
        user(4, TENANT, "仓库丁", "ITDUTY_N", 1);
        user(5, TENANT, "停用戊", "ITDUTY_S", 0);
        user(6, OTHER_TENANT, "别家己", "ITDUTY_B", 1);
        TenantContext.setTenantId(TENANT);
    }

    @AfterEach
    void cleanup() {
        TenantContext.clear();
        jdbc.update("delete from purchase_order where tenant_id = ?", TENANT);
        jdbc.update("delete from customer where tenant_id = ?", TENANT);
        jdbc.update("delete from user_basic where tenant_id in (?, ?)", TENANT, OTHER_TENANT);
        jdbc.update("delete from role_resource where role_code like 'ITDUTY_%'");
    }

    private void role(String code, int... resources) {
        for (int r : resources) {
            jdbc.update("insert into role_resource (role_code, resource_id, resource_code) values (?, ?, '')", code, r);
        }
    }

    private void user(int no, int tenant, String name, String role, int status) {
        jdbc.update("insert into user_basic (id, tenant_id, name, username, role_code, status) values (?, ?, ?, ?, ?, ?)",
                99000640 + no, tenant, name, "it_duty_" + no, role, status);
    }

    private Set<String> names(UserDuty duty, Integer status, boolean history) {
        List<UserOptionVO> list = userService.listUserOptions(null, status, null, duty, history);
        return list.stream().map(UserOptionVO::getName).collect(Collectors.toSet());
    }

    @Test
    void assignmentListsOnlyEnabledPeopleOnDuty() {
        assertEquals(Set.of("业务甲", "主管丙"), names(UserDuty.SALES, 1, false));
        assertEquals(Set.of("采购乙", "主管丙"), names(UserDuty.PURCHASE, 1, false));
        assertEquals(Set.of("业务甲", "采购乙", "主管丙", "仓库丁"), names(null, 1, false), "不传职责时仍是全部用户");
    }

    @Test
    void filterKeepsPeopleWithExistingDocuments() {
        jdbc.update("insert into customer (tenant_id, name, owner_id) values (?, 'IT Duty Customer', ?)", TENANT, 99000644);
        jdbc.update("insert into customer (tenant_id, name, owner_id, last_owner_id) values (?, 'IT Duty Pool', 0, ?)", TENANT, 99000642);
        jdbc.update("insert into purchase_order (tenant_id, po_no, purchaser_id) values (?, 'ITDUTY1', ?)", TENANT, 99000641);

        assertEquals(Set.of("业务甲", "主管丙", "停用戊", "仓库丁", "采购乙"), names(UserDuty.SALES, null, true),
                "名下有客户的、公海客户的上一任、停用的业务员都能筛");
        assertEquals(Set.of("采购乙", "主管丙", "业务甲"), names(UserDuty.PURCHASE, null, true), "下过采购单的业务员能筛");
        assertEquals(Set.of("业务甲", "主管丙"), names(UserDuty.SALES, 1, false), "指派名单不受历史单据影响");
    }
}
