package com.zhul.erp.modules.listing.repository;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.zhul.erp.modules.listing.entity.ListingSheetDO;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Map;

@Mapper
public interface ListingSheetMapper extends BaseMapper<ListingSheetDO> {

    /**
     * 执行人能看到的任务：open 为已审核、没人领取的；mine 为我领取、还没提交的；submitted 为我提交过的。
     */
    String EXECUTE = "FROM listing_task l JOIN listing_sheet s ON s.task_id = l.id AND s.deleted_at IS NULL "
            + "JOIN product p ON p.id = l.product_id WHERE l.tenant_id = #{tenantId} AND s.tenant_id = #{tenantId} AND l.deleted_at IS NULL "
            + "<choose><when test=\"tab == 'open'\"> AND l.status = 1 AND s.status = 3 AND s.claimed_by IS NULL</when>"
            + "<when test=\"tab == 'mine'\"> AND l.status = 1 AND s.status = 3 AND s.claimed_by = #{userId}</when>"
            + "<otherwise> AND l.status IN (2, 7) AND l.submitted_user_id = #{userId}</otherwise></choose>"
            + "<if test='platform != null'> AND l.platform = #{platform}</if>"
            + "<if test='keyword != null'> AND p.mpn_raw LIKE CONCAT('%', #{keyword}, '%')</if>";

    @Select("<script>SELECT l.id " + EXECUTE + " ORDER BY (s.return_reason != '') DESC, l.update_time DESC, l.id DESC LIMIT #{offset}, #{size}</script>")
    List<Long> executePage(@Param("tenantId") Integer tenantId, @Param("userId") Long userId, @Param("tab") String tab,
                           @Param("platform") String platform, @Param("keyword") String keyword,
                           @Param("offset") long offset, @Param("size") long size);

    @Select("<script>SELECT COUNT(*) " + EXECUTE + "</script>")
    long executeCount(@Param("tenantId") Integer tenantId, @Param("userId") Long userId, @Param("tab") String tab,
                      @Param("platform") String platform, @Param("keyword") String keyword);

    /** 有这些商品的已审核、未发布发品单的公司（品类修改是共享操作，显式跨公司） */
    @Select("<script>SELECT DISTINCT l.tenant_id FROM listing_task l JOIN listing_sheet s ON s.task_id = l.id AND s.tenant_id = l.tenant_id "
            + "WHERE l.status = 1 AND l.deleted_at IS NULL AND s.status = 3 AND s.deleted_at IS NULL AND l.product_id IN "
            + "<foreach collection='productIds' item='id' open='(' separator=',' close=')'>#{id}</foreach></script>")
    List<Integer> tenantsOfProducts(@Param("productIds") Collection<Long> productIds);

    /** 有已审核、未发布发品单的公司（定时复查，显式跨公司） */
    @Select("SELECT DISTINCT l.tenant_id FROM listing_task l JOIN listing_sheet s ON s.task_id = l.id AND s.tenant_id = l.tenant_id "
            + "WHERE l.status = 1 AND l.deleted_at IS NULL AND s.status = 3 AND s.deleted_at IS NULL")
    List<Integer> tenantsWithApproved();

    /** 领取超时、还没提交的 */
    @Select("SELECT s.id, s.task_id FROM listing_sheet s JOIN listing_task l ON l.id = s.task_id WHERE s.tenant_id = #{tenantId} "
            + "AND l.tenant_id = #{tenantId} AND l.status = 1 AND s.claimed_at < #{before} AND s.deleted_at IS NULL")
    List<Map<String, Object>> expiredClaims(@Param("tenantId") Integer tenantId, @Param("before") LocalDateTime before);
}
