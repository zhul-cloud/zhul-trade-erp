package com.zhul.erp.modules.video.repository;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;
import java.util.Map;

/**
 * 实拍任务与商品的对应（openspec shoot-to-video）：实拍任务来源入库单明细的商品，已并入其他商品的取主商品。
 * 只算自己拍的任务（复用已有素材的任务没有自己的图片）
 */
@Mapper
public interface ShootPhotoMapper {

    String PRODUCT_OF = "COALESCE(p.merged_into_id, p.id)";
    String FROM = " FROM shoot_task s"
            + " JOIN purchase_receipt_item i ON i.id = s.receipt_item_id"
            + " JOIN product p ON p.id = i.product_id"
            + " WHERE s.deleted_at IS NULL AND s.reused_from_task_id IS NULL";

    /** 这个实拍任务对应的商品；没有商品时为空 */
    @Select("SELECT " + PRODUCT_OF + FROM + " AND s.id = #{shootTaskId}")
    Long productOf(@Param("shootTaskId") Long shootTaskId);

    /** 这个商品已完成的实拍任务 */
    @Select("SELECT s.id" + FROM + " AND s.status = 2 AND " + PRODUCT_OF + " = #{productId} ORDER BY s.id")
    List<Long> doneTasksOf(@Param("productId") Long productId);

    /** 启动补齐：有已完成实拍任务的公司与商品（平台范围调用，按各行自己的租户处理） */
    @Select("SELECT DISTINCT s.tenant_id AS tenantId, " + PRODUCT_OF + " AS productId" + FROM + " AND s.status = 2")
    List<Map<String, Object>> doneProducts();
}
