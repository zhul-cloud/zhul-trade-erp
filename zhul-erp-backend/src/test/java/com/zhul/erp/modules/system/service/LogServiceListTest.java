package com.zhul.erp.modules.system.service;

import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.system.dto.LoginLogQuery;
import com.zhul.erp.modules.system.dto.LoginLogVO;
import com.zhul.erp.modules.system.dto.OperateLogQuery;
import com.zhul.erp.modules.system.dto.OperateLogVO;
import com.zhul.erp.modules.system.entity.SysLogDO;
import com.zhul.erp.modules.system.repository.AccountAccessTokenMapper;
import com.zhul.erp.modules.system.repository.AccountMapper;
import com.zhul.erp.modules.system.repository.SysLogMapper;
import com.zhul.erp.modules.system.repository.UserBasicMapper;
import com.zhul.erp.modules.system.service.impl.LogServiceImpl;
import com.zhul.erp.support.MybatisPlusTestSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.redis.core.StringRedisTemplate;

import java.time.LocalDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** 登录日志带失败原因；操作日志列表带涉及的单据号 */
@ExtendWith(MockitoExtension.class)
class LogServiceListTest {

    @Mock private SysLogMapper sysLogMapper;
    @Mock private AccountMapper accountMapper;
    @Mock private UserBasicMapper userBasicMapper;
    @Mock private AccountAccessTokenMapper accountAccessTokenMapper;
    @Mock private StringRedisTemplate redisTemplate;
    @Mock private AccountSessionService accountSessionService;

    private final ObjectMapper objectMapper = new ObjectMapper();

    @BeforeAll
    static void initTableInfo() {
        MybatisPlusTestSupport.initTableInfo(SysLogDO.class);
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private LogServiceImpl service() {
        return new LogServiceImpl(sysLogMapper, accountMapper, userBasicMapper, accountAccessTokenMapper,
                objectMapper, redisTemplate, accountSessionService);
    }

    private void pageOf(SysLogDO... rows) {
        Page<SysLogDO> page = new Page<>(1, 20);
        page.setRecords(List.of(rows));
        page.setTotal(rows.length);
        when(sysLogMapper.selectPage(any(), any())).thenReturn(page);
    }

    @Test
    void loginFailure_reasonRecordedAndListed() {
        LogServiceImpl service = service();
        TenantContext.setTenantId(7);
        service.recordLoginLog(7, 501, "wangqiang", 0, "10.0.0.1", null, null, "密码错误");
        ArgumentCaptor<SysLogDO> captor = ArgumentCaptor.forClass(SysLogDO.class);
        verify(sysLogMapper).insert(captor.capture());
        SysLogDO failed = captor.getValue();
        failed.setId(1L);

        pageOf(failed);
        List<LoginLogVO> list = service.listLoginLogs(new LoginLogQuery()).getRecords();

        assertThat(list).singleElement().satisfies(vo -> {
            assertThat(vo.getResult()).isZero();
            assertThat(vo.getFailReason()).isEqualTo("密码错误");
        });
    }

    @Test
    void loginSuccessOrOldRecord_noReason() {
        LogServiceImpl service = service();
        TenantContext.setTenantId(7);
        SysLogDO ok = new SysLogDO();
        ok.setId(2L);
        ok.setResult(1);
        ok.setContent("{\"browser\":\"Chrome\",\"fail_reason\":null}");
        SysLogDO old = new SysLogDO();
        old.setId(3L);
        old.setResult(0);
        old.setContent("{\"browser\":\"Chrome\"}");
        pageOf(ok, old);

        List<LoginLogVO> list = service.listLoginLogs(new LoginLogQuery()).getRecords();

        assertThat(list).extracting(LoginLogVO::getFailReason).containsExactly(null, null);
    }

    @Test
    void operateLog_listsDocNosFromContent() {
        LogServiceImpl service = service();
        TenantContext.setTenantId(7);
        SysLogDO log = new SysLogDO();
        log.setId(9L);
        log.setResult(1);
        log.setOperateTime(LocalDateTime.now());
        log.setContent("{\"before\":null,\"after\":{\"settleNo\":\"JS20261201001\",\"reason\":\"重复登记\"}}");
        SysLogDO broken = new SysLogDO();
        broken.setId(10L);
        broken.setContent("not json");
        pageOf(log, broken);

        List<OperateLogVO> list = service.listOperateLogs(new OperateLogQuery()).getRecords();

        assertThat(list.get(0).getDocNos()).containsExactly("JS20261201001");
        assertThat(list.get(1).getDocNos()).isEmpty();
    }
}
