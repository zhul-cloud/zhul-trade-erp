package com.zhul.erp.modules.listing.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/** 毛重 kg、包装长宽高 cm */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class ListingPackVO {
    private String weightKg;
    private String lengthCm;
    private String widthCm;
    private String heightCm;
}
