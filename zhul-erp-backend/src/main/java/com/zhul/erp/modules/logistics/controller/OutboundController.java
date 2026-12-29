package com.zhul.erp.modules.logistics.controller;

import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.common.result.Result;
import com.zhul.erp.modules.logistics.dto.ChangeForwarderRequest;
import com.zhul.erp.modules.logistics.dto.CountsVO;
import com.zhul.erp.modules.logistics.dto.ForwarderVO;
import com.zhul.erp.modules.logistics.dto.HandOverRequest;
import com.zhul.erp.modules.logistics.dto.MergePackRequest;
import com.zhul.erp.modules.logistics.dto.NoticeFormVO;
import com.zhul.erp.modules.logistics.dto.OutboundPageQuery;
import com.zhul.erp.modules.logistics.dto.OutboundVO;
import com.zhul.erp.modules.logistics.dto.PackRequest;
import com.zhul.erp.modules.logistics.dto.SaveNoticeRequest;
import com.zhul.erp.modules.logistics.service.OutboundService;
import com.zhul.erp.modules.logistics.support.LogisticsSupport;
import com.zhul.erp.modules.warehouse.dto.ReasonRequest;
import jakarta.validation.Valid;
import com.zhul.erp.framework.security.PermissionChecker;
import com.zhul.erp.modules.system.doclog.DocAttachRequest;
import com.zhul.erp.modules.system.doclog.DocRemarkRequest;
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
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** 发货通知（业务员，订单数据权限）与销售出库（仓库，看全部） */
@RestController
@RequestMapping("/api/v1/logistics")
@RequiredArgsConstructor
public class OutboundController {

    private static final String SO_MENU = "@perm.canAccessMenu('/sales/orders')";
    private static final String NOTICE = SO_MENU + " and @perm.has('sales:order:ship-notice')";
    private static final String WH_MENU = "@perm.canAccessMenu('/warehouse/outbounds')";
    private static final String PACK = WH_MENU + " and @perm.has('warehouse:outbound:pack')";
    private static final String ANY = "@perm.canAccessMenu('/sales/orders') or @perm.canAccessMenu('/warehouse/outbounds')"
            + " or @perm.canAccessMenu('/logistics/shipments') or @perm.canAccessMenu('/purchase/shipments')"
            + " or @perm.canAccessMenu('/logistics/statements')";

    private final PermissionChecker perm;
    private final OutboundService service;
    private final LogisticsSupport support;

    /** 启用的货代（服务商）；费用单收款方选「货代」也用它，所以费用管理菜单也能取（audit BUS-085） */
    @GetMapping("/forwarders")
    @PreAuthorize(ANY + " or @perm.canAccessMenu('/finance/expenses')")
    public Result<List<ForwarderVO>> forwarders(@RequestParam(required = false) Long customerId) {
        return Result.ok(support.forwarders(customerId));
    }

    @GetMapping("/outbounds/notice-form")
    @PreAuthorize(NOTICE)
    public Result<NoticeFormVO> noticeForm(@RequestParam(required = false) Long soId, @RequestParam(required = false) Long outboundId) {
        return Result.ok(service.noticeForm(soId, outboundId));
    }

    @PostMapping("/outbounds/notice")
    @PreAuthorize(NOTICE)
    public Result<OutboundVO> createNotice(@Valid @RequestBody SaveNoticeRequest req) {
        return Result.ok(service.createNotice(req));
    }

    @PutMapping("/outbounds/notice/{id}")
    @PreAuthorize(NOTICE)
    public Result<OutboundVO> updateNotice(@PathVariable Long id, @Valid @RequestBody SaveNoticeRequest req) {
        return Result.ok(service.updateNotice(id, req));
    }

    /** 改货代：待打包、已打包、已交货代且没放进出运单时可改，权限同发货通知（openspec feedback-1211） */
    @PutMapping("/outbounds/{id}/forwarder")
    @PreAuthorize(NOTICE)
    public Result<OutboundVO> changeForwarder(@PathVariable Long id, @Valid @RequestBody ChangeForwarderRequest req) {
        return Result.ok(service.changeForwarder(id, req));
    }

    @PostMapping("/outbounds/{id}/withdraw")
    @PreAuthorize(NOTICE)
    public Result<OutboundVO> withdraw(@PathVariable Long id, @Valid @RequestBody ReasonRequest req) {
        return Result.ok(service.withdraw(id, req.getReason()));
    }

    /** 订单上的销售出库单 */
    @GetMapping("/outbounds/by-order/{soId}")
    @PreAuthorize(SO_MENU)
    public Result<List<OutboundVO>> byOrder(@PathVariable Long soId) {
        return Result.ok(service.byOrder(soId));
    }

    @PostMapping("/outbounds/page")
    @PreAuthorize(WH_MENU)
    public Result<PageResult<OutboundVO>> page(@RequestBody OutboundPageQuery query) {
        return Result.ok(service.page(query));
    }

    @GetMapping("/outbounds/counts")
    @PreAuthorize(WH_MENU)
    public Result<CountsVO> counts() {
        return Result.ok(service.counts());
    }

    /** 销售出库单详情页：仓库人员看全部，业务员（销售订单菜单）按订单所属业务员（change warehouse-logistics-docs） */
    @GetMapping("/outbounds/{id}")
    @PreAuthorize(ANY)
    public Result<OutboundVO> detail(@PathVariable Long id) {
        return Result.ok(service.detail(id, scoped()));
    }

    @PostMapping("/outbounds/{id}/remark")
    @PreAuthorize(ANY)
    public Result<OutboundVO> remark(@PathVariable Long id, @Valid @RequestBody DocRemarkRequest req) {
        return Result.ok(service.remark(id, req.getRemark(), scoped()));
    }

    @PostMapping("/outbounds/{id}/attachments")
    @PreAuthorize(ANY)
    public Result<OutboundVO> attach(@PathVariable Long id, @Valid @RequestBody DocAttachRequest req) {
        return Result.ok(service.attach(id, req.getIds(), scoped()));
    }

    @DeleteMapping("/outbounds/{id}/attachments/{attachmentId}")
    @PreAuthorize(ANY)
    public Result<OutboundVO> removeAttachment(@PathVariable Long id, @PathVariable Long attachmentId) {
        return Result.ok(service.removeAttachment(id, attachmentId, scoped()));
    }

    private boolean scoped() {
        return !perm.canAccessMenu("/warehouse/outbounds");
    }

    @PutMapping("/outbounds/{id}/pack")
    @PreAuthorize(PACK)
    public Result<OutboundVO> pack(@PathVariable Long id, @Valid @RequestBody PackRequest req) {
        return Result.ok(service.pack(id, req));
    }

    /** 合并打包（openspec outbound-merge-pack）：同一客户、同一货代的几张待打包单一次装箱 */
    @PostMapping("/outbounds/merge-pack")
    @PreAuthorize(PACK)
    public Result<List<OutboundVO>> mergePack(@Valid @RequestBody MergePackRequest req) {
        return Result.ok(service.mergePack(req));
    }

    /** 拆开合并打包组：整组箱子作废，组内各单回到待打包 */
    @PostMapping("/outbounds/{id}/split")
    @PreAuthorize(PACK)
    public Result<OutboundVO> split(@PathVariable Long id, @Valid @RequestBody ReasonRequest req) {
        return Result.ok(service.split(id, req.getReason()));
    }

    @PostMapping("/outbounds/hand-over")
    @PreAuthorize(PACK)
    public Result<List<OutboundVO>> handOver(@Valid @RequestBody HandOverRequest req) {
        return Result.ok(service.handOver(req));
    }

    /** 修改国内快递：已交货代的，同一票快递上的销售出库单一起更新（openspec feedback-1229） */
    @PutMapping("/outbounds/{id}/courier")
    @PreAuthorize(PACK)
    public Result<OutboundVO> updateCourier(@PathVariable Long id,
                                            @Valid @RequestBody com.zhul.erp.modules.logistics.dto.UpdateCourierRequest req) {
        return Result.ok(service.updateCourier(id, req));
    }

    @PostMapping("/outbounds/{id}/undo-hand-over")
    @PreAuthorize(PACK)
    public Result<OutboundVO> undoHandOver(@PathVariable Long id, @Valid @RequestBody ReasonRequest req) {
        return Result.ok(service.undoHandOver(id, req.getReason()));
    }
}
