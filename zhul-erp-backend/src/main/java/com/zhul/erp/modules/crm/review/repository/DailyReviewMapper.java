package com.zhul.erp.modules.crm.review.repository;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.zhul.erp.modules.crm.review.entity.DailyReviewDO;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface DailyReviewMapper extends BaseMapper<DailyReviewDO> {

    /** 决定、完成、更新、写 AI 结果前加行锁：两人同时操作时，后到的看到新状态 */
    @Select("SELECT id FROM daily_review WHERE id = #{id} FOR UPDATE")
    Long lockById(@Param("id") Long id);
}
