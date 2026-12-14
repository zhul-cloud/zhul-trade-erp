package com.zhul.erp.modules.delivery.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import lombok.Data;

/** 给出库单（组）添加箱照、合照，或把照片改归到另一箱 */
@Data
public class PackingPhotoRequest {
    /** 已上传（打包照片类型）的附件 */
    @NotEmpty
    private List<Long> attachmentIds;
    /** 1-箱照、2-整批合照、0-未归箱 */
    @NotNull
    @Min(0)
    @Max(2)
    private Integer slot;
    private Integer boxNo;
}
