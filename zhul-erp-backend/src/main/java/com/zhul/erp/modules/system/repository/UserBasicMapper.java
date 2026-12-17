package com.zhul.erp.modules.system.repository;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.zhul.erp.modules.system.entity.UserBasicDO;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

/** 查询的租户条件由租户拦截器追加 */
@Mapper
public interface UserBasicMapper extends BaseMapper<UserBasicDO> {

    /** 角色带某个按钮权限的用户 */
    @Select("SELECT u.id FROM user_basic u JOIN role_resource rr ON rr.role_code = u.role_code"
            + " JOIN resource r ON r.id = rr.resource_id WHERE r.permission = #{permission}")
    List<Integer> idsByPermission(@Param("permission") String permission);

    /** 名下有客户（含公海客户的上一任）、商机、询盘、报价单、形式发票或销售订单的用户 */
    @Select("SELECT owner_id FROM customer UNION SELECT last_owner_id FROM customer UNION SELECT owner_id FROM opportunity UNION SELECT owner_id FROM customer_inquiry"
            + " UNION SELECT owner_id FROM quotation UNION SELECT owner_id FROM proforma_invoice UNION SELECT owner_id FROM sales_order")
    List<Integer> salesOwnerIds();

    /** 当过采购订单、订单型号或供应商采购员的用户 */
    @Select("SELECT purchaser_id FROM purchase_order UNION SELECT purchaser_id FROM sales_order_item"
            + " UNION SELECT purchaser_id FROM supplier")
    List<Integer> purchaserIds();
}
