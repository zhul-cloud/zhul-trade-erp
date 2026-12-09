package com.zhul.erp.modules.quotation;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.modules.document.service.DocumentTemplateService;
import com.zhul.erp.modules.document.support.DocumentConverter;
import com.zhul.erp.modules.inquiry.support.CurrentUserResolver;
import com.zhul.erp.modules.masterdata.repository.CustomerMapper;
import com.zhul.erp.modules.quotation.dto.PreviewRequest;
import com.zhul.erp.modules.quotation.dto.PreviewVO;
import com.zhul.erp.modules.quotation.dto.SaveQuotationRequest;
import com.zhul.erp.modules.quotation.entity.QuotationDO;
import com.zhul.erp.modules.quotation.entity.QuotationItemDO;
import com.zhul.erp.modules.quotation.service.impl.QuotationDocumentServiceImpl;
import com.zhul.erp.modules.quotation.support.QuotationRenderModels;
import com.zhul.erp.modules.quotation.support.QuotationStore;
import com.zhul.erp.modules.system.repository.UserBasicMapper;
import com.zhul.erp.modules.document.support.RenderModel;
import org.apache.poi.ss.usermodel.DataFormatter;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;

import java.io.ByteArrayInputStream;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * PDF / 图片转换服务不可用：预览给出提示，PDF 导出报错、Excel 不受影响；
 * 内部备注不进文字报价、导出、预览与 PDF（openspec quote-pi-inquiry-docs，四者共用同一份渲染数据）
 */
class QuotationDocumentServiceTest {

    private final QuotationStore store = mock(QuotationStore.class);
    private final DocumentTemplateService templates = mock(DocumentTemplateService.class);
    private final DocumentConverter converter = new DocumentConverter("/nonexistent/soffice", System.getProperty("java.io.tmpdir"));
    private final QuotationDocumentServiceImpl service = new QuotationDocumentServiceImpl(store, mock(CustomerMapper.class),
            mock(UserBasicMapper.class), templates, converter, mock(CurrentUserResolver.class), new ObjectMapper(),
            mock(com.zhul.erp.modules.product.support.BrandResolver.class),
            mock(com.zhul.erp.modules.document.support.PlaceNames.class),
            new com.zhul.erp.modules.document.support.DocFileNames(mock(com.zhul.erp.modules.system.repository.SysConfigMapper.class)));

    private QuotationDO quotation() throws Exception {
        QuotationDO q = new QuotationDO();
        q.setId(1L);
        q.setQuotationNo("QT20261004001");
        q.setCurrencyCode("USD");
        q.setExchangeRate(new BigDecimal("7.15"));
        q.setItemAmount(new BigDecimal("410.26"));
        q.setFeeAmount(BigDecimal.ZERO);
        q.setTotalAmount(new BigDecimal("410.26"));
        when(store.visible(1L)).thenReturn(q);
        QuotationItemDO item = new QuotationItemDO();
        item.setModel("6ES7214-1AG40-0XB0");
        item.setQuantity(1);
        item.setItemCondition(0);
        item.setLeadTime(0);
        item.setUnitPrice(new BigDecimal("410.26"));
        item.setAmount(new BigDecimal("410.26"));
        when(store.items(1L)).thenReturn(List.of(item));
        when(store.fees(1L)).thenReturn(List.of());
        when(store.view(1L, null)).thenReturn(new QuotationStore.View(q, 1, List.of(item), List.of()));
        when(store.labels()).thenReturn(new QuotationRenderModels.Labels(Map.of(), Map.of(), Map.of(), Map.of()));
        byte[] tpl;
        try (var in = new ClassPathResource("document-template/quotation-v1.xlsx").getInputStream()) {
            tpl = in.readAllBytes();
        }
        when(templates.resolveDefault(any(Integer.class))).thenReturn(new DocumentTemplateService.Resolved(1L, 1, tpl, null));
        return q;
    }

    @Test
    void previewUnavailable() throws Exception {
        quotation();
        PreviewRequest req = new PreviewRequest();
        req.setQuotationId(1L);
        req.setContent(new SaveQuotationRequest());
        PreviewVO vo = service.preview(req);
        assertThat(vo.getUnavailable()).isTrue();
        assertThat(vo.getMessage()).isEqualTo("预览暂时不可用，不影响编辑与导出 Excel");
    }

    @Test
    void internalRemarkStaysOutOfCustomerFiles() throws Exception {
        QuotationDO q = quotation();
        q.setRemark("Lead time subject to stock.");
        q.setInternalRemark("客户要求 12 月底前到货，底价 USD 420");
        RenderModel model = QuotationRenderModels.build(q, store.items(1L), List.of(), null, null, store.labels(), null);
        assertThat(model.toString()).contains("Lead time subject to stock.").doesNotContain("底价 USD 420");
        StringBuilder all = new StringBuilder();
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(service.export(1L, "xlsx", null).content()))) {
            DataFormatter fmt = new DataFormatter();
            for (Row r : wb.getSheetAt(0)) {
                r.forEach(c -> all.append(fmt.formatCellValue(c)).append('|'));
            }
        }
        assertThat(all.toString()).contains("Lead time subject to stock.").doesNotContain("底价 USD 420");
    }

    @Test
    void pdfUnavailableButExcelWorks() throws Exception {
        quotation();
        assertThatThrownBy(() -> service.export(1L, "pdf", null)).isInstanceOf(BizException.class)
                .hasMessage("PDF / 图片暂时无法生成，可以先下载 Excel");
        assertThatThrownBy(() -> service.export(1L, "jpg", null)).hasMessage("PDF / 图片暂时无法生成，可以先下载 Excel");
        assertThat(service.export(1L, "xlsx", null).content()).isNotEmpty();
        assertThat(service.export(1L, "xlsx", null).fileName()).isEqualTo("Quotation - QT20261004001.xlsx");
    }
}
