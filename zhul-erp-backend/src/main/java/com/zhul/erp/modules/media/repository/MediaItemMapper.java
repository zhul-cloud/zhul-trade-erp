package com.zhul.erp.modules.media.repository;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.zhul.erp.modules.media.dto.MediaModelRow;
import com.zhul.erp.modules.media.entity.MediaItemDO;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

@Mapper
public interface MediaItemMapper extends BaseMapper<MediaItemDO> {

    /**
     * 能用于发品的素材：标了「用于发品」的图片或视频（文件不能发品，见 MediaLibraryService.flag）。
     * 素材库的「用于发品 N」与发品任务的「素材待补」（ListingTaskMapper.HAS_OWN）共用这一个条件，两处口径一致；
     * 列名不带表别名，放在只查 media_item 的语句或子查询里用
     */
    String LISTING_USABLE = "for_listing = 1 AND kind IN (1, 2)";

    String MODEL_FILTER = "FROM media_item WHERE tenant_id = #{tenantId} AND deleted_at IS NULL"
            + "<if test='keyword != null'> AND (brand LIKE #{keyword} OR model LIKE #{keyword})</if>"
            + " GROUP BY asset_key"
            + "<if test='hasMarketing != null or hasListing != null'> HAVING 1 = 1"
            + "<if test='hasMarketing == true'> AND SUM(category = 9) &gt; 0</if>"
            + "<if test='hasMarketing == false'> AND SUM(category = 9) = 0</if>"
            + "<if test='hasListing == true'> AND SUM(" + LISTING_USABLE + ") &gt; 0</if>"
            + "<if test='hasListing == false'> AND SUM(" + LISTING_USABLE + ") = 0</if>"
            + "</if>";

    /** 有素材的型号（按最近新增素材时间倒序）；keyword 已转成 LIKE 模式 */
    @Select("<script>SELECT asset_key AS assetKey, MAX(brand) AS brand, MAX(model) AS model, MAX(create_time) AS lastAddedAt, "
            + "SUM(category = 9) AS marketingCount, SUM(can_send = 1) AS sendableCount, SUM(" + LISTING_USABLE + ") AS listingCount "
            + MODEL_FILTER + " ORDER BY lastAddedAt DESC, assetKey LIMIT #{offset}, #{size}</script>")
    List<MediaModelRow> pageModels(@Param("tenantId") int tenantId, @Param("keyword") String keyword,
                                   @Param("hasMarketing") Boolean hasMarketing, @Param("hasListing") Boolean hasListing,
                                   @Param("offset") long offset, @Param("size") int size);

    @Select("<script>SELECT COUNT(*) FROM (SELECT asset_key " + MODEL_FILTER + ") t</script>")
    long countModels(@Param("tenantId") int tenantId, @Param("keyword") String keyword,
                     @Param("hasMarketing") Boolean hasMarketing, @Param("hasListing") Boolean hasListing);
}
