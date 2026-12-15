package com.zhul.erp.modules.delivery.dto;

import lombok.Data;

import java.util.ArrayList;
import java.util.List;

/** 选图弹窗：这个型号已选的照片，和素材库里可发客户的图片（按类别分组，每类最多 30 张） */
@Data
public class PhotoCandidatesVO {
    /** 当前用的照片（业务员选的，或自动带的） */
    private List<PhotoVO> selected = new ArrayList<>();
    /** MANUAL 业务员选过、AUTO 自动带（发货清单没选过为 AUTO，即不附商品图） */
    private String mode;
    /** 选过但已不可用（素材被删或改为不可发客户）的张数 */
    private int unavailable;
    private List<Group> groups = new ArrayList<>();

    @Data
    public static class Group {
        private String name;
        private List<PhotoVO> photos = new ArrayList<>();
    }
}
