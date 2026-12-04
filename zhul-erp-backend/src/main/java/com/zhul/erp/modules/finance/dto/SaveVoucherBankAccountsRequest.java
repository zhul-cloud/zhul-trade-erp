package com.zhul.erp.modules.finance.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.util.List;

/** 保存公司账户的 T+ 科目：只传要改的账户 */
@Data
public class SaveVoucherBankAccountsRequest {
    @NotNull
    @Valid
    private List<Item> items;

    @Data
    public static class Item {
        @NotNull
        private Long bankAccountId;
        @Size(max = 32)
        @Pattern(regexp = "^[0-9A-Za-z.\\-]*$", message = "科目编码只能是字母、数字、点或横线")
        private String accountCode;
        @Size(max = 64)
        private String accountTitle;
    }
}
