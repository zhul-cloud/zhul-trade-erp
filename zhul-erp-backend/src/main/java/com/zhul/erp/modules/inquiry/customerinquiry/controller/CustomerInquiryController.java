package com.zhul.erp.modules.inquiry.customerinquiry.controller;

import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.common.result.Result;
import com.zhul.erp.modules.inquiry.customerinquiry.dto.AppendRequest;
import com.zhul.erp.modules.inquiry.customerinquiry.dto.AttachmentKindRequest;
import com.zhul.erp.modules.inquiry.customerinquiry.dto.AppendVO;
import com.zhul.erp.modules.inquiry.customerinquiry.dto.AutoConfirmSettingVO;
import com.zhul.erp.modules.inquiry.customerinquiry.dto.ConfirmRequest;
import com.zhul.erp.modules.inquiry.customerinquiry.dto.CustomerInquiryDetailVO;
import com.zhul.erp.modules.inquiry.customerinquiry.dto.InquiryModelLineVO;
import com.zhul.erp.modules.inquiry.customerinquiry.dto.CustomerInquiryPageQuery;
import com.zhul.erp.modules.inquiry.customerinquiry.dto.ActualModelVO;
import com.zhul.erp.modules.inquiry.customerinquiry.dto.CustomerInquiryVO;
import com.zhul.erp.modules.inquiry.sourcing.dto.ActualModelRequest;
import com.zhul.erp.modules.crm.dto.OpportunityDetailVO;
import com.zhul.erp.modules.inquiry.customerinquiry.dto.CustomerTypeVO;
import com.zhul.erp.modules.inquiry.customerinquiry.dto.InquiryDownstreamVO;
import com.zhul.erp.modules.inquiry.customerinquiry.dto.DraftVO;
import com.zhul.erp.modules.inquiry.customerinquiry.dto.PriceMatchVO;
import com.zhul.erp.modules.inquiry.customerinquiry.dto.SubmitCustomerInquiryRequest;
import com.zhul.erp.modules.inquiry.customerinquiry.dto.NameplateLinkRequest;
import com.zhul.erp.modules.inquiry.customerinquiry.dto.UpdateCustomerInquiryRequest;
import com.zhul.erp.modules.inquiry.customerinquiry.dto.UpdateInquiryLevelRequest;
import com.zhul.erp.modules.inquiry.customerinquiry.dto.UploadedFileVO;
import com.zhul.erp.modules.inquiry.customerinquiry.service.CustomerInquiryService;
import com.zhul.erp.modules.inquiry.sourcing.service.PriceHistoryService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.Map;
import com.zhul.erp.framework.storage.FileStorageService.FileLink;

/** 询盘单：要求能访问「询盘单」菜单，数据范围按负责人 */
@RestController
@RequestMapping("/api/v1/inquiry/customer-inquiries")
@RequiredArgsConstructor
@PreAuthorize("@perm.canAccessMenu('/inquiry/customer-inquiries')")
public class CustomerInquiryController {

    private final CustomerInquiryService service;
    private final PriceHistoryService priceHistoryService;
    private final com.zhul.erp.modules.inquiry.sourcing.service.SourcingTaskService sourcingTaskService;
    private final com.zhul.erp.modules.inquiry.customerinquiry.service.InquiryNotesService notesService;

    @PostMapping("/attachments")
    public Result<UploadedFileVO> upload(@RequestPart("file") MultipartFile file) {
        return Result.ok(service.uploadAttachment(file));
    }

    @PostMapping("/attachments/from-opportunity")
    public Result<UploadedFileVO> copyFromOpportunity(@RequestBody Map<String, Long> body) {
        return Result.ok(service.copyOpportunityAttachment(body.get("opportunityId"), body.get("attachmentId")));
    }

    @GetMapping("/customer-type")
    public Result<CustomerTypeVO> customerType(@RequestParam Long customerId) {
        return Result.ok(service.customerType(customerId));
    }

    /** 确认页逐行查询询价记录（手动录入时填完型号即调用） */
    /** 新建询盘时可关联的商机：这个客户进行中的商机，最近更新的在前 */
    @GetMapping("/opportunity-options")
    public Result<List<OpportunityDetailVO>> opportunityOptions(@RequestParam Long customerId) {
        return Result.ok(service.opportunityOptions(customerId));
    }

    @GetMapping("/price-match")
    public Result<PriceMatchVO> priceMatch(@RequestParam String brand, @RequestParam String model) {
        return Result.ok(priceHistoryService.match(brand, model));
    }

    @PostMapping
    public Result<CustomerInquiryVO> submit(@Valid @RequestBody SubmitCustomerInquiryRequest req) {
        return Result.ok(service.submit(req));
    }

    @PostMapping("/page")
    public Result<PageResult<CustomerInquiryVO>> page(@RequestBody CustomerInquiryPageQuery query) {
        return Result.ok(service.page(query));
    }

    @GetMapping("/{id}")
    public Result<CustomerInquiryDetailVO> detail(@PathVariable Long id) {
        return Result.ok(service.detail(id));
    }

    /** 列表「查看」弹窗：询盘的全部型号 */
    @GetMapping("/{id}/models")
    public Result<List<InquiryModelLineVO>> models(@PathVariable Long id) {
        return Result.ok(service.models(id));
    }

    /** 列表「查看」弹窗分页：每页默认 20 个型号 */
    @GetMapping("/{id}/models/page")
    public Result<PageResult<InquiryModelLineVO>> modelsPage(@PathVariable Long id,
            @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "20") int pageSize) {
        return Result.ok(service.modelsPage(id, page, pageSize));
    }

    /** 附件的临时访问链接：download=true 时强制下载，否则预览 */
    @GetMapping("/{id}/attachments/{attachmentId}/url")
    public Result<FileLink> attachmentUrl(@PathVariable Long id, @PathVariable Long attachmentId,
                                          @RequestParam(defaultValue = "false") boolean download) {
        return Result.ok(service.attachmentLink(id, attachmentId, download));
    }

    @PostMapping("/{id}/start-parse")
    public Result<CustomerInquiryVO> startParse(@PathVariable Long id) {
        return Result.ok(service.startParse(id));
    }

    @PostMapping("/{id}/retry-parse")
    public Result<CustomerInquiryVO> retryParse(@PathVariable Long id) {
        return Result.ok(service.retryParse(id));
    }

    @GetMapping("/{id}/draft")
    public Result<DraftVO> draft(@PathVariable Long id) {
        return Result.ok(service.draft(id));
    }

    @PostMapping("/{id}/confirm")
    public Result<Void> confirm(@PathVariable Long id, @Valid @RequestBody ConfirmRequest req) {
        service.confirm(id, req);
        return Result.ok();
    }

    /** 询盘自动确认的小时数，0 为关闭 */
    @GetMapping("/auto-confirm")
    public Result<AutoConfirmSettingVO> autoConfirm() {
        return Result.ok(setting(service.autoConfirmHours()));
    }

    @PutMapping("/auto-confirm")
    @PreAuthorize("@perm.canAccessMenu('/inquiry/customer-inquiries') and @perm.has('inquiry:customer:auto-confirm')")
    public Result<AutoConfirmSettingVO> setAutoConfirm(@Valid @RequestBody AutoConfirmSettingVO req) {
        service.setAutoConfirmHours(req.getHours());
        return Result.ok(setting(service.autoConfirmHours()));
    }

    private static AutoConfirmSettingVO setting(int hours) {
        AutoConfirmSettingVO vo = new AutoConfirmSettingVO();
        vo.setHours(hours);
        return vo;
    }

    /** 确认页有未保存的修改时调用：自动确认时间推到至少 15 分钟之后 */
    @PostMapping("/{id}/defer-auto-confirm")
    public Result<java.time.LocalDateTime> deferAutoConfirm(@PathVariable Long id) {
        return Result.ok(service.deferAutoConfirm(id));
    }

    @PostMapping("/{id}/appends")
    public Result<AppendVO> startAppend(@PathVariable Long id, @Valid @RequestBody AppendRequest req) {
        return Result.ok(service.startAppend(id, req));
    }

    @PostMapping("/{id}/appends/{appendId}/retry")
    public Result<AppendVO> retryAppend(@PathVariable Long id, @PathVariable Long appendId) {
        return Result.ok(service.retryAppend(id, appendId));
    }

    @GetMapping("/{id}/appends/{appendId}/draft")
    public Result<DraftVO> appendDraft(@PathVariable Long id, @PathVariable Long appendId) {
        return Result.ok(service.appendDraft(id, appendId));
    }

    @PostMapping("/{id}/appends/{appendId}/confirm")
    public Result<Void> confirmAppend(@PathVariable Long id, @PathVariable Long appendId, @Valid @RequestBody ConfirmRequest req) {
        service.confirmAppend(id, appendId, req);
        return Result.ok();
    }

    @PostMapping("/{id}/appends/{appendId}/discard")
    public Result<Void> discardAppend(@PathVariable Long id, @PathVariable Long appendId) {
        service.discardAppend(id, appendId);
        return Result.ok();
    }

    @PutMapping("/{id}")
    public Result<Void> update(@PathVariable Long id, @Valid @RequestBody UpdateCustomerInquiryRequest req) {
        service.update(id, req);
        return Result.ok();
    }

    // ---------------------------------------------------------------- 备注与补充附件（openspec quote-pi-inquiry-docs）
    // 补充附件用 /files：/attachments 是录入、追加时的原始附件（另一张表、另一套 ID），两者不混用

    @PutMapping("/{id}/remark")
    public Result<com.zhul.erp.modules.system.doclog.DocNotesVO> saveRemark(@PathVariable Long id,
            @Valid @RequestBody com.zhul.erp.modules.system.doclog.DocRemarkRequest req) {
        return Result.ok(notesService.saveRemark(id, req.getRemark()));
    }

    @PostMapping("/{id}/files")
    public Result<com.zhul.erp.modules.system.doclog.DocNotesVO> attachFiles(@PathVariable Long id,
            @Valid @RequestBody com.zhul.erp.modules.system.doclog.DocAttachRequest req) {
        return Result.ok(notesService.attach(id, req.getIds()));
    }

    @DeleteMapping("/{id}/files/{attachmentId}")
    public Result<com.zhul.erp.modules.system.doclog.DocNotesVO> removeFile(@PathVariable Long id, @PathVariable Long attachmentId) {
        return Result.ok(notesService.removeAttachment(id, attachmentId));
    }

    /** 业务员填写或清空真实型号（spec inquiry/inquiry-intake「业务员填写真实型号」），权限同修改询盘 */
    @PutMapping("/{id}/items/{itemId}/actual-model")
    public Result<ActualModelVO> saveActualModel(@PathVariable Long id, @PathVariable Long itemId,
                                                 @Valid @RequestBody ActualModelRequest req) {
        return Result.ok(service.saveActualModel(id, itemId, req.getActualModel()));
    }

    /** 业务员写或清空型号备注（openspec item-remark），权限同修改询盘 */
    @PutMapping("/{id}/items/{itemId}/remark")
    public Result<com.zhul.erp.modules.sales.dto.ItemRemarkVO> saveItemRemark(@PathVariable Long id, @PathVariable Long itemId,
            @Valid @RequestBody com.zhul.erp.modules.sales.dto.ItemRemarkRequest req) {
        return Result.ok(service.saveItemRemark(id, itemId, req.getRemark()));
    }

    /** 改铭牌图片对应的型号（spec inquiry/inquiry-intake「铭牌图片」），权限同修改询盘 */
    @PutMapping("/{id}/nameplates/{attachmentId}")
    public Result<Void> linkNameplate(@PathVariable Long id, @PathVariable Long attachmentId,
                                      @Valid @RequestBody NameplateLinkRequest req) {
        service.linkNameplate(id, attachmentId, req.getInquiryItemId());
        return Result.ok();
    }

    /** 询盘附件与铭牌图片互转（spec inquiry/inquiry-intake「铭牌图片与询盘附件互转」），权限同修改询盘 */
    @PutMapping("/{id}/attachments/{attachmentId}/kind")
    public Result<Void> moveAttachment(@PathVariable Long id, @PathVariable Long attachmentId,
                                       @Valid @RequestBody AttachmentKindRequest req) {
        service.moveAttachment(id, attachmentId, req.getNameplate());
        return Result.ok();
    }

    @PutMapping("/{id}/level")
    public Result<Void> updateLevel(@PathVariable Long id, @Valid @RequestBody UpdateInquiryLevelRequest req) {
        service.updateLevel(id, req.getLevel());
        return Result.ok();
    }

    @PutMapping("/{id}/cancel")
    public Result<Void> cancel(@PathVariable Long id) {
        service.cancel(id);
        return Result.ok();
    }

    @GetMapping("/{id}/downstream")
    public Result<List<InquiryDownstreamVO>> downstream(@PathVariable Long id) {
        return Result.ok(service.downstream(id));
    }

    /** 询盘负责人把待业务处理的任务转给采购 */
    @PostMapping("/sourcing-tasks/transfer")
    public Result<Void> transferTasks(@Valid @RequestBody com.zhul.erp.modules.inquiry.sourcing.dto.TaskIdsRequest req) {
        sourcingTaskService.transferToPurchasing(req.getTaskIds());
        return Result.ok();
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("@perm.canAccessMenu('/inquiry/customer-inquiries') and @perm.has('inquiry:customer:delete')")
    public Result<Void> delete(@PathVariable Long id) {
        service.delete(id);
        return Result.ok();
    }

    @PostMapping("/{id}/reviewed")
    public Result<Void> reviewed(@PathVariable Long id) {
        service.markReviewed(id);
        return Result.ok();
    }

    /** 等业务员核实的询价任务（12-04 反馈第 3 条），权限同查看询盘 */
    @GetMapping("/{id}/returned-tasks")
    public Result<java.util.List<com.zhul.erp.modules.inquiry.customerinquiry.dto.ReturnedTaskVO>> returnedTasks(@PathVariable Long id) {
        return Result.ok(service.returnedTasks(id));
    }

    /** 核实型号后任务回到待分配，权限同修改询盘 */
    @PostMapping("/{id}/verify-returned")
    public Result<Void> verifyReturned(@PathVariable Long id,
                                       @Valid @RequestBody com.zhul.erp.modules.inquiry.customerinquiry.dto.VerifyReturnedRequest req) {
        service.verifyReturned(id, req);
        return Result.ok();
    }
}
