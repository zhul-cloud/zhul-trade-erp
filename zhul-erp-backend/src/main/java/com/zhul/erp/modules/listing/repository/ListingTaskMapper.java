package com.zhul.erp.modules.listing.repository;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.zhul.erp.modules.listing.entity.ListingTaskDO;
import com.zhul.erp.modules.media.repository.MediaItemMapper;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.Collection;
import java.util.List;
import java.util.Map;

@Mapper
public interface ListingTaskMapper extends BaseMapper<ListingTaskDO> {

    /** 这个平台当前营销内容的写入时间（独立站取英文、俄文较晚者） */
    String CONTENT_AT = "(CASE l.platform WHEN 'alibaba' THEN t.alibaba_at WHEN 'mic' THEN t.mic_at "
            + "WHEN 'social' THEN t.social_at ELSE GREATEST(COALESCE(t.en_at, t.ru_at), COALESCE(t.ru_at, t.en_at)) END)";

    /**
     * 有通过的视频（实拍发品）：视频任务有审核通过的视频；候选商品并入后按主商品算（视频任务仍指向候选）。
     * 用 product_video_output 的「已通过」判断，重新生成、退回时之前通过的视频仍在素材库，不受影响。
     */
    String VIDEO_FROM = "FROM product_video_task v JOIN product_video_output o ON o.task_id = v.id AND o.status = 2 "
            + "AND o.deleted_at IS NULL JOIN product vp ON vp.id = v.product_id WHERE v.deleted_at IS NULL ";
    /** 这家公司有通过视频的商品（主商品 ID） */
    String VIDEO_PRODUCTS = "SELECT COALESCE(vp.merged_into_id, v.product_id) " + VIDEO_FROM + "AND v.tenant_id = #{tenantId}";

    /** 本型号有用于发品的素材（与素材库「用于发品 N」同一条件 MediaItemMapper.LISTING_USABLE；子查询内列名按 media_item 解析） */
    String HAS_OWN = "EXISTS (SELECT 1 FROM media_item m WHERE m.tenant_id = l.tenant_id AND m.asset_key = l.asset_key "
            + "AND " + MediaItemMapper.LISTING_USABLE + " AND m.deleted_at IS NULL)";

    String NEED_MEDIA = "(l.status = 1 AND l.ref_model = '' AND NOT " + HAS_OWN + ")";
    /** 内容有更新：营销内容在发布后重新写入过；或独立站按上次发布快照比较有差异（SiteOutdatedService 写入 site_outdated） */
    String UPDATED = "((l.status = 2 AND l.content_at IS NOT NULL AND " + CONTENT_AT + " &gt; l.content_at) "
            + "OR (l.status IN (2, 5) AND l.site_outdated = 1))";
    String NEED_REPLACE = "(l.status = 2 AND l.ref_model != '' AND " + HAS_OWN + ")";

    String FROM = "FROM listing_task l LEFT JOIN product_content_task t ON t.tenant_id = l.tenant_id "
            + "AND t.product_id = l.product_id AND t.deleted_at IS NULL "
            + "WHERE l.tenant_id = #{tenantId} AND l.deleted_at IS NULL ";

    /**
     * 发品单筛选（openspec listing-sheet）：ready 能用发品单（对应的平台类目已有属性表），none 能用、还没建单；incomplete 待完善；review 待审核；approved 已审核没人领取；
     * claimed 发布中（已领取）；problem 执行人报了问题。只看待发布的任务
     */
    String SHEET = " AND l.status = 1 <choose><when test=\"sheet == 'ready' or sheet == 'none'\"> AND EXISTS (SELECT 1 FROM listing_category_map m "
            + "JOIN product mp ON mp.id = l.product_id JOIN product_category k ON k.id = mp.category_id JOIN listing_platform_category pc ON pc.id = m.category_id "
            + "AND pc.tenant_id = m.tenant_id AND pc.status = 1 AND pc.deleted_at IS NULL WHERE m.tenant_id = l.tenant_id AND m.platform = l.platform "
            + "AND m.deleted_at IS NULL "
            + "AND (m.erp_category_id = k.id OR (m.erp_category_id = k.parent_id AND NOT EXISTS (SELECT 1 FROM listing_category_map o "
            + "WHERE o.tenant_id = m.tenant_id AND o.platform = m.platform AND o.erp_category_id = k.id AND o.deleted_at IS NULL))))"
            + "<if test=\"sheet == 'none'\"> AND NOT EXISTS (SELECT 1 FROM listing_sheet s "
            + "WHERE s.tenant_id = l.tenant_id AND s.task_id = l.id AND s.deleted_at IS NULL)</if></when>"
            + "<otherwise> AND EXISTS (SELECT 1 FROM listing_sheet s WHERE s.tenant_id = l.tenant_id AND s.task_id = l.id AND s.deleted_at IS NULL "
            + "<choose><when test=\"sheet == 'incomplete'\"> AND s.status = 1</when><when test=\"sheet == 'review'\"> AND s.status = 2</when>"
            + "<when test=\"sheet == 'approved'\"> AND s.status = 3 AND s.claimed_by IS NULL</when>"
            + "<when test=\"sheet == 'claimed'\"> AND s.status = 3 AND s.claimed_by IS NOT NULL</when>"
            + "<otherwise> AND s.status != 3 AND s.problem IS NOT NULL</otherwise></choose>)</otherwise></choose>";

    String FILTER = "<if test='brandId != null or categoryId != null or keyword != null'> AND l.product_id IN (SELECT p.id FROM product p "
            + "WHERE p.tenant_id = 0 AND p.deleted_at IS NULL"
            + "<if test='brandId != null'> AND p.brand_id = #{brandId}</if>"
            + "<if test='categoryId != null'> AND (p.category_id = #{categoryId} OR p.category_id IN (SELECT c.id FROM product_category c "
            + "WHERE c.parent_id = #{categoryId} AND c.deleted_at IS NULL))</if>"
            + "<if test='keyword != null'> AND (p.product_name LIKE CONCAT('%', #{keyword}, '%') OR p.mpn_raw LIKE CONCAT('%', #{keyword}, '%')"
            + "<if test='mpn != null'> OR p.mpn_normalized LIKE CONCAT('%', #{mpn}, '%')</if>)</if>)</if>"
            + "<if test='sheet != null'>" + SHEET + "</if>"
            + "<if test=\"mode == 'video'\"> AND l.product_id IN (" + VIDEO_PRODUCTS + ")</if>"
            + "<if test=\"mode == 'model'\"> AND l.product_id NOT IN (" + VIDEO_PRODUCTS + ")</if>";

    /** 按商品汇总各平台任务：待发布（含发布中）、资料待补、待确认上线、内容有更新、待替换素材、已发布、已取消的平台数 */
    String BY_PRODUCT = "SELECT l.product_id, MAX(l.update_time) AS update_time, SUM(l.status IN (1, 4)) AS pending, SUM(l.status = 6) AS need, SUM(l.status = 5) AS unconfirmed, SUM(l.status = 7) AS verify, "
            + "SUM(" + UPDATED + ") AS updated, SUM(" + NEED_REPLACE + ") AS need_replace, SUM(l.status = 2) AS published, "
            + "SUM(l.status = 3) AS cancelled, COUNT(*) AS total " + FROM + FILTER + " GROUP BY l.product_id";

    /** 商品页签（spec「发品任务列表」） */
    String TAB = "<choose>"
            + "<when test=\"tab == 'pending'\"> HAVING pending &gt; 0</when>"
            + "<when test=\"tab == 'need'\"> HAVING need &gt; 0</when>"
            + "<when test=\"tab == 'verify'\"> HAVING verify &gt; 0</when>"
            + "<when test=\"tab == 'unconfirmed'\"> HAVING unconfirmed &gt; 0</when>"
            + "<when test=\"tab == 'updated'\"> HAVING updated &gt; 0</when>"
            + "<when test=\"tab == 'replace'\"> HAVING need_replace &gt; 0</when>"
            + "<when test=\"tab == 'published'\"> HAVING pending = 0 AND need = 0 AND verify = 0 AND published &gt; 0</when>"
            + "<when test=\"tab == 'cancelled'\"> HAVING cancelled = total</when>"
            + "</choose>";

    String ROW = "SELECT l.id, l.tenant_id, l.product_id, l.platform, l.site_id, l.asset_key, l.status, l.cancel_reason, l.ref_brand, "
            + "l.ref_model, l.ref_by, l.ref_time, l.listing_url, l.platform_item_id, l.note, l.published_by, l.published_at, "
            + "l.content_at, l.release_id, l.site_outdated, l.confirmed_by, l.confirmed_at, l.synced_by, l.synced_at, l.replaced_by, l.replaced_at, l.submitted_by, l.submitted_user_id, l.submitted_at, l.verified_by, l.verified_at, l.store_existing, "
            + "l.platform_status, l.package_estimate, l.package_updated_at, l.create_time, l.create_by, "
            + "l.update_time, l.update_by, " + NEED_MEDIA + " AS need_media, " + UPDATED + " AS content_updated, "
            + NEED_REPLACE + " AS need_replace ";

    /** 一页商品（按最近更新倒序） */
    @Select("<script>SELECT x.product_id FROM (" + BY_PRODUCT + TAB + ") x ORDER BY x.update_time DESC, x.product_id DESC "
            + "LIMIT #{offset}, #{size}</script>")
    List<Long> pageProducts(@Param("tenantId") Integer tenantId, @Param("tab") String tab,
                            @Param("brandId") Long brandId, @Param("categoryId") Long categoryId,
                            @Param("keyword") String keyword, @Param("mpn") String mpn, @Param("mode") String mode, @Param("sheet") String sheet,
                            @Param("offset") long offset, @Param("size") long size);

    @Select("<script>SELECT COUNT(*) FROM (" + BY_PRODUCT + TAB + ") x</script>")
    long countProducts(@Param("tenantId") Integer tenantId, @Param("tab") String tab,
                       @Param("brandId") Long brandId, @Param("categoryId") Long categoryId,
                       @Param("keyword") String keyword, @Param("mpn") String mpn, @Param("mode") String mode, @Param("sheet") String sheet);

    /** 各页签的商品数：pending、need、updated、replace、published、cancelled、all */
    @Select("<script>SELECT COALESCE(SUM(x.pending &gt; 0), 0) AS pending, COALESCE(SUM(x.need &gt; 0), 0) AS need, COALESCE(SUM(x.unconfirmed &gt; 0), 0) AS unconfirmed, COALESCE(SUM(x.verify &gt; 0), 0) AS verify, COALESCE(SUM(x.updated &gt; 0), 0) AS updated, "
            + "COALESCE(SUM(x.need_replace &gt; 0), 0) AS `replace`, COALESCE(SUM(x.pending = 0 AND x.need = 0 AND x.verify = 0 AND x.published &gt; 0), 0) AS published, "
            + "COALESCE(SUM(x.cancelled = x.total), 0) AS cancelled, COUNT(*) AS `all` FROM (" + BY_PRODUCT + ") x</script>")
    Map<String, Object> productCounts(@Param("tenantId") Integer tenantId,
                                      @Param("brandId") Long brandId, @Param("categoryId") Long categoryId,
                                      @Param("keyword") String keyword, @Param("mpn") String mpn, @Param("mode") String mode, @Param("sheet") String sheet);

    /** 这些商品的全部平台任务连同提醒 */
    @Select("<script>" + ROW + "FROM listing_task l LEFT JOIN product_content_task t ON t.tenant_id = l.tenant_id "
            + "AND t.product_id = l.product_id AND t.deleted_at IS NULL "
            + "WHERE l.tenant_id = #{tenantId} AND l.deleted_at IS NULL AND l.product_id IN "
            + "<foreach collection='productIds' item='id' open='(' separator=',' close=')'>#{id}</foreach></script>")
    List<ListingTaskRow> rowsOfProducts(@Param("tenantId") Integer tenantId, @Param("productIds") Collection<Long> productIds);

    /** 一个任务连同提醒（详情、操作前校验用） */
    @Select("<script>SELECT l.id, " + NEED_MEDIA + " AS need_media, " + UPDATED + " AS content_updated, "
            + NEED_REPLACE + " AS need_replace, " + HAS_OWN + " AS has_own, " + CONTENT_AT + " AS current_content_at "
            + "FROM listing_task l LEFT JOIN product_content_task t ON t.tenant_id = l.tenant_id "
            + "AND t.product_id = l.product_id AND t.deleted_at IS NULL WHERE l.id = #{id}</script>")
    Map<String, Object> flags(@Param("id") Long id);

    @Select("SELECT id FROM listing_task WHERE id = #{id} AND tenant_id = #{tenantId} AND deleted_at IS NULL FOR UPDATE")
    Long lock(@Param("id") Long id, @Param("tenantId") Integer tenantId);

    /** 有该商品营销任务或通过视频的公司（资料核对、候选建档或并入后对这些公司重算；视频按候选并入的主商品匹配） */
    @Select("<script>SELECT tenant_id FROM product_content_task WHERE deleted_at IS NULL AND product_id IN "
            + "<foreach collection='productIds' item='id' open='(' separator=',' close=')'>#{id}</foreach>"
            + " UNION SELECT v.tenant_id " + VIDEO_FROM + "AND (v.product_id IN "
            + "<foreach collection='productIds' item='id' open='(' separator=',' close=')'>#{id}</foreach> OR vp.merged_into_id IN "
            + "<foreach collection='productIds' item='id' open='(' separator=',' close=')'>#{id}</foreach>)</script>")
    List<Integer> tenantsOf(@Param("productIds") Collection<Long> productIds);

    /** 各平台各状态的任务数（工作台「平台发布进度」） */
    @Select("SELECT platform, status, COUNT(*) AS cnt FROM listing_task WHERE tenant_id = #{tenantId} AND deleted_at IS NULL "
            + "GROUP BY platform, status")
    List<Map<String, Object>> countByPlatformStatus(@Param("tenantId") Integer tenantId);

    /** 有待发布平台缺发品素材的商品数（工作台「内容流水线」） */
    @Select("<script>SELECT COUNT(DISTINCT l.product_id) FROM listing_task l WHERE l.tenant_id = #{tenantId} "
            + "AND l.deleted_at IS NULL AND " + NEED_MEDIA + "</script>")
    long needMediaProducts(@Param("tenantId") Integer tenantId);

    /** 有营销写入或通过视频的公司（启动补齐用，显式跨公司） */
    @Select("SELECT tenant_id FROM product_content_task WHERE deleted_at IS NULL "
            + "AND (alibaba_at IS NOT NULL OR mic_at IS NOT NULL OR social_at IS NOT NULL OR en_at IS NOT NULL OR ru_at IS NOT NULL) "
            + "UNION SELECT v.tenant_id " + VIDEO_FROM)
    List<Integer> tenantsWithContent();

    /** 这家公司有营销写入或通过视频的商品（平台设置修改后、启动补齐时重算） */
    @Select("SELECT product_id FROM product_content_task WHERE tenant_id = #{tenantId} AND deleted_at IS NULL "
            + "AND (alibaba_at IS NOT NULL OR mic_at IS NOT NULL OR social_at IS NOT NULL OR en_at IS NOT NULL OR ru_at IS NOT NULL) "
            + "UNION " + VIDEO_PRODUCTS + " ORDER BY 1")
    List<Long> writtenProducts(@Param("tenantId") Integer tenantId);

    /** 这些商品里有通过视频的（主商品 ID；候选并入的按主商品算） */
    @Select("<script>SELECT DISTINCT COALESCE(vp.merged_into_id, v.product_id) " + VIDEO_FROM + "AND v.tenant_id = #{tenantId} "
            + "AND (v.product_id IN <foreach collection='productIds' item='id' open='(' separator=',' close=')'>#{id}</foreach> "
            + "OR vp.merged_into_id IN <foreach collection='productIds' item='id' open='(' separator=',' close=')'>#{id}</foreach>)</script>")
    List<Long> videoProducts(@Param("tenantId") Integer tenantId, @Param("productIds") Collection<Long> productIds);
}
