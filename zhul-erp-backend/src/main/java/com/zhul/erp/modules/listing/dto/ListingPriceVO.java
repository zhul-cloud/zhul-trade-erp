package com.zhul.erp.modules.listing.dto;

import lombok.Data;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

/** 价格与依据（只给运营）；金额用字符串，避免 JSON 数字丢精度 */
@Data
public class ListingPriceVO {
    /** 基准价（USD）；为空表示报缺 */
    private String amount;
    private String currencyCode = "USD";
    /** manual、sale、cost、reference */
    private String source;
    private String original;
    private String originalCurrency;
    private String originalRate;
    private String usdRate;
    private LocalDateTime usdRateTime;
    private String costCny;
    private String marginRate;
    private String floorRate;
    private String docType;
    private String docNo;
    private LocalDate date;
    /** 低于红线的原因 */
    private String reason;
    private List<Tier> tiers = new ArrayList<>();

    @Data
    public static class Tier {
        private int minQty;
        private String discount;
        private String price;
        private String marginRate;
        private boolean belowFloor;
    }
}
