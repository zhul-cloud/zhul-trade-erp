package com.zhul.erp.modules.crm.review.repository;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.zhul.erp.modules.crm.review.entity.ChatReviewDO;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.time.LocalDateTime;
import java.util.List;

@Mapper
public interface ChatReviewMapper extends BaseMapper<ChatReviewDO> {

    /** 这段时间里保存的聊天的点评，按保存先后；撤销的上传不算 */
    @Select("SELECT c.id, c.upload_id, c.customer_id, c.uploader_id, c.visible, c.checks, c.good, c.fix, c.objection, c.create_time"
            + " FROM chat_review c JOIN customer_chat_upload u ON u.id = c.upload_id AND u.status = 3 AND u.deleted_at IS NULL"
            + " WHERE c.uploader_id = #{owner} AND c.status = 2 AND c.deleted_at IS NULL"
            + " AND u.saved_at > #{from} AND u.saved_at <= #{to} ORDER BY u.saved_at, c.id")
    List<ChatReviewDO> saved(@Param("owner") Long owner, @Param("from") LocalDateTime from, @Param("to") LocalDateTime to);
}
