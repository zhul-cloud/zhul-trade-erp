package com.zhul.erp.modules.product.content;

import com.zhul.erp.modules.product.content.service.ContentTaskService;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** 关键词「依据」按哪次资料包解析：所在营销包导入之前最近一次资料包，资料包重新上传后旧词不会对错编号 */
class BasisFactsImportTest {

    private static final List<Long> FACTS_DESC = List.of(30L, 20L, 10L);

    @Test
    void picksLatestFactsImportBeforeKeywordImport() {
        assertThat(ContentTaskService.factsImportFor(FACTS_DESC, 25L)).isEqualTo(20L);
        assertThat(ContentTaskService.factsImportFor(FACTS_DESC, 35L)).isEqualTo(30L);
        assertThat(ContentTaskService.factsImportFor(FACTS_DESC, 20L)).isEqualTo(20L);
    }

    @Test
    void fallsBackToLatestWhenNoEarlierOrUnknown() {
        assertThat(ContentTaskService.factsImportFor(FACTS_DESC, 5L)).isEqualTo(30L);
        assertThat(ContentTaskService.factsImportFor(FACTS_DESC, null)).isEqualTo(30L);
    }
}
