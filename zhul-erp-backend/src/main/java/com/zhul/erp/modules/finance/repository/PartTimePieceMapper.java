package com.zhul.erp.modules.finance.repository;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.zhul.erp.modules.finance.entity.PartTimePieceDO;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Mapper
public interface PartTimePieceMapper extends BaseMapper<PartTimePieceDO> {

    /**
     * 不存在才记一件：唯一键（租户、任务、兼职）保证一个任务对同一个兼职只记一件，并发审核也不会重复（openspec part-time-sourcing-settlement）。
     * 返回 1 表示新记了一件，0 表示已有。
     */
    @Insert("INSERT IGNORE INTO fin_part_time_piece (tenant_id, task_id, customer_inquiry_id, user_id, approved_date, approved_at, "
            + "reviewer_id, unit_price, create_by, update_by) VALUES (#{tenantId}, #{taskId}, #{inquiryId}, #{userId}, DATE(#{at}), #{at}, "
            + "#{reviewerId}, #{price}, #{operator}, #{operator})")
    int insertIfAbsent(@Param("tenantId") int tenantId, @Param("taskId") long taskId, @Param("inquiryId") long inquiryId,
                       @Param("userId") long userId, @Param("at") LocalDateTime at, @Param("reviewerId") long reviewerId,
                       @Param("price") BigDecimal price, @Param("operator") String operator);
}
