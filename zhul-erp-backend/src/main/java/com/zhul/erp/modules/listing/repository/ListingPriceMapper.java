package com.zhul.erp.modules.listing.repository;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Map;

/** 发品价取数（spec product/listing-sheet「价格」）：都由租户拦截器限定本公司，只取相同成色 */
@Mapper
public interface ListingPriceMapper {

    /** 最近一次有效销售订单的单价（正常销售，不含补发和费用单） */
    @Select("SELECT o.so_no AS doc_no, o.sales_date AS doc_date, o.currency_code, i.unit_price "
            + "FROM sales_order_item i JOIN sales_order o ON o.id = i.so_id LEFT JOIN inquiry_item q ON q.id = i.inquiry_item_id "
            + "WHERE COALESCE(i.product_id, q.product_id) = #{productId} AND i.item_condition = #{condition} AND i.unit_price > 0 "
            + "AND i.deleted_at IS NULL AND o.deleted_at IS NULL AND o.status = 1 AND o.source IN (1, 2) AND o.sales_date >= #{since} "
            + "ORDER BY o.sales_date DESC, i.id DESC LIMIT 1")
    Map<String, Object> lastSale(@Param("productId") Long productId, @Param("condition") int condition, @Param("since") LocalDate since);

    /** 最近一次已发出的报价单单价 */
    @Select("SELECT o.quotation_no AS doc_no, o.sent_at AS doc_date, o.currency_code, i.unit_price "
            + "FROM quotation_item i JOIN quotation o ON o.id = i.quotation_id "
            + "WHERE i.product_id = #{productId} AND i.item_condition = #{condition} AND i.is_current = 1 AND i.no_stock = 0 "
            + "AND i.unit_price > 0 AND i.deleted_at IS NULL AND o.deleted_at IS NULL AND o.status IN (2, 3, 4, 6) "
            + "AND o.sent_at >= #{since} ORDER BY o.sent_at DESC, i.id DESC LIMIT 1")
    Map<String, Object> lastQuotation(@Param("productId") Long productId, @Param("condition") int condition, @Param("since") LocalDateTime since);

    /** 有效询价的最低不含税人民币单价 */
    @Select("SELECT q.unit_price_cny AS cost, q.quoted_at AS doc_date FROM sourcing_quote q JOIN inquiry_item i ON i.id = q.inquiry_item_id "
            + "WHERE i.product_id = #{productId} AND q.item_condition = #{condition} AND q.status = 2 AND q.no_stock = 0 "
            + "AND q.unit_price_cny > 0 AND q.deleted_at IS NULL AND q.quoted_at >= #{since} "
            + "ORDER BY q.unit_price_cny ASC, q.quoted_at DESC LIMIT 1")
    Map<String, Object> lowestCost(@Param("productId") Long productId, @Param("condition") int condition, @Param("since") LocalDateTime since);

    /** 最近一次入库的单位成本；grade 为成色名称（批次按名称存），退货入库不算 */
    @Select("SELECT b.unit_price_cny AS cost, b.in_date AS doc_date FROM inv_batch b WHERE b.product_id = #{productId} AND b.grade = #{grade} "
            + "AND b.source_type <> 2 AND b.unit_price_cny > 0 AND b.deleted_at IS NULL ORDER BY b.in_date DESC, b.id DESC LIMIT 1")
    Map<String, Object> lastBatch(@Param("productId") Long productId, @Param("grade") String grade);

    /** 可用的合格库存：exact 为相同成色，blank 为没有标成色的 */
    @Select("SELECT COALESCE(SUM(CASE WHEN b.grade = #{grade} THEN s.on_hand - s.reserved ELSE 0 END), 0) AS exact_qty, "
            + "COALESCE(SUM(CASE WHEN b.grade = '' THEN s.on_hand - s.reserved ELSE 0 END), 0) AS blank_qty "
            + "FROM inv_balance s JOIN inv_batch b ON b.id = s.batch_id WHERE s.product_id = #{productId} AND s.stock_status = 1")
    Map<String, Object> stock(@Param("productId") Long productId, @Param("grade") String grade);
}
