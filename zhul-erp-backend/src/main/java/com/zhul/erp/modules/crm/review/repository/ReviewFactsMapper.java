package com.zhul.erp.modules.crm.review.repository;

import com.zhul.erp.modules.crm.review.dto.ReviewRows;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;

/**
 * 生成复盘要用的业务数据，只读。成果、有效率、新询盘按单据负责人；要推进的按客户当前负责人（design D10）。
 * 时段为 (from, to]。
 */
@Mapper
public interface ReviewFactsMapper {

    String IN_IDS = "<foreach collection='ids' item='i' open='(' separator=',' close=')'>#{i}</foreach>";

    /** 新建的有效销售订单，不含售后补发 */
    @Select("SELECT 'ORDER' AS type, o.id, o.so_no AS no, o.customer_id AS customerId, o.currency_code AS currencyCode,"
            + " o.total_amount AS amount, o.exchange_rate AS exchangeRate, o.total_amount_cny AS amountCny, o.create_time AS at"
            + " FROM sales_order o WHERE o.owner_id = #{owner} AND o.status = 1 AND o.source <> 3 AND o.migrated = 0"
            + " AND o.deleted_at IS NULL AND o.create_time > #{from} AND o.create_time <= #{to} ORDER BY o.id")
    List<ReviewRows.Doc> orders(@Param("owner") Long owner, @Param("from") LocalDateTime from, @Param("to") LocalDateTime to);

    /** 新登记的有效到账，不含水单和余额抵扣；后来才认领的按认领时间 */
    @Select("SELECT 'RECEIPT' AS type, r.id, r.receipt_no AS no, COALESCE(p.customer_id, o.customer_id) AS customerId,"
            + " r.currency_code AS currencyCode, r.amount, r.exchange_rate AS exchangeRate, r.amount_cny AS amountCny,"
            + " COALESCE(r.claimed_at, r.create_time) AS at"
            + " FROM payment_receipt r LEFT JOIN proforma_invoice p ON p.id = r.pi_id LEFT JOIN sales_order o ON o.id = r.so_id"
            + " WHERE COALESCE(p.owner_id, o.owner_id) = #{owner} AND r.kind = 2 AND r.status = 1 AND r.payment_method <> 'CREDIT'"
            + " AND r.migrated = 0 AND r.deleted_at IS NULL"
            + " AND COALESCE(r.claimed_at, r.create_time) > #{from} AND COALESCE(r.claimed_at, r.create_time) <= #{to} ORDER BY r.id")
    List<ReviewRows.Doc> receipts(@Param("owner") Long owner, @Param("from") LocalDateTime from, @Param("to") LocalDateTime to);

    /** 首次发送的 PI：之前没有发过任何版本 */
    @Select("SELECT 'PI' AS type, p.id, p.pi_no AS no, p.customer_id AS customerId, p.currency_code AS currencyCode,"
            + " p.total_amount AS amount, p.exchange_rate AS exchangeRate, p.total_amount_cny AS amountCny, p.sent_at AS at"
            + " FROM proforma_invoice p WHERE p.owner_id = #{owner} AND p.status <> 4 AND p.deleted_at IS NULL AND p.sent_at > #{from}"
            + " AND (SELECT MIN(v.sent_at) FROM proforma_invoice_version v WHERE v.pi_id = p.id AND v.sent_at IS NOT NULL)"
            + " BETWEEN DATE_ADD(#{from}, INTERVAL 1 SECOND) AND #{to} ORDER BY p.id")
    List<ReviewRows.Doc> firstSentPis(@Param("owner") Long owner, @Param("from") LocalDateTime from, @Param("to") LocalDateTime to);

    /** 已发送、未关闭、货款没收齐的 PI，不限金额 */
    @Select("SELECT 'PI' AS type, p.id, p.pi_no AS no, p.customer_id AS customerId, p.currency_code AS currencyCode,"
            + " p.total_amount AS amount, p.exchange_rate AS exchangeRate, p.total_amount_cny AS amountCny, p.sent_at AS at,"
            + " f.expected_pay_date AS payDate, f.blocker_code AS blockerCode"
            + " FROM proforma_invoice p JOIN customer c ON c.id = p.customer_id"
            + " LEFT JOIN followup_item f ON f.target_type = 4 AND f.target_id = p.id AND f.deleted_at IS NULL"
            + " WHERE c.owner_id = #{owner} AND c.in_pool = 0 AND c.deleted_at IS NULL AND p.deleted_at IS NULL"
            + " AND p.status IN (2, 3) AND p.closed_at IS NULL AND p.receipt_status IN (1, 2, 3)"
            + " AND p.sent_at IS NOT NULL AND p.sent_at <= #{to}")
    List<ReviewRows.Doc> openPis(@Param("owner") Long owner, @Param("to") LocalDateTime to);

    /** 近一段时间发出、还没有结果的报价 */
    @Select("SELECT 'QUOTATION' AS type, q.id, q.quotation_no AS no, q.customer_id AS customerId, q.currency_code AS currencyCode,"
            + " q.total_amount AS amount, q.exchange_rate AS exchangeRate, q.total_amount_cny AS amountCny, q.sent_at AS at,"
            + " f.blocker_code AS blockerCode"
            + " FROM quotation q JOIN customer c ON c.id = q.customer_id"
            + " LEFT JOIN followup_item f ON f.target_type = 3 AND f.target_id = q.id AND f.deleted_at IS NULL"
            + " WHERE c.owner_id = #{owner} AND c.in_pool = 0 AND c.deleted_at IS NULL AND q.deleted_at IS NULL"
            + " AND q.status = 2 AND q.sent_at >= #{since} AND q.sent_at <= #{to}")
    List<ReviewRows.Doc> openQuotes(@Param("owner") Long owner, @Param("since") LocalDateTime since, @Param("to") LocalDateTime to);

    /** 采购已回价、还没报价的询盘；at 为进入「可报价」的时间（与看板的「回价后超过 24 小时未报价」同口径） */
    @Select("SELECT 'INQUIRY' AS type, i.id, i.inquiry_code AS no, i.customer_id AS customerId, i.update_time AS at, i.status"
            + " FROM customer_inquiry i JOIN customer c ON c.id = i.customer_id"
            + " WHERE c.owner_id = #{owner} AND c.in_pool = 0 AND c.deleted_at IS NULL AND i.deleted_at IS NULL AND i.migrated = 0"
            + " AND i.status = 6 AND i.update_time < #{before}")
    List<ReviewRows.Doc> pricedInquiries(@Param("owner") Long owner, @Param("before") LocalDateTime before);

    /** 时段内新建的询盘，按询盘负责人 */
    @Select("SELECT 'INQUIRY' AS type, i.id, i.inquiry_code AS no, i.customer_id AS customerId, i.create_time AS at, i.status"
            + " FROM customer_inquiry i WHERE i.owner_id = #{owner} AND i.deleted_at IS NULL AND i.migrated = 0 AND i.status <> 10"
            + " AND i.create_time > #{from} AND i.create_time <= #{to}")
    List<ReviewRows.Doc> newInquiries(@Param("owner") Long owner, @Param("from") LocalDateTime from, @Param("to") LocalDateTime to);

    String OPP = "SELECT o.id, o.opportunity_code AS code, o.customer_id AS customerId, o.owner_id AS ownerId, o.stage_code AS stageCode,"
            + " o.reached_valid AS reachedValid, o.first_contact_date AS firstContactDate, o.create_time AS createTime,"
            + " o.stage_changed_at AS stageChangedAt, o.closed_at AS closedAt";

    /** 还没结束的商机，按客户当前负责人；培育中的带上培育到期日 */
    @Select(OPP + ", f.nurture_until AS nurtureUntil FROM opportunity o JOIN customer c ON c.id = o.customer_id"
            + " LEFT JOIN followup_item f ON f.target_type = 1 AND f.target_id = o.id AND f.deleted_at IS NULL"
            + " WHERE c.owner_id = #{owner} AND c.in_pool = 0 AND c.deleted_at IS NULL AND o.deleted_at IS NULL"
            + " AND o.closed_at IS NULL AND o.create_time <= #{to}")
    List<ReviewRows.Opportunity> openOpportunities(@Param("owner") Long owner, @Param("to") LocalDateTime to);

    /** 时段内新登记的商机，按商机负责人，含已结束的 */
    @Select(OPP + " FROM opportunity o WHERE o.owner_id = #{owner} AND o.deleted_at IS NULL"
            + " AND o.create_time > #{from} AND o.create_time <= #{to}")
    List<ReviewRows.Opportunity> registeredOpportunities(@Param("owner") Long owner, @Param("from") LocalDateTime from,
                                                         @Param("to") LocalDateTime to);

    /** 每位客户最近一次业务员跟进；系统提醒不算 */
    @Select("<script>SELECT r.customer_id AS customerId, MAX(r.id) AS lastId, MAX(r.create_time) AS lastAt FROM customer_followup r"
            + " WHERE r.deleted_at IS NULL AND r.record_type = 1 AND r.create_time &lt;= #{to} AND r.customer_id IN " + IN_IDS
            + " GROUP BY r.customer_id</script>")
    List<ReviewRows.Last> lastFollowups(@Param("ids") Collection<Long> ids, @Param("to") LocalDateTime to);

    /** 每位客户最近一次「没有带聊天」的业务员跟进，用来找缺聊天的 */
    @Select("<script>SELECT r.customer_id AS customerId, MAX(r.id) AS lastId, MAX(r.create_time) AS lastAt FROM customer_followup r"
            + " WHERE r.deleted_at IS NULL AND r.record_type = 1 AND r.chat_upload_id IS NULL AND r.create_time &lt;= #{to}"
            + " AND r.customer_id IN " + IN_IDS + " GROUP BY r.customer_id</script>")
    List<ReviewRows.Last> lastPlainFollowups(@Param("ids") Collection<Long> ids, @Param("to") LocalDateTime to);

    @Select("<script>SELECT u.customer_id AS customerId, MAX(u.id) AS lastId, MAX(u.saved_at) AS lastAt FROM customer_chat_upload u"
            + " WHERE u.deleted_at IS NULL AND u.status = 3 AND u.saved_at &lt;= #{to} AND u.customer_id IN " + IN_IDS
            + " GROUP BY u.customer_id</script>")
    List<ReviewRows.Last> lastChats(@Param("ids") Collection<Long> ids, @Param("to") LocalDateTime to);

    @Select("<script>SELECT i.customer_id AS customerId, MAX(i.id) AS lastId, MAX(i.create_time) AS lastAt FROM customer_inquiry i"
            + " WHERE i.deleted_at IS NULL AND i.status &lt;&gt; 10 AND i.create_time &lt;= #{to} AND i.customer_id IN " + IN_IDS
            + " GROUP BY i.customer_id</script>")
    List<ReviewRows.Last> lastInquiries(@Param("ids") Collection<Long> ids, @Param("to") LocalDateTime to);

    @Select("<script>SELECT q.customer_id AS customerId, MAX(q.id) AS lastId, MAX(q.sent_at) AS lastAt FROM quotation q"
            + " WHERE q.deleted_at IS NULL AND q.status &lt;&gt; 5 AND q.sent_at IS NOT NULL AND q.sent_at &lt;= #{to}"
            + " AND q.customer_id IN " + IN_IDS + " GROUP BY q.customer_id</script>")
    List<ReviewRows.Last> lastQuotes(@Param("ids") Collection<Long> ids, @Param("to") LocalDateTime to);

    /** 本人这段时间新保存过聊天的客户 */
    @Select("SELECT DISTINCT u.customer_id FROM customer_chat_upload u WHERE u.uploader_id = #{owner} AND u.deleted_at IS NULL"
            + " AND u.status = 3 AND u.saved_at > #{from} AND u.saved_at <= #{to}")
    List<Long> savedChatCustomers(@Param("owner") Long owner, @Param("from") LocalDateTime from, @Param("to") LocalDateTime to);

    // ---------------------------------------------------------------- 检查承诺

    /** 计划确定后向客户首次发送的报价单 */
    @Select("SELECT q.quotation_no FROM quotation q WHERE q.customer_id = #{customer} AND q.deleted_at IS NULL AND q.status <> 5"
            + " AND q.sent_at > #{from} AND q.sent_at <= #{to} ORDER BY q.sent_at LIMIT 1")
    String sentQuote(@Param("customer") Long customer, @Param("from") LocalDateTime from, @Param("to") LocalDateTime to);

    @Select("SELECT r.receipt_no AS no, r.currency_code AS currencyCode, r.amount FROM payment_receipt r"
            + " LEFT JOIN proforma_invoice p ON p.id = r.pi_id LEFT JOIN sales_order o ON o.id = r.so_id"
            + " WHERE COALESCE(p.customer_id, o.customer_id) = #{customer} AND r.kind = 2 AND r.status = 1"
            + " AND r.payment_method <> 'CREDIT' AND r.deleted_at IS NULL"
            + " AND COALESCE(r.claimed_at, r.create_time) > #{from} AND COALESCE(r.claimed_at, r.create_time) <= #{to}"
            + " ORDER BY r.id LIMIT 1")
    ReviewRows.Doc receivedPayment(@Param("customer") Long customer, @Param("from") LocalDateTime from, @Param("to") LocalDateTime to);

    @Select("SELECT MIN(r.create_time) FROM customer_followup r WHERE r.customer_id = #{customer} AND r.operator_id = #{user}"
            + " AND r.record_type = 1 AND r.deleted_at IS NULL AND r.create_time > #{from} AND r.create_time <= #{to}")
    LocalDateTime followedAt(@Param("customer") Long customer, @Param("user") Long user, @Param("from") LocalDateTime from,
                             @Param("to") LocalDateTime to);

    @Select("<script>SELECT DISTINCT u.customer_id FROM customer_chat_upload u WHERE u.deleted_at IS NULL AND u.status = 3"
            + " AND u.saved_at &gt; #{from} AND u.saved_at &lt;= #{to} AND u.customer_id IN " + IN_IDS + "</script>")
    List<Long> chatSavedCustomers(@Param("ids") Collection<Long> ids, @Param("from") LocalDateTime from, @Param("to") LocalDateTime to);
}
