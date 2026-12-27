package com.zhul.erp.modules.crm.followup.repository;

import com.zhul.erp.modules.crm.followup.dto.EvidenceRow;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;

/**
 * 跟进凭据（openspec salesperson-day，design D4），只读。ids 为客户、users 为业务员，为 null 时不限；
 * from 为凭据日期下限（含），为 null 时不限；until 为登记时间上限（含）。
 */
@Mapper
public interface FollowupEvidenceMapper {

    String IDS = "<foreach collection='ids' item='i' open='(' separator=',' close=')'>#{i}</foreach>";
    String USERS = "<foreach collection='users' item='u' open='(' separator=',' close=')'>#{u}</foreach>";

    /** 已保存、里面有我方消息的聊天；日期为最近一条我方消息的日期，晚于上传日的按上传日 */
    @Select("<script>SELECT u.customer_id AS customerId, u.uploader_id AS userId, u.id AS sourceId, u.saved_at AS at,"
            + " LEAST(MAX(m.chat_date), DATE(u.saved_at)) AS day"
            + " FROM customer_chat_upload u JOIN customer_chat_message m ON m.upload_id = u.id AND m.deleted_at IS NULL AND m.direction = 2"
            + " WHERE u.status = 3 AND u.deleted_at IS NULL AND u.saved_at &lt;= #{until}"
            + "<if test='ids != null'> AND u.customer_id IN " + IDS + "</if>"
            + "<if test='users != null'> AND u.uploader_id IN " + USERS + "</if>"
            + "<if test='from != null'> AND u.saved_at &gt;= #{from}</if>"
            + " GROUP BY u.id, u.customer_id, u.uploader_id, u.saved_at"
            + "<if test='from != null'> HAVING LEAST(MAX(m.chat_date), DATE(u.saved_at)) &gt;= #{from}</if></script>")
    List<EvidenceRow> chats(@Param("ids") Collection<Long> ids, @Param("users") Collection<Long> users,
                            @Param("from") LocalDate from, @Param("until") LocalDateTime until);

    @Select("<script>SELECT q.customer_id AS customerId, q.owner_id AS userId, q.id AS sourceId, q.sent_at AS at, DATE(q.sent_at) AS day,"
            + " CONCAT('发出报价单 ', q.quotation_no) AS text FROM quotation q"
            + " WHERE q.deleted_at IS NULL AND q.status &lt;&gt; 5 AND q.sent_at IS NOT NULL AND q.sent_at &lt;= #{until}"
            + "<if test='ids != null'> AND q.customer_id IN " + IDS + "</if>"
            + "<if test='users != null'> AND q.owner_id IN " + USERS + "</if>"
            + "<if test='from != null'> AND q.sent_at &gt;= #{from}</if></script>")
    List<EvidenceRow> quotes(@Param("ids") Collection<Long> ids, @Param("users") Collection<Long> users,
                             @Param("from") LocalDate from, @Param("until") LocalDateTime until);

    /** PI 只算首次发送，发新版本不算 */
    @Select("<script>SELECT p.customer_id AS customerId, p.owner_id AS userId, p.id AS sourceId, MIN(v.sent_at) AS at,"
            + " DATE(MIN(v.sent_at)) AS day, CONCAT('发出 PI ', p.pi_no) AS text"
            + " FROM proforma_invoice p JOIN proforma_invoice_version v ON v.pi_id = p.id AND v.sent_at IS NOT NULL"
            + " WHERE p.deleted_at IS NULL AND p.status &lt;&gt; 4"
            + "<if test='ids != null'> AND p.customer_id IN " + IDS + "</if>"
            + "<if test='users != null'> AND p.owner_id IN " + USERS + "</if>"
            + " GROUP BY p.id, p.customer_id, p.owner_id, p.pi_no HAVING MIN(v.sent_at) &lt;= #{until}"
            + "<if test='from != null'> AND MIN(v.sent_at) &gt;= #{from}</if></script>")
    List<EvidenceRow> pis(@Param("ids") Collection<Long> ids, @Param("users") Collection<Long> users,
                          @Param("from") LocalDate from, @Param("until") LocalDateTime until);

    /** 有效到账，口径同每日复盘「查看成果」 */
    @Select("<script>SELECT COALESCE(p.customer_id, o.customer_id) AS customerId, COALESCE(p.owner_id, o.owner_id) AS userId,"
            + " r.id AS sourceId, COALESCE(r.claimed_at, r.create_time) AS at, DATE(COALESCE(r.claimed_at, r.create_time)) AS day,"
            + " CONCAT('到账 ', r.currency_code, ' ', FORMAT(r.amount, 2)) AS text"
            + " FROM payment_receipt r LEFT JOIN proforma_invoice p ON p.id = r.pi_id LEFT JOIN sales_order o ON o.id = r.so_id"
            + " WHERE r.kind = 2 AND r.status = 1 AND r.payment_method &lt;&gt; 'CREDIT' AND r.migrated = 0 AND r.deleted_at IS NULL"
            + " AND COALESCE(r.claimed_at, r.create_time) &lt;= #{until}"
            + "<if test='ids != null'> AND COALESCE(p.customer_id, o.customer_id) IN " + IDS + "</if>"
            + "<if test='users != null'> AND COALESCE(p.owner_id, o.owner_id) IN " + USERS + "</if>"
            + "<if test='from != null'> AND COALESCE(r.claimed_at, r.create_time) &gt;= #{from}</if></script>")
    List<EvidenceRow> receipts(@Param("ids") Collection<Long> ids, @Param("users") Collection<Long> users,
                               @Param("from") LocalDate from, @Param("until") LocalDateTime until);

    /** 电话、当面沟通，写了客户原话 */
    @Select("<script>SELECT r.customer_id AS customerId, r.operator_id AS userId, r.id AS sourceId, r.create_time AS at,"
            + " COALESCE(r.contact_date, DATE(r.create_time)) AS day, r.customer_words AS text FROM customer_followup r"
            + " WHERE r.deleted_at IS NULL AND r.record_type = 1 AND r.channel IN (3, 6) AND r.customer_words &lt;&gt; ''"
            + " AND r.create_time &lt;= #{until}"
            + "<if test='ids != null'> AND r.customer_id IN " + IDS + "</if>"
            + "<if test='users != null'> AND r.operator_id IN " + USERS + "</if>"
            + "<if test='from != null'> AND COALESCE(r.contact_date, DATE(r.create_time)) &gt;= #{from}</if></script>")
    List<EvidenceRow> talks(@Param("ids") Collection<Long> ids, @Param("users") Collection<Long> users,
                            @Param("from") LocalDate from, @Param("until") LocalDateTime until);

    /** 口头记录：业务员记的跟进，没有关联聊天，也没有客户原话 */
    @Select("<script>SELECT r.customer_id AS customerId, r.operator_id AS userId, r.id AS sourceId, r.create_time AS at,"
            + " COALESCE(r.contact_date, DATE(r.create_time)) AS day FROM customer_followup r"
            + " WHERE r.deleted_at IS NULL AND r.record_type = 1 AND r.chat_upload_id IS NULL AND r.customer_words = ''"
            + " AND r.create_time &gt;= #{from} AND r.create_time &lt;= #{until} AND r.customer_id IN " + IDS + "</script>")
    List<EvidenceRow> orals(@Param("ids") Collection<Long> ids, @Param("from") LocalDateTime from, @Param("until") LocalDateTime until);

    /** 时段内记过跟进的客户，按记录人 */
    @Select("<script>SELECT DISTINCT r.customer_id AS customerId, r.operator_id AS userId FROM customer_followup r"
            + " WHERE r.deleted_at IS NULL AND r.record_type = 1 AND r.create_time &gt;= #{from} AND r.create_time &lt;= #{until}"
            + "<if test='users != null'> AND r.operator_id IN " + USERS + "</if></script>")
    List<EvidenceRow> recorded(@Param("users") Collection<Long> users, @Param("from") LocalDate from, @Param("until") LocalDateTime until);
}
