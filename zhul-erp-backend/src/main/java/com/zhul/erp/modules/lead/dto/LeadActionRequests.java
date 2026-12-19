package com.zhul.erp.modules.lead.dto;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;

/** 线索的小操作入参 */
public final class LeadActionRequests {

    private LeadActionRequests() {
    }

    public record Assign(@NotNull(message = "请选择负责人") Long ownerId) {
    }

    /** reason 为空时按线索类型自动取，只用于「建议忽略」里的线索 */
    public record Ignore(@NotEmpty(message = "请选择线索") @Size(max = 200, message = "一次最多忽略 200 条") List<Long> ids,
                         Integer reason, @Size(max = 200, message = "说明不能超过 200 个字") String note) {
    }

    /** 撤销批量忽略 */
    public record Undo(@NotEmpty(message = "请选择线索") @Size(max = 200, message = "一次最多撤销 200 条") List<Long> ids) {
    }

    public record Switch(@NotNull(message = "请选择开或关") Boolean on) {
    }

    /** 补填联系方式后重新匹配客户，只返回结果，不保存 */
    public record Match(Integer channel, @Size(max = 100) String contactName, @Size(max = 200) String customerName,
                        @Size(max = 100) String country, @Size(max = 100) String email, @Size(max = 32) String phone,
                        @Size(max = 30) String whatsapp) {
    }
}
