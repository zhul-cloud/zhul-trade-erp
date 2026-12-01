package com.zhul.erp.modules.website.dto;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.util.List;

@Data
public class IndexIdsRequest {
    @NotEmpty
    @Size(max = 500)
    private List<Long> ids;
}
