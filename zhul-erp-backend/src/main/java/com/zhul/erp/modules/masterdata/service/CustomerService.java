package com.zhul.erp.modules.masterdata.service;

import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.modules.masterdata.dto.AssignableOwnersVO;
import com.zhul.erp.modules.masterdata.dto.CustomerBatchDeleteResultVO;
import com.zhul.erp.modules.masterdata.dto.CustomerDetailVO;
import com.zhul.erp.modules.masterdata.dto.CustomerLeadCommand;
import com.zhul.erp.modules.masterdata.dto.CustomerPageQuery;
import com.zhul.erp.modules.masterdata.dto.CustomerProfileCountsVO;
import com.zhul.erp.modules.masterdata.dto.CustomerRefVO;
import com.zhul.erp.modules.masterdata.dto.CustomerTransferRequest;
import com.zhul.erp.modules.masterdata.dto.CustomerVO;
import com.zhul.erp.modules.masterdata.dto.SaveCustomerRequest;
import com.zhul.erp.modules.masterdata.dto.UpdateCustomerRequest;
import org.apache.poi.ss.usermodel.Workbook;

import java.util.List;

/**
 * 客户主数据。带 InScope 语义的方法（客户管理页、询盘录入的客户选择器）按当前用户的数据权限过滤；
 * {@link #getById}、{@link #search} 供询盘等模块在内部校验客户、按名称筛选，不按数据权限过滤。
 */
public interface CustomerService {

    /** 新增（管理页与询盘快速创建共用）。名称 + 国家查重命中时抛 CUSTOMER_DUPLICATE */
    CustomerVO create(SaveCustomerRequest req);

    /** 内部用：按名称模糊搜索启用客户，不按数据权限过滤 */
    List<CustomerVO> search(String keyword);

    /** 客户选择器：按名称 / 中文名 / 简称模糊搜索启用客户，按数据权限过滤 */
    List<CustomerVO> searchInScope(String keyword, boolean includePool);

    /** 内部用：未找到（不存在或已软删除）时返回 null，不按数据权限过滤 */
    CustomerVO getById(Long id);

    /** 跨模块回显名称用的引用信息，不按数据权限过滤；未找到返回 null */
    CustomerRefVO getRef(Long id);

    /** 详情 / 编辑取数，数据范围外或已删除时抛「客户不存在或无权查看」 */
    CustomerDetailVO getDetail(Long id);

    /** 当前用户数据范围内、未删除的客户；不在范围内时提示「客户不存在或无权查看」 */
    com.zhul.erp.modules.masterdata.entity.CustomerDO requireInScope(Long id);

    /** 查看用：数据范围内的客户，或在公海里的客户 */
    com.zhul.erp.modules.masterdata.entity.CustomerDO requireReadable(Long id);

    /** 放入公海：负责人本人，或有客户转移权限且客户在数据范围内 */
    void putIntoPool(com.zhul.erp.modules.masterdata.dto.CustomerPoolRequest req);

    /** 公海客户列表：所有能进客户管理的人都能看，按放入时间倒序 */
    PageResult<CustomerVO> poolPage(com.zhul.erp.modules.masterdata.dto.CustomerPoolQuery query);

    /** 认领公海客户：同时认领只有第一个成功 */
    void claim(Long id);

    /** 线索确认时把公海客户转给指定业务员并移出公海（openspec lead-intake）；已被认领时抛 {@code CUSTOMER_CLAIMED}，带认领人 */
    void claimForLead(Long id, Long ownerId);

    PageResult<CustomerVO> page(CustomerPageQuery query);

    /** 列表上方的建档统计（全部 / 已建档 / 待完善），按数据范围，不带其他筛选 */
    /** 「全部 / 已建档 / 待完善」数量：按列表的筛选条件统计，不看建档状态本身 */
    CustomerProfileCountsVO profileCounts(CustomerPageQuery query);

    void update(Long id, UpdateCustomerRequest req);

    void updateStatus(Long id, Integer status);

    void delete(Long id);

    /** 撤销线索自动处理时删除它建的客户：分配人可能看不到，不检查数据范围；其余与 {@link #delete} 相同 */
    void deleteFromLead(Long id);

    CustomerBatchDeleteResultVO batchDelete(List<Long> ids);

    void transfer(CustomerTransferRequest req);

    AssignableOwnersVO assignableOwners(boolean history);

    Workbook export(CustomerPageQuery query);

    /** 补算 name_key 为空的客户（启动时调用，幂等），返回处理条数 */
    int backfillNameKeys();

    /**
     * 登记商机时创建客户：客户名称可为空；按「名称 + 国家」、邮箱、WhatsApp、电话任一相同查重，
     * 命中时抛 CUSTOMER_DUPLICATE（detail 含 existingId、selectable、ownerName、displayName、matchedBy）。
     * 负责人为当前用户。返回新客户 ID。
     */
    Long createLead(CustomerLeadCommand cmd);
}
