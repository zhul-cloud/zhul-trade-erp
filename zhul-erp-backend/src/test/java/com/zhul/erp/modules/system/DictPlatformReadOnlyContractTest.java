package com.zhul.erp.modules.system;

import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.system.dto.DictItemVO;
import com.zhul.erp.modules.system.dto.SaveDictItemRequest;
import com.zhul.erp.modules.system.dto.SaveDictTypeRequest;
import com.zhul.erp.modules.system.service.DictItemService;
import com.zhul.erp.modules.system.service.DictTypeService;
import com.zhul.erp.support.IntegrationTestBase;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.util.List;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** SEC-027：平台内置字典（tenant_id = 0）对公司账号只读，改动不能影响其他公司 */
class DictPlatformReadOnlyContractTest extends IntegrationTestBase {

    private static final int COMPANY = 1001;

    @Autowired
    private DictItemService items;
    @Autowired
    private DictTypeService types;

    @AfterEach
    void clean() {
        jdbc.update("delete from dict_item where item_code like 'IT\\_%'");
        jdbc.update("update dict_item set is_default = 0 where dict_type = 'sales_fee_type' and tenant_id = 0");
    }

    private int typeId() {
        return jdbc.queryForObject("select id from dict_type where dict_type = 'sales_fee_type' and tenant_id = 0", Integer.class);
    }

    private int itemId(String code) {
        return jdbc.queryForObject("select id from dict_item where dict_type = 'sales_fee_type' and item_code = ? and deleted_at is null",
                Integer.class, code);
    }

    private SaveDictItemRequest req(String code, String name, int isDefault) {
        SaveDictItemRequest r = new SaveDictItemRequest();
        r.setDictTypeId(typeId());
        r.setItemCode(code);
        r.setItemName(name);
        r.setItemNameEn("Insurance");
        r.setSortOrder(5);
        r.setIsDefault(isDefault);
        r.setStatus(1);
        r.setRemark("");
        return r;
    }

    private static String message(int tenant, Runnable action) {
        BizException e = assertThrows(BizException.class, () -> TenantContext.runAs(tenant, action));
        return e.getMessage();
    }

    @Test
    void companyCannotChangePlatformItems_butOwnItemsAreEditable() {
        int shipping = itemId("SHIPPING");
        assertTrue(message(COMPANY, () -> items.update(shipping, req("SHIPPING", "运费改名", 0)))
                .startsWith("「运费」是平台内置的字典项，公司账号不能修改"));
        assertTrue(message(COMPANY, () -> items.delete(shipping)).contains("公司账号不能删除"));
        assertEquals("运费", jdbc.queryForObject("select item_name from dict_item where id = ?", String.class, shipping));

        SaveDictTypeRequest t = new SaveDictTypeRequest();
        t.setDictName("改名");
        t.setStatus(1);
        assertTrue(message(COMPANY, () -> types.update(typeId(), t)).contains("公司账号不能修改"));

        // 本公司自己的项可以改；列表里平台项标只读、本公司项不标
        jdbc.update("insert into dict_item (tenant_id, dict_type_id, dict_type, item_code, item_name, item_name_en, item_value, sort_order, is_default, status) "
                + "values (?, ?, 'sales_fee_type', 'IT_INS', '保险费', 'Insurance', 'IT_INS', 5, 0, 1)", COMPANY, typeId());
        int own = itemId("IT_INS");
        TenantContext.runAs(COMPANY, () -> items.update(own, req("IT_INS", "保险", 0)));
        AtomicReference<List<DictItemVO>> list = new AtomicReference<>();
        TenantContext.runAs(COMPANY, () -> list.set(items.listByDictType("sales_fee_type")));
        for (DictItemVO v : list.get()) {
            assertEquals(!"IT_INS".equals(v.getItemCode()), v.getReadOnly(), v.getItemCode());
        }
        // 平台账号可以改平台项
        TenantContext.runAs(0, () -> list.set(items.listByDictType("sales_fee_type")));
        assertTrue(list.get().stream().noneMatch(DictItemVO::getReadOnly));
    }

    @Test
    void companyDefault_doesNotClearPlatformDefault() {
        jdbc.update("update dict_item set is_default = 1 where dict_type = 'sales_fee_type' and item_code = 'SHIPPING' and tenant_id = 0");
        jdbc.update("insert into dict_item (tenant_id, dict_type_id, dict_type, item_code, item_name, item_name_en, item_value, sort_order, is_default, status) "
                + "values (?, ?, 'sales_fee_type', 'IT_INS', '保险费', 'Insurance', 'IT_INS', 5, 0, 1)", COMPANY, typeId());
        int own = itemId("IT_INS");
        TenantContext.runAs(COMPANY, () -> items.update(own, req("IT_INS", "保险费", 1)));
        assertEquals(1, jdbc.queryForObject("select is_default from dict_item where id = ?", Integer.class, itemId("SHIPPING")),
                "公司设默认项不取消平台项的默认（其他公司还在用）");
        assertFalse(jdbc.queryForObject("select is_default from dict_item where id = ?", Integer.class, own) == 0);
    }
}
