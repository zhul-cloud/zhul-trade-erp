package com.zhul.erp.modules.inquiry.customerinquiry.service;

import com.zhul.erp.framework.storage.FileStorageService.FileLink;
import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.modules.inquiry.customerinquiry.dto.AppendRequest;
import com.zhul.erp.modules.inquiry.customerinquiry.dto.AppendVO;
import com.zhul.erp.modules.inquiry.customerinquiry.dto.ConfirmRequest;
import com.zhul.erp.modules.inquiry.customerinquiry.dto.CustomerInquiryDetailVO;
import com.zhul.erp.modules.inquiry.customerinquiry.dto.InquiryModelLineVO;
import com.zhul.erp.modules.inquiry.customerinquiry.dto.CustomerInquiryPageQuery;
import com.zhul.erp.modules.inquiry.customerinquiry.dto.CustomerInquiryVO;
import com.zhul.erp.modules.crm.dto.OpportunityDetailVO;
import com.zhul.erp.modules.inquiry.customerinquiry.dto.CustomerTypeVO;
import com.zhul.erp.modules.inquiry.customerinquiry.dto.InquiryDownstreamVO;
import com.zhul.erp.modules.inquiry.customerinquiry.dto.DraftVO;
import com.zhul.erp.modules.inquiry.customerinquiry.dto.SubmitCustomerInquiryRequest;
import com.zhul.erp.modules.inquiry.customerinquiry.dto.UpdateCustomerInquiryRequest;
import com.zhul.erp.modules.inquiry.customerinquiry.dto.UploadedFileVO;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;

/** 询盘单：录入、AI 解析或手动录入、确认生成型号明细与询价任务、改选价格、取消 */
public interface CustomerInquiryService {

    UploadedFileVO uploadAttachment(MultipartFile file);

    /** 把来源商机的一个附件复制为询盘附件 */
    UploadedFileVO copyOpportunityAttachment(Long opportunityId, Long attachmentId);

    /** 新老客户判断：该客户此前有已成交询盘即为老客户 */
    CustomerTypeVO customerType(Long customerId);

    CustomerInquiryVO submit(SubmitCustomerInquiryRequest req);

    /**
     * 由线索创建询盘单并发起 AI 解析（openspec lead-intake）：负责人为线索的负责人，不取当前登录人。
     * 解析在事务提交后才发出；AI 没配置或暂不可用时询盘停在「待解析」，不影响建单。
     */
    CustomerInquiryVO submitFromLead(SubmitCustomerInquiryRequest req, Long ownerId);

    PageResult<CustomerInquiryVO> page(CustomerInquiryPageQuery query);

    CustomerInquiryDetailVO detail(Long id);

    /** 询盘的全部型号（列表「查看」弹窗）：待确认时为 AI 识别结果 */
    List<InquiryModelLineVO> models(Long id);

    /** 列表「查看」弹窗分页：已确认的询盘按型号明细分页查询，待确认的按 AI 解析结果分页 */
    com.zhul.erp.common.result.PageResult<InquiryModelLineVO> modelsPage(Long id, int page, int pageSize);

    /** 附件的临时访问链接：download=true 时强制下载，否则预览 */
    FileLink attachmentLink(Long id, Long attachmentId, boolean download);

    CustomerInquiryVO startParse(Long id);

    CustomerInquiryVO retryParse(Long id);

    DraftVO draft(Long id);

    void confirm(Long id, ConfirmRequest req);

    /** 本公司的自动确认小时数，0 为关闭 */
    int autoConfirmHours();

    /** 改自动确认小时数；改为 0 时，还在等待的询盘都不再自动确认 */
    void setAutoConfirmHours(int hours);

    /** 正在修改时把自动确认时间推到至少 15 分钟之后，返回新的时间；没有计划自动确认时返回空 */
    java.time.LocalDateTime deferAutoConfirm(Long id);

    /** 后台任务用：到时的询盘按确认页的默认内容确认；不满足条件的改为提醒负责人 */
    void autoConfirm(Long id);

    /** 后台任务用：不再自动确认，给负责人发待办 */
    void remindUnconfirmed(Long id, String reason);

    /** 后台任务用：出错时推后 10 分钟再试 */
    void postponeAutoConfirm(Long id);

    /** 追加型号：询价中、可报价、已报价的询盘单，AI 解析或手动录入（spec inquiry/inquiry-intake「追加型号」） */
    AppendVO startAppend(Long id, AppendRequest req);

    AppendVO retryAppend(Long id, Long appendId);

    DraftVO appendDraft(Long id, Long appendId);

    void confirmAppend(Long id, Long appendId, ConfirmRequest req);

    void discardAppend(Long id, Long appendId);

    void cancel(Long id);

    /** 新建询盘时可关联的商机：这个客户进行中、数据权限内的商机，最近更新的在前 */
    List<OpportunityDetailVO> opportunityOptions(Long customerId);

    /** 引用这条询盘、未取消或作废的下游单据 */
    List<InquiryDownstreamVO> downstream(Long id);

    /** 删除询盘（软删除）：有下游单据时不能删除；已取消的询价任务一并删除 */
    void delete(Long id);

    /** 撤销线索自动处理时删除它建的询盘：分配人可能看不到，不检查数据范围；其余与 {@link #delete} 相同 */
    void deleteFromLead(Long id);

    /** 调整询盘等级，记操作日志 */
    void updateLevel(Long id, Integer level);

    /** 修改询盘单：来源、日期、报价截止、紧急、关联商机、附件、备注 */
    void update(Long id, UpdateCustomerInquiryRequest req);

    /** 改铭牌图片对应的型号，inquiryItemId 为 0 时改为未对应；写操作日志并重建素材索引 */
    void linkNameplate(Long id, Long attachmentId, Long inquiryItemId);

    /** 询盘附件与铭牌图片互转，立即生效；转换后为未对应型号，写操作日志并重建素材索引 */
    void moveAttachment(Long id, Long attachmentId, boolean nameplate);

    /** 业务员填写或清空真实型号（spec inquiry/inquiry-intake「业务员填写真实型号」），权限同修改询盘 */
    com.zhul.erp.modules.inquiry.customerinquiry.dto.ActualModelVO saveActualModel(Long id, Long itemId, String actualModel);

    /** 业务员写或清空型号备注（openspec item-remark），权限同修改询盘 */
    com.zhul.erp.modules.sales.dto.ItemRemarkVO saveItemRemark(Long id, Long itemId, String remark);

    /** 业务员核实完被退回的存疑型号后清除提醒 */
    void markReviewed(Long id);

    /** 询盘里等业务员核实的询价任务（采购以型号存疑退回） */
    java.util.List<com.zhul.erp.modules.inquiry.customerinquiry.dto.ReturnedTaskVO> returnedTasks(Long id);

    /** 业务员核实型号：填真实型号、补铭牌照片，任务回到待分配 */
    void verifyReturned(Long id, com.zhul.erp.modules.inquiry.customerinquiry.dto.VerifyReturnedRequest req);

    void applyParseSuccess(Long aiTaskId, String outputJson);

    void applyParseFailure(Long aiTaskId, String errorMessage);

}
