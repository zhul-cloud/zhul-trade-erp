package com.zhul.erp.modules.sales;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.request.MockMultipartHttpServletRequestBuilder;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** spec sales/payment-receipt「水单手续费」「财务登记到账」的手续费金额（openspec feedback-1211） */
class SlipFeeContractTest extends SalesContractSupport {

    private int usdBank;

    @BeforeEach
    void banks() {
        bankAccount("USD");
        usdBank = jdbc.queryForObject("select min(id) from tenant_bank_account where tenant_id = 0 and currency_code = 'USD'", Integer.class);
    }

    /** 合计 USD 1,000.00 的已发送 PI */
    private long pi1000(String customer) throws Exception {
        long c = customer(customer, "India");
        return sentPi(quotationItemIds(quotation(c, 2, "USD", null, l("6ES7214-1AG40-0XB0", 1, "5000", "1000"))), null);
    }

    private JsonNode slip(long piId, String amount, String method, String receivedCny, String fee) throws Exception {
        MockMultipartHttpServletRequestBuilder b = multipart(PI + "/" + piId + "/slips")
                .file(new MockMultipartFile("files", "slip.png", "image/png", PNG));
        b.param("amount", amount).param("paidDate", LocalDate.now().toString()).param("paymentMethod", method);
        if (receivedCny != null) {
            b.param("receivedCny", receivedCny);
        }
        if (fee != null) {
            b.param("fee", fee);
        }
        return call(b, admin);
    }

    private JsonNode confirm(long piId, String amount, String feeAmount) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("amount", amount);
        body.put("receiptDate", LocalDate.now().toString());
        body.put("bankAccountId", usdBank);
        body.put("feeAmount", feeAmount);
        return call(json(post(PI + "/" + piId + "/receipts"), write(body)), admin);
    }

    private static JsonNode last(JsonNode pi) {
        JsonNode list = pi.path("receipts");
        return list.get(list.size() - 1);
    }

    @Test
    void slipFee_currencyFollowsWhatCustomerPaid_andLimits() throws Exception {
        long id = pi1000("PRIME CONTROLS");
        JsonNode tt = last(ok(slip(id, "1000", "TT", null, "25")));
        money("25", tt.path("slipFee"));
        assertEquals("USD", tt.path("slipFeeCurrency").asText(), "没填客户实付人民币：按单据币种");

        JsonNode alipay = last(ok(slip(id, "1000", "ALIPAY", "7150", "7.15")));
        money("7.15", alipay.path("slipFee"));
        assertEquals("CNY", alipay.path("slipFeeCurrency").asText(), "填了客户实付人民币：按人民币");

        assertEquals("手续费不能大于付款金额", fail(slip(id, "100", "TT", null, "120")).path("message").asText());
        assertEquals("手续费不能大于客户实付人民币", fail(slip(id, "1000", "ALIPAY", "7150", "8000")).path("message").asText());
        assertEquals("手续费需要大于 0", fail(slip(id, "1000", "TT", null, "0")).path("message").asText());
        JsonNode none = last(ok(slip(id, "500", "TT", null, null)));
        assertEquals(0, none.path("slipFee").asDouble(0), "没填手续费时为空");
    }

    @Test
    void confirm_feeAmountCountsTowardsReceived_depositThenBalance_andLimits() throws Exception {
        long id = pi1000("Siam Automation");
        JsonNode deposit = ok(confirm(id, "285", "15"));
        money("285", deposit.path("receivedAmount"));
        money("15", deposit.path("feeDiffAmount"));
        money("700", deposit.path("remainingAmount"));
        money("15", last(deposit).path("feeDiff"));

        assertEquals("手续费不能超过 USD 50.00（系统设置的上限）", fail(confirm(id, "640", "60")).path("message").asText());
        assertEquals("手续费不能超过 USD 10.00（本次到账后剩余）", fail(confirm(id, "690", "30")).path("message").asText());
        assertEquals("手续费需要大于 0", fail(confirm(id, "690", "0")).path("message").asText());

        JsonNode settled = ok(confirm(id, "690", "10"));
        assertEquals(4, settled.path("receiptStatus").asInt(), "到账 + 手续费差额 ≥ 合计：已到账");
        money("975", settled.path("receivedAmount"));
        money("25", settled.path("feeDiffAmount"));
        money("0", settled.path("remainingAmount"));
    }

    @Test
    void confirm_oldFeeDiffFlagStillWorks() throws Exception {
        long id = pi1000("Kansai Robotics");
        JsonNode pi = ok(confirmReceipt(id, "975", null, true, admin));
        assertEquals(4, pi.path("receiptStatus").asInt(), "没传手续费金额时按旧的勾选记差额");
        money("25", pi.path("feeDiffAmount"));
    }
}
