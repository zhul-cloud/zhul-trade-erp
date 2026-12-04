package com.zhul.erp.modules.system.service;

import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.system.dto.SavePositionRequest;
import com.zhul.erp.modules.system.entity.PositionDO;
import com.zhul.erp.modules.system.repository.PositionMapper;
import com.zhul.erp.modules.system.repository.UserBasicMapper;
import com.zhul.erp.modules.system.service.impl.PositionServiceImpl;
import com.zhul.erp.support.MybatisPlusTestSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** 岗位编码由系统生成（PS + 主键），不再由用户手填；编辑不改编码 */
@ExtendWith(MockitoExtension.class)
class PositionCodeTest {

    @Mock private PositionMapper positionMapper;
    @Mock private UserBasicMapper userBasicMapper;

    @BeforeAll
    static void initTableInfo() {
        MybatisPlusTestSupport.initTableInfo(PositionDO.class);
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private static SavePositionRequest req(String name) {
        SavePositionRequest r = new SavePositionRequest();
        r.setName(name);
        return r;
    }

    @Test
    void create_generatesCodeFromId() {
        PositionServiceImpl service = new PositionServiceImpl(positionMapper, userBasicMapper);
        TenantContext.setTenantId(7);
        when(positionMapper.selectCount(any())).thenReturn(0L);
        doAnswer(inv -> {
            inv.<PositionDO>getArgument(0).setId(10023);
            return 1;
        }).when(positionMapper).insert(any(PositionDO.class));

        service.create(req("业务员"));

        ArgumentCaptor<PositionDO> updated = ArgumentCaptor.forClass(PositionDO.class);
        verify(positionMapper).updateById(updated.capture());
        assertThat(updated.getValue().getCode()).isEqualTo("PS10023");
        assertThat(updated.getValue().getTenantId()).isEqualTo(7);
        assertThat(updated.getValue().getName()).isEqualTo("业务员");
    }

    @Test
    void create_duplicateName_rejectedBeforeInsert() {
        PositionServiceImpl service = new PositionServiceImpl(positionMapper, userBasicMapper);
        TenantContext.setTenantId(7);
        when(positionMapper.selectCount(any())).thenReturn(1L);

        assertThatThrownBy(() -> service.create(req("业务员")))
                .isInstanceOf(BizException.class)
                .hasMessageContaining("岗位名称已存在");
        verify(positionMapper, never()).insert(any(PositionDO.class));
    }

    @Test
    void update_keepsExistingCode() {
        PositionServiceImpl service = new PositionServiceImpl(positionMapper, userBasicMapper);
        TenantContext.setTenantId(7);
        PositionDO old = new PositionDO();
        old.setId(10023);
        old.setTenantId(7);
        old.setCode("SALES");
        old.setName("业务员");
        when(positionMapper.selectById(10023)).thenReturn(old);
        when(positionMapper.selectCount(any())).thenReturn(0L);

        service.update(10023, req("销售"));

        ArgumentCaptor<PositionDO> updated = ArgumentCaptor.forClass(PositionDO.class);
        verify(positionMapper).updateById(updated.capture());
        assertThat(updated.getValue().getCode()).isEqualTo("SALES");
        assertThat(updated.getValue().getName()).isEqualTo("销售");
    }
}
