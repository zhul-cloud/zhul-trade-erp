package com.zhul.erp.modules.crm.chat.repository;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.zhul.erp.modules.crm.chat.entity.ChatUploadDO;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Map;

@Mapper
public interface ChatUploadMapper extends BaseMapper<ChatUploadDO> {

    /** 保存、放弃、重试、撤销前加行锁，重复点击时后到的看到新状态 */
    @Select("SELECT id FROM customer_chat_upload WHERE id = #{id} FOR UPDATE")
    Long lockById(@Param("id") Long id);

    /**
     * 待补聊天（design D7）：from 之后记过 WhatsApp 跟进、同期没有已保存的 WhatsApp 上传的客户，最近跟进的在前。
     * owners 为 null 时不限负责人；公海客户没有负责人，不列。
     */
    @Select("<script>SELECT c.id AS customerId, c.name AS customerName, c.owner_id AS ownerId, COUNT(*) AS cnt, MAX(r.id) AS lastId"
            + " FROM customer_followup r JOIN customer c ON c.id = r.customer_id"
            + " WHERE r.deleted_at IS NULL AND r.record_type = 1 AND r.channel = 1 AND r.create_time &gt;= #{from}"
            + " AND c.deleted_at IS NULL AND c.in_pool = 0"
            + "<if test='owners != null'> AND c.owner_id IN"
            + "<foreach collection='owners' item='o' open='(' separator=',' close=')'>#{o}</foreach></if>"
            + " AND NOT EXISTS (SELECT 1 FROM customer_chat_upload u WHERE u.customer_id = r.customer_id AND u.status = 3"
            + " AND u.channel = 1 AND u.deleted_at IS NULL AND u.saved_at &gt;= #{from})"
            + " GROUP BY c.id, c.name, c.owner_id ORDER BY lastId DESC</script>")
    List<Map<String, Object>> gaps(@Param("owners") Collection<Long> owners, @Param("from") LocalDateTime from);
}
