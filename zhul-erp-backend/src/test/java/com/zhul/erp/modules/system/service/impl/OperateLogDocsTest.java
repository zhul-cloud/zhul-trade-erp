package com.zhul.erp.modules.system.service.impl;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** 操作日志「单据」列：从内容里取单号 */
class OperateLogDocsTest {

    private final ObjectMapper om = new ObjectMapper();

    private java.util.List<String> of(String json) throws Exception {
        return OperateLogDocs.of(om.readTree(json));
    }

    @Test
    void afterFirstThenBefore_noBeforeCode() throws Exception {
        assertThat(of("{\"before\":{\"soNo\":\"SO1\",\"customerCode\":\"C9\"},"
                + "\"after\":{\"returnNo\":\"TH1\",\"soNo\":\"SO1\"}}"))
                .containsExactly("TH1", "SO1", "C9");
    }

    @Test
    void skipsPlatformOrderNoBlankAndNonText() throws Exception {
        assertThat(of("{\"after\":{\"platformOrderNo\":\"AMZ-1\",\"paymentNo\":\" \",\"itemNo\":12,"
                + "\"receiptNo\":\"SK1\"}}")).containsExactly("SK1");
    }

    @Test
    void atMostThree() throws Exception {
        assertThat(of("{\"after\":{\"soNo\":\"1\",\"piNo\":\"2\",\"poNo\":\"3\",\"shNo\":\"4\"}}"))
                .containsExactly("1", "2", "3");
    }

    /** 只认白名单：收款账户的脱敏账号、品类的上级编码、HS 编码、运单号都不是单据 */
    @Test
    void onlyWhitelistedKeys() throws Exception {
        assertThat(of("{\"after\":{\"accountNo\":\"****1234\",\"bankName\":\"招商银行\"}}")).isEmpty();
        assertThat(of("{\"before\":{\"parentCode\":\"IC\",\"code\":\"IC-MCU\"}}")).isEmpty();
        assertThat(of("{\"after\":{\"hsCode\":\"8542\",\"waybillNo\":\"SF1\",\"lineNo\":\"3\","
                + "\"inquiryCode\":\"XP1\"}}")).containsExactly("XP1");
    }

    @Test
    void nothingToShow() throws Exception {
        assertThat(of("{\"before\":null,\"after\":{\"reason\":\"x\"}}")).isEmpty();
        assertThat(of("[1,2]")).isEmpty();
        assertThat(OperateLogDocs.of(null)).isEmpty();
    }
}
