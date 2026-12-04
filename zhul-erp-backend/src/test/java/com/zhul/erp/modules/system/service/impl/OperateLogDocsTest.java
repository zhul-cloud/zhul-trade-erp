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
        assertThat(of("{\"after\":{\"aNo\":\"1\",\"bNo\":\"2\",\"cNo\":\"3\",\"dNo\":\"4\"}}")).hasSize(3);
    }

    @Test
    void nothingToShow() throws Exception {
        assertThat(of("{\"before\":null,\"after\":{\"reason\":\"x\"}}")).isEmpty();
        assertThat(of("[1,2]")).isEmpty();
        assertThat(OperateLogDocs.of(null)).isEmpty();
    }
}
