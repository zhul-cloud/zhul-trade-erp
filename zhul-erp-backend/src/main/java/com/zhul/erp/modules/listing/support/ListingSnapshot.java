package com.zhul.erp.modules.listing.support;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.zhul.erp.modules.listing.dto.ListingFieldVO;
import com.zhul.erp.modules.listing.dto.ListingMediaVO;
import com.zhul.erp.modules.listing.dto.ListingPackVO;
import com.zhul.erp.modules.listing.dto.ListingPriceVO;
import lombok.Data;

import java.util.ArrayList;
import java.util.List;

/** 审核时固定下来的发品单（listing_sheet.snapshot）；执行人只按它发布 */
@Data
@JsonIgnoreProperties(ignoreUnknown = true)
public class ListingSnapshot {
    /** 审核时的型号、品牌、品类，变了就要重审 */
    private String identity;
    private String categoryPath;
    private String storeName;
    /** 公司描述用的公司介绍模板名；正文手改过或旧数据为空 */
    private String introName;
    private List<ListingFieldVO> fields = new ArrayList<>();
    private ListingPriceVO price;
    private ListingPackVO pack;
    /** 包装用的是品类默认值 */
    private boolean estimate;
    /** 选中的主图与视频，按上传顺序 */
    private List<ListingMediaVO> media = new ArrayList<>();
    /** 公司图片的附件 */
    private List<Long> companyImages = new ArrayList<>();
}
