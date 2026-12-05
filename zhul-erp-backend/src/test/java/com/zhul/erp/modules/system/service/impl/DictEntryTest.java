package com.zhul.erp.modules.system.service.impl;

import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.system.dto.DictTypeVO;
import com.zhul.erp.modules.system.entity.DictItemDO;
import com.zhul.erp.modules.system.entity.DictTypeDO;
import com.zhul.erp.modules.system.repository.DictItemMapper;
import com.zhul.erp.modules.system.repository.DictTypeMapper;
import com.zhul.erp.support.MybatisPlusTestSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

/** 字典管理：字典值不填时取编码；类型列表带字典项数（默认选第一个有数据的类型） */
@ExtendWith(MockitoExtension.class)
class DictEntryTest {

    @Mock private DictTypeMapper dictTypeMapper;
    @Mock private DictItemMapper dictItemMapper;

    @BeforeAll
    static void initTableInfo() {
        MybatisPlusTestSupport.initTableInfo(DictTypeDO.class, DictItemDO.class);
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    @Test
    void valueOrCode_blankFallsBackToCode() {
        assertThat(DictItemServiceImpl.valueOrCode(null, "TT")).isEqualTo("TT");
        assertThat(DictItemServiceImpl.valueOrCode("", "TT")).isEqualTo("TT");
        assertThat(DictItemServiceImpl.valueOrCode("   ", "TT")).isEqualTo("TT");
    }

    @Test
    void valueOrCode_keepsExplicitValueTrimmed() {
        // 状态类字典的值是数字，和编码不同，填了就按填的存
        assertThat(DictItemServiceImpl.valueOrCode(" 3 ", "PENDING")).isEqualTo("3");
    }

    private static DictTypeDO type(int id, String code, String name) {
        DictTypeDO d = new DictTypeDO();
        d.setId(id);
        d.setDictType(code);
        d.setDictName(name);
        d.setIsBuiltin(1);
        d.setStatus(1);
        return d;
    }

    @Test
    void listAll_fillsItemCountAndZeroForEmptyTypes() {
        DictTypeServiceImpl service = new DictTypeServiceImpl(dictTypeMapper, dictItemMapper);
        TenantContext.setTenantId(7);
        when(dictTypeMapper.selectList(any())).thenReturn(List.of(
                type(1, "sys_payment_method", "付款方式"),
                type(2, "payment_method", "付款方式")));
        when(dictItemMapper.selectMaps(any())).thenReturn(List.of(Map.of("typeId", 2, "cnt", 5L)));

        List<DictTypeVO> list = service.listAll(null);

        assertThat(list).extracting(DictTypeVO::getItemCount).containsExactly(0, 5);
    }

    @Test
    void listAll_emptyListSkipsCountQuery() {
        DictTypeServiceImpl service = new DictTypeServiceImpl(dictTypeMapper, dictItemMapper);
        TenantContext.setTenantId(7);
        when(dictTypeMapper.selectList(any())).thenReturn(List.of());

        assertThat(service.listAll("不存在")).isEmpty();
    }
}
