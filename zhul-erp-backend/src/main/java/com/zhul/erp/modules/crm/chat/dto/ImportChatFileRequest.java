package com.zhul.erp.modules.crm.chat.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Data;

/** 选好哪个是我方、日月顺序后，用已读取的导出文件生成待核对的聊天 */
@Data
public class ImportChatFileRequest {
    @NotNull(message = "请选择客户")
    private Long customerId;
    @NotNull(message = "请先选择文件")
    private Long fileId;
    /** 哪个名字是我方；空字符串表示都是客户说的，只在文件里只有一个名字时可用 */
    @Size(max = 128, message = "名字过长")
    private String mineName;
    /** 1-日在前、2-月在前；文件里能确定时不用传 */
    @Min(value = 1, message = "日期顺序不正确")
    @Max(value = 2, message = "日期顺序不正确")
    private Integer dateOrder;
    @NotBlank(message = "缺少幂等键，请刷新后重试")
    @Size(max = 64, message = "幂等键过长")
    private String idempotencyKey;
}
