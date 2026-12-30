package com.zhul.erp.modules.purchase.service;

import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.modules.purchase.dto.CancelPurchaseOrderRequest;
import com.zhul.erp.modules.purchase.dto.ConfirmPurchaseOrderRequest;
import com.zhul.erp.modules.purchase.dto.MoveItemsRequest;
import com.zhul.erp.modules.purchase.dto.PurchaseOrderListVO;
import com.zhul.erp.modules.purchase.dto.PurchaseOrderPageQuery;
import com.zhul.erp.modules.purchase.dto.PurchaseOrderStatsVO;
import com.zhul.erp.modules.purchase.dto.PurchaseOrderVO;
import com.zhul.erp.modules.purchase.dto.SavePurchaseOrderRequest;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import com.zhul.erp.framework.storage.FileStorageService.FileLink;

public interface PurchaseOrderService {

    /** 采购核对过下单后更新的型号备注：清除本单所有行的标红（openspec item-remark） */
    PurchaseOrderVO remarkChecked(Long id);

    /** 改表头备注，取消的单也能改；改动记进操作记录 */
    PurchaseOrderVO updateRemark(Long id, String remark);

    PageResult<PurchaseOrderListVO> page(PurchaseOrderPageQuery q);

    /** 符合列表条件的张数（含数据权限），口径同 page */
    long count(PurchaseOrderPageQuery q);

    /** 当前用户能看到的、某供应商的采购订单 ID（按数据权限） */
    List<Long> visibleIdsOfSupplier(Long supplierId);

    PurchaseOrderStatsVO stats();

    PurchaseOrderVO detail(Long id);

    PurchaseOrderVO save(Long id, SavePurchaseOrderRequest req);

    /** 草稿删除行，数量回到需求；草稿没有行时删除整单，返回 null */
    PurchaseOrderVO removeItems(Long id, List<Long> itemIds);

    /** 草稿行改到其他供应商，返回目标草稿的 ID */
    Long moveItems(Long id, MoveItemsRequest req);

    PurchaseOrderVO confirm(Long id, ConfirmPurchaseOrderRequest req);

    /** 草稿分批下单，返回新的采购订单（勾选了全部型号、全部数量时就是原草稿） */
    PurchaseOrderVO confirmBatch(Long id, com.zhul.erp.modules.purchase.dto.ConfirmBatchRequest req);

    PurchaseOrderVO cancel(Long id, CancelPurchaseOrderRequest req);

    /** 取消未发货的型号（openspec feedback-1229） */
    PurchaseOrderVO cancelUnshipped(Long id, com.zhul.erp.modules.purchase.dto.CancelUnshippedRequest req);

    /** 取消预览：各笔实付及选「会退款」后的处理（openspec po-cancel-refund）；没有实付或不是已下单时为空 */
    java.util.List<com.zhul.erp.modules.finance.dto.CancelSettlementVO> cancelPreview(Long id);

    /** 这张采购订单的应付已付多少、谁付的（取消未发货的型号前算供应商欠款用，openspec feedback-1229） */
    com.zhul.erp.modules.finance.dto.PoPaidVO paid(Long id);

    void deleteDraft(Long id);

    /** 线上店铺转为供应商：该店铺的草稿、已下单采购订单与建议这家店的需求都改为指向新供应商 */
    PurchaseOrderVO convertShop(Long id);

    PurchaseOrderVO uploadAttachment(Long id, MultipartFile file);

    PurchaseOrderVO deleteAttachment(Long id, Long attachmentId);

    /** 合同的临时访问链接：download=true 时强制下载，否则预览 */
    FileLink attachmentLink(Long id, Long attachmentId, boolean download);

    /** 登记已开票：实际开票日期、电子发票，可按实际发票调整开票金额与税点 */
    PurchaseOrderVO registerInvoice(Long id, com.zhul.erp.modules.purchase.dto.RegisterInvoiceRequest req);

    /** 撤销已开票，回到待开票 */
    PurchaseOrderVO revokeInvoice(Long id, String reason);

    /** 付款时登记供应商优惠（付款登记同一事务内调用） */
    void addDiscountOnPayment(Long poId, String name, java.math.BigDecimal amount);
}
