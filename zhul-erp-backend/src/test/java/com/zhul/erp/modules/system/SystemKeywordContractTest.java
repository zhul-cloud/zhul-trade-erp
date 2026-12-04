package com.zhul.erp.modules.system;

import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.system.dto.UserPageQuery;
import com.zhul.erp.modules.system.service.RoleService;
import com.zhul.erp.modules.system.service.UserService;
import com.zhul.erp.support.IntegrationTestBase;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** UI-139 第 4 批：用户管理关键词同时匹配姓名、用户名、手机号（包含匹配）；角色名称关键词同时匹配角色编码 */
class SystemKeywordContractTest extends IntegrationTestBase {

    private static final int TENANT_ID = 99000082;

    @Autowired private UserService userService;
    @Autowired private RoleService roleService;

    @BeforeEach
    void data() {
        cleanup();
        // 写明 ID（别的测试没用过的号段）：不让自增值跳到其他测试写死的 990000xx
        jdbc.update("insert into user_basic (id, tenant_id, name, username, phone, role_code, status) values "
                + "(99000821, ?, '王小仓', 'itkw-wh', '13800001234', '', 1), "
                + "(99000822, ?, '李拍摄', 'itkw-shoot', '13900005678', '', 1)",
                TENANT_ID, TENANT_ID);
        jdbc.update("insert into role (tenant_id, code, name, permission_scope, status) values "
                + "(?, 'ITKW_WH', '仓管', 1, 1), (?, 'ITKW_SHOOT', '拍摄', 1, 1)", TENANT_ID, TENANT_ID);
        TenantContext.setTenantId(TENANT_ID);
    }

    @AfterEach
    void cleanup() {
        jdbc.update("delete from user_basic where tenant_id = ?", TENANT_ID);
        jdbc.update("delete from role where tenant_id = ?", TENANT_ID);
    }

    private long users(String keyword) {
        UserPageQuery q = new UserPageQuery();
        q.setKeyword(keyword);
        q.setPageSize(20);
        return userService.listUsers(q).getTotal();
    }

    @Test
    void userKeyword_matchesNameUsernameOrPhone() {
        assertEquals(1, users("小仓"), "姓名包含");
        assertEquals(1, users("shoot"), "用户名包含");
        assertEquals(2, users("itkw-"), "用户名前缀");
        assertEquals(1, users("0005678"), "手机号可以只输入一部分");
        assertEquals(0, users("不存在"));
        assertEquals(2, users(null), "不填关键词看全部");
    }

    @Test
    void roleKeyword_matchesNameOrCode() {
        assertEquals(1, roleService.listRoles(1, 20, "仓管", null, null).getRecords().stream()
                .filter(r -> r.getCode().startsWith("ITKW")).count());
        assertEquals(1, roleService.listRoles(1, 20, "KW_SHOOT", null, null).getRecords().stream()
                .filter(r -> r.getCode().startsWith("ITKW")).count(), "按编码找");
        assertEquals(2, roleService.listRoles(1, 20, "ITKW_", null, null).getTotal());
    }
}
