package com.zhul.erp.modules.website.repository;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.zhul.erp.modules.website.entity.WebsiteSiteJobDO;
import org.apache.ibatis.annotations.Mapper;

@Mapper
public interface WebsiteSiteJobMapper extends BaseMapper<WebsiteSiteJobDO> {

    /**
     * 符合条件的最新一条任务：先只取 id 排序，再按 id 读整条。
     * result 每条可达数百 KB，带着它排序会超出数据库排序内存（Out of sort memory）。
     */
    default WebsiteSiteJobDO selectNewest(LambdaQueryWrapper<WebsiteSiteJobDO> where) {
        WebsiteSiteJobDO top = selectOne(where.select(WebsiteSiteJobDO::getId)
                .orderByDesc(WebsiteSiteJobDO::getId).last("LIMIT 1"));
        return top == null ? null : selectById(top.getId());
    }
}
