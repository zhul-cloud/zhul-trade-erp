package com.zhul.erp.modules.sales.service.impl;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.modules.attachment.service.AttachmentService;
import com.zhul.erp.common.utils.MigratedGuard;
import com.zhul.erp.common.result.PageResult;
import com.zhul.erp.framework.security.DataScopeResolver;
import com.zhul.erp.modules.inquiry.customerinquiry.entity.CustomerInquiryDO;
import com.zhul.erp.modules.inquiry.customerinquiry.repository.CustomerInquiryMapper;
import com.zhul.erp.modules.inquiry.support.CurrentUserResolver;
import com.zhul.erp.modules.inquiry.support.DocItemProducts;
import com.zhul.erp.modules.inquiry.support.DocModels;
import com.zhul.erp.modules.inquiry.support.InquiryLookups;
import com.zhul.erp.modules.masterdata.entity.CustomerDO;
import com.zhul.erp.modules.masterdata.repository.CustomerMapper;
import com.zhul.erp.modules.quotation.constants.QuotationConstants;
import com.zhul.erp.modules.quotation.entity.QuotationDO;
import com.zhul.erp.modules.quotation.entity.QuotationItemDO;
import com.zhul.erp.modules.quotation.repository.QuotationItemMapper;
import com.zhul.erp.modules.quotation.repository.QuotationMapper;
import com.zhul.erp.modules.quotation.support.QuotationDeals;
import com.zhul.erp.modules.quotation.support.QuotationRenderModels;
import com.zhul.erp.modules.quotation.support.QuotationStore;
import com.zhul.erp.modules.finance.dto.OrderCostVO;
import com.zhul.erp.modules.sales.constants.SalesConstants;
import com.zhul.erp.modules.sales.dto.ChainVO;
import com.zhul.erp.modules.sales.dto.PartialCancelPreviewVO;
import com.zhul.erp.modules.sales.dto.PartialCancelRequest;
import com.zhul.erp.modules.sales.dto.PartyDTO;
import com.zhul.erp.modules.sales.dto.PiFeeVO;
import com.zhul.erp.modules.sales.dto.PiItemVO;
import com.zhul.erp.modules.sales.dto.SalesOrderListVO;
import com.zhul.erp.modules.sales.dto.SalesOrderPageQuery;
import com.zhul.erp.modules.sales.dto.SalesOrderVO;
import com.zhul.erp.modules.sales.entity.PiFeeDO;
import com.zhul.erp.modules.sales.entity.PiItemDO;
import com.zhul.erp.modules.sales.entity.PiVersionDO;
import com.zhul.erp.modules.sales.entity.ProformaInvoiceDO;
import com.zhul.erp.modules.sales.entity.SalesOrderDO;
import com.zhul.erp.modules.sales.entity.SalesOrderFeeDO;
import com.zhul.erp.modules.sales.entity.SalesOrderItemDO;
import com.zhul.erp.modules.sales.repository.PiItemMapper;
import com.zhul.erp.modules.sales.repository.ProformaInvoiceMapper;
import com.zhul.erp.modules.sales.repository.SalesOrderFeeMapper;
import com.zhul.erp.modules.sales.repository.SalesOrderItemMapper;
import com.zhul.erp.modules.sales.repository.SalesOrderMapper;
import com.zhul.erp.modules.sales.service.PiService;
import com.zhul.erp.modules.sales.service.SalesOrderService;
import com.zhul.erp.modules.sales.support.OrderOverdue;
import com.zhul.erp.modules.sales.support.PurchaseHold;
import com.zhul.erp.modules.sales.support.PiStore;
import com.zhul.erp.modules.sales.support.OrderProgress;
import com.zhul.erp.modules.sales.dto.ConvertOrderRequest;
import com.zhul.erp.modules.sales.dto.CreateOrderRequest;
import com.zhul.erp.modules.sales.dto.OrderItemsRequest;
import com.zhul.erp.modules.sales.dto.ReceiptVO;
import com.zhul.erp.modules.sales.dto.SalesOrderItemVO;
import com.zhul.erp.modules.sales.dto.SalesOrderStatsVO;
import com.zhul.erp.modules.sales.dto.OrderCandidatePiVO;
import com.zhul.erp.modules.sales.entity.PaymentReceiptDO;
import com.zhul.erp.modules.system.entity.UserBasicDO;
import com.zhul.erp.modules.inquiry.constants.InquiryConstants;
import com.zhul.erp.modules.system.constants.DocumentType;
import com.zhul.erp.modules.system.service.DocumentNumberService;
import com.zhul.erp.modules.system.service.LogService;
import com.zhul.erp.modules.system.service.BusinessUnitService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Comparator;
import java.util.Locale;
import java.util.stream.Stream;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeSet;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class SalesOrderServiceImpl implements SalesOrderService {

    private final com.zhul.erp.modules.product.service.ProductLookupService productLookup;
    private final DocItemProducts docItemProducts;
    private final com.zhul.erp.modules.finance.service.OrderCostService orderCostService;
    private final com.zhul.erp.modules.aftersales.repository.AfterSalesMapper afterSalesMapper;

    private static final int KEYWORD_LIMIT = 500;
    private static final Map<Integer, String> SO_STATUS_NAMES = Map.of(SalesConstants.SO_ACTIVE, "有效", SalesConstants.SO_CANCELLED, "已取消");
    private static final Map<Integer, String> INQUIRY_STATUS_NAMES = Map.of(1, "待解析", 2, "解析中", 3, "待确认", 4, "解析失败",
            5, "询价中", 6, "可报价", 7, "已报价", 8, "已成交", 9, "未成交", 10, "已取消");

    private final com.zhul.erp.modules.product.candidate.service.ProductArchiver productArchiver;
    private final BusinessUnitService businessUnitService;
    private final SalesOrderMapper orderMapper;
    private static final int MAX_ORDER_FEES = 10;

    private final SalesOrderItemMapper orderItemMapper;
    private final SalesOrderFeeMapper orderFeeMapper;
    private final ProformaInvoiceMapper piMapper;
    private final PiItemMapper piItemMapper;
    private final QuotationMapper quotationMapper;
    private final QuotationItemMapper quotationItemMapper;
    private final CustomerInquiryMapper inquiryMapper;
    private final CustomerMapper customerMapper;
    private final PiStore piStore;
    private final PiService piService;
    private final QuotationStore quotationStore;
    private final QuotationDeals deals;
    private final DocumentNumberService documentNumberService;
    private final DataScopeResolver dataScopeResolver;
    private final CurrentUserResolver currentUser;
    private final com.zhul.erp.modules.sales.support.ItemRemarks itemRemarks;
    private final InquiryLookups lookups;
    private final com.zhul.erp.modules.inquiry.support.DocModelLookup docModelLookup;
    private final LogService logService;
    private final com.zhul.erp.modules.sales.repository.PaymentReceiptMapper receiptMapper;
    private final com.zhul.erp.modules.inquiry.sourcing.repository.SourcingQuoteMapper sourcingQuoteMapper;
    private final com.zhul.erp.modules.system.repository.UserBasicMapper userBasicMapper;
    private final com.zhul.erp.modules.system.service.ExchangeRateService exchangeRateService;
    private final com.zhul.erp.modules.sales.support.PiDefaults piDefaults;
    private final com.zhul.erp.modules.sales.support.ReceiptViews receiptViews;
    private final OrderProgress progress;
    private final AttachmentService attachmentService;
    private final com.zhul.erp.modules.purchase.support.RequirementLifecycle requirementLifecycle;
    private final com.zhul.erp.modules.purchase.support.PurchaseLinks purchaseLinks;
    private final com.zhul.erp.modules.finance.service.CreditUsageService creditUsage;
    private final com.zhul.erp.modules.purchase.support.RequirementReduction requirementReduction;
    private final com.zhul.erp.modules.inventory.service.InventoryHooks inventoryHooks;
    private final com.zhul.erp.modules.purchase.support.PurchaseNotices purchaseNotices;
    private final com.zhul.erp.modules.purchase.support.OrderPurchaseProgress purchaseProgress;
    private final com.zhul.erp.modules.logistics.support.LogisticsQty logisticsQty;
    private final com.zhul.erp.modules.sales.support.PiSummary piSummary;
    private final com.zhul.erp.modules.sales.support.RefundOffsets refundOffsets;
    private final PurchaseHold purchaseHold;
    private final com.zhul.erp.modules.sales.repository.SalesOrderPartialCancelMapper partialCancelMapper;
    private final com.zhul.erp.modules.crm.followup.support.FollowupHooks followupHooks;
    private final com.zhul.erp.modules.system.service.FeeTypeResolver feeTypes;
    private final com.zhul.erp.modules.system.service.DictItemService dictItemService;
    private final com.zhul.erp.modules.sales.support.OrderDeleteCheck deleteCheck;
    private final com.zhul.erp.modules.sales.support.OrderEditScope editScope;
    private final com.zhul.erp.modules.purchase.repository.PurchaseRequirementMapper requirementMapper;

    // ---------------------------------------------------------------- 转订单与取消

    @Override
    @Transactional(rollbackFor = Exception.class)
    public SalesOrderVO convert(Long piId, ConvertOrderRequest req) {
        ProformaInvoiceDO pi = piStore.lockVisible(piId);
        SalesOrderDO existing = piStore.activeOrder(piId);
        if (existing != null) {
            throw new BizException("PI 已转成订单 " + existing.getSoNo());
        }
        if (pi.getStatus() != SalesConstants.PI_SENT) {
            throw new BizException(pi.getStatus() == SalesConstants.PI_VOID ? "PI 已作废，不能转成订单"
                    : pi.getStatus() == SalesConstants.PI_CLOSED ? SalesConstants.CLOSED_MESSAGE : "PI 还没有发送，不能转成订单");
        }
        if (pi.getEditingVersionNo() != null) {
            throw new BizException("PI 有未发送的新版本 Rev." + pi.getEditingVersionNo() + "，请先发送或放弃后再转成订单");
        }
        // 没有水单也没有到账：「暂不采购」与「先采购后收款」（写原因）必须选一个（spec sales/sales-order「由 PI 转成销售订单」）
        boolean unpaid = pi.getReceiptStatus() == SalesConstants.RECEIPT_NONE;
        boolean hold = req != null && Boolean.TRUE.equals(req.getPurchaseHold());
        if (hold && !unpaid) {
            throw new BizException("客户已经付款，不能选「暂不采购」");
        }
        if (hold && Boolean.TRUE.equals(req.getPayLater())) {
            throw new BizException("「暂不采购」和「先采购后收款」只能选一个");
        }
        boolean payLater = unpaid && !hold;
        String payLaterReason = req == null || req.getPayLaterReason() == null ? "" : req.getPayLaterReason().trim();
        if (payLater && (req == null || !Boolean.TRUE.equals(req.getPayLater()) || payLaterReason.isEmpty())) {
            throw new BizException("客户还没有付款，请选择「暂不采购」，或选「先采购后收款」并填写原因");
        }
        PiVersionDO v = piStore.version(piId, pi.getCurrentVersionNo());
        List<PiItemDO> items = piStore.items(v.getId());
        if (hold && requirementLifecycle.hasCancelledGoods(items.stream().map(PiItemDO::getQuotationItemId).toList())) {
            throw new BizException("这张 PI 之前取消的订单还有已向供应商下单的货，不能选「暂不采购」；请先处理这些货，或选「先采购后收款」");
        }
        // 订单是内部单据：型号按询盘型号当前的单据型号（真实型号优先），采购照这个型号买（openspec actual-model-and-description）
        Map<Long, com.zhul.erp.modules.inquiry.item.entity.InquiryItemDO> first = docModelLookup.items(
                items.stream().map(PiItemDO::getInquiryItemId).toList());
        // 还没关联商品的询盘型号（如上线前没走过自动建档的）先按建档规则补一次，再取商品
        List<Long> unsynced = items.stream().filter(i -> productOf(i, first) == null).map(PiItemDO::getInquiryItemId)
                .filter(Objects::nonNull).distinct().toList();
        if (!unsynced.isEmpty()) {
            productArchiver.sync(unsynced);
        }
        Map<Long, com.zhul.erp.modules.inquiry.item.entity.InquiryItemDO> docs = unsynced.isEmpty() ? first
                : docModelLookup.items(items.stream().map(PiItemDO::getInquiryItemId).toList());
        // 每个型号都要先关联商品（spec product/document-product-link「转销售订单前型号须关联商品」）
        List<String> unlinked = items.stream().filter(i -> productOf(i, docs) == null)
                .map(i -> StringUtils.hasText(i.getModel()) ? i.getModel().trim() : "第 " + i.getLineNo() + " 行").distinct().toList();
        if (!unlinked.isEmpty()) {
            throw new BizException(String.join("、", unlinked) + " 还没有真实型号，先回填真实型号");
        }
        List<PiFeeDO> fees = piStore.fees(v.getId());
        LocalDate salesDate = req == null || req.getSalesDate() == null ? defaultSalesDate(piId) : req.getSalesDate();
        requirePastOrToday(salesDate);
        Map<Long, Long> purchasers = purchasersOf(items.stream().map(PiItemDO::getQuotationItemId).toList());
        Integer customerType = lookups.customerTypes(Map.of(0L, items.stream().map(PiItemDO::getCustomerInquiryId).toList())).get(0L);

        SalesOrderDO o = new SalesOrderDO();
        o.setTenantId(pi.getTenantId());
        o.setSoNo(documentNumberService.next(DocumentType.SO));
        o.setSource(SalesConstants.SO_FROM_PI);
        o.setSalesDate(salesDate);
        o.setCustomerType(customerType == null ? InquiryConstants.CUSTOMER_NEW : customerType);
        o.setStockType(items.stream().anyMatch(i -> stockOf(i.getLeadTime()) == SalesConstants.STOCK_FUTURES)
                ? SalesConstants.STOCK_FUTURES : SalesConstants.STOCK_SPOT);
        o.setProgressCode(SalesConstants.PROGRESS_PENDING);
        o.setReceiptStatus(SalesConstants.RECEIPT_NONE);
        o.setReceivedAmount(BigDecimal.ZERO);
        o.setFeeDiffAmount(BigDecimal.ZERO);
        o.setRefundOffsetAmount(BigDecimal.ZERO);
        o.setPayLater(payLater ? 1 : 0);
        o.setPayLaterReason(payLater ? payLaterReason : "");
        o.setPayLaterBy(payLater ? currentUserId() : null);
        o.setPayLaterAt(payLater ? LocalDateTime.now() : null);
        o.setPurchaseHold(hold ? 1 : 0);
        o.setPiId(piId);
        o.setPiVersionNo(v.getVersionNo());
        o.setCustomerId(pi.getCustomerId());
        o.setBusinessUnitId(pi.getBusinessUnitId());
        o.setOwnerId(pi.getOwnerId());
        o.setCurrencyCode(pi.getCurrencyCode());
        o.setExchangeRate(pi.getExchangeRate());
        o.setBuyerJson(v.getBuyerJson());
        o.setConsigneeJson(v.getConsigneeJson());
        o.setDeliveryTime(v.getDeliveryTime());
        o.setPaymentTerm(v.getPaymentTerm());
        o.setIncoterm(v.getIncoterm());
        o.setIncotermPlace(v.getIncotermPlace());
        o.setPortOfShipment(v.getPortOfShipment());
        o.setRemark(req == null || req.getRemark() == null ? v.getRemark() : req.getRemark().trim());
        o.setDiscountAmount(v.getDiscountAmount());
        o.setDiscountAmountCny(v.getDiscountAmountCny());
        o.setItemAmount(v.getItemAmount());
        o.setFeeAmount(v.getFeeAmount());
        o.setTotalAmount(v.getTotalAmount());
        o.setTotalAmountCny(v.getTotalAmountCny());
        o.setNetProfit(v.getNetProfit());
        o.setNetProfitCny(v.getNetProfitCny());
        o.setMarginRate(v.getMarginRate());
        o.setStatus(SalesConstants.SO_ACTIVE);
        o.setCancelReason("");
        orderMapper.insert(o);
        List<SalesOrderItemDO> created = new ArrayList<>(items.size());
        for (PiItemDO i : items) {
            SalesOrderItemDO x = toOrderItem(o, i);
            x.setProductId(productOf(i, docs));
            var src = docs.get(i.getInquiryItemId());
            if (src != null) {
                x.setModel(DocModels.docModel(src));
                x.setCustomerModel(DocModels.customerModel(src));
            }
            x.setStockType(stockOf(i.getLeadTime()));
            x.setProgressCode(SalesConstants.PROGRESS_PENDING);
            x.setPurchaserId(purchasers.get(i.getQuotationItemId()));
            orderItemMapper.insert(x);
            created.add(x);
        }
        int sort = 1;
        for (PiFeeDO f : fees) {
            SalesOrderFeeDO x = new SalesOrderFeeDO();
            x.setTenantId(o.getTenantId());
            x.setSoId(o.getId());
            x.setFeeName(f.getFeeName());
            x.setFeeCode(f.getFeeCode());
            x.setFeeLabel(f.getFeeLabel());
            x.setFeeType(f.getFeeType());
            x.setAmount(f.getAmount());
            x.setAmountCny(f.getAmountCny());
            x.setRemark(f.getRemark());
            x.setSortOrder(sort++);
            orderFeeMapper.insert(x);
        }
        if (req != null) {
            attachmentService.attach(AttachmentService.SALES_ORDER, o.getId(), req.getAttachmentIds());
        }
        pi.setStatus(SalesConstants.PI_CONVERTED);
        piMapper.updateById(pi);
        // 同一事务：报价行成交 → 报价单状态 → 询盘单（锁顺序：PI → 报价单 → 询盘）
        deals.apply(items.stream().map(PiItemDO::getQuotationItemId).collect(Collectors.toSet()), Set.of());
        // 同一事务：生成采购需求（重转时接回已下单数量）并自动排入草稿采购订单
        if (!hold) {
            requirementLifecycle.onOrderCreated(o, created);
        }
        // 成交提升商品候选的可信度
        productArchiver.sync(created.stream().map(SalesOrderItemDO::getInquiryItemId).filter(Objects::nonNull).toList());

        Map<String, Object> after = new LinkedHashMap<>();
        after.put("soNo", o.getSoNo());
        after.put("piNo", pi.getPiNo());
        after.put("version", "Rev." + v.getVersionNo());
        after.put("salesDate", salesDate.toString());
        after.put("total", o.getCurrencyCode() + " " + o.getTotalAmount());
        after.put("receiptStatus", SalesConstants.RECEIPT_STATUS_NAMES.get(pi.getReceiptStatus()));
        if (payLater) {
            after.put("先采购后收款", payLaterReason);
        }
        if (hold) {
            after.put("采购", SalesConstants.PROGRESS_HOLD_NAME);
        }
        logService.recordOperateLog(SalesConstants.MENU_SO, "PI 转成销售订单", null, after);
        followupHooks.orderChanged(o.getId());
        return detail(o.getId());
    }

    // ---------------------------------------------------------------- 修改订单（openspec sales-order-edit-before-payment）

    /**
     * 事务边界：订单型号行与合计、费用、采购需求（增减、草稿采购单同步）、库存预占释放、报价成交状态、进度与 PI 汇总在 PI 发送的同一事务内；
     * 锁顺序 PI → 订单 → 采购需求 → 采购订单，与部分取消一致。型号行按询盘型号对上：对上的改价改量，新版本多出的新增，订单多出的删除。
     * 已向供应商下单的型号只能改单价；已出库（交货代、出运、出库中）的型号不能改。
     */
    @Override
    public void syncFromPi(ProformaInvoiceDO pi, PiVersionDO v) {
        SalesOrderDO o = lockOrder(piStore.activeOrder(pi.getId()).getId());
        String block = piStore.orderEditBlock(o, pi);
        if (block != null) {
            throw new BizException("PI 已转成订单 " + o.getSoNo() + "，" + block);
        }
        Long operator = currentUserId();
        List<SalesOrderItemDO> current = orderItems(o.getId());
        Map<String, SalesOrderItemDO> byInquiry = new HashMap<>();
        current.forEach(i -> byInquiry.put(com.zhul.erp.modules.sales.support.OrderEditScope.lineKey(i), i));
        List<PiItemDO> next = piStore.items(v.getId());
        if (next.isEmpty()) {
            throw new BizException("PI 没有型号，不能发送");
        }
        Map<Long, Integer> scope = editScope.of(current.stream().map(SalesOrderItemDO::getId).toList());
        Set<Long> kept = new HashSet<>();
        List<String> errors = new ArrayList<>();
        for (PiItemDO n : next) {
            SalesOrderItemDO cur = byInquiry.get(lineKey(n));
            if (cur == null) {
                continue;
            }
            kept.add(cur.getId());
            boolean qty = !Objects.equals(n.getQuantity(), cur.getQuantity());
            boolean price = n.getUnitPrice().compareTo(cur.getUnitPrice()) != 0;
            if (!qty && !price) {
                continue;
            }
            int s = scope.get(cur.getId());
            if (s == com.zhul.erp.modules.sales.support.OrderEditScope.NONE) {
                errors.add(cur.getModel() + " 已出库，不能修改");
            } else if (qty && s == com.zhul.erp.modules.sales.support.OrderEditScope.PRICE) {
                errors.add(cur.getModel() + " 已向供应商下单，不能改数量；少要的请在订单上用部分取消");
            }
        }
        for (SalesOrderItemDO cur : current) {
            if (kept.contains(cur.getId())) {
                continue;
            }
            int s = scope.get(cur.getId());
            if (s == com.zhul.erp.modules.sales.support.OrderEditScope.NONE) {
                errors.add(cur.getModel() + " 已出库，不能删除");
            } else if (s == com.zhul.erp.modules.sales.support.OrderEditScope.PRICE) {
                errors.add(cur.getModel() + " 已向供应商下单，不能删除；不要了请在订单上用部分取消");
            }
        }
        if (!errors.isEmpty()) {
            throw new BizException(String.join("；", errors));
        }

        List<String> text = new ArrayList<>();
        Set<Long> reduced = new HashSet<>();
        Set<Long> touched = new HashSet<>();
        // 1. 对上的型号：改价、改量（采购需求随数量增减）
        for (PiItemDO n : next) {
            SalesOrderItemDO cur = byInquiry.get(lineKey(n));
            if (cur == null) {
                continue;
            }
            int before = cur.getQuantity();
            BigDecimal priceBefore = cur.getUnitPrice();
            cur.setPiItemId(n.getId());
            cur.setLineNo(n.getLineNo());
            cur.setQuantity(n.getQuantity());
            cur.setOriginalQuantity(n.getQuantity());
            cur.setUnitPrice(n.getUnitPrice());
            cur.setAmount(n.getAmount());
            cur.setAmountCny(n.getAmountCny());
            cur.setCostPrice(n.getCostPrice());
            cur.setMarginRate(n.getMarginRate());
            cur.setNetProfit(n.getNetProfit());
            cur.setNetProfitCny(n.getNetProfitCny());
            cur.setCustomerNote(Objects.requireNonNullElse(n.getRemark(), ""));
            orderItemMapper.updateById(cur);
            if (priceBefore.compareTo(n.getUnitPrice()) != 0) {
                text.add(cur.getModel() + " 单价 " + o.getCurrencyCode() + " " + priceBefore + " → " + n.getUnitPrice());
            }
            if (before != n.getQuantity()) {
                text.add(cur.getModel() + " 数量 " + before + " → " + n.getQuantity());
                touched.add(cur.getId());
                if (n.getQuantity() < before) {
                    requirementReduction.apply(o, cur, before - n.getQuantity(), operator);
                    reduced.add(cur.getId());
                } else {
                    addRequirement(cur, n.getQuantity() - before, operator);
                }
            }
        }
        // 2. 订单多出的型号：删除（需求撤出草稿、关闭）
        Set<Long> lost = new HashSet<>();
        for (SalesOrderItemDO cur : current) {
            if (kept.contains(cur.getId())) {
                continue;
            }
            requirementReduction.apply(o, cur, cur.getQuantity(), operator);
            cur.setDeletedAt(LocalDateTime.now());
            orderItemMapper.updateById(cur);
            reduced.add(cur.getId());
            touched.add(cur.getId());
            lost.add(cur.getQuotationItemId());
            text.add("删除 " + cur.getModel());
        }
        // 3. 新版本多出的型号：新增（照转订单：先关联商品，再生成采购需求）
        List<PiItemDO> added = next.stream().filter(n -> !byInquiry.containsKey(lineKey(n))).toList();
        if (!added.isEmpty()) {
            List<SalesOrderItemDO> created = addItems(o, added);
            created.forEach(x -> text.add("新增 " + x.getModel() + " × " + x.getQuantity()));
            if (!PurchaseHold.held(o)) {
                requirementLifecycle.onOrderCreated(o, created);
            }
            productArchiver.sync(created.stream().map(SalesOrderItemDO::getInquiryItemId).filter(Objects::nonNull).toList());
        }
        // 4. 费用与合计取新版本
        replaceFees(o, piStore.fees(v.getId()));
        o.setPiVersionNo(v.getVersionNo());
        o.setBuyerJson(v.getBuyerJson());
        o.setConsigneeJson(v.getConsigneeJson());
        o.setDiscountAmount(v.getDiscountAmount());
        o.setDiscountAmountCny(v.getDiscountAmountCny());
        o.setItemAmount(v.getItemAmount());
        o.setFeeAmount(v.getFeeAmount());
        o.setTotalAmount(v.getTotalAmount());
        o.setTotalAmountCny(v.getTotalAmountCny());
        o.setNetProfit(v.getNetProfit());
        o.setNetProfitCny(v.getNetProfitCny());
        o.setMarginRate(v.getMarginRate());
        o.setDeliveryTime(v.getDeliveryTime());
        o.setPaymentTerm(v.getPaymentTerm());
        o.setIncoterm(v.getIncoterm());
        o.setIncotermPlace(v.getIncotermPlace());
        o.setPortOfShipment(v.getPortOfShipment());
        // 报价成交：新增的成交，删除的若不在其他有效订单里则不再成交
        lost.removeAll(wonElsewhere(lost, o.getId()));
        lost.removeIf(Objects::isNull);
        deals.apply(added.stream().map(PiItemDO::getQuotationItemId).filter(Objects::nonNull).collect(Collectors.toSet()), lost);
        recompute(o, orderItems(o.getId()), progress.ordered());
        if (!reduced.isEmpty()) {
            inventoryHooks.orderReduced(o.getId(), o.getSoNo(), reduced, "修改订单");
        }
        purchaseProgress.sync(touched);
        piSummary.refresh(pi);
        Map<String, Object> after = new LinkedHashMap<>();
        after.put("soNo", o.getSoNo());
        after.put("version", "Rev." + v.getVersionNo());
        after.put("items", text);
        after.put("total", o.getCurrencyCode() + " " + o.getTotalAmount());
        logService.recordOperateLog(SalesConstants.MENU_SO, "修改订单", null, after);
        followupHooks.orderChanged(o.getId());
    }

    private static String lineKey(PiItemDO i) {
        return com.zhul.erp.modules.sales.support.OrderEditScope.lineKey(i.getInquiryItemId(), i.getQuotationItemId());
    }

    /** 修改订单增加的数量回到采购需求（关闭的需求重新打开），有采购员和供应商的排入草稿 */
    private void addRequirement(SalesOrderItemDO item, int more, Long operator) {
        com.zhul.erp.modules.purchase.entity.PurchaseRequirementDO r = requirementMapper.selectOne(
                new LambdaQueryWrapper<com.zhul.erp.modules.purchase.entity.PurchaseRequirementDO>()
                        .eq(com.zhul.erp.modules.purchase.entity.PurchaseRequirementDO::getSoItemId, item.getId())
                        .isNull(com.zhul.erp.modules.purchase.entity.PurchaseRequirementDO::getDeletedAt)
                        .orderByDesc(com.zhul.erp.modules.purchase.entity.PurchaseRequirementDO::getId)
                        .last("LIMIT 1"));
        if (r == null) {
            return;
        }
        requirementMapper.lockByIds(List.of(r.getId()));
        r = requirementMapper.selectById(r.getId());
        r.setQuantity(r.getQuantity() + more);
        r.setStatus(com.zhul.erp.modules.purchase.constants.PurchaseConstants.REQ_ACTIVE);
        requirementMapper.updateById(r);
        requirementLifecycle.placeAvailable(List.of(r), "订单修改增加 " + more + " 个", operator);
    }

    /** 新版本新增的型号行（照 PI 转订单） */
    private List<SalesOrderItemDO> addItems(SalesOrderDO o, List<PiItemDO> items) {
        Map<Long, com.zhul.erp.modules.inquiry.item.entity.InquiryItemDO> first = docModelLookup.items(
                items.stream().map(PiItemDO::getInquiryItemId).toList());
        List<Long> unsynced = items.stream().filter(i -> productOf(i, first) == null).map(PiItemDO::getInquiryItemId)
                .filter(Objects::nonNull).distinct().toList();
        if (!unsynced.isEmpty()) {
            productArchiver.sync(unsynced);
        }
        Map<Long, com.zhul.erp.modules.inquiry.item.entity.InquiryItemDO> docs = unsynced.isEmpty() ? first
                : docModelLookup.items(items.stream().map(PiItemDO::getInquiryItemId).toList());
        List<String> unlinked = items.stream().filter(i -> productOf(i, docs) == null)
                .map(i -> StringUtils.hasText(i.getModel()) ? i.getModel().trim() : "第 " + i.getLineNo() + " 行").distinct().toList();
        if (!unlinked.isEmpty()) {
            throw new BizException(String.join("、", unlinked) + " 还没有真实型号，先回填真实型号");
        }
        Map<Long, Long> purchasers = purchasersOf(items.stream().map(PiItemDO::getQuotationItemId).toList());
        List<SalesOrderItemDO> created = new ArrayList<>(items.size());
        for (PiItemDO i : items) {
            SalesOrderItemDO x = toOrderItem(o, i);
            x.setProductId(productOf(i, docs));
            var src = docs.get(i.getInquiryItemId());
            if (src != null) {
                x.setModel(DocModels.docModel(src));
                x.setCustomerModel(DocModels.customerModel(src));
            }
            x.setStockType(stockOf(i.getLeadTime()));
            x.setProgressCode(SalesConstants.PROGRESS_PENDING);
            x.setPurchaserId(purchasers.get(i.getQuotationItemId()));
            orderItemMapper.insert(x);
            created.add(x);
        }
        return created;
    }

    /** 订单费用换成新版本的（旧的软删除） */
    private void replaceFees(SalesOrderDO o, List<PiFeeDO> fees) {
        LocalDateTime now = LocalDateTime.now();
        for (SalesOrderFeeDO f : orderFeeMapper.selectList(new LambdaQueryWrapper<SalesOrderFeeDO>()
                .eq(SalesOrderFeeDO::getSoId, o.getId())
                .isNull(SalesOrderFeeDO::getDeletedAt))) {
            f.setDeletedAt(now);
            orderFeeMapper.updateById(f);
        }
        int sort = 1;
        for (PiFeeDO f : fees) {
            SalesOrderFeeDO x = new SalesOrderFeeDO();
            x.setTenantId(o.getTenantId());
            x.setSoId(o.getId());
            x.setFeeName(f.getFeeName());
            x.setFeeCode(f.getFeeCode());
            x.setFeeLabel(f.getFeeLabel());
            x.setFeeType(f.getFeeType());
            x.setAmount(f.getAmount());
            x.setAmountCny(f.getAmountCny());
            x.setRemark(f.getRemark());
            x.setSortOrder(sort++);
            orderFeeMapper.insert(x);
        }
    }

    /** 销售日期默认值：这张 PI 最早一笔有效水单的付款日期或有效到账的到账日期，都没有时取当天 */
    private LocalDate defaultSalesDate(Long piId) {
        return receiptMapper.selectList(new LambdaQueryWrapper<PaymentReceiptDO>()
                        .select(PaymentReceiptDO::getReceiptDate)
                        .eq(PaymentReceiptDO::getPiId, piId)
                        .eq(PaymentReceiptDO::getStatus, SalesConstants.RECORD_VALID)
                        .isNull(PaymentReceiptDO::getDeletedAt))
                .stream().map(PaymentReceiptDO::getReceiptDate).filter(Objects::nonNull).min(Comparator.naturalOrder())
                .orElse(LocalDate.now());
    }

    private static void requirePastOrToday(LocalDate date) {
        if (date.isAfter(LocalDate.now())) {
            throw new BizException("销售日期不能晚于今天");
        }
    }

    /** 约定付款日不能早于销售日期（spec sales/sales-order「订单约定付款日」） */
    private static void requireDueNotBeforeSales(LocalDate due, LocalDate salesDate) {
        if (due != null && due.isBefore(salesDate)) {
            throw new BizException("约定付款日不能早于销售日期");
        }
    }

    /** 货期为「现货」的为现货，其余为期货 */
    private static int stockOf(Integer leadTime) {
        return Objects.equals(leadTime, SalesConstants.LEAD_TIME_SPOT) ? SalesConstants.STOCK_SPOT : SalesConstants.STOCK_FUTURES;
    }

    /** 报价行 → 采购员：被选为采购成本价的那条回价的询价人；手填成本价的没有 */
    private Map<Long, Long> purchasersOf(Collection<Long> quotationItemIds) {
        List<Long> ids = quotationItemIds.stream().filter(Objects::nonNull).distinct().toList();
        if (ids.isEmpty()) {
            return Map.of();
        }
        Map<Long, Long> quoteOf = new HashMap<>(ids.size() * 2);
        quotationItemMapper.selectList(new LambdaQueryWrapper<QuotationItemDO>()
                        .select(QuotationItemDO::getId, QuotationItemDO::getCostQuoteId)
                        .in(QuotationItemDO::getId, ids)
                        .isNotNull(QuotationItemDO::getCostQuoteId))
                .forEach(q -> quoteOf.put(q.getId(), q.getCostQuoteId()));
        if (quoteOf.isEmpty()) {
            return Map.of();
        }
        Map<Long, Long> quotedBy = new HashMap<>(quoteOf.size() * 2);
        sourcingQuoteMapper.selectBatchIds(new HashSet<>(quoteOf.values()))
                .forEach(q -> quotedBy.put(q.getId(), q.getQuotedBy()));
        Map<Long, Long> result = new HashMap<>(quoteOf.size() * 2);
        quoteOf.forEach((item, quote) -> {
            Long user = quotedBy.get(quote);
            if (user != null && user > 0) {
                result.put(item, user);
            }
        });
        return result;
    }

    // ---------------------------------------------------------------- 手动创建

    @Override
    @Transactional(rollbackFor = Exception.class)
    public SalesOrderVO create(CreateOrderRequest req) {
        int tenant = PiStore.tenantId();
        CustomerDO customer = customerMapper.selectById(req.getCustomerId());
        if (customer == null || customer.getDeletedAt() != null || !Objects.equals(customer.getTenantId(), tenant)) {
            throw new BizException("客户不存在");
        }
        // 公海客户认领后才能新建订单（audit BUS-086）
        com.zhul.erp.modules.masterdata.support.CustomerPool.requireClaimed(customer);
        List<CreateOrderRequest.Line> lines = req.getItems() == null ? List.of()
                : req.getItems().stream().filter(l -> l != null && (l.getProductId() != null || StringUtils.hasText(l.getModel()))).toList();
        if (lines.isEmpty()) {
            throw new BizException("请至少添加一个型号");
        }
        List<com.zhul.erp.modules.product.dto.ProductOptionVO> products = manualProducts(lines);
        String currency = StringUtils.hasText(req.getCurrencyCode()) ? req.getCurrencyCode().trim().toUpperCase(Locale.ROOT) : "USD";
        BigDecimal rate = exchangeRateService.require(currency).rate();
        LocalDate salesDate = req.getSalesDate() == null ? LocalDate.now() : req.getSalesDate();
        requirePastOrToday(salesDate);
        requireDueNotBeforeSales(req.getPaymentDueDate(), salesDate);
        checkManualLines(lines);
        boolean returning = orderMapper.selectCount(new LambdaQueryWrapper<SalesOrderDO>()
                .eq(SalesOrderDO::getTenantId, tenant)
                .eq(SalesOrderDO::getCustomerId, customer.getId())
                .eq(SalesOrderDO::getStatus, SalesConstants.SO_ACTIVE)
                .isNull(SalesOrderDO::getDeletedAt)) > 0;

        SalesOrderDO o = new SalesOrderDO();
        o.setTenantId(tenant);
        o.setSoNo(documentNumberService.next(DocumentType.SO));
        o.setSource(SalesConstants.SO_MANUAL);
        o.setSalesDate(salesDate);
        o.setPaymentDueDate(req.getPaymentDueDate());
        o.setPiId(0L);
        o.setPiVersionNo(0);
        o.setCustomerId(customer.getId());
        o.setCustomerType(returning ? InquiryConstants.CUSTOMER_RETURNING : InquiryConstants.CUSTOMER_NEW);
        o.setOwnerId(currentUserId());
        o.setCurrencyCode(currency);
        o.setExchangeRate(rate);
        o.setBuyerJson(piStore.toJson(piDefaults.buyer(customer)));
        o.setDeliveryTime("");
        o.setPaymentTerm("");
        o.setIncoterm("");
        o.setIncotermPlace("");
        o.setPortOfShipment("");
        o.setRemark(req.getRemark() == null ? "" : req.getRemark().trim());
        o.setDiscountAmount(BigDecimal.ZERO);
        o.setDiscountAmountCny(BigDecimal.ZERO);
        o.setFeeAmount(BigDecimal.ZERO);
        o.setStatus(SalesConstants.SO_ACTIVE);
        o.setProgressCode(SalesConstants.PROGRESS_PENDING);
        o.setReceiptStatus(SalesConstants.RECEIPT_NONE);
        o.setReceivedAmount(BigDecimal.ZERO);
        o.setFeeDiffAmount(BigDecimal.ZERO);
        o.setRefundOffsetAmount(BigDecimal.ZERO);
        boolean hold = Boolean.TRUE.equals(req.getPurchaseHold());
        o.setPurchaseHold(hold ? 1 : 0);
        o.setCancelReason("");
        BigDecimal total = BigDecimal.ZERO;
        List<SalesOrderItemDO> rows = new ArrayList<>(lines.size());
        int lineNo = 1;
        for (int n = 0; n < lines.size(); n++) {
            SalesOrderItemDO x = manualRow(tenant, lineNo++, products.get(n), lines.get(n), rate);
            total = total.add(x.getAmount());
            rows.add(x);
        }
        List<SalesOrderFeeDO> feeRows = feeRows(tenant, req.getFees(), rate, java.util.Set.of());
        BigDecimal feeTotal = feeRows.stream().map(SalesOrderFeeDO::getAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
        o.setFeeAmount(feeTotal);
        o.setItemAmount(total);
        o.setTotalAmount(total.add(feeTotal));
        o.setTotalAmountCny(o.getTotalAmount().multiply(rate).setScale(2, RoundingMode.HALF_UP));
        o.setBusinessUnitId(businessUnitService.unitOfCustomer(o.getCustomerId()));
        o.setStockType(rows.stream().anyMatch(x -> x.getStockType() == SalesConstants.STOCK_FUTURES)
                ? SalesConstants.STOCK_FUTURES : SalesConstants.STOCK_SPOT);
        orderMapper.insert(o);
        for (SalesOrderItemDO x : rows) {
            x.setSoId(o.getId());
            orderItemMapper.insert(x);
        }
        for (SalesOrderFeeDO f : feeRows) {
            f.setSoId(o.getId());
            orderFeeMapper.insert(f);
        }
        if (!hold) {
            requirementLifecycle.onOrderCreated(o, rows);
        }
        attachmentService.attach(AttachmentService.SALES_ORDER, o.getId(), req.getAttachmentIds());
        Map<String, Object> after = new LinkedHashMap<>();
        after.put("soNo", o.getSoNo());
        after.put("customer", InquiryLookups.customerName(customer));
        after.put("salesDate", salesDate.toString());
        after.put("total", currency + " " + o.getTotalAmount());
        after.put("items", rows.size());
        if (hold) {
            after.put("采购", SalesConstants.PROGRESS_HOLD_NAME);
        }
        logService.recordOperateLog(SalesConstants.MENU_SO, "手动创建销售订单", null, after);
        followupHooks.orderChanged(o.getId());
        return detail(o.getId());
    }

    /** 型号必须从商品档案选择，品牌、品类以档案为准（spec sales-order「手动创建销售订单」） */
    private List<com.zhul.erp.modules.product.dto.ProductOptionVO> manualProducts(List<CreateOrderRequest.Line> lines) {
        List<com.zhul.erp.modules.product.dto.ProductOptionVO> products = new ArrayList<>(lines.size());
        for (int n = 0; n < lines.size(); n++) {
            Long productId = lines.get(n).getProductId();
            if (productId == null) {
                throw new BizException("第 " + (n + 1) + " 行请从商品档案选择型号");
            }
            com.zhul.erp.modules.product.dto.ProductOptionVO p = productLookup.selectable(productId);
            if (p == null) {
                throw new BizException("第 " + (n + 1) + " 行的商品不存在或已停用，请重新选择");
            }
            products.add(p);
        }
        return products;
    }

    private void checkManualLines(List<CreateOrderRequest.Line> lines) {
        requireUsers(lines.stream().map(CreateOrderRequest.Line::getPurchaserId).filter(Objects::nonNull).collect(Collectors.toSet()));
        for (int n = 0; n < lines.size(); n++) {
            CreateOrderRequest.Line l = lines.get(n);
            if (l.getQuantity() == null || l.getQuantity() <= 0) {
                throw new BizException("第 " + (n + 1) + " 个型号的数量需要大于 0");
            }
            if (l.getUnitPrice() == null || l.getUnitPrice().signum() < 0) {
                throw new BizException("请填写第 " + (n + 1) + " 个型号的单价");
            }
            if (l.getCostPrice() != null && l.getCostPrice().signum() < 0) {
                throw new BizException("第 " + (n + 1) + " 个型号的采购成本价不能为负数");
            }
            if (l.getStockType() != null && !SalesConstants.STOCK_NAMES.containsKey(l.getStockType())) {
                throw new BizException("现货 / 期货不正确");
            }
        }
    }

    /** 手动订单的型号行：金额 = 单价 × 数量，人民币 = 金额 × 订单汇率（HALF_UP 两位小数） */
    private static SalesOrderItemDO manualRow(int tenant, int lineNo, com.zhul.erp.modules.product.dto.ProductOptionVO product,
                                              CreateOrderRequest.Line l, BigDecimal rate) {
        SalesOrderItemDO x = new SalesOrderItemDO();
        x.setTenantId(tenant);
        x.setLineNo(lineNo);
        x.setPiItemId(0L);
        x.setQuotationId(0L);
        x.setQuotationItemId(0L);
        x.setCustomerInquiryId(0L);
        x.setInquiryItemId(0L);
        x.setProductId(product.getId());
        x.setModel(product.getMpnDisplay());
        x.setBrand(Objects.requireNonNullElse(product.getBrandName(), ""));
        x.setCategory(Objects.requireNonNullElse(product.getCategoryName(), ""));
        x.setDescription("");
        x.setDescriptionEn("");
        x.setItemCondition(0);
        x.setLeadTime(0);
        x.setWarranty("");
        x.setQuantity(l.getQuantity());
        x.setOriginalQuantity(l.getQuantity());
        x.setCancelledQuantity(0);
        x.setCostPrice(l.getCostPrice() == null ? null : l.getCostPrice().setScale(2, RoundingMode.HALF_UP));
        x.setHsCode("");
        x.setOriginCountry("");
        x.setRemark("");
        x.setStockType(l.getStockType() == null ? SalesConstants.STOCK_SPOT : l.getStockType());
        x.setProgressCode(SalesConstants.PROGRESS_PENDING);
        x.setPurchaserId(l.getPurchaserId());
        priceRow(x, l.getUnitPrice(), rate);
        return x;
    }

    private static void priceRow(SalesOrderItemDO x, BigDecimal unitPrice, BigDecimal rate) {
        x.setUnitPrice(unitPrice.setScale(2, RoundingMode.HALF_UP));
        x.setAmount(x.getUnitPrice().multiply(BigDecimal.valueOf(x.getQuantity())).setScale(2, RoundingMode.HALF_UP));
        x.setAmountCny(x.getAmount().multiply(rate).setScale(2, RoundingMode.HALF_UP));
    }

    /**
     * 修改手动订单（openspec sales-order-edit-before-payment）。事务边界：型号行、费用、合计、采购需求增减（草稿采购单同步）、
     * 库存预占释放、进度与收款状态在同一本地事务内；锁顺序 订单 → 采购需求 → 采购订单。逐行可改范围同 PI 转成的订单（OrderEditScope）。
     */
    @Override
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public SalesOrderVO editManual(Long id, com.zhul.erp.modules.sales.dto.EditOrderRequest req) {
        visible(id);
        SalesOrderDO o = lockOrder(id);
        if (!Objects.equals(o.getSource(), SalesConstants.SO_MANUAL)) {
            throw new BizException("PI 转成的订单请在 PI 上出新版本修改");
        }
        String block = piStore.orderEditBlock(o, null);
        if (block != null) {
            throw new BizException(block);
        }
        List<CreateOrderRequest.Line> lines = req.getItems() == null ? List.of()
                : req.getItems().stream().filter(l -> l != null && (l.getId() != null || l.getProductId() != null)).toList();
        if (lines.isEmpty()) {
            throw new BizException("请至少保留一个型号");
        }
        checkManualLines(lines);
        List<SalesOrderItemDO> current = orderItems(id);
        Map<Long, SalesOrderItemDO> byId = new HashMap<>();
        current.forEach(i -> byId.put(i.getId(), i));
        Map<Long, Integer> scope = editScope.of(byId.keySet());
        Set<Long> kept = new HashSet<>();
        List<String> errors = new ArrayList<>();
        for (CreateOrderRequest.Line l : lines) {
            if (l.getId() == null) {
                continue;
            }
            SalesOrderItemDO cur = byId.get(l.getId());
            if (cur == null || !kept.add(l.getId())) {
                throw new BizException("型号不属于这张订单，请刷新后再试");
            }
            boolean qty = !Objects.equals(l.getQuantity(), cur.getQuantity());
            boolean price = l.getUnitPrice().compareTo(cur.getUnitPrice()) != 0;
            int s = scope.get(cur.getId());
            if ((qty || price) && s == com.zhul.erp.modules.sales.support.OrderEditScope.NONE) {
                errors.add(cur.getModel() + " 已出库，不能修改");
            } else if (qty && s == com.zhul.erp.modules.sales.support.OrderEditScope.PRICE) {
                errors.add(cur.getModel() + " 已向供应商下单，不能改数量；少要的请用部分取消");
            }
        }
        for (SalesOrderItemDO cur : current) {
            if (kept.contains(cur.getId())) {
                continue;
            }
            int s = scope.get(cur.getId());
            if (s == com.zhul.erp.modules.sales.support.OrderEditScope.NONE) {
                errors.add(cur.getModel() + " 已出库，不能删除");
            } else if (s == com.zhul.erp.modules.sales.support.OrderEditScope.PRICE) {
                errors.add(cur.getModel() + " 已向供应商下单，不能删除；不要了请用部分取消");
            }
        }
        if (!errors.isEmpty()) {
            throw new BizException(String.join("；", errors));
        }
        List<CreateOrderRequest.Line> added = lines.stream().filter(l -> l.getId() == null).toList();
        List<com.zhul.erp.modules.product.dto.ProductOptionVO> products = manualProducts(added);

        Long operator = currentUserId();
        BigDecimal rate = o.getExchangeRate();
        List<String> text = new ArrayList<>();
        Set<Long> reduced = new HashSet<>();
        Set<Long> touched = new HashSet<>();
        for (CreateOrderRequest.Line l : lines) {
            if (l.getId() == null) {
                continue;
            }
            SalesOrderItemDO cur = byId.get(l.getId());
            int before = cur.getQuantity();
            BigDecimal priceBefore = cur.getUnitPrice();
            cur.setQuantity(l.getQuantity());
            cur.setOriginalQuantity(l.getQuantity());
            cur.setCostPrice(l.getCostPrice() == null ? null : l.getCostPrice().setScale(2, RoundingMode.HALF_UP));
            priceRow(cur, l.getUnitPrice(), rate);
            orderItemMapper.updateById(cur);
            if (priceBefore.compareTo(cur.getUnitPrice()) != 0) {
                text.add(cur.getModel() + " 单价 " + o.getCurrencyCode() + " " + priceBefore + " → " + cur.getUnitPrice());
            }
            if (before != cur.getQuantity()) {
                text.add(cur.getModel() + " 数量 " + before + " → " + cur.getQuantity());
                touched.add(cur.getId());
                if (cur.getQuantity() < before) {
                    requirementReduction.apply(o, cur, before - cur.getQuantity(), operator);
                    reduced.add(cur.getId());
                } else {
                    addRequirement(cur, cur.getQuantity() - before, operator);
                }
            }
        }
        for (SalesOrderItemDO cur : current) {
            if (kept.contains(cur.getId())) {
                continue;
            }
            requirementReduction.apply(o, cur, cur.getQuantity(), operator);
            cur.setDeletedAt(LocalDateTime.now());
            orderItemMapper.updateById(cur);
            reduced.add(cur.getId());
            touched.add(cur.getId());
            text.add("删除 " + cur.getModel());
        }
        int lineNo = current.stream().mapToInt(SalesOrderItemDO::getLineNo).max().orElse(0) + 1;
        List<SalesOrderItemDO> created = new ArrayList<>(added.size());
        for (int n = 0; n < added.size(); n++) {
            SalesOrderItemDO x = manualRow(o.getTenantId(), lineNo++, products.get(n), added.get(n), rate);
            x.setSoId(o.getId());
            orderItemMapper.insert(x);
            created.add(x);
            text.add("新增 " + x.getModel() + " × " + x.getQuantity());
        }
        if (!created.isEmpty() && !PurchaseHold.held(o)) {
            requirementLifecycle.onOrderCreated(o, created);
        }
        LocalDateTime now = LocalDateTime.now();
        for (SalesOrderFeeDO f : orderFeeMapper.selectList(new LambdaQueryWrapper<SalesOrderFeeDO>()
                .eq(SalesOrderFeeDO::getSoId, o.getId()).isNull(SalesOrderFeeDO::getDeletedAt))) {
            f.setDeletedAt(now);
            orderFeeMapper.updateById(f);
        }
        List<SalesOrderFeeDO> feeRows = feeRows(o.getTenantId(), req.getFees(), rate, orderFeeCodes(o.getId()));
        feeRows.forEach(f -> {
            f.setSoId(o.getId());
            orderFeeMapper.insert(f);
        });
        List<SalesOrderItemDO> items = orderItems(o.getId());
        BigDecimal itemAmount = items.stream().map(SalesOrderItemDO::getAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal feeAmount = feeRows.stream().map(SalesOrderFeeDO::getAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal totalBefore = o.getTotalAmount();
        o.setItemAmount(itemAmount);
        o.setFeeAmount(feeAmount);
        o.setTotalAmount(itemAmount.add(feeAmount));
        o.setTotalAmountCny(o.getTotalAmount().multiply(rate).setScale(2, RoundingMode.HALF_UP));
        recompute(o, items, progress.ordered());
        if (!reduced.isEmpty()) {
            inventoryHooks.orderReduced(o.getId(), o.getSoNo(), reduced, "修改订单");
        }
        purchaseProgress.sync(touched);
        piSummary.refreshOrder(orderMapper.selectById(id));
        Map<String, Object> after = new LinkedHashMap<>();
        after.put("soNo", o.getSoNo());
        after.put("items", text);
        after.put("total", o.getCurrencyCode() + " " + totalBefore + " → " + o.getTotalAmount());
        logService.recordOperateLog(SalesConstants.MENU_SO, "修改订单", null, after);
        followupHooks.orderChanged(id);
        return detail(id);
    }

    /** 手动订单的费用行：普通费用，按费用类型字典解析名称（BUS-114），人民币 = 原币 × 订单汇率（HALF_UP 两位小数） */
    /** 订单原有费用行的类型：已停用也照常能保存（BUS-114） */
    private java.util.Set<String> orderFeeCodes(Long soId) {
        return orderFeeMapper.selectList(new LambdaQueryWrapper<SalesOrderFeeDO>().eq(SalesOrderFeeDO::getSoId, soId)
                        .isNull(SalesOrderFeeDO::getDeletedAt)).stream().map(SalesOrderFeeDO::getFeeCode)
                .collect(Collectors.toSet());
    }

    private List<SalesOrderFeeDO> feeRows(int tenant, List<com.zhul.erp.modules.sales.dto.OrderFeeLine> fees, BigDecimal rate,
                                          java.util.Set<String> kept) {
        List<SalesOrderFeeDO> rows = new ArrayList<>(10);
        if (fees == null) {
            return rows;
        }
        int sort = 1;
        for (com.zhul.erp.modules.sales.dto.OrderFeeLine f : fees) {
            if (f == null || f.getAmount() == null
                    || !StringUtils.hasText(f.getFeeName()) && !StringUtils.hasText(f.getFeeCode())) {
                continue;
            }
            if (f.getAmount().setScale(2, RoundingMode.HALF_UP).signum() <= 0) {
                throw new BizException("费用金额需要大于 0");
            }
            SalesOrderFeeDO x = new SalesOrderFeeDO();
            x.setTenantId(tenant);
            com.zhul.erp.modules.system.service.FeeTypeResolver.Sales type = feeTypes.sales(f.getFeeCode(), f.getFeeLabel(), f.getFeeName(), kept);
            x.setFeeName(type.name());
            x.setFeeCode(type.code());
            x.setFeeLabel(type.label());
            x.setFeeType(SalesConstants.FEE_NORMAL);
            x.setAmount(f.getAmount().setScale(2, RoundingMode.HALF_UP));
            x.setAmountCny(x.getAmount().multiply(rate).setScale(2, RoundingMode.HALF_UP));
            x.setRemark("");
            x.setSortOrder(sort++);
            rows.add(x);
        }
        if (rows.size() > MAX_ORDER_FEES) {
            throw new BizException("费用最多 " + MAX_ORDER_FEES + " 行");
        }
        return rows;
    }

    /**
     * 修改订单费用：普通费用整组替换，同一事务重算订单合计、收款状态，写操作日志。
     * PI 转成的订单：代收费用以 PI 为准原样保留，折扣按 PI 版本重算，收款按订单合计重算 PI 的收款状态（PI 本身不变）。
     */
    @Override
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public SalesOrderVO updateFees(Long id, com.zhul.erp.modules.sales.dto.UpdateOrderFeesRequest req) {
        SalesOrderDO o = visible(id);
        boolean manual = !Objects.equals(o.getSource(), SalesConstants.SO_FROM_PI);
        // 锁顺序 PI → 订单，与部分取消、取消订单一致
        ProformaInvoiceDO pi = manual ? null : piStore.lockVisible(o.getPiId());
        o = lockOrder(id);
        if (o.getStatus() != SalesConstants.SO_ACTIVE) {
            throw new BizException("订单已取消，不能修改费用");
        }
        if (SalesConstants.PROGRESS_COMPLETED.equals(o.getProgressCode())) {
            throw new BizException("订单已完成，不能修改费用");
        }
        // 补发订单 0 元、不收款，加了费用也收不回来（audit BUS-068）
        if (Objects.equals(o.getSource(), SalesConstants.SO_REPLACEMENT)) {
            throw new BizException("售后补发订单不收款，不能修改费用");
        }
        MigratedGuard.requireEditable(o.getMigrated());
        if (o.getTotalAmount().compareTo(req.getExpectedTotal()) != 0) {
            throw new BizException("订单已被修改，请刷新后重试");
        }
        String reason = req.getReason().trim();
        if (reason.isEmpty()) {
            throw new BizException("请填写修改原因");
        }
        List<SalesOrderFeeDO> old = orderFeeMapper.selectList(new LambdaQueryWrapper<SalesOrderFeeDO>()
                .eq(SalesOrderFeeDO::getSoId, id)
                .isNull(SalesOrderFeeDO::getDeletedAt)
                .orderByAsc(SalesOrderFeeDO::getSortOrder));
        // 只换普通费用；代收费用（PI 订单才有）以 PI 为准，原样保留
        old = old.stream().filter(f -> !Objects.equals(f.getFeeType(), SalesConstants.FEE_COLLECTION)).toList();
        List<SalesOrderFeeDO> kept = orderFeeMapper.selectList(new LambdaQueryWrapper<SalesOrderFeeDO>()
                .eq(SalesOrderFeeDO::getSoId, id)
                .eq(SalesOrderFeeDO::getFeeType, SalesConstants.FEE_COLLECTION)
                .isNull(SalesOrderFeeDO::getDeletedAt));
        List<SalesOrderFeeDO> rows = feeRows(o.getTenantId(), req.getFees(), o.getExchangeRate(), orderFeeCodes(id));
        // 费用订单没有型号行，删光费用就成了永远不会完成的 0 元订单（audit BUS-069）
        if (rows.isEmpty() && Objects.equals(o.getSource(), SalesConstants.SO_FEE)) {
            throw new BizException("费用订单至少要保留一行费用，不需要了请取消订单");
        }
        String before = feesText(o.getCurrencyCode(), old);
        String after = feesText(o.getCurrencyCode(), rows);
        if (before.equals(after)) {
            throw new BizException("费用没有变化");
        }
        LocalDateTime now = LocalDateTime.now();
        for (SalesOrderFeeDO f : old) {
            f.setDeletedAt(now);
            orderFeeMapper.updateById(f);
        }
        int sort = kept.stream().map(SalesOrderFeeDO::getSortOrder).filter(Objects::nonNull).max(Integer::compare).orElse(0);
        for (SalesOrderFeeDO f : rows) {
            f.setSoId(id);
            if (!kept.isEmpty()) {
                f.setSortOrder(++sort);
            }
            orderFeeMapper.insert(f);
        }
        BigDecimal totalBefore = o.getTotalAmount();
        o.setFeeAmount(java.util.stream.Stream.concat(kept.stream(), rows.stream())
                .map(SalesOrderFeeDO::getAmount).reduce(BigDecimal.ZERO, BigDecimal::add));
        List<SalesOrderItemDO> items = orderItemMapper.selectList(new LambdaQueryWrapper<SalesOrderItemDO>()
                .eq(SalesOrderItemDO::getSoId, id)
                .isNull(SalesOrderItemDO::getDeletedAt));
        Integer discountType = null;
        BigDecimal discountValue = null;
        if (!manual) {
            PiVersionDO v = piStore.version(o.getPiId(), o.getPiVersionNo());
            if (v != null) {
                discountType = v.getDiscountType();
                discountValue = v.getDiscountValue();
            }
        }
        com.zhul.erp.modules.sales.support.OrderTotals.applyTotals(o, items, discountType, discountValue);
        orderMapper.updateById(o);
        // 收款状态与多收按新合计重算：手动订单算在订单上，PI 订单算在 PI 上（应收取订单合计）
        if (pi != null) {
            piSummary.refresh(pi);
        } else {
            piSummary.refreshOrder(o);
        }
        Map<String, Object> beforeLog = new LinkedHashMap<>();
        beforeLog.put("soNo", o.getSoNo());
        beforeLog.put("fees", before);
        beforeLog.put("total", o.getCurrencyCode() + " " + totalBefore);
        Map<String, Object> afterLog = new LinkedHashMap<>();
        afterLog.put("soNo", o.getSoNo());
        afterLog.put("fees", after);
        afterLog.put("total", o.getCurrencyCode() + " " + o.getTotalAmount());
        afterLog.put("reason", reason);
        logService.recordOperateLog(SalesConstants.MENU_SO, "修改订单费用", beforeLog, afterLog);
        followupHooks.orderChanged(id);
        return detail(id);
    }

    /** 日志里的费用名：中文名，对客名称不同时括号带上（改对客名称也算修改） */
    private static String feeText(SalesOrderFeeDO f) {
        String label = StringUtils.hasText(f.getFeeLabel()) ? f.getFeeLabel() : f.getFeeName();
        return label.equals(f.getFeeName()) ? label : label + "（" + f.getFeeName() + "）";
    }

    private static String feesText(String currency, List<SalesOrderFeeDO> fees) {
        return fees.isEmpty() ? "无" : fees.stream().map(f -> feeText(f) + " " + currency + " " + f.getAmount().setScale(2, RoundingMode.HALF_UP))
                .collect(Collectors.joining("、"));
    }

    private void requireUsers(Set<Long> ids) {
        if (ids.isEmpty()) {
            return;
        }
        long found = userBasicMapper.selectCount(new LambdaQueryWrapper<UserBasicDO>()
                .in(UserBasicDO::getId, ids.stream().map(Long::intValue).toList())
                .eq(UserBasicDO::getTenantId, PiStore.tenantId()));
        if (found < ids.size()) {
            throw new BizException("采购员不存在");
        }
    }

    /** PI 行引用的商品：来源询盘型号当前的商品优先（可能刚回填了真实型号），没有来源时取 PI 行自己的 */
    private static Long productOf(PiItemDO i, Map<Long, com.zhul.erp.modules.inquiry.item.entity.InquiryItemDO> docs) {
        com.zhul.erp.modules.inquiry.item.entity.InquiryItemDO src = i.getInquiryItemId() == null ? null : docs.get(i.getInquiryItemId());
        return src != null && src.getProductId() != null ? src.getProductId() : i.getProductId();
    }

    private static SalesOrderItemDO toOrderItem(SalesOrderDO o, PiItemDO i) {
        SalesOrderItemDO x = new SalesOrderItemDO();
        x.setTenantId(o.getTenantId());
        x.setSoId(o.getId());
        x.setLineNo(i.getLineNo());
        x.setPiItemId(i.getId());
        x.setQuotationId(i.getQuotationId());
        x.setQuotationItemId(i.getQuotationItemId());
        x.setCustomerInquiryId(i.getCustomerInquiryId());
        x.setInquiryItemId(i.getInquiryItemId());
        x.setModel(i.getModel());
        x.setCustomerModel(i.getCustomerModel());
        x.setBrand(i.getBrand());
        x.setCategory(i.getCategory());
        x.setDescription(i.getDescription());
        x.setDescriptionEn(i.getDescriptionEn());
        x.setItemCondition(i.getItemCondition());
        x.setLeadTime(i.getLeadTime());
        x.setWarranty(i.getWarranty());
        x.setQuantity(i.getQuantity());
        x.setOriginalQuantity(i.getQuantity());
        x.setCancelledQuantity(0);
        x.setUnitPrice(i.getUnitPrice());
        x.setAmount(i.getAmount());
        x.setAmountCny(i.getAmountCny());
        x.setCostPrice(i.getCostPrice());
        x.setMarginRate(i.getMarginRate());
        x.setNetProfit(i.getNetProfit());
        x.setNetProfitCny(i.getNetProfitCny());
        x.setHsCode(i.getHsCode());
        x.setOriginCountry(i.getOriginCountry());
        // PI 行备注是给客户看的，记为订单行的客户备注（CI 用）；订单行的型号备注只在系统内（openspec feedback-1202-insights）
        x.setRemark("");
        x.setCustomerNote(Objects.requireNonNullElse(i.getRemark(), ""));
        return x;
    }

    @Override
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public SalesOrderVO cancel(Long id, String reason) {
        String why = reason == null ? "" : reason.trim();
        if (why.isEmpty()) {
            throw new BizException("请填写取消原因");
        }
        SalesOrderDO o = visible(id);
        boolean manual = !Objects.equals(o.getSource(), SalesConstants.SO_FROM_PI);
        ProformaInvoiceDO pi = manual ? null : piStore.lockVisible(o.getPiId());
        o = lockOrder(id);
        if (o.getStatus() != SalesConstants.SO_ACTIVE) {
            throw new BizException("订单已取消");
        }
        if (SalesConstants.PROGRESS_COMPLETED.equals(o.getProgressCode())) {
            throw new BizException("订单已完成，不能取消");
        }
        // 货还在仓库（待打包、已打包）的出库单要先撤回，否则挂在已取消的订单上；已交货代、已出运的不拦，
        // 重转时随货改挂到新订单（RequirementLifecycle，audit BUS-027）
        List<String> obNos = logisticsQty.inWarehouseObNos(orderItems(id).stream().map(SalesOrderItemDO::getId).toList());
        if (!obNos.isEmpty()) {
            throw new BizException("订单还有未交货代的销售出库单 " + String.join("、", obNos) + "，请先撤回后再取消");
        }
        List<String> open = deleteCheck.cancelBlockers(o);
        if (!open.isEmpty()) {
            throw new BizException("订单还有没处理完的" + String.join("、", open) + "，请先处理后再取消");
        }
        o.setStatus(SalesConstants.SO_CANCELLED);
        o.setCancelReason(why.length() > 200 ? why.substring(0, 200) : why);
        o.setCancelledBy(currentUserId());
        o.setCancelledAt(LocalDateTime.now());
        orderMapper.updateById(o);
        releaseLinks(o, pi);
        if (manual) {
            logService.recordOperateLog(SalesConstants.MENU_SO, "取消销售订单", Map.of("soNo", o.getSoNo(), "status", "有效"),
                    Map.of("soNo", o.getSoNo(), "status", "已取消", "reason", o.getCancelReason(),
                            "received", o.getCurrencyCode() + " " + o.getReceivedAmount()));
        } else {
            logService.recordOperateLog(SalesConstants.MENU_SO, "取消销售订单", Map.of("soNo", o.getSoNo(), "status", "有效"),
                    Map.of("soNo", o.getSoNo(), "status", "已取消", "reason", o.getCancelReason(), "piNo", pi.getPiNo(),
                            "received", pi.getCurrencyCode() + " " + pi.getReceivedAmount()));
        }
        followupHooks.orderChanged(id);
        return detail(id);
    }

    /**
     * 订单退出有效状态（取消、删除）时释放关联：商品候选成交来源、采购需求与草稿采购单行、
     * 手动订单的余额抵扣；PI 转成的订单 PI 回到「已发送」，报价行按剩余有效订单重算成交。
     * 调用前订单已写成取消或删除，下面的查询不再把它算作有效订单。
     */
    private void releaseLinks(SalesOrderDO o, ProformaInvoiceDO pi) {
        List<SalesOrderItemDO> items = orderItems(o.getId());
        // 商品候选去掉这张订单的成交来源
        productArchiver.sync(items.stream().map(SalesOrderItemDO::getInquiryItemId).filter(Objects::nonNull).toList());
        // 没下单的采购需求关闭，已下单的标「订单已取消」交给采购员
        requirementLifecycle.onOrderCancelled(o, currentUserId());
        // 库存：释放这张订单的预占，货成为可用库存
        inventoryHooks.orderReduced(o.getId(), o.getSoNo(), items.stream().map(SalesOrderItemDO::getId).toList(),
                o.getDeletedAt() != null ? "订单删除" : "订单取消");
        if (pi == null) {
            // 手动订单上的余额抵扣随订单作废，释放余额
            creditUsage.releaseOrder(o);
            return;
        }
        pi.setStatus(SalesConstants.PI_SENT);
        piMapper.updateById(pi);
        // 在这张订单上补抵的余额释放
        creditUsage.releasePiOrder(pi, o);
        // PI 的应收合计回到 PI 合计（部分取消过的订单收款状态、多收随之变化）
        piSummary.refresh(pi);
        // 报价行仍在其他有效订单中的保持成交
        Set<Long> lines = items.stream().map(SalesOrderItemDO::getQuotationItemId).collect(Collectors.toSet());
        Set<Long> lost = new HashSet<>(lines);
        lost.removeAll(wonElsewhere(lines, o.getId()));
        deals.apply(Set.of(), lost);
    }

    // ---------------------------------------------------------------- 删除（spec sales/sales-order「删除销售订单」）

    @Override
    public com.zhul.erp.modules.sales.dto.DeleteCheckVO deleteCheck(Long id) {
        SalesOrderDO o = visible(id);
        requireDeletable(o);
        boolean manual = !Objects.equals(o.getSource(), SalesConstants.SO_FROM_PI);
        return deleteCheck.check(o, manual ? null : piMapper.selectById(o.getPiId()));
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void delete(Long id, String reason) {
        String why = reason == null ? "" : reason.trim();
        if (why.isEmpty()) {
            throw new BizException("请填写删除原因");
        }
        SalesOrderDO o = visible(id);
        boolean manual = !Objects.equals(o.getSource(), SalesConstants.SO_FROM_PI);
        // 加锁顺序与取消一致：先 PI 后订单
        ProformaInvoiceDO pi = manual ? null : piStore.lockVisible(o.getPiId());
        o = lockOrder(id);
        if (o == null || o.getDeletedAt() != null) {
            throw BizException.of("ORDER_DELETED", "订单已删除");
        }
        requireDeletable(o);
        com.zhul.erp.modules.sales.dto.DeleteCheckVO check = deleteCheck.check(o, pi);
        if (com.zhul.erp.modules.sales.dto.DeleteCheckVO.BLOCKED.equals(check.getLevel())) {
            // detail 带最新检查结果，前端据此刷新弹窗
            throw BizException.of("ORDER_DELETE_BLOCKED", "订单有" + check.getBlockers().stream()
                    .map(com.zhul.erp.modules.sales.dto.DeleteCheckVO.Doc::kind).distinct().collect(Collectors.joining("、")) + "，不能删除", check);
        }
        boolean active = Objects.equals(o.getStatus(), SalesConstants.SO_ACTIVE);
        String statusBefore = active ? "有效" : "已取消";
        // 进行中的订单一并改为已取消，只按状态筛有效订单的查询也不再算它
        o.setStatus(SalesConstants.SO_CANCELLED);
        o.setDeletedAt(LocalDateTime.now());
        o.setDeletedBy(currentUserId());
        o.setDeleteReason(why.length() > 200 ? why.substring(0, 200) : why);
        orderMapper.updateById(o);
        if (active) {
            releaseLinks(o, pi);
        }
        Map<String, Object> after = new LinkedHashMap<>();
        after.put("soNo", o.getSoNo());
        after.put("status", "已删除");
        after.put("reason", o.getDeleteReason());
        if (!check.getRelated().isEmpty()) {
            after.put("related", check.getRelated().stream().map(d -> d.kind() + " " + d.no() + "：" + d.note())
                    .collect(Collectors.joining("；")));
        }
        logService.recordOperateLog(SalesConstants.MENU_SO, "删除销售订单", Map.of("soNo", o.getSoNo(), "status", statusBefore), after);
        followupHooks.orderChanged(id);
    }

    /** 已完成、历史迁移的订单不能删除 */
    private static void requireDeletable(SalesOrderDO o) {
        MigratedGuard.requireEditable(o.getMigrated());
        if (SalesConstants.PROGRESS_COMPLETED.equals(o.getProgressCode())) {
            throw new BizException("已完成的订单不能删除");
        }
    }

    // ---------------------------------------------------------------- 部分取消（spec sales/sales-order「按型号部分取消」）

    private static final String DICT_PARTIAL_CANCEL = "partial_cancel_reason";

    @Override
    public Map<String, String> partialCancelReasons() {
        Map<String, String> m = new LinkedHashMap<>();
        dictItemService.listByDictType(DICT_PARTIAL_CANCEL).stream().filter(d -> Objects.equals(d.getStatus(), 1))
                .forEach(d -> m.put(d.getItemCode(), d.getItemName()));
        return m;
    }

    /** 一次部分取消的计算：每个型号的取消数量（已校验）、取消后的型号行与订单（未写库） */
    private record CancelPlan(SalesOrderDO order, List<SalesOrderItemDO> items, Map<Long, Integer> cancel, BigDecimal totalBefore,
                              BigDecimal itemAmountBefore, BigDecimal discountBefore) {
    }

    private CancelPlan planPartialCancel(SalesOrderDO o, PartialCancelRequest req) {
        if (o.getStatus() != SalesConstants.SO_ACTIVE) {
            throw new BizException("订单已取消");
        }
        if (SalesConstants.PROGRESS_COMPLETED.equals(o.getProgressCode())) {
            throw new BizException("订单已完成，请走售后");
        }
        MigratedGuard.requireEditable(o.getMigrated());
        String reason = req.getReason() == null ? "" : req.getReason().trim();
        if (!partialCancelReasons().containsKey(reason)) {
            throw new BizException("请选择取消原因");
        }
        if ("OTHER".equals(reason) && !StringUtils.hasText(req.getRemark())) {
            throw new BizException("原因选「其他」时请填写说明");
        }
        List<SalesOrderItemDO> items = orderItems(o.getId());
        Map<Long, SalesOrderItemDO> byId = new HashMap<>();
        items.forEach(i -> byId.put(i.getId(), i));
        Map<Long, Integer> cancel = new LinkedHashMap<>();
        for (PartialCancelRequest.Line l : req.getItems()) {
            if (l.getQuantity() == null || l.getQuantity() <= 0) {
                continue;
            }
            if (!byId.containsKey(l.getItemId())) {
                throw new BizException("型号不属于这张订单");
            }
            if (cancel.put(l.getItemId(), l.getQuantity()) != null) {
                throw new BizException("同一个型号不能重复填写");
            }
        }
        if (cancel.isEmpty()) {
            throw new BizException("请填写要取消的型号和数量");
        }
        Map<Long, com.zhul.erp.modules.logistics.support.LogisticsQty.Qty> out = logisticsQty.bySoItem(cancel.keySet());
        for (Map.Entry<Long, Integer> e : cancel.entrySet()) {
            SalesOrderItemDO i = byId.get(e.getKey());
            var q = out.getOrDefault(i.getId(), com.zhul.erp.modules.logistics.support.LogisticsQty.Qty.ZERO);
            int max = Math.max(0, i.getQuantity() - q.occupied());
            if (e.getValue() > max) {
                throw new BizException(i.getModel() + " 最多还能取消 " + max + " 个" + outboundNote(q));
            }
        }
        int remaining = items.stream().mapToInt(i -> i.getQuantity() - cancel.getOrDefault(i.getId(), 0)).sum();
        if (remaining <= 0) {
            throw new BizException("所有型号都要取消，请用「取消订单」");
        }
        BigDecimal totalBefore = o.getTotalAmount();
        BigDecimal itemBefore = o.getItemAmount();
        BigDecimal discountBefore = o.getDiscountAmount();
        for (SalesOrderItemDO i : items) {
            int n = cancel.getOrDefault(i.getId(), 0);
            if (n > 0) {
                i.setQuantity(i.getQuantity() - n);
                i.setCancelledQuantity(Objects.requireNonNullElse(i.getCancelledQuantity(), 0) + n);
                com.zhul.erp.modules.sales.support.OrderTotals.applyLine(i, o.getExchangeRate());
            }
        }
        Integer discountType = null;
        BigDecimal discountValue = null;
        if (Objects.equals(o.getSource(), SalesConstants.SO_FROM_PI)) {
            PiVersionDO v = piStore.version(o.getPiId(), o.getPiVersionNo());
            if (v != null) {
                discountType = v.getDiscountType();
                discountValue = v.getDiscountValue();
            }
        }
        com.zhul.erp.modules.sales.support.OrderTotals.applyTotals(o, items, discountType, discountValue);
        return new CancelPlan(o, items, cancel, totalBefore, itemBefore, discountBefore);
    }

    /** 不能取消的部分：已交货代、已出运、出库中 */
    private static String outboundNote(com.zhul.erp.modules.logistics.support.LogisticsQty.Qty q) {
        List<String> parts = new ArrayList<>();
        if (q.handed() > 0) {
            parts.add("已交货代 " + q.handed() + " 个");
        }
        if (q.shipped() > 0) {
            parts.add("已出运 " + q.shipped() + " 个");
        }
        int pending = q.occupied() - q.handed() - q.shipped();
        if (pending > 0) {
            parts.add("出库中 " + pending + " 个");
        }
        return parts.isEmpty() ? "" : "（" + String.join("、", parts) + "）";
    }

    private static BigDecimal nz(BigDecimal v) {
        return v == null ? BigDecimal.ZERO : v;
    }

    /** 已到账 − 已抵退款 + 手续费差额（PI 转成的订单取 PI） */
    private BigDecimal receivedOf(SalesOrderDO o) {
        if (!Objects.equals(o.getSource(), SalesConstants.SO_FROM_PI)) {
            return o.getReceivedAmount().subtract(nz(o.getRefundOffsetAmount())).add(o.getFeeDiffAmount());
        }
        ProformaInvoiceDO pi = piMapper.selectById(o.getPiId());
        return pi.getReceivedAmount().subtract(nz(pi.getRefundOffsetAmount())).add(pi.getFeeDiffAmount());
    }

    @Override
    public PartialCancelPreviewVO partialCancelPreview(Long id, PartialCancelRequest req) {
        SalesOrderDO o = visible(id);
        Map<Long, Integer> before = new HashMap<>();
        orderItems(id).forEach(i -> before.put(i.getId(), i.getQuantity()));
        CancelPlan plan = planPartialCancel(o, req);
        PartialCancelPreviewVO vo = new PartialCancelPreviewVO();
        vo.setCurrencyCode(o.getCurrencyCode());
        vo.setItemAmountBefore(plan.itemAmountBefore());
        vo.setItemAmountAfter(o.getItemAmount());
        vo.setDiscountBefore(plan.discountBefore());
        vo.setDiscountAfter(o.getDiscountAmount());
        vo.setTotalBefore(plan.totalBefore());
        vo.setTotalAfter(o.getTotalAmount());
        BigDecimal received = receivedOf(o);
        vo.setReceived(received);
        BigDecimal decrease = plan.totalBefore().subtract(o.getTotalAmount());
        BigDecimal offset = refundOffsets.usable(id, req.getRefundIds(), decrease);
        vo.setRefundOffset(offset);
        vo.setOverpaidAfter(received.subtract(offset).subtract(o.getTotalAmount()).max(BigDecimal.ZERO));
        Map<String, String> refundReasons = new HashMap<>();
        dictItemService.listByDictType(com.zhul.erp.modules.finance.constants.FinanceConstants.DICT_REFUND_REASON)
                .forEach(d -> refundReasons.put(d.getItemCode(), d.getItemName()));
        vo.setRefunds(refundOffsets.open(id).stream().map(f -> {
            PartialCancelPreviewVO.Refund x = new PartialCancelPreviewVO.Refund();
            x.setId(f.getId());
            x.setRefundNo(f.getRefundNo());
            x.setRefundDate(f.getRefundDate());
            x.setReason(f.getReason());
            x.setReasonName(refundReasons.getOrDefault(f.getReason(), f.getReason()));
            x.setMethodName(com.zhul.erp.modules.finance.constants.FinanceConstants.REFUND_METHOD_NAMES.get(f.getMethod()));
            x.setAmount(f.getAmount());
            x.setAvailable(com.zhul.erp.modules.sales.support.RefundOffsets.left(f));
            return x;
        }).toList());
        List<PartialCancelPreviewVO.Line> lines = new ArrayList<>();
        for (SalesOrderItemDO i : plan.items()) {
            Integer n = plan.cancel().get(i.getId());
            if (n == null) {
                continue;
            }
            var r = requirementReduction.preview(i, n);
            PartialCancelPreviewVO.Line x = new PartialCancelPreviewVO.Line();
            x.setItemId(i.getId());
            x.setModel(i.getModel());
            x.setQuantity(n);
            x.setQuantityBefore(before.get(i.getId()));
            x.setQuantityAfter(i.getQuantity());
            x.setAmount(i.getUnitPrice().multiply(BigDecimal.valueOf(n)).setScale(2, RoundingMode.HALF_UP));
            x.setTracked(r.tracked());
            x.setUnplaced(r.unplaced());
            x.setDrafts(poQty(r.drafts()));
            x.setHeld(r.held());
            x.setOrdered(poQty(r.ordered()));
            x.setUntracked(r.left());
            lines.add(x);
        }
        vo.setItems(lines);
        return vo;
    }

    private static List<PartialCancelPreviewVO.PoQty> poQty(List<com.zhul.erp.modules.purchase.support.RequirementReduction.PoQty> rows) {
        return rows.stream().map(p -> {
            PartialCancelPreviewVO.PoQty x = new PartialCancelPreviewVO.PoQty();
            x.setPoId(p.poId());
            x.setPoNo(p.poNo());
            x.setQuantity(p.quantity());
            return x;
        }).toList();
    }

    /**
     * 事务边界：型号行与订单合计、取消记录、采购需求扣减（草稿撤出、在仓的释放库存预占、采购单标记）、进度与收款状态在同一本地事务内；
     * 锁顺序 PI → 订单 → 采购需求 → 采购订单，与取消订单、下单一致。
     */
    @Override
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public SalesOrderVO partialCancel(Long id, PartialCancelRequest req) {
        SalesOrderDO o = visible(id);
        ProformaInvoiceDO pi = Objects.equals(o.getSource(), SalesConstants.SO_FROM_PI) ? piStore.lockVisible(o.getPiId()) : null;
        doPartialCancel(id, pi, req, null);
        return detail(id);
    }

    /** 财务执行退款申请时取消型号：不受执行人的订单数据范围限制；锁顺序 PI → 订单，与部分取消一致 */
    @Override
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public void partialCancelForRefund(Long id, PartialCancelRequest req, Long refundRequestId) {
        SalesOrderDO o = orderMapper.selectById(id);
        ProformaInvoiceDO pi = null;
        if (Objects.equals(o.getSource(), SalesConstants.SO_FROM_PI)) {
            piMapper.lockById(o.getPiId());
            pi = piMapper.selectById(o.getPiId());
        }
        doPartialCancel(id, pi, req, refundRequestId);
    }

    private void doPartialCancel(Long id, ProformaInvoiceDO pi, PartialCancelRequest req, Long refundRequestId) {
        SalesOrderDO o = lockOrder(id);
        if (Objects.equals(o.getSource(), SalesConstants.SO_FEE)) {
            throw new BizException("费用订单没有型号，不能部分取消，可以整单取消或修改费用");
        }
        boolean manual = pi == null;
        Map<Long, Integer> before = new HashMap<>();
        orderItems(id).forEach(i -> before.put(i.getId(), i.getQuantity()));
        CancelPlan plan = planPartialCancel(o, req);
        String reason = req.getReason().trim();
        String remark = req.getRemark() == null ? "" : req.getRemark().trim();
        Long operator = currentUserId();
        // 已经退给客户的钱先抵这次减少的合计，剩下的才是待处理多收
        BigDecimal offset = refundOffsets.apply(id, req.getRefundIds(), plan.totalBefore().subtract(o.getTotalAmount()));
        List<String> text = new ArrayList<>();
        for (SalesOrderItemDO i : plan.items()) {
            Integer n = plan.cancel().get(i.getId());
            if (n == null) {
                continue;
            }
            orderItemMapper.updateById(i);
            var r = requirementReduction.apply(o, i, n, operator);
            if (!r.ordered().isEmpty()) {
                purchaseNotices.itemCancelled(o, i.getModel(), n, r.ordered());
            }
            com.zhul.erp.modules.sales.entity.SalesOrderPartialCancelDO c = new com.zhul.erp.modules.sales.entity.SalesOrderPartialCancelDO();
            c.setTenantId(o.getTenantId());
            c.setSoId(o.getId());
            c.setSoItemId(i.getId());
            c.setModel(i.getModel());
            c.setQuantity(n);
            c.setCurrencyCode(o.getCurrencyCode());
            c.setUnitPrice(i.getUnitPrice());
            c.setAmount(i.getUnitPrice().multiply(BigDecimal.valueOf(n)).setScale(2, RoundingMode.HALF_UP));
            c.setAmountCny(c.getAmount().multiply(o.getExchangeRate()).setScale(2, RoundingMode.HALF_UP));
            c.setTotalBefore(plan.totalBefore());
            c.setTotalAfter(o.getTotalAmount());
            c.setReason(reason);
            c.setRemark(remark);
            String summary = PurchaseHold.held(o) ? "暂不采购，只改订单" : r.summary();
            c.setResult(summary.length() > 500 ? summary.substring(0, 500) : summary);
            c.setRefundRequestId(refundRequestId);
            c.setRefundOffsetAmount(offset);
            c.setOperatorId(operator);
            partialCancelMapper.insert(c);
            text.add(i.getModel() + " " + before.get(i.getId()) + " → " + i.getQuantity() + "（" + summary + "）");
        }
        List<OrderProgress.Step> ordered = progress.ordered();
        recompute(o, plan.items(), ordered);
        // 库存：在仓的超出部分释放预占，成为可用库存
        inventoryHooks.orderReduced(o.getId(), o.getSoNo(), plan.cancel().keySet(), "订单部分取消");
        purchaseProgress.sync(plan.cancel().keySet());
        if (manual) {
            piSummary.refreshOrder(orderMapper.selectById(id));
        } else {
            piSummary.refresh(pi);
        }
        Map<String, Object> after = new LinkedHashMap<>();
        after.put("soNo", o.getSoNo());
        after.put("items", text);
        after.put("reason", partialCancelReasons().getOrDefault(reason, reason) + (remark.isEmpty() ? "" : "：" + remark));
        after.put("total", o.getCurrencyCode() + " " + plan.totalBefore() + " → " + o.getTotalAmount());
        if (offset.signum() > 0) {
            after.put("refundOffset", o.getCurrencyCode() + " " + offset);
        }
        logService.recordOperateLog(SalesConstants.MENU_SO, "部分取消", null, after);
        followupHooks.orderChanged(id);
    }

    private Set<Long> wonElsewhere(Set<Long> quotationItemIds, Long excludeOrderId) {
        if (quotationItemIds.isEmpty()) {
            return Set.of();
        }
        List<SalesOrderItemDO> rows = orderItemMapper.selectList(new LambdaQueryWrapper<SalesOrderItemDO>()
                .select(SalesOrderItemDO::getSoId, SalesOrderItemDO::getQuotationItemId)
                .in(SalesOrderItemDO::getQuotationItemId, quotationItemIds)
                .ne(SalesOrderItemDO::getSoId, excludeOrderId)
                .isNull(SalesOrderItemDO::getDeletedAt));
        if (rows.isEmpty()) {
            return Set.of();
        }
        Set<Long> active = orderMapper.selectList(new LambdaQueryWrapper<SalesOrderDO>()
                        .select(SalesOrderDO::getId)
                        .in(SalesOrderDO::getId, rows.stream().map(SalesOrderItemDO::getSoId).collect(Collectors.toSet()))
                        .eq(SalesOrderDO::getStatus, SalesConstants.SO_ACTIVE)
                        .isNull(SalesOrderDO::getDeletedAt))
                .stream().map(SalesOrderDO::getId).collect(Collectors.toSet());
        return rows.stream().filter(r -> active.contains(r.getSoId())).map(SalesOrderItemDO::getQuotationItemId).collect(Collectors.toSet());
    }

    // ---------------------------------------------------------------- 跟单信息（成交内容不可改）

    @Override
    @Transactional(rollbackFor = Exception.class)
    public SalesOrderVO updateSalesDate(Long id, LocalDate salesDate) {
        visible(id);
        SalesOrderDO o = lockOrder(id);
        if (o.getStatus() != SalesConstants.SO_ACTIVE) {
            throw new BizException("订单已取消，不能修改");
        }
        requirePastOrToday(salesDate);
        if (o.getPaymentDueDate() != null && salesDate.isAfter(o.getPaymentDueDate())) {
            throw new BizException("销售日期不能晚于约定付款日");
        }
        LocalDate before = o.getSalesDate();
        o.setSalesDate(salesDate);
        orderMapper.updateById(o);
        logService.recordOperateLog(SalesConstants.MENU_SO, "修改销售日期",
                Map.of("soNo", o.getSoNo(), "salesDate", before == null ? "" : before.toString()),
                Map.of("soNo", o.getSoNo(), "salesDate", salesDate.toString()));
        return detail(id);
    }

    /** 修改或清空约定付款日：只有收款记在订单上的有效订单（手动、费用订单），历史迁移的订单只读 */
    @Override
    @Transactional(rollbackFor = Exception.class)
    public SalesOrderVO updatePaymentDueDate(Long id, LocalDate paymentDueDate) {
        SalesOrderDO o = activeForEdit(id);
        MigratedGuard.requireEditable(o.getMigrated());
        if (!SalesConstants.ordersOwnReceipts(o.getSource())) {
            throw new BizException("这张订单的收款不记在订单上，不能设置约定付款日");
        }
        requireDueNotBeforeSales(paymentDueDate, o.getSalesDate());
        LocalDate before = o.getPaymentDueDate();
        // 清空要写 NULL，updateById 会跳过空字段，这里用 set 显式更新（空实体用于自动填充更新时间、更新人）
        orderMapper.update(new SalesOrderDO(), new LambdaUpdateWrapper<SalesOrderDO>()
                .set(SalesOrderDO::getPaymentDueDate, paymentDueDate)
                .eq(SalesOrderDO::getId, id));
        logService.recordOperateLog(SalesConstants.MENU_SO, "修改约定付款日",
                Map.of("soNo", o.getSoNo(), "paymentDueDate", before == null ? "未设置" : before.toString()),
                Map.of("soNo", o.getSoNo(), "paymentDueDate", paymentDueDate == null ? "未设置" : paymentDueDate.toString()));
        return detail(id);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public SalesOrderVO addAttachments(Long id, List<Long> attachmentIds) {
        SalesOrderDO o = activeForEdit(id);
        attachmentService.attach(AttachmentService.SALES_ORDER, id, attachmentIds);
        logService.recordOperateLog(SalesConstants.MENU_SO, "补传订单附件", null,
                Map.of("soNo", o.getSoNo(), "attachments", attachmentIds.size()));
        return detail(id);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public SalesOrderVO removeAttachment(Long id, Long attachmentId) {
        SalesOrderDO o = activeForEdit(id);
        attachmentService.remove(AttachmentService.SALES_ORDER, id, attachmentId);
        logService.recordOperateLog(SalesConstants.MENU_SO, "删除订单附件",
                Map.of("soNo", o.getSoNo(), "attachmentId", attachmentId), null);
        return detail(id);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public SalesOrderVO updateRemark(Long id, String remark) {
        SalesOrderDO o = activeForEdit(id);
        String before = o.getRemark();
        String after = remark == null ? "" : remark.trim();
        if (!after.equals(before)) {
            o.setRemark(after);
            orderMapper.updateById(o);
            logService.recordOperateLog(SalesConstants.MENU_SO, "修改订单备注",
                    Map.of("soNo", o.getSoNo(), "remark", before == null ? "" : before), Map.of("soNo", o.getSoNo(), "remark", after));
        }
        return detail(id);
    }

    /** 附件与备注：订单取消后只读，历史迁移的订单只读 */
    private SalesOrderDO activeForEdit(Long id) {
        visible(id);
        SalesOrderDO o = lockOrder(id);
        if (o.getStatus() != SalesConstants.SO_ACTIVE) {
            throw new BizException("订单已取消，不能修改");
        }
        return o;
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public SalesOrderVO updateProgress(Long id, OrderItemsRequest req) {
        List<OrderProgress.Step> ordered = progress.ordered();
        OrderProgress.Step step = OrderProgress.require(ordered, req.getProgressCode() == null ? "" : req.getProgressCode().trim());
        if (com.zhul.erp.modules.purchase.support.OrderPurchaseProgress.AUTO.contains(step.code())) {
            throw new BizException("「待采购」「已下单」「已入库」「已交货代」「已出运」由采购、入库、出库与出运自动推进，不能手动选择");
        }
        Tracking t = trackable(id, req.getItemIds());
        if (PurchaseHold.held(t.order())) {
            throw new BizException("订单暂不采购，请先通知采购");
        }
        int orderedRank = OrderProgress.rank(ordered, SalesConstants.PROGRESS_ORDERED);
        int receivedRank = OrderProgress.rank(ordered, SalesConstants.PROGRESS_RECEIVED);
        if (OrderProgress.rank(ordered, step.code()) > Math.min(orderedRank, receivedRank)) {
            Map<Long, com.zhul.erp.modules.purchase.support.PurchaseLinks.ItemPurchase> links =
                    purchaseLinks.forSoItems(t.selected().stream().map(SalesOrderItemDO::getId).toList());
            for (SalesOrderItemDO i : t.selected()) {
                var lp = links.get(i.getId());
                if (lp != null && lp.tracked() && lp.ordered() < i.getQuantity()) {
                    throw new BizException(i.getModel() + " 还有 " + (i.getQuantity() - lp.ordered()) + " 个没有下单");
                }
                boolean afterReceived = OrderProgress.rank(ordered, step.code()) > receivedRank;
                if (lp != null && lp.tracked() && afterReceived && lp.received() < i.getQuantity()) {
                    throw new BizException(i.getModel() + " 还有 " + (i.getQuantity() - lp.received()) + " 个没有入库");
                }
            }
        }
        Map<String, String> names = progress.names();
        List<String> changes = new ArrayList<>();
        for (SalesOrderItemDO i : t.selected()) {
            if (!step.code().equals(i.getProgressCode())) {
                changes.add(i.getModel() + " " + names.getOrDefault(i.getProgressCode(), i.getProgressCode()) + " → " + step.name());
                i.setProgressCode(step.code());
                orderItemMapper.updateById(i);
            }
        }
        String before = names.getOrDefault(t.order().getProgressCode(), t.order().getProgressCode());
        recompute(t.order(), t.all(), ordered);
        Map<String, Object> after = new LinkedHashMap<>();
        after.put("soNo", t.order().getSoNo());
        after.put("items", changes);
        after.put("orderStatus", before + " → " + names.getOrDefault(t.order().getProgressCode(), t.order().getProgressCode()));
        if (StringUtils.hasText(req.getNote())) {
            after.put("note", req.getNote().trim());
        }
        logService.recordOperateLog(SalesConstants.MENU_SO, "更新订单进度", null, after);
        followupHooks.orderChanged(id);
        return detail(id);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public SalesOrderVO updatePurchaser(Long id, OrderItemsRequest req) {
        Long purchaser = req.getPurchaserId();
        if (purchaser != null) {
            requireUsers(Set.of(purchaser));
        }
        Tracking t = trackable(id, req.getItemIds());
        Map<Long, String> names = lookups.userNames(Stream.concat(t.selected().stream().map(SalesOrderItemDO::getPurchaserId),
                Stream.of(purchaser)).filter(Objects::nonNull).toList());
        List<String> changes = new ArrayList<>();
        for (SalesOrderItemDO i : t.selected()) {
            if (!Objects.equals(i.getPurchaserId(), purchaser)) {
                changes.add(i.getModel() + " 采购员 " + names.getOrDefault(i.getPurchaserId(), "未指定") + " → "
                        + names.getOrDefault(purchaser, "未指定"));
                i.setPurchaserId(purchaser);
                orderItemMapper.updateById(i);
            }
        }
        // 采购员以采购需求为准：改这些型号还没全部下单的需求，草稿行跟着移到新采购员名下
        requirementLifecycle.reassignSoItems(t.selected().stream().map(SalesOrderItemDO::getId).toList(), purchaser, currentUserId());
        logService.recordOperateLog(SalesConstants.MENU_SO, "指定采购员", null, Map.of("soNo", t.order().getSoNo(), "items", changes));
        return detail(id);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public SalesOrderVO updateStockType(Long id, OrderItemsRequest req) {
        Integer type = req.getStockType();
        if (type == null || !SalesConstants.STOCK_NAMES.containsKey(type)) {
            throw new BizException("请选择现货或期货");
        }
        Tracking t = trackable(id, req.getItemIds());
        List<String> changes = new ArrayList<>();
        for (SalesOrderItemDO i : t.selected()) {
            if (!Objects.equals(i.getStockType(), type)) {
                changes.add(i.getModel() + " " + SalesConstants.STOCK_NAMES.get(i.getStockType()) + " → " + SalesConstants.STOCK_NAMES.get(type));
                i.setStockType(type);
                orderItemMapper.updateById(i);
            }
        }
        recompute(t.order(), t.all(), progress.ordered());
        logService.recordOperateLog(SalesConstants.MENU_SO, "修改现货 / 期货", null, Map.of("soNo", t.order().getSoNo(), "items", changes));
        followupHooks.orderChanged(id);
        return detail(id);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public com.zhul.erp.modules.sales.dto.ItemRemarkVO saveItemRemark(Long id, Long itemId, String remark) {
        visible(id);
        SalesOrderDO o = lockOrder(id);
        if (Objects.equals(o.getStatus(), SalesConstants.SO_CANCELLED)) {
            throw new BizException("订单已取消，不能修改");
        }
        SalesOrderItemDO line = orderItemMapper.selectById(itemId);
        if (line == null || line.getDeletedAt() != null || !Objects.equals(line.getSoId(), id)) {
            throw new BizException("型号不存在，请刷新后再试");
        }
        String before = itemRemarks.ofSoItems(List.of(itemId)).getOrDefault(itemId,
                new com.zhul.erp.modules.sales.support.ItemRemarks.Remark("", "", null)).text();
        if (itemRemarks.saveSoItem(line, remark, currentUser.resolve())) {
            logService.recordOperateLog(SalesConstants.MENU_SO, "修改型号备注",
                    Map.of("soNo", o.getSoNo(), "型号", line.getModel(), "备注", before),
                    Map.of("soNo", o.getSoNo(), "型号", line.getModel(), "备注",
                            com.zhul.erp.modules.sales.support.ItemRemarks.clean(remark)));
        }
        return com.zhul.erp.modules.sales.dto.ItemRemarkVO.of(itemRemarks.ofSoItems(List.of(itemId)).get(itemId));
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public SalesOrderVO complete(Long id) {
        visible(id);
        SalesOrderDO o = lockOrder(id);
        requireTrackable(o);
        List<OrderProgress.Step> ordered = progress.ordered();
        OrderProgress.Step last = OrderProgress.last(ordered);
        long behind = behind(id, ordered, last);
        if (behind > 0) {
            throw new BizException("还有 " + behind + " 个型号还没到「" + last.name() + "」，不能确认收货");
        }
        markCompleted(o, last, "客户已收货");
        followupHooks.orderChanged(id);
        return detail(id);
    }

    /**
     * 跟进记录里 A1 选「已收到，数量外观没问题」时确认客户已收货（第二期 design D8）：校验同 {@link #complete}，
     * 条件不满足时不抛异常、返回 false；订单已完成时返回 true。跟进对象由调用方随后重新推导，这里不调钩子。
     */
    @Override
    @Transactional(rollbackFor = Exception.class)
    public boolean confirmReceivedByFollowup(Long id) {
        SalesOrderDO o = lockOrder(id);
        if (SalesConstants.PROGRESS_COMPLETED.equals(o.getProgressCode())) {
            return true;
        }
        if (o.getStatus() != SalesConstants.SO_ACTIVE) {
            return false;
        }
        List<OrderProgress.Step> ordered = progress.ordered();
        OrderProgress.Step last = OrderProgress.last(ordered);
        if (behind(id, ordered, last) > 0) {
            return false;
        }
        markCompleted(o, last, "客户已收货（来自跟进记录）");
        return true;
    }

    /** 还没到最后一个进行中步骤的型号数（全部取消的不算） */
    private long behind(Long id, List<OrderProgress.Step> ordered, OrderProgress.Step last) {
        int lastRank = OrderProgress.rank(ordered, last.code());
        return live(orderItems(id)).stream().filter(i -> OrderProgress.rank(ordered, i.getProgressCode()) < lastRank).count();
    }

    private void markCompleted(SalesOrderDO o, OrderProgress.Step last, String action) {
        o.setProgressCode(SalesConstants.PROGRESS_COMPLETED);
        o.setCompletedAt(LocalDateTime.now());
        orderMapper.updateById(o);
        logService.recordOperateLog(SalesConstants.MENU_SO, action, Map.of("soNo", o.getSoNo(), "status", last.name()),
                Map.of("soNo", o.getSoNo(), "status", progress.names().get(SalesConstants.PROGRESS_COMPLETED)));
    }

    private record Tracking(SalesOrderDO order, List<SalesOrderItemDO> all, List<SalesOrderItemDO> selected) {
    }

    /** 加锁取订单与选中的型号：有效且未完成的订单才能改跟单信息 */
    private Tracking trackable(Long id, List<Long> itemIds) {
        visible(id);
        SalesOrderDO o = lockOrder(id);
        requireTrackable(o);
        List<SalesOrderItemDO> all = orderItems(id);
        Set<Long> wanted = new HashSet<>(itemIds);
        List<SalesOrderItemDO> selected = all.stream().filter(i -> wanted.contains(i.getId())).toList();
        if (selected.size() != wanted.size()) {
            throw new BizException("型号不属于这张订单");
        }
        selected.stream().filter(i -> i.getQuantity() == null || i.getQuantity() <= 0).findFirst().ifPresent(i -> {
            throw new BizException(i.getModel() + " 已全部取消，不能修改");
        });
        return new Tracking(o, all, selected);
    }

    /** 订单状态名；费用订单还没收齐款时显示「待收款」（库里沿用内置首步） */
    private static String progressName(SalesOrderDO o, String code, Map<String, String> names) {
        if (Objects.equals(o.getSource(), SalesConstants.SO_FEE) && SalesConstants.PROGRESS_PENDING.equals(code)) {
            return "待收款";
        }
        if (PurchaseHold.held(o)) {
            return SalesConstants.PROGRESS_HOLD_NAME;
        }
        return names.getOrDefault(code, code);
    }

    private static void requireTrackable(SalesOrderDO o) {
        if (o.getStatus() != SalesConstants.SO_ACTIVE) {
            throw new BizException("订单已取消，不能修改");
        }
        if (Objects.equals(o.getSource(), SalesConstants.SO_FEE)) {
            throw new BizException("费用订单没有型号进度，收款到账后自动完成");
        }
        if (SalesConstants.PROGRESS_COMPLETED.equals(o.getProgressCode())) {
            throw new BizException("订单已完成，不能修改");
        }
    }

    /** 订单级冗余：进度取最靠前的型号，任一型号期货即期货；全部取消的型号（数量为 0）不参与 */
    private void recompute(SalesOrderDO o, List<SalesOrderItemDO> all, List<OrderProgress.Step> ordered) {
        List<SalesOrderItemDO> items = live(all);
        o.setProgressCode(items.stream().min(Comparator.comparingInt(i -> OrderProgress.rank(ordered, i.getProgressCode())))
                .map(SalesOrderItemDO::getProgressCode).orElse(SalesConstants.PROGRESS_PENDING));
        o.setStockType(items.stream().anyMatch(i -> Objects.equals(i.getStockType(), SalesConstants.STOCK_FUTURES))
                ? SalesConstants.STOCK_FUTURES : SalesConstants.STOCK_SPOT);
        orderMapper.updateById(o);
    }

    /** 还有数量的型号（全部取消的型号保留显示，不再参与进度与货物状态） */
    private static List<SalesOrderItemDO> live(List<SalesOrderItemDO> items) {
        return items.stream().filter(i -> i.getQuantity() != null && i.getQuantity() > 0).toList();
    }

    /**
     * 暂不采购的订单通知采购（spec sales/sales-order「通知采购」）：客户还没付款，订单同时记为「先采购后收款」。
     * 事务边界：标记、采购需求、草稿采购单、通知在同一事务；锁顺序 PI → 订单 → 采购需求，与登记收款一致，同时操作只放行一次。
     */
    @Override
    @Transactional(rollbackFor = Exception.class, isolation = Isolation.READ_COMMITTED)
    public SalesOrderVO notifyPurchase(Long id, String reason) {
        SalesOrderDO o = visible(id);
        if (Objects.equals(o.getSource(), SalesConstants.SO_FROM_PI)) {
            piStore.lockVisible(o.getPiId());
        }
        o = lockOrder(id);
        if (o.getStatus() != SalesConstants.SO_ACTIVE) {
            throw new BizException("订单已取消，不能通知采购");
        }
        if (!purchaseHold.release(o)) {
            throw new BizException("订单已经通知采购，请刷新");
        }
        String why = reason.trim();
        orderMapper.update(null, new com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper<SalesOrderDO>()
                .eq(SalesOrderDO::getId, id)
                .set(SalesOrderDO::getPayLater, 1)
                .set(SalesOrderDO::getPayLaterReason, why)
                .set(SalesOrderDO::getPayLaterBy, currentUserId())
                .set(SalesOrderDO::getPayLaterAt, LocalDateTime.now()));
        logService.recordOperateLog(SalesConstants.MENU_SO, "通知采购", null, Map.of("soNo", o.getSoNo(), "先采购后收款", why));
        return detail(id);
    }

    /** 加锁取订单（修改类入口都经过这里）：历史迁移的订单只读 */
    private SalesOrderDO lockOrder(Long id) {
        SalesOrderDO o = orderMapper.selectOne(new LambdaQueryWrapper<SalesOrderDO>().eq(SalesOrderDO::getId, id).last("FOR UPDATE"));
        if (o != null) {
            MigratedGuard.requireEditable(o.getMigrated());
        }
        return o;
    }

    // ---------------------------------------------------------------- 费用订单

    @Override
    @Transactional(rollbackFor = Exception.class)
    public SalesOrderVO createFeeOrder(Long originalId, com.zhul.erp.modules.sales.dto.CreateFeeOrderRequest req) {
        visible(originalId);
        SalesOrderDO origin = orderMapper.selectOne(new LambdaQueryWrapper<SalesOrderDO>()
                .eq(SalesOrderDO::getId, originalId).last("FOR UPDATE"));
        if (!Objects.equals(origin.getStatus(), SalesConstants.SO_ACTIVE)
                || Objects.equals(origin.getSource(), SalesConstants.SO_REPLACEMENT)
                || Objects.equals(origin.getSource(), SalesConstants.SO_FEE)
                || MigratedGuard.isMigrated(origin.getMigrated())) {
            throw new BizException("这张订单不能新建费用订单");
        }
        int tenant = origin.getTenantId();
        LocalDate salesDate = req.getSalesDate() == null ? LocalDate.now() : req.getSalesDate();
        requirePastOrToday(salesDate);
        requireDueNotBeforeSales(req.getPaymentDueDate(), salesDate);
        String currency = origin.getCurrencyCode();
        BigDecimal rate = exchangeRateService.require(currency).rate();
        List<SalesOrderFeeDO> feeRows = feeRows(tenant, req.getFees(), rate, java.util.Set.of());
        if (feeRows.isEmpty()) {
            throw new BizException("请至少添加一行费用");
        }
        BigDecimal feeTotal = feeRows.stream().map(SalesOrderFeeDO::getAmount).reduce(BigDecimal.ZERO, BigDecimal::add);

        SalesOrderDO o = new SalesOrderDO();
        o.setTenantId(tenant);
        o.setSoNo(documentNumberService.next(DocumentType.SO));
        o.setSource(SalesConstants.SO_FEE);
        o.setOriginalSoId(origin.getId());
        o.setSalesDate(salesDate);
        o.setPaymentDueDate(req.getPaymentDueDate());
        o.setPiId(0L);
        o.setPiVersionNo(0);
        o.setCustomerId(origin.getCustomerId());
        o.setCustomerType(origin.getCustomerType());
        o.setOwnerId(origin.getOwnerId());
        o.setBusinessUnitId(origin.getBusinessUnitId());
        o.setCurrencyCode(currency);
        o.setExchangeRate(rate);
        o.setBuyerJson(origin.getBuyerJson());
        o.setConsigneeJson(origin.getConsigneeJson());
        o.setDeliveryTime("");
        o.setPaymentTerm("");
        o.setIncoterm("");
        o.setIncotermPlace("");
        o.setPortOfShipment("");
        o.setRemark(req.getRemark() == null ? "" : req.getRemark().trim());
        o.setDiscountAmount(BigDecimal.ZERO);
        o.setDiscountAmountCny(BigDecimal.ZERO);
        o.setItemAmount(BigDecimal.ZERO);
        o.setFeeAmount(feeTotal);
        o.setTotalAmount(feeTotal);
        o.setTotalAmountCny(feeTotal.multiply(rate).setScale(2, RoundingMode.HALF_UP));
        o.setStockType(SalesConstants.STOCK_SPOT);
        o.setStatus(SalesConstants.SO_ACTIVE);
        // 库里沿用内置首步，界面按来源显示「待收款」；收款到账后由 PiSummary 置为已完成
        o.setProgressCode(SalesConstants.PROGRESS_PENDING);
        o.setReceiptStatus(SalesConstants.RECEIPT_NONE);
        o.setReceivedAmount(BigDecimal.ZERO);
        o.setFeeDiffAmount(BigDecimal.ZERO);
        o.setRefundOffsetAmount(BigDecimal.ZERO);
        o.setCancelReason("");
        orderMapper.insert(o);
        for (SalesOrderFeeDO f : feeRows) {
            f.setSoId(o.getId());
            orderFeeMapper.insert(f);
        }
        attachmentService.attach(AttachmentService.SALES_ORDER, o.getId(), req.getAttachmentIds());
        Map<String, Object> after = new LinkedHashMap<>();
        after.put("soNo", o.getSoNo());
        after.put("originalSoNo", origin.getSoNo());
        after.put("fees", feesText(currency, feeRows));
        after.put("total", currency + " " + o.getTotalAmount());
        logService.recordOperateLog(SalesConstants.MENU_SO, "新建费用订单", null, after);
        return detail(o.getId());
    }

    // ---------------------------------------------------------------- 查看

    @Override
    public com.zhul.erp.modules.sales.dto.ReorderDraftVO reorderDraft(Long id) {
        SalesOrderDO o = visible(id);
        CustomerDO customer = customerMapper.selectById(o.getCustomerId());
        com.zhul.erp.modules.sales.dto.ReorderDraftVO vo = new com.zhul.erp.modules.sales.dto.ReorderDraftVO();
        vo.setSourceId(o.getId());
        vo.setSourceSoNo(o.getSoNo());
        vo.setCustomerId(o.getCustomerId());
        vo.setCustomerName(InquiryLookups.customerName(customer));
        vo.setCustomerCountry(customer == null ? null : customer.getCountry());
        vo.setCurrencyCode(o.getCurrencyCode());
        // 已全部取消的型号行不带；型号按商品档案带（手动订单行自身的 → 来源询盘型号已建档的 → 品牌 + 型号匹配）
        List<SalesOrderItemDO> items = orderItemMapper.selectList(new LambdaQueryWrapper<SalesOrderItemDO>()
                .eq(SalesOrderItemDO::getSoId, o.getId())
                .gt(SalesOrderItemDO::getQuantity, 0)
                .isNull(SalesOrderItemDO::getDeletedAt)
                .orderByAsc(SalesOrderItemDO::getLineNo));
        Iterator<DocItemProducts.Info> products = docItemProducts.resolve(items.stream()
                .map(i -> new DocItemProducts.Line(i.getProductId(), i.getInquiryItemId(), i.getBrand(), i.getModel())).toList()).iterator();
        Map<Long, String> purchasers = lookups.userNames(items.stream().map(SalesOrderItemDO::getPurchaserId).filter(Objects::nonNull).toList());
        List<com.zhul.erp.modules.sales.dto.ReorderDraftVO.Line> lines = new ArrayList<>(items.size());
        for (SalesOrderItemDO i : items) {
            DocItemProducts.Info info = products.next();
            com.zhul.erp.modules.product.dto.ProductOptionVO p = info.productId() == null ? null : productLookup.selectable(info.productId());
            com.zhul.erp.modules.sales.dto.ReorderDraftVO.Line l = new com.zhul.erp.modules.sales.dto.ReorderDraftVO.Line();
            if (p != null) {
                l.setProductId(p.getId());
                l.setMpnDisplay(p.getMpnDisplay());
                l.setBrandName(p.getBrandName());
                l.setCategoryName(p.getCategoryName());
            }
            l.setModel(i.getModel());
            l.setBrand(i.getBrand());
            l.setQuantity(i.getQuantity());
            l.setUnitPrice(i.getUnitPrice());
            l.setCostPrice(i.getCostPrice());
            l.setPurchaserId(i.getPurchaserId());
            l.setPurchaserName(purchasers.get(i.getPurchaserId()));
            l.setStockType(i.getStockType());
            lines.add(l);
        }
        vo.setItems(lines);
        vo.setFees(orderFeeMapper.selectList(new LambdaQueryWrapper<SalesOrderFeeDO>()
                        .eq(SalesOrderFeeDO::getSoId, o.getId())
                        .eq(SalesOrderFeeDO::getFeeType, SalesConstants.FEE_NORMAL)
                        .gt(SalesOrderFeeDO::getAmount, BigDecimal.ZERO)
                        .isNull(SalesOrderFeeDO::getDeletedAt)
                        .orderByAsc(SalesOrderFeeDO::getSortOrder)).stream().map(f -> {
                    com.zhul.erp.modules.sales.dto.ReorderDraftVO.Fee x = new com.zhul.erp.modules.sales.dto.ReorderDraftVO.Fee();
                    x.setFeeName(f.getFeeName());
                    x.setFeeCode(f.getFeeCode());
                    x.setFeeLabel(f.getFeeLabel());
                    x.setAmount(f.getAmount());
                    return x;
                }).toList());
        return vo;
    }

    @Override
    public SalesOrderVO detail(Long id) {
        SalesOrderDO o = visible(id);
        ProformaInvoiceDO pi = piMapper.selectById(o.getPiId());
        CustomerDO customer = customerMapper.selectById(o.getCustomerId());
        Map<Long, String> users = lookups.userNames(List.of(o.getOwnerId(), o.getCancelledBy() == null ? 0L : o.getCancelledBy(),
                o.getPayLaterBy() == null ? 0L : o.getPayLaterBy()));
        SalesOrderVO vo = new SalesOrderVO();
        vo.setMigrated(MigratedGuard.isMigrated(o.getMigrated()));
        vo.setId(o.getId());
        vo.setSoNo(o.getSoNo());
        vo.setSource(o.getSource());
        vo.setSalesDate(o.getSalesDate());
        vo.setPaymentDueDate(o.getPaymentDueDate());
        vo.setCustomerType(o.getCustomerType());
        vo.setStockType(o.getStockType());
        vo.setCompletedAt(o.getCompletedAt());
        vo.setPiId(pi == null ? null : o.getPiId());
        vo.setPiNo(pi == null ? null : pi.getPiNo());
        if (Objects.equals(o.getSource(), SalesConstants.SO_REPLACEMENT)) {
            vo.setAfterSalesId(o.getAfterSalesId());
            vo.setAfterSalesNo(afterSalesNoOf(o.getAfterSalesId()));
            vo.setOriginalSoId(o.getOriginalSoId());
            SalesOrderDO original = orderMapper.selectById(o.getOriginalSoId());
            vo.setOriginalSoNo(original == null ? null : original.getSoNo());
        }
        if (Objects.equals(o.getSource(), SalesConstants.SO_FEE)) {
            vo.setOriginalSoId(o.getOriginalSoId());
            SalesOrderDO original = orderMapper.selectById(o.getOriginalSoId());
            vo.setOriginalSoNo(original == null ? null : original.getSoNo());
        }
        vo.setFeeOrders(orderMapper.selectList(new LambdaQueryWrapper<SalesOrderDO>()
                        .eq(SalesOrderDO::getTenantId, o.getTenantId())
                        .eq(SalesOrderDO::getOriginalSoId, o.getId())
                        .eq(SalesOrderDO::getSource, SalesConstants.SO_FEE)
                        .isNull(SalesOrderDO::getDeletedAt)
                        .orderByDesc(SalesOrderDO::getId))
                .stream().map(f -> {
                    SalesOrderVO.FeeOrderBrief b = new SalesOrderVO.FeeOrderBrief();
                    b.setId(f.getId());
                    b.setSoNo(f.getSoNo());
                    b.setCurrencyCode(f.getCurrencyCode());
                    b.setTotalAmount(f.getTotalAmount());
                    b.setReceiptStatus(f.getReceiptStatus());
                    b.setStatus(f.getStatus());
                    b.setProgressCode(f.getProgressCode());
                    return b;
                }).toList());
        vo.setPiVersionNo(o.getPiVersionNo());
        vo.setPiStatus(pi == null ? null : pi.getStatus());
        vo.setCustomerId(o.getCustomerId());
        vo.setBusinessUnitId(o.getBusinessUnitId());
        vo.setCustomerName(InquiryLookups.customerName(customer));
        vo.setCustomerCountry(customer == null ? null : customer.getCountry());
        vo.setCustomerContact(InquiryLookups.contactName(customer));
        vo.setOwnerId(o.getOwnerId());
        vo.setOwnerName(users.get(o.getOwnerId()));
        vo.setCurrencyCode(o.getCurrencyCode());
        vo.setExchangeRate(o.getExchangeRate());
        vo.setBuyer(piStore.fromJson(o.getBuyerJson(), PartyDTO.class));
        vo.setConsignee(piStore.fromJson(o.getConsigneeJson(), PartyDTO.class));
        vo.setDeliveryTime(o.getDeliveryTime());
        vo.setPaymentTerm(o.getPaymentTerm());
        vo.setIncoterm(o.getIncoterm());
        vo.setIncotermPlace(o.getIncotermPlace());
        vo.setPortOfShipment(o.getPortOfShipment());
        vo.setRemark(o.getRemark());
        vo.setAttachments(attachmentService.listOf(AttachmentService.SALES_ORDER, o.getId()));
        vo.setItemAmount(o.getItemAmount());
        vo.setFeeAmount(o.getFeeAmount());
        vo.setDiscountAmount(o.getDiscountAmount());
        vo.setTotalAmount(o.getTotalAmount());
        vo.setTotalAmountCny(o.getTotalAmountCny());
        vo.setNetProfit(o.getNetProfit());
        vo.setNetProfitCny(o.getNetProfitCny());
        vo.setMarginRate(o.getMarginRate());
        vo.setStatus(o.getStatus());
        vo.setStatusName(SO_STATUS_NAMES.get(o.getStatus()));
        vo.setCancelReason(StringUtils.hasText(o.getCancelReason()) ? o.getCancelReason() : null);
        vo.setCancelledByName(o.getCancelledBy() == null ? null : users.get(o.getCancelledBy()));
        vo.setCancelledAt(o.getCancelledAt());
        vo.setPurchaseHold(PurchaseHold.held(o));
        vo.setHoldDays(PurchaseHold.held(o) ? PurchaseHold.days(o, LocalDate.now()) : null);
        vo.setPayLater(Objects.equals(o.getPayLater(), 1));
        vo.setPayLaterReason(Objects.equals(o.getPayLater(), 1) ? o.getPayLaterReason() : null);
        vo.setPayLaterByName(o.getPayLaterBy() == null ? null : users.get(o.getPayLaterBy()));
        vo.setPayLaterAt(o.getPayLaterAt());
        Receipts rc = receiptsOf(o, pi);
        vo.setReceiptStatus(rc.status());
        vo.setReceiptStatusName(SalesConstants.RECEIPT_STATUS_NAMES.get(rc.status()));
        vo.setReceivedAmount(rc.received());
        vo.setFeeDiffAmount(rc.feeDiff());
        vo.setRefundOffsetAmount(rc.refundOffset());
        vo.setRemainingAmount(o.getTotalAmount().subtract(rc.received()).add(rc.refundOffset()).subtract(rc.feeDiff()));
        vo.setOverdueDays(OrderOverdue.days(o, rc.status(), vo.getRemainingAmount(), LocalDate.now()));
        vo.setReceipts(pi != null ? piService.receipts(pi.getId())
                : receiptViews.list(new LambdaQueryWrapper<PaymentReceiptDO>().eq(PaymentReceiptDO::getSoId, o.getId())));
        vo.setMethodTotals(methodTotals(vo.getReceipts(), o.getCurrencyCode()));
        vo.setCredit(creditUsage.panel(o));
        QuotationRenderModels.Labels labels = quotationStore.labels();
        List<SalesOrderItemDO> items = orderItems(id);
        Map<Long, String> quotationNos = quotationNos(items.stream().map(SalesOrderItemDO::getQuotationId).toList());
        Map<Long, String> inquiryCodes = lookups.inquiryCodes(items.stream().map(SalesOrderItemDO::getCustomerInquiryId).toList());
        List<OrderProgress.Step> ordered = progress.ordered();
        Map<String, String> progressNames = progress.names();
        Map<Long, com.zhul.erp.modules.purchase.support.PurchaseLinks.ItemPurchase> links =
                purchaseLinks.forSoItems(items.stream().map(SalesOrderItemDO::getId).toList());
        Map<Long, com.zhul.erp.modules.sales.support.ItemRemarks.Remark> remarks = itemRemarks.ofSoItems(items.stream().map(SalesOrderItemDO::getId).toList());
        // 型号的采购员：有采购需求的取需求的采购员（可能多位），存量没有需求的取型号行上的
        Map<Long, List<Long>> itemPurchasers = new HashMap<>();
        for (SalesOrderItemDO i : items) {
            var lp = links.get(i.getId());
            itemPurchasers.put(i.getId(), lp != null && lp.tracked() ? new ArrayList<>(lp.purchaserIds())
                    : i.getPurchaserId() == null ? List.of() : List.of(i.getPurchaserId()));
        }
        Map<Long, String> purchaserNames = lookups.userNames(itemPurchasers.values().stream().flatMap(List::stream).toList());
        Map<Long, com.zhul.erp.modules.logistics.support.LogisticsQty.Qty> outbound =
                logisticsQty.bySoItem(items.stream().map(SalesOrderItemDO::getId).toList());
        Iterator<DocItemProducts.Info> products = docItemProducts.resolve(items.stream()
                .map(i -> new DocItemProducts.Line(i.getProductId(), i.getInquiryItemId(), i.getBrand(), i.getModel())).toList()).iterator();
        vo.setItems(items.stream().map(i -> {
            SalesOrderItemVO x = new SalesOrderItemVO();
            var remark = remarks.get(i.getId());
            x.setItemRemark(remark == null ? "" : remark.text());
            x.setItemRemarkBy(remark == null ? "" : remark.by());
            x.setItemRemarkAt(remark == null ? null : remark.at());
            DocItemProducts.Info product = products.next();
            x.setProductId(product.productId());
            x.setProductCandidate(product.candidate());
            x.setProductCandidateId(product.candidateId());
            x.setOrderCode(product.orderCode());
            x.setStockType(i.getStockType());
            int out = outbound.getOrDefault(i.getId(), com.zhul.erp.modules.logistics.support.LogisticsQty.Qty.ZERO).occupied();
            x.setOriginalQuantity(i.getOriginalQuantity());
            x.setCancelledQuantity(Objects.requireNonNullElse(i.getCancelledQuantity(), 0));
            x.setOutboundQty(out);
            x.setCancellableQty(Math.max(0, i.getQuantity() - out));
            x.setProgressCode(i.getProgressCode());
            x.setProgressName(PurchaseHold.held(o) && i.getQuantity() > 0 ? SalesConstants.PROGRESS_HOLD_NAME
                    : progressNames.getOrDefault(i.getProgressCode(), i.getProgressCode()));
            List<Long> who = itemPurchasers.get(i.getId());
            x.setPurchaserId(who.isEmpty() ? null : who.get(0));
            x.setPurchaserName(who.isEmpty() ? null : purchaserNames.get(who.get(0)));
            x.setPurchaserNames(who.stream().map(purchaserNames::get).filter(Objects::nonNull).toList());
            var lp = links.get(i.getId());
            x.setPurchaseTracked(lp != null && lp.tracked());
            x.setNotNeededQty(lp == null ? 0 : lp.removed());
            x.setNotNeededReasons(lp == null ? List.of() : lp.removeReasons());
            x.setPurchaseOrderedQty(lp == null ? 0 : lp.ordered());
            x.setPurchaseDraftQty(lp == null ? 0 : lp.draft());
            x.setPurchaseReceivedQty(lp == null ? 0 : lp.received());
            x.setPurchaseOrders(lp == null ? List.of() : lp.orders().stream().map(r -> {
                SalesOrderItemVO.PurchaseRef ref = new SalesOrderItemVO.PurchaseRef();
                ref.setId(r.id());
                ref.setPoNo(r.poNo());
                ref.setStatus(r.status());
                ref.setExpectedShipDate(r.expectedShipDate());
                return ref;
            }).toList());
            if (lp != null && lp.tracked() && !PurchaseHold.held(o)) {
                var g = lp.goods(i.getQuantity());
                x.setGoodsReceived(g.received());
                x.setGoodsInTransit(g.inTransit());
                x.setGoodsPendingShip(g.pendingShip());
                x.setGoodsPendingPurchase(g.pendingPurchase());
                x.setGoodsShipped(g.shippedOut());
                x.setGoodsHanded(g.handedOut());
                x.setGoodsInWarehouse(g.inWarehouse());
                x.setTransits(lp.transits().stream().map(t -> {
                    SalesOrderItemVO.Transit tr = new SalesOrderItemVO.Transit();
                    tr.setShipmentId(t.shipmentId());
                    tr.setSdNo(t.sdNo());
                    tr.setCarrier(t.carrier());
                    tr.setQuantity(t.quantity());
                    tr.setExpectedArrivalDate(t.expectedArrival());
                    return tr;
                }).toList());
            }
            x.setId(i.getId());
            x.setLineNo(i.getLineNo());
            x.setQuotationId(i.getQuotationId());
            x.setQuotationNo(quotationNos.get(i.getQuotationId()));
            x.setQuotationItemId(i.getQuotationItemId());
            x.setCustomerInquiryId(i.getCustomerInquiryId());
            x.setInquiryCode(inquiryCodes.get(i.getCustomerInquiryId()));
            x.setInquiryItemId(i.getInquiryItemId());
            x.setModel(i.getModel());
            x.setCustomerModel(DocModels.shownCustomerModel(i.getModel(), i.getCustomerModel()));
            x.setBrand(i.getBrand());
            x.setCategory(i.getCategory());
            x.setDescription(i.getDescription());
            x.setDescriptionEn(i.getDescriptionEn());
            x.setItemCondition(i.getItemCondition());
            x.setConditionName(labels.conditions().get(i.getItemCondition()));
            x.setLeadTime(i.getLeadTime());
            x.setLeadTimeName(labels.leadTimes().get(i.getLeadTime()));
            x.setWarranty(i.getWarranty());
            x.setQuantity(i.getQuantity());
            x.setUnitPrice(i.getUnitPrice());
            x.setDeclaredPrice(i.getDeclaredPrice());
            x.setAmount(i.getAmount());
            x.setAmountCny(i.getAmountCny());
            x.setCostPrice(i.getCostPrice());
            x.setMarginRate(i.getMarginRate());
            x.setBelowFloor(false);
            x.setNetProfit(i.getNetProfit());
            x.setNetProfitCny(i.getNetProfitCny());
            x.setHsCode(i.getHsCode());
            x.setOriginCountry(i.getOriginCountry());
            x.setRemark(i.getRemark());
            x.setCustomerNote(Objects.requireNonNullElse(i.getCustomerNote(), ""));
            return x;
        }).toList());
        vo.setFees(orderFeeMapper.selectList(new LambdaQueryWrapper<SalesOrderFeeDO>()
                        .eq(SalesOrderFeeDO::getSoId, id)
                        .isNull(SalesOrderFeeDO::getDeletedAt)
                        .orderByAsc(SalesOrderFeeDO::getSortOrder))
                .stream().map(f -> {
                    PiFeeVO x = new PiFeeVO();
                    x.setFeeName(f.getFeeName());
                    x.setFeeCode(f.getFeeCode());
                    x.setFeeLabel(f.getFeeLabel());
                    x.setFeeType(f.getFeeType());
                    x.setAmount(f.getAmount());
                    x.setAmountCny(f.getAmountCny());
                    x.setRemark(f.getRemark());
                    return x;
                }).toList());
        vo.setFormulaTotal(com.zhul.erp.modules.sales.support.OrderTotals.formulaTotal(o.getItemAmount(), vo.getFees().stream().map(PiFeeVO::getAmount).toList(), o.getDiscountAmount()));
        vo.setCreateTime(o.getCreateTime());
        vo.setCreateByName(o.getCreateBy());

        boolean active = o.getStatus() == SalesConstants.SO_ACTIVE;
        boolean completed = SalesConstants.PROGRESS_COMPLETED.equals(o.getProgressCode());
        vo.setProgressCode(active ? o.getProgressCode() : SalesConstants.PROGRESS_CANCELLED);
        vo.setProgressName(progressName(o, vo.getProgressCode(), progressNames));
        // 历史迁移的订单只读：不能改跟单信息、确认收货；费用订单没有型号进度
        boolean fee = Objects.equals(o.getSource(), SalesConstants.SO_FEE);
        boolean editable = active && !MigratedGuard.isMigrated(o.getMigrated());
        vo.setTrackable(editable && !completed && !fee);
        vo.setPartialCancelable(editable && !fee);
        if (Objects.equals(o.getSource(), SalesConstants.SO_FROM_PI) || Objects.equals(o.getSource(), SalesConstants.SO_MANUAL)) {
            vo.setEditBlock(piStore.orderEditBlock(o, Objects.equals(o.getSource(), SalesConstants.SO_FROM_PI) ? pi : null));
            if (vo.getEditBlock() == null) {
                Map<Long, Integer> scope = editScope.of(vo.getItems().stream().map(SalesOrderItemVO::getId).toList());
                vo.getItems().forEach(x -> x.setEditScope(scope.get(x.getId())));
            }
            vo.setEditingVersionNo(pi == null ? null : pi.getEditingVersionNo());
        } else {
            vo.setEditBlock("这类订单不能修改型号与金额");
        }
        vo.setPiTotalAmount(pi == null ? null : pi.getTotalAmount());
        vo.setPartialCancels(partialCancelRecords(o.getId()));
        int lastRank = OrderProgress.rank(ordered, OrderProgress.last(ordered).code());
        vo.setCompletable(editable && !completed && !fee && live(items).stream().allMatch(i -> OrderProgress.rank(ordered, i.getProgressCode()) >= lastRank));
        vo.setSteps(ordered.stream().map(st -> {
            SalesOrderVO.Step x = new SalesOrderVO.Step();
            x.setCode(st.code());
            x.setName(st.name());
            x.setEnabled(st.enabled());
            return x;
        }).toList());
        Map<Long, Integer> byPurchaser = new LinkedHashMap<>();
        live(items).forEach(i -> {
            List<Long> who = itemPurchasers.get(i.getId());
            if (who.isEmpty()) {
                byPurchaser.merge(0L, 1, Integer::sum);
            } else {
                who.forEach(u -> byPurchaser.merge(u, 1, Integer::sum));
            }
        });
        vo.setPurchasers(byPurchaser.entrySet().stream().map(e -> {
            SalesOrderVO.Purchaser x = new SalesOrderVO.Purchaser();
            x.setUserId(e.getKey() == 0L ? null : e.getKey());
            x.setName(e.getKey() == 0L ? null : purchaserNames.get(e.getKey()));
            x.setItemCount(e.getValue());
            return x;
        }).toList());
        OrderCostVO cost = orderCostService.of(o);
        vo.setCost(cost);
        vo.setMargin(cost == null ? margin(o, items, rc) : marginOf(cost));
        return vo;
    }

    private String afterSalesNoOf(Long id) {
        com.zhul.erp.modules.aftersales.entity.AfterSalesDO a = id == null || id == 0 ? null : afterSalesMapper.selectById(id);
        return a == null ? null : a.getAsNo();
    }

    private List<SalesOrderVO.PartialCancelRecord> partialCancelRecords(Long soId) {
        List<com.zhul.erp.modules.sales.entity.SalesOrderPartialCancelDO> rows = partialCancelMapper.selectList(
                new LambdaQueryWrapper<com.zhul.erp.modules.sales.entity.SalesOrderPartialCancelDO>()
                        .eq(com.zhul.erp.modules.sales.entity.SalesOrderPartialCancelDO::getSoId, soId)
                        .isNull(com.zhul.erp.modules.sales.entity.SalesOrderPartialCancelDO::getDeletedAt)
                        .orderByDesc(com.zhul.erp.modules.sales.entity.SalesOrderPartialCancelDO::getId));
        if (rows.isEmpty()) {
            return List.of();
        }
        Map<String, String> reasons = partialCancelReasons();
        Map<Long, String> users = lookups.userNames(rows.stream().map(com.zhul.erp.modules.sales.entity.SalesOrderPartialCancelDO::getOperatorId).toList());
        return rows.stream().map(c -> {
            SalesOrderVO.PartialCancelRecord x = new SalesOrderVO.PartialCancelRecord();
            x.setId(c.getId());
            x.setItemId(c.getSoItemId());
            x.setModel(c.getModel());
            x.setQuantity(c.getQuantity());
            x.setAmount(c.getAmount());
            x.setTotalBefore(c.getTotalBefore());
            x.setTotalAfter(c.getTotalAfter());
            x.setReason(c.getReason());
            x.setReasonName(reasons.getOrDefault(c.getReason(), c.getReason()));
            x.setRemark(c.getRemark());
            x.setResult(c.getResult());
            x.setRefundOffset(nz(c.getRefundOffsetAmount()));
            x.setOperatorName(users.get(c.getOperatorId()));
            x.setCreateTime(c.getCreateTime());
            return x;
        }).toList();
    }

    /** 收款汇总：PI 转成的订单取 PI，手动创建的订单取订单自己的 */
    private record Receipts(int status, BigDecimal received, BigDecimal feeDiff, BigDecimal refundOffset, BigDecimal netCny) {
    }

    private Receipts receiptsOf(SalesOrderDO o, ProformaInvoiceDO pi) {
        LambdaQueryWrapper<PaymentReceiptDO> w = new LambdaQueryWrapper<PaymentReceiptDO>()
                .select(PaymentReceiptDO::getNetAmountCny)
                .eq(PaymentReceiptDO::getKind, SalesConstants.KIND_RECEIPT)
                .eq(PaymentReceiptDO::getStatus, SalesConstants.RECORD_VALID)
                .isNull(PaymentReceiptDO::getDeletedAt);
        if (pi != null) {
            w.eq(PaymentReceiptDO::getPiId, pi.getId());
        } else {
            w.eq(PaymentReceiptDO::getSoId, o.getId());
        }
        BigDecimal netCny = receiptMapper.selectList(w).stream().map(PaymentReceiptDO::getNetAmountCny).filter(Objects::nonNull)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        return pi != null ? new Receipts(pi.getReceiptStatus(), pi.getReceivedAmount(), pi.getFeeDiffAmount(), nz(pi.getRefundOffsetAmount()), netCny)
                : new Receipts(o.getReceiptStatus(), o.getReceivedAmount(), o.getFeeDiffAmount(), nz(o.getRefundOffsetAmount()), netCny);
    }

    /** 收款按付款方式汇总（有效到账，线上在前、金额从大到小） */
    private static List<SalesOrderVO.MethodTotal> methodTotals(List<ReceiptVO> receipts, String currency) {
        Map<String, SalesOrderVO.MethodTotal> map = new LinkedHashMap<>();
        for (ReceiptVO r : receipts) {
            if (r.getKind() != SalesConstants.KIND_RECEIPT || r.getStatus() != SalesConstants.RECORD_VALID) {
                continue;
            }
            SalesOrderVO.MethodTotal m = map.computeIfAbsent(r.getPaymentMethod(), k -> {
                SalesOrderVO.MethodTotal x = new SalesOrderVO.MethodTotal();
                x.setPaymentMethod(r.getPaymentMethod());
                x.setPaymentMethodName(r.getPaymentMethodName());
                x.setChannel(r.getChannel());
                x.setCurrencyCode(currency);
                x.setAmount(BigDecimal.ZERO);
                return x;
            });
            m.setAmount(m.getAmount().add(r.getAmount()));
        }
        return map.values().stream()
                .sorted(Comparator.comparing((SalesOrderVO.MethodTotal m) -> m.getChannel() == null ? 0 : -m.getChannel())
                        .thenComparing(SalesOrderVO.MethodTotal::getAmount, Comparator.reverseOrder()))
                .toList();
    }

    /**
     * 订单毛利（CNY，HALF_UP 保留 2 位）：采购成本 = Σ 成本价 × 数量；
     * 已到账时毛利 = 实收人民币 − 采购成本，否则预计毛利 = 销售额折合人民币 − 采购成本
     */
    /** 订单毛利（spec finance/order-cost）：收入、实际成本与毛利，未结算时标「预计」 */
    private static SalesOrderVO.Margin marginOf(OrderCostVO c) {
        SalesOrderVO.Margin m = new SalesOrderVO.Margin();
        m.setSalesAmountCny(c.getSalesAmountCny());
        m.setReceivedCny(c.getRevenue());
        m.setCostCny(c.getCost());
        m.setProfitCny(c.getProfit());
        m.setEstimated(!Boolean.TRUE.equals(c.getSettled()));
        m.setMissingCostCount(c.getMissingCostCount());
        return m;
    }

    /** 已取消订单的毛利：按报价时的采购成本价（不计算实际成本） */
    private static SalesOrderVO.Margin margin(SalesOrderDO o, List<SalesOrderItemDO> items, Receipts rc) {
        BigDecimal cost = BigDecimal.ZERO;
        int missing = 0;
        for (SalesOrderItemDO i : items) {
            if (i.getCostPrice() == null) {
                missing++;
            } else {
                cost = cost.add(i.getCostPrice().multiply(BigDecimal.valueOf(i.getQuantity() == null ? 0 : i.getQuantity())));
            }
        }
        boolean paid = rc.status() == SalesConstants.RECEIPT_PAID;
        BigDecimal base = paid ? rc.netCny() : o.getTotalAmountCny();
        SalesOrderVO.Margin m = new SalesOrderVO.Margin();
        m.setSalesAmountCny(o.getTotalAmountCny());
        m.setReceivedCny(rc.netCny().setScale(2, RoundingMode.HALF_UP));
        m.setCostCny(cost.setScale(2, RoundingMode.HALF_UP));
        m.setProfitCny(base.subtract(cost).setScale(2, RoundingMode.HALF_UP));
        m.setEstimated(!paid);
        m.setMissingCostCount(missing);
        return m;
    }

    /** 某收款状态的 PI 的 ID 子查询；只拼整数，租户条件显式写上，不依赖拦截器 */
    private static String piIdsByReceipt(int tenant, int receiptStatus) {
        return "SELECT id FROM proforma_invoice WHERE tenant_id = " + tenant + " AND receipt_status = " + receiptStatus;
    }

    @Override
    public PageResult<SalesOrderListVO> page(SalesOrderPageQuery q) {
        int tenant = PiStore.tenantId();
        LambdaQueryWrapper<SalesOrderDO> w = scoped();
        if (q.getStatus() != null) {
            w.eq(SalesOrderDO::getStatus, q.getStatus());
        }
        if (q.getOwnerId() != null) {
            w.eq(SalesOrderDO::getOwnerId, q.getOwnerId());
        }
        if (q.getBusinessUnitId() != null) {
            w.eq(SalesOrderDO::getBusinessUnitId, q.getBusinessUnitId());
        }
        if (q.getCreatedFrom() != null) {
            w.ge(SalesOrderDO::getCreateTime, q.getCreatedFrom().atStartOfDay());
        }
        if (q.getCreatedTo() != null) {
            w.lt(SalesOrderDO::getCreateTime, q.getCreatedTo().plusDays(1).atStartOfDay());
        }
        if (Boolean.TRUE.equals(q.getPayLaterOpen())) {
            // PI 转成的订单收款状态看 PI，手动创建的看订单自己的；用子查询，不把租户全部 PI 的 ID 拼进 IN（BUS-026）
            w.eq(SalesOrderDO::getPayLater, 1).and(x -> x
                    .and(m -> m.ne(SalesOrderDO::getSource, SalesConstants.SO_FROM_PI)
                            .eq(SalesOrderDO::getReceiptStatus, SalesConstants.RECEIPT_NONE))
                    .or().inSql(SalesOrderDO::getPiId, piIdsByReceipt(tenant, SalesConstants.RECEIPT_NONE)));
        }
        boolean lossOnly = Boolean.TRUE.equals(q.getLossOnly());
        if (lossOnly) {
            // 毛利为负在下面按实际成本筛（audit BUS-070）
            w.eq(SalesOrderDO::getStatus, SalesConstants.SO_ACTIVE);
        }
        if (q.getReceiptStatus() != null) {
            int receipt = q.getReceiptStatus();
            // PI 转成的订单按 PI 的收款状态，手动创建的订单按订单自己的
            w.and(x -> x.and(m -> m.ne(SalesOrderDO::getSource, SalesConstants.SO_FROM_PI).eq(SalesOrderDO::getReceiptStatus, receipt))
                    .or().inSql(SalesOrderDO::getPiId, piIdsByReceipt(tenant, receipt)));
        }
        if (q.getSource() != null) {
            w.eq(SalesOrderDO::getSource, q.getSource());
        }
        if (q.getSalesFrom() != null) {
            w.ge(SalesOrderDO::getSalesDate, q.getSalesFrom());
        }
        if (q.getSalesTo() != null) {
            w.le(SalesOrderDO::getSalesDate, q.getSalesTo());
        }
        if (StringUtils.hasText(q.getProgressCode())) {
            if (SalesConstants.PROGRESS_CANCELLED.equals(q.getProgressCode().trim())) {
                w.eq(SalesOrderDO::getStatus, SalesConstants.SO_CANCELLED);
            } else if (SalesConstants.PROGRESS_HOLD.equals(q.getProgressCode().trim())) {
                w.eq(SalesOrderDO::getStatus, SalesConstants.SO_ACTIVE).eq(SalesOrderDO::getPurchaseHold, 1);
            } else {
                w.eq(SalesOrderDO::getStatus, SalesConstants.SO_ACTIVE).eq(SalesOrderDO::getProgressCode, q.getProgressCode().trim());
                if (SalesConstants.PROGRESS_PENDING.equals(q.getProgressCode().trim())) {
                    // 费用订单库里沿用首步，但显示为「待收款」，不算待采购
                    w.ne(SalesOrderDO::getSource, SalesConstants.SO_FEE).eq(SalesOrderDO::getPurchaseHold, 0);
                }
            }
        }
        if (q.getStockType() != null) {
            w.eq(SalesOrderDO::getStockType, q.getStockType());
        }
        if (q.getCustomerType() != null) {
            w.eq(SalesOrderDO::getCustomerType, q.getCustomerType());
        }
        if (StringUtils.hasText(q.getCurrencyCode())) {
            w.eq(SalesOrderDO::getCurrencyCode, q.getCurrencyCode().trim().toUpperCase(Locale.ROOT));
        }
        if (q.getPurchaserId() != null) {
            List<Long> byPurchaser = Stream.concat(orderItemMapper.selectList(new LambdaQueryWrapper<SalesOrderItemDO>()
                            .select(SalesOrderItemDO::getSoId)
                            .eq(SalesOrderItemDO::getTenantId, tenant)
                            .eq(SalesOrderItemDO::getPurchaserId, q.getPurchaserId())
                            .isNull(SalesOrderItemDO::getDeletedAt))
                    .stream().map(SalesOrderItemDO::getSoId), purchaseLinks.orderIdsByPurchaser(q.getPurchaserId()).stream())
                    .distinct().toList();
            if (byPurchaser.isEmpty()) {
                return PageResult.of(0L, List.of());
            }
            w.in(SalesOrderDO::getId, byPurchaser);
        }
        if (StringUtils.hasText(q.getKeyword())) {
            String kw = q.getKeyword().trim();
            List<Long> customerIds = customerMapper.selectList(new LambdaQueryWrapper<CustomerDO>()
                            .select(CustomerDO::getId)
                            .eq(CustomerDO::getTenantId, tenant)
                            .and(x -> x.like(CustomerDO::getName, kw).or().like(CustomerDO::getShortName, kw)
                                    .or().like(CustomerDO::getContactName, kw).or().like(CustomerDO::getContactNameCn, kw))
                            .last("LIMIT " + KEYWORD_LIMIT))
                    .stream().map(CustomerDO::getId).toList();
            // PI 编号按包含匹配：客户水单上写的不带前缀的编号也能找到
            List<Long> piIds = piMapper.selectList(new LambdaQueryWrapper<ProformaInvoiceDO>()
                            .select(ProformaInvoiceDO::getId)
                            .eq(ProformaInvoiceDO::getTenantId, tenant)
                            .like(ProformaInvoiceDO::getPiNo, kw)
                            .last("LIMIT " + KEYWORD_LIMIT))
                    .stream().map(ProformaInvoiceDO::getId).toList();
            List<Long> byModel = orderItemMapper.selectList(new LambdaQueryWrapper<SalesOrderItemDO>()
                            .select(SalesOrderItemDO::getSoId)
                            .eq(SalesOrderItemDO::getTenantId, tenant)
                            .like(SalesOrderItemDO::getModel, kw)
                            .isNull(SalesOrderItemDO::getDeletedAt)
                            .last("LIMIT " + KEYWORD_LIMIT))
                    .stream().map(SalesOrderItemDO::getSoId).distinct().toList();
            w.and(x -> {
                x.like(SalesOrderDO::getSoNo, kw);
                if (!customerIds.isEmpty()) {
                    x.or().in(SalesOrderDO::getCustomerId, customerIds);
                }
                if (!piIds.isEmpty()) {
                    x.or().in(SalesOrderDO::getPiId, piIds);
                }
                if (!byModel.isEmpty()) {
                    x.or().in(SalesOrderDO::getId, byModel);
                }
            });
        }
        int size = q.getPageSize() == null || q.getPageSize() <= 0 ? 20 : Math.min(q.getPageSize(), 100);
        int page = Math.max(1, q.getPage() == null ? 1 : q.getPage());
        boolean byProfit = "profit".equals(q.getSortField()) && q.getSortOrder() != null;
        if (lossOnly) {
            // 「毛利为负」与列表「毛利」列同一口径：毛利读时按实际成本计算，取筛选范围内全部进行中的订单算完成本后筛出亏本的
            w.orderByDesc(SalesOrderDO::getSalesDate).orderByDesc(SalesOrderDO::getId);
            List<SalesOrderDO> candidates = orderMapper.selectList(w);
            Map<Long, OrderCostVO> costs = candidates.isEmpty() ? Map.of() : orderCostService.of(candidates);
            List<SalesOrderDO> loss = candidates.stream().filter(o -> {
                OrderCostVO c = costs.get(o.getId());
                return c != null && c.getProfit() != null && c.getProfit().signum() < 0;
            }).toList();
            if (loss.isEmpty()) {
                return PageResult.of(0L, List.of());
            }
            if (byProfit) {
                return profitPage(toListVos(loss), q.getSortOrder(), page, size, loss.size());
            }
            int from = Math.min(loss.size(), (page - 1) * size);
            return PageResult.of((long) loss.size(), toListVos(loss.subList(from, Math.min(loss.size(), from + size))));
        }
        long total = orderMapper.selectCount(w);
        if (total == 0) {
            return PageResult.of(0L, List.of());
        }
        // 列表页统一规范的例外（2026-11-17 用户确认）：默认按销售日期倒序，同一天新建的在前
        w.orderByDesc(SalesOrderDO::getSalesDate).orderByDesc(SalesOrderDO::getId);
        if (byProfit) {
            return profitPage(toListVos(orderMapper.selectList(w)), q.getSortOrder(), page, size, total);
        }
        w.last("LIMIT " + (long) (page - 1) * size + ", " + size);
        return PageResult.of(total, toListVos(orderMapper.selectList(w)));
    }

    /** 毛利是读时计算的：筛选范围内全部订单算完成本后在内存里排序、分页；已取消的排在最后 */
    private static PageResult<SalesOrderListVO> profitPage(List<SalesOrderListVO> all, String sortOrder, int page, int size, long total) {
        Comparator<SalesOrderListVO> byProfit = Comparator.comparing(SalesOrderListVO::getProfit,
                Comparator.nullsLast("ascend".equals(sortOrder) ? Comparator.<BigDecimal>naturalOrder() : Comparator.<BigDecimal>reverseOrder()));
        List<SalesOrderListVO> sorted = all.stream().sorted(byProfit).toList();
        int from = Math.min(sorted.size(), (page - 1) * size);
        return PageResult.of(total, sorted.subList(from, Math.min(sorted.size(), from + size)));
    }

    @Override
    public SalesOrderStatsVO stats() {
        LocalDate first = LocalDate.now().withDayOfMonth(1);
        LocalDate last = first.plusMonths(1).minusDays(1);
        List<SalesOrderDO> active = orderMapper.selectList(scoped()
                .select(SalesOrderDO::getId, SalesOrderDO::getPiId, SalesOrderDO::getSource, SalesOrderDO::getSalesDate, SalesOrderDO::getProgressCode,
                        SalesOrderDO::getPurchaseHold, SalesOrderDO::getStatus)
                .eq(SalesOrderDO::getStatus, SalesConstants.SO_ACTIVE));
        SalesOrderStatsVO vo = new SalesOrderStatsVO();
        vo.setMonthCount(active.stream().filter(o -> !Objects.equals(o.getSource(), SalesConstants.SO_REPLACEMENT) && o.getSalesDate() != null && !o.getSalesDate().isBefore(first)
                && !o.getSalesDate().isAfter(last)).count());
        List<SalesOrderDO> running = active.stream().filter(o -> !SalesConstants.PROGRESS_COMPLETED.equals(o.getProgressCode())).toList();
        vo.setInProgressCount((long) running.size());
        // 费用订单库里沿用首步但显示为「待收款」，不计入按进度的统计
        // 暂不采购的单独一项，不算待采购
        Map<String, Long> byCode = running.stream().filter(o -> !Objects.equals(o.getSource(), SalesConstants.SO_FEE))
                .filter(o -> !PurchaseHold.held(o))
                .collect(Collectors.groupingBy(SalesOrderDO::getProgressCode, Collectors.counting()));
        Map<String, String> names = progress.names();
        // 列出全部进行中的进度（没有订单的计 0），订单状态筛选从工作台带进来时也能显示名称（UI-030）
        SalesOrderStatsVO.ProgressCount held = new SalesOrderStatsVO.ProgressCount();
        held.setCode(SalesConstants.PROGRESS_HOLD);
        held.setName(SalesConstants.PROGRESS_HOLD_NAME);
        held.setCount(running.stream().filter(PurchaseHold::held).count());
        vo.setProgressCounts(Stream.concat(Stream.of(held), progress.ordered().stream().filter(st -> !SalesConstants.PROGRESS_COMPLETED.equals(st.code())).map(st -> {
            SalesOrderStatsVO.ProgressCount c = new SalesOrderStatsVO.ProgressCount();
            c.setCode(st.code());
            c.setName(names.getOrDefault(st.code(), st.name()));
            c.setCount(byCode.getOrDefault(st.code(), 0L));
            return c;
        })).toList());
        Set<Long> runningIds = running.stream().map(SalesOrderDO::getId).collect(Collectors.toSet());
        vo.setUnassignedCount(runningIds.isEmpty() ? 0L : orderItemMapper.selectList(new LambdaQueryWrapper<SalesOrderItemDO>()
                        .select(SalesOrderItemDO::getSoId)
                        .in(SalesOrderItemDO::getSoId, runningIds)
                        .isNull(SalesOrderItemDO::getPurchaserId)
                        .isNull(SalesOrderItemDO::getDeletedAt))
                .stream().map(SalesOrderItemDO::getSoId).distinct().count());
        BigDecimal[] received = received(active, first, last);
        BigDecimal online = received[0];
        BigDecimal offline = received[1];
        vo.setMonthOnlineCny(online);
        vo.setMonthOfflineCny(offline);
        vo.setMonthNetCny(online.add(offline));
        return vo;
    }

    @Override
    public BigDecimal receivedNetCny(LocalDate from, LocalDate to, Integer businessUnitId) {
        List<SalesOrderDO> active = orderMapper.selectList(scoped()
                .select(SalesOrderDO::getId, SalesOrderDO::getPiId, SalesOrderDO::getSource)
                .eq(SalesOrderDO::getStatus, SalesConstants.SO_ACTIVE)
                .eq(businessUnitId != null, SalesOrderDO::getBusinessUnitId, businessUnitId));
        BigDecimal[] r = received(active, from, to);
        return r[0].add(r[1]);
    }

    /** 这些订单在期间内到账的有效收款（含平台收款）的实收人民币：[线上, 线下] */
    private BigDecimal[] received(List<SalesOrderDO> active, LocalDate first, LocalDate last) {
        List<Long> piIds = active.stream().filter(o -> o.getPiId() != null && o.getPiId() > 0).map(SalesOrderDO::getPiId).toList();
        List<Long> soIds = active.stream().filter(o -> SalesConstants.ordersOwnReceipts(o.getSource())).map(SalesOrderDO::getId).toList();
        BigDecimal online = BigDecimal.ZERO;
        BigDecimal offline = BigDecimal.ZERO;
        if (!piIds.isEmpty() || !soIds.isEmpty()) {
            for (PaymentReceiptDO r : receiptMapper.selectList(new LambdaQueryWrapper<PaymentReceiptDO>()
                    .select(PaymentReceiptDO::getChannel, PaymentReceiptDO::getNetAmountCny)
                    .and(x -> {
                        if (!piIds.isEmpty()) {
                            x.in(PaymentReceiptDO::getPiId, piIds);
                        }
                        if (!soIds.isEmpty()) {
                            x.or().in(PaymentReceiptDO::getSoId, soIds);
                        }
                    })
                    .eq(PaymentReceiptDO::getKind, SalesConstants.KIND_RECEIPT)
                    .eq(PaymentReceiptDO::getStatus, SalesConstants.RECORD_VALID)
                    .between(PaymentReceiptDO::getReceiptDate, first, last)
                    .isNull(PaymentReceiptDO::getDeletedAt))) {
                BigDecimal v = r.getNetAmountCny() == null ? BigDecimal.ZERO : r.getNetAmountCny();
                if (Objects.equals(r.getChannel(), SalesConstants.CHANNEL_ONLINE)) {
                    online = online.add(v);
                } else {
                    offline = offline.add(v);
                }
            }
        }
        return new BigDecimal[] {online, offline};
    }

    @Override
    public List<OrderCandidatePiVO> candidatePis(String keyword) {
        int tenant = PiStore.tenantId();
        LambdaQueryWrapper<ProformaInvoiceDO> w = new LambdaQueryWrapper<ProformaInvoiceDO>()
                .eq(ProformaInvoiceDO::getTenantId, tenant)
                .eq(ProformaInvoiceDO::getStatus, SalesConstants.PI_SENT)
                .ne(ProformaInvoiceDO::getReceiptStatus, SalesConstants.RECEIPT_NONE)
                .isNull(ProformaInvoiceDO::getEditingVersionNo)
                .isNull(ProformaInvoiceDO::getDeletedAt)
                .notExists("SELECT 1 FROM sales_order so WHERE so.pi_id = proforma_invoice.id AND so.status = "
                        + SalesConstants.SO_ACTIVE + " AND so.deleted_at IS NULL");
        dataScopeResolver.current().apply(w, ProformaInvoiceDO::getOwnerId);
        if (StringUtils.hasText(keyword)) {
            String kw = keyword.trim();
            List<Long> customerIds = customerMapper.selectList(new LambdaQueryWrapper<CustomerDO>()
                            .select(CustomerDO::getId)
                            .eq(CustomerDO::getTenantId, tenant)
                            .and(x -> x.like(CustomerDO::getName, kw).or().like(CustomerDO::getShortName, kw)
                                    .or().like(CustomerDO::getContactName, kw))
                            .last("LIMIT " + KEYWORD_LIMIT))
                    .stream().map(CustomerDO::getId).toList();
            w.and(x -> {
                x.like(ProformaInvoiceDO::getPiNo, kw);
                if (!customerIds.isEmpty()) {
                    x.or().in(ProformaInvoiceDO::getCustomerId, customerIds);
                }
            });
        }
        w.orderByDesc(ProformaInvoiceDO::getSentAt).orderByDesc(ProformaInvoiceDO::getId).last("LIMIT 200");
        List<ProformaInvoiceDO> pis = piMapper.selectList(w);
        if (pis.isEmpty()) {
            return List.of();
        }
        Map<Long, PaymentReceiptDO> latest = new HashMap<>();
        receiptMapper.selectList(new LambdaQueryWrapper<PaymentReceiptDO>()
                        .in(PaymentReceiptDO::getPiId, pis.stream().map(ProformaInvoiceDO::getId).toList())
                        .eq(PaymentReceiptDO::getStatus, SalesConstants.RECORD_VALID)
                        .isNull(PaymentReceiptDO::getDeletedAt)
                        .orderByAsc(PaymentReceiptDO::getReceiptDate)
                        .orderByAsc(PaymentReceiptDO::getId))
                .forEach(r -> latest.put(r.getPiId(), r));
        Map<Long, CustomerDO> customers = lookups.customers(pis.stream().map(ProformaInvoiceDO::getCustomerId).toList());
        Map<Long, String> users = lookups.userNames(pis.stream().map(ProformaInvoiceDO::getOwnerId).toList());
        return pis.stream().map(p -> {
            OrderCandidatePiVO vo = new OrderCandidatePiVO();
            vo.setId(p.getId());
            vo.setPiNo(p.getPiNo());
            vo.setVersionNo(p.getCurrentVersionNo());
            CustomerDO c = customers.get(p.getCustomerId());
            vo.setCustomerName(InquiryLookups.customerName(c));
            vo.setCustomerCountry(c == null ? null : c.getCountry());
            vo.setCurrencyCode(p.getCurrencyCode());
            vo.setTotalAmount(p.getTotalAmount());
            vo.setReceiptStatus(p.getReceiptStatus());
            vo.setReceiptStatusName(SalesConstants.RECEIPT_STATUS_NAMES.get(p.getReceiptStatus()));
            PaymentReceiptDO r = latest.get(p.getId());
            if (r != null) {
                vo.setLastKind(r.getKind());
                vo.setLastAmount(r.getAmount());
                vo.setLastDate(r.getReceiptDate());
                vo.setLastMethodName(r.getPaymentMethodName());
                vo.setLastPlatform(StringUtils.hasText(r.getPlatformOrderNo()));
            }
            vo.setOwnerName(users.get(p.getOwnerId()));
            return vo;
        }).toList();
    }

    /** 型号行上去重后的非空文本（按行号顺序），列表的品牌、品类用 */
    private static List<String> distinctTexts(List<SalesOrderItemDO> items, java.util.function.Function<SalesOrderItemDO, String> f) {
        return items.stream().map(f).filter(StringUtils::hasText).map(String::trim).distinct().toList();
    }

    private List<SalesOrderListVO> toListVos(List<SalesOrderDO> rows) {
        List<Long> ids = rows.stream().map(SalesOrderDO::getId).toList();
        Map<Long, OrderCostVO> costs = orderCostService.of(rows);
        Map<Long, Integer> counts = new HashMap<>();
        Map<Long, Integer> quantities = new HashMap<>();
        Map<Long, Set<Long>> purchasersByOrder = new HashMap<>();
        Map<Long, Integer> unassigned = new HashMap<>();
        List<SalesOrderItemDO> allItems = new ArrayList<>();
        for (SalesOrderItemDO i : orderItemMapper.selectList(new LambdaQueryWrapper<SalesOrderItemDO>()
                .select(SalesOrderItemDO::getId, SalesOrderItemDO::getSoId, SalesOrderItemDO::getQuantity, SalesOrderItemDO::getPurchaserId,
                        SalesOrderItemDO::getModel, SalesOrderItemDO::getBrand, SalesOrderItemDO::getCategory)
                .in(SalesOrderItemDO::getSoId, ids)
                .isNull(SalesOrderItemDO::getDeletedAt)
                .orderByAsc(SalesOrderItemDO::getLineNo))) {
            allItems.add(i);
            counts.merge(i.getSoId(), 1, Integer::sum);
            quantities.merge(i.getSoId(), i.getQuantity() == null ? 0 : i.getQuantity(), Integer::sum);
            if (i.getPurchaserId() == null) {
                unassigned.merge(i.getSoId(), 1, Integer::sum);
            } else {
                purchasersByOrder.computeIfAbsent(i.getSoId(), k -> new java.util.LinkedHashSet<>()).add(i.getPurchaserId());
            }
        }
        // 拆分给多位采购员的型号：需求上的采购员也列出
        purchaseLinks.purchasersByOrder(ids).forEach((so, who) ->
                purchasersByOrder.computeIfAbsent(so, k -> new java.util.LinkedHashSet<>()).addAll(who));
        Map<Long, String> purchaserNames = lookups.userNames(purchasersByOrder.values().stream().flatMap(Set::stream).toList());
        Map<String, String> progressNames = progress.names();
        Map<Long, ProformaInvoiceDO> pis = piMapper.selectBatchIds(rows.stream().map(SalesOrderDO::getPiId).collect(Collectors.toSet()))
                .stream().collect(Collectors.toMap(ProformaInvoiceDO::getId, p -> p));
        Map<Long, CustomerDO> customers = lookups.customers(rows.stream().map(SalesOrderDO::getCustomerId).toList());
        Map<Long, String> users = lookups.userNames(rows.stream().map(SalesOrderDO::getOwnerId).toList());
        Map<Long, SalesOrderListVO.Goods> goods = goodsByOrder(rows, allItems);
        Set<Long> originalIds = rows.stream().filter(o -> Objects.equals(o.getSource(), SalesConstants.SO_REPLACEMENT)
                        || Objects.equals(o.getSource(), SalesConstants.SO_FEE))
                .map(SalesOrderDO::getOriginalSoId).collect(Collectors.toSet());
        Map<Long, Long> feeOrderCounts = rows.isEmpty() ? Map.of() : orderMapper.selectList(new LambdaQueryWrapper<SalesOrderDO>()
                        .select(SalesOrderDO::getId, SalesOrderDO::getOriginalSoId)
                        .eq(SalesOrderDO::getTenantId, PiStore.tenantId())
                        .eq(SalesOrderDO::getSource, SalesConstants.SO_FEE)
                        .eq(SalesOrderDO::getStatus, SalesConstants.SO_ACTIVE)
                        .in(SalesOrderDO::getOriginalSoId, rows.stream().map(SalesOrderDO::getId).toList())
                        .isNull(SalesOrderDO::getDeletedAt))
                .stream().collect(Collectors.groupingBy(SalesOrderDO::getOriginalSoId, Collectors.counting()));
        Map<Long, String> originalNos = originalIds.isEmpty() ? Map.of() : orderMapper.selectBatchIds(originalIds).stream()
                .collect(Collectors.toMap(SalesOrderDO::getId, SalesOrderDO::getSoNo));
        // 售后补发订单的来源单号是售后单
        List<Long> afterSalesIds = rows.stream().filter(o -> Objects.equals(o.getSource(), SalesConstants.SO_REPLACEMENT))
                .map(SalesOrderDO::getAfterSalesId).filter(id -> id != null && id > 0).distinct().toList();
        Map<Long, String> afterSalesNos = afterSalesIds.isEmpty() ? Map.of() : afterSalesMapper.selectBatchIds(afterSalesIds).stream()
                .collect(Collectors.toMap(com.zhul.erp.modules.aftersales.entity.AfterSalesDO::getId,
                        com.zhul.erp.modules.aftersales.entity.AfterSalesDO::getAsNo));
        Map<Long, List<SalesOrderItemDO>> itemsByOrder = allItems.stream().collect(Collectors.groupingBy(SalesOrderItemDO::getSoId));
        List<SalesOrderListVO> list = new ArrayList<>(rows.size());
        for (SalesOrderDO o : rows) {
            ProformaInvoiceDO pi = pis.get(o.getPiId());
            SalesOrderListVO vo = new SalesOrderListVO();
            OrderCostVO cost = costs.get(o.getId());
            if (cost != null) {
                vo.setProfit(cost.getProfit());
                vo.setProfitRate(cost.getProfitRate());
                vo.setProfitSettled(cost.getSettled());
            }
            vo.setId(o.getId());
            vo.setSoNo(o.getSoNo());
            vo.setCustomerId(o.getCustomerId());
            vo.setCustomerName(InquiryLookups.customerName(customers.get(o.getCustomerId())));
            vo.setCustomerContact(InquiryLookups.contactName(customers.get(o.getCustomerId())));
            vo.setCustomerCountry(customers.get(o.getCustomerId()) == null ? null : customers.get(o.getCustomerId()).getCountry());
            vo.setCustomerType(o.getCustomerType());
            vo.setSource(o.getSource());
            vo.setSalesDate(o.getSalesDate());
            vo.setStockType(o.getStockType());
            String code = o.getStatus() == SalesConstants.SO_ACTIVE ? o.getProgressCode() : SalesConstants.PROGRESS_CANCELLED;
            vo.setProgressCode(code);
            vo.setProgressName(progressName(o, code, progressNames));
            vo.setPurchaserNames(purchasersByOrder.getOrDefault(o.getId(), Set.of()).stream().map(purchaserNames::get)
                    .filter(Objects::nonNull).toList());
            vo.setUnassignedCount(unassigned.getOrDefault(o.getId(), 0));
            vo.setTotalQuantity(quantities.getOrDefault(o.getId(), 0));
            vo.setItemCount(counts.getOrDefault(o.getId(), 0));
            List<SalesOrderItemDO> own = itemsByOrder.getOrDefault(o.getId(), List.of());
            vo.setFirstModel(own.isEmpty() ? null : own.get(0).getModel());
            vo.setBrands(distinctTexts(own, SalesOrderItemDO::getBrand));
            vo.setCategories(distinctTexts(own, SalesOrderItemDO::getCategory));
            vo.setCurrencyCode(o.getCurrencyCode());
            vo.setTotalAmount(o.getTotalAmount());
            if (pi != null) {
                vo.setReceiptStatus(pi.getReceiptStatus());
                vo.setReceiptStatusName(SalesConstants.RECEIPT_STATUS_NAMES.get(pi.getReceiptStatus()));
                vo.setReceivedAmount(pi.getReceivedAmount().subtract(nz(pi.getRefundOffsetAmount())));
                vo.setPiNo(pi.getPiNo());
            } else {
                vo.setReceiptStatus(o.getReceiptStatus());
                vo.setReceiptStatusName(SalesConstants.RECEIPT_STATUS_NAMES.get(o.getReceiptStatus()));
                vo.setReceivedAmount(o.getReceivedAmount().subtract(nz(o.getRefundOffsetAmount())));
            }
            vo.setStatus(o.getStatus());
            vo.setStatusName(SO_STATUS_NAMES.get(o.getStatus()));
            vo.setPayLater(Objects.equals(o.getPayLater(), 1));
            vo.setPurchaseHold(PurchaseHold.held(o));
            vo.setHoldDays(PurchaseHold.held(o) ? PurchaseHold.days(o, LocalDate.now()) : null);
            vo.setPiId(pi == null ? null : o.getPiId());
            vo.setPiVersionNo(pi == null ? null : o.getPiVersionNo());
            vo.setOwnerId(o.getOwnerId());
            vo.setOwnerName(users.get(o.getOwnerId()));
            vo.setCancelReason(StringUtils.hasText(o.getCancelReason()) ? o.getCancelReason() : null);
            vo.setGoods(goods.get(o.getId()));
            if (Objects.equals(o.getSource(), SalesConstants.SO_REPLACEMENT) || Objects.equals(o.getSource(), SalesConstants.SO_FEE)) {
                vo.setOriginalSoId(o.getOriginalSoId());
                vo.setOriginalSoNo(originalNos.get(o.getOriginalSoId()));
            }
            if (Objects.equals(o.getSource(), SalesConstants.SO_REPLACEMENT)) {
                vo.setAfterSalesId(o.getAfterSalesId());
                vo.setAfterSalesNo(afterSalesNos.get(o.getAfterSalesId()));
            }
            vo.setFeeOrderCount(feeOrderCounts.getOrDefault(o.getId(), 0L).intValue());
            vo.setCreateTime(o.getCreateTime());
            vo.setCreateBy(o.getCreateBy());
            vo.setUpdateTime(o.getUpdateTime());
            vo.setUpdateBy(o.getUpdateBy());
            list.add(vo);
        }
        return list;
    }

    /** 进行中的订单：有采购需求的型号按件数汇总货物状态 */
    private Map<Long, SalesOrderListVO.Goods> goodsByOrder(List<SalesOrderDO> rows, List<SalesOrderItemDO> items) {
        Set<Long> active = rows.stream().filter(o -> o.getStatus() == SalesConstants.SO_ACTIVE && !PurchaseHold.held(o)).map(SalesOrderDO::getId)
                .collect(Collectors.toSet());
        List<SalesOrderItemDO> live = items.stream().filter(i -> active.contains(i.getSoId()) && i.getQuantity() > 0).toList();
        Map<Long, com.zhul.erp.modules.purchase.support.PurchaseLinks.ItemPurchase> links =
                purchaseLinks.forSoItems(live.stream().map(SalesOrderItemDO::getId).toList());
        Map<Long, SalesOrderListVO.Goods> out = new HashMap<>();
        for (SalesOrderItemDO i : live) {
            var lp = links.get(i.getId());
            if (lp == null || !lp.tracked()) {
                continue;
            }
            var g = lp.goods(i.getQuantity());
            SalesOrderListVO.Goods sum = out.computeIfAbsent(i.getSoId(), k -> {
                SalesOrderListVO.Goods x = new SalesOrderListVO.Goods();
                x.setReceived(0);
                x.setInTransit(0);
                x.setPendingShip(0);
                x.setPendingPurchase(0);
                x.setShipped(0);
                x.setHanded(0);
                x.setInWarehouse(0);
                x.setTotal(0);
                return x;
            });
            sum.setReceived(sum.getReceived() + g.received());
            sum.setInTransit(sum.getInTransit() + g.inTransit());
            sum.setPendingShip(sum.getPendingShip() + g.pendingShip());
            sum.setPendingPurchase(sum.getPendingPurchase() + g.pendingPurchase());
            sum.setShipped(sum.getShipped() + g.shippedOut());
            sum.setHanded(sum.getHanded() + g.handedOut());
            sum.setInWarehouse(sum.getInWarehouse() + g.inWarehouse());
            sum.setTotal(sum.getTotal() + lp.need(i.getQuantity()));
            lp.transits().stream().map(com.zhul.erp.modules.purchase.support.PurchaseLinks.Transit::expectedArrival)
                    .filter(Objects::nonNull)
                    .filter(d -> sum.getEarliestArrival() == null || d.isBefore(sum.getEarliestArrival()))
                    .forEach(sum::setEarliestArrival);
        }
        return out;
    }

    // ---------------------------------------------------------------- 来源 / 去向链路

    @Override
    public ChainVO chain(String type, Long id) {
        Set<Long> inquiryIds = new TreeSet<>();
        Set<Long> quotationIds = new TreeSet<>();
        Set<Long> piIds = new TreeSet<>();
        Set<Long> orderIds = new TreeSet<>();
        String t = type == null ? "" : type.trim().toLowerCase();
        switch (t) {
            case "inquiry" -> {
                CustomerInquiryDO i = inquiryMapper.selectById(id);
                if (i == null || i.getDeletedAt() != null || !Objects.equals(i.getTenantId(), PiStore.tenantId())
                        || !dataScopeResolver.current().canSee(i.getOwnerId())) {
                    throw new BizException("询盘单不存在");
                }
                inquiryIds.add(id);
                quotationIds.addAll(quotationIdsByInquiry(inquiryIds));
                piIds.addAll(piIdsBy(PiItemDO::getCustomerInquiryId, inquiryIds));
                orderIds.addAll(orderIdsBy(SalesOrderItemDO::getCustomerInquiryId, inquiryIds));
            }
            case "quotation" -> {
                quotationStore.visible(id);
                quotationIds.add(id);
                inquiryIds.addAll(quotationItemMapper.selectList(new LambdaQueryWrapper<QuotationItemDO>()
                                .select(QuotationItemDO::getCustomerInquiryId)
                                .eq(QuotationItemDO::getQuotationId, id)
                                .eq(QuotationItemDO::getIsCurrent, 1)
                .isNull(QuotationItemDO::getDeletedAt))
                        .stream().map(QuotationItemDO::getCustomerInquiryId).toList());
                piIds.addAll(piIdsBy(PiItemDO::getQuotationId, Set.of(id)));
                orderIds.addAll(orderIdsBy(SalesOrderItemDO::getQuotationId, Set.of(id)));
            }
            case "pi" -> {
                piStore.visible(id);
                piIds.add(id);
                for (PiItemDO i : piItemMapper.selectList(new LambdaQueryWrapper<PiItemDO>()
                        .select(PiItemDO::getQuotationId, PiItemDO::getCustomerInquiryId)
                        .eq(PiItemDO::getPiId, id)
                        .isNull(PiItemDO::getDeletedAt))) {
                    quotationIds.add(i.getQuotationId());
                    inquiryIds.add(i.getCustomerInquiryId());
                }
                orderMapper.selectList(new LambdaQueryWrapper<SalesOrderDO>().select(SalesOrderDO::getId)
                        .eq(SalesOrderDO::getPiId, id).isNull(SalesOrderDO::getDeletedAt)).forEach(o -> orderIds.add(o.getId()));
            }
            case "order" -> {
                SalesOrderDO o = visible(id);
                orderIds.add(id);
                piIds.add(o.getPiId());
                for (SalesOrderItemDO i : orderItems(id)) {
                    quotationIds.add(i.getQuotationId());
                    inquiryIds.add(i.getCustomerInquiryId());
                }
            }
            default -> throw new BizException("单据类型不正确");
        }
        inquiryIds.remove(0L);
        quotationIds.remove(0L);
        piIds.remove(0L);
        ChainVO vo = new ChainVO();
        vo.setInquiries(inquiryIds.isEmpty() ? List.of() : inquiryMapper.selectBatchIds(inquiryIds).stream()
                .filter(i -> i.getDeletedAt() == null)
                .map(i -> node(i.getId(), i.getInquiryCode(), i.getStatus(), INQUIRY_STATUS_NAMES.get(i.getStatus()), "inquiry".equals(t) && i.getId().equals(id)))
                .toList());
        vo.setQuotations(quotationIds.isEmpty() ? List.of() : quotationMapper.selectBatchIds(quotationIds).stream()
                .filter(q -> q.getDeletedAt() == null)
                .map(q -> node(q.getId(), q.getQuotationNo(), q.getStatus(), QuotationConstants.STATUS_NAMES.get(q.getStatus()),
                        "quotation".equals(t) && q.getId().equals(id)))
                .toList());
        vo.setPis(piIds.isEmpty() ? List.of() : piMapper.selectBatchIds(piIds).stream()
                .filter(p -> p.getDeletedAt() == null)
                .map(p -> node(p.getId(), p.getPiNo(), p.getStatus(), SalesConstants.PI_STATUS_NAMES.get(p.getStatus()), "pi".equals(t) && p.getId().equals(id)))
                .toList());
        vo.setOrders(orderIds.isEmpty() ? List.of() : orderMapper.selectBatchIds(orderIds).stream()
                .filter(o -> o.getDeletedAt() == null)
                .map(o -> node(o.getId(), o.getSoNo(), o.getStatus(), SO_STATUS_NAMES.get(o.getStatus()), "order".equals(t) && o.getId().equals(id)))
                .toList());
        return vo;
    }

    private Set<Long> quotationIdsByInquiry(Collection<Long> inquiryIds) {
        return quotationItemMapper.selectList(new LambdaQueryWrapper<QuotationItemDO>()
                        .select(QuotationItemDO::getQuotationId)
                        .in(QuotationItemDO::getCustomerInquiryId, inquiryIds)
                        .eq(QuotationItemDO::getIsCurrent, 1)
                .isNull(QuotationItemDO::getDeletedAt))
                .stream().map(QuotationItemDO::getQuotationId).collect(Collectors.toSet());
    }

    private Set<Long> piIdsBy(com.baomidou.mybatisplus.core.toolkit.support.SFunction<PiItemDO, ?> column, Collection<Long> ids) {
        return piItemMapper.selectList(new LambdaQueryWrapper<PiItemDO>()
                        .select(PiItemDO::getPiId)
                        .in(column, ids)
                        .isNull(PiItemDO::getDeletedAt))
                .stream().map(PiItemDO::getPiId).collect(Collectors.toSet());
    }

    private Set<Long> orderIdsBy(com.baomidou.mybatisplus.core.toolkit.support.SFunction<SalesOrderItemDO, ?> column, Collection<Long> ids) {
        return orderItemMapper.selectList(new LambdaQueryWrapper<SalesOrderItemDO>()
                        .select(SalesOrderItemDO::getSoId)
                        .in(column, ids)
                        .isNull(SalesOrderItemDO::getDeletedAt))
                .stream().map(SalesOrderItemDO::getSoId).collect(Collectors.toSet());
    }

    private static ChainVO.Node node(Long id, String no, Integer status, String statusName, boolean current) {
        ChainVO.Node n = new ChainVO.Node();
        n.setId(id);
        n.setNo(no);
        n.setStatus(status);
        n.setStatusName(statusName);
        n.setCurrent(current);
        return n;
    }

    @Override
    public PageResult<com.zhul.erp.modules.sales.dto.SalesOrderModelVO> models(Long id, int page, int pageSize) {
        SalesOrderDO o = visible(id);
        com.baomidou.mybatisplus.extension.plugins.pagination.Page<SalesOrderItemDO> rows = orderItemMapper.selectPage(
                new com.baomidou.mybatisplus.extension.plugins.pagination.Page<>(Math.max(page, 1), Math.min(Math.max(pageSize, 1), 100)),
                new LambdaQueryWrapper<SalesOrderItemDO>()
                        .select(SalesOrderItemDO::getId, SalesOrderItemDO::getBrand, SalesOrderItemDO::getModel,
                                SalesOrderItemDO::getCategory, SalesOrderItemDO::getQuantity, SalesOrderItemDO::getUnitPrice)
                        .eq(SalesOrderItemDO::getSoId, o.getId())
                        .isNull(SalesOrderItemDO::getDeletedAt)
                        .orderByAsc(SalesOrderItemDO::getLineNo)
                        .orderByAsc(SalesOrderItemDO::getId));
        return PageResult.of(rows.getTotal(), rows.getRecords().stream().map(i -> {
            com.zhul.erp.modules.sales.dto.SalesOrderModelVO vo = new com.zhul.erp.modules.sales.dto.SalesOrderModelVO();
            vo.setId(i.getId());
            vo.setBrand(i.getBrand());
            vo.setModel(i.getModel());
            vo.setCategory(i.getCategory());
            vo.setQuantity(i.getQuantity());
            vo.setUnitPrice(i.getUnitPrice());
            vo.setCurrencyCode(o.getCurrencyCode());
            return vo;
        }).toList());
    }

    // ---------------------------------------------------------------- 内部

    private SalesOrderDO visible(Long id) {
        SalesOrderDO o = id == null ? null : orderMapper.selectById(id);
        if (o == null || !Objects.equals(o.getTenantId(), PiStore.tenantId()) || !dataScopeResolver.current().canSee(o.getOwnerId())) {
            throw new BizException("销售订单不存在");
        }
        if (o.getDeletedAt() != null) {
            throw BizException.of("ORDER_DELETED", "订单已删除");
        }
        return o;
    }

    private LambdaQueryWrapper<SalesOrderDO> scoped() {
        LambdaQueryWrapper<SalesOrderDO> w = new LambdaQueryWrapper<SalesOrderDO>()
                .eq(SalesOrderDO::getTenantId, PiStore.tenantId())
                .isNull(SalesOrderDO::getDeletedAt);
        return dataScopeResolver.current().apply(w, SalesOrderDO::getOwnerId);
    }

    private List<SalesOrderItemDO> orderItems(Long soId) {
        return orderItemMapper.selectList(new LambdaQueryWrapper<SalesOrderItemDO>()
                .eq(SalesOrderItemDO::getSoId, soId)
                .isNull(SalesOrderItemDO::getDeletedAt)
                .orderByAsc(SalesOrderItemDO::getLineNo));
    }

    private Map<Long, String> quotationNos(Collection<Long> ids) {
        Set<Long> unique = ids.stream().filter(Objects::nonNull).collect(Collectors.toSet());
        if (unique.isEmpty()) {
            return Map.of();
        }
        return quotationMapper.selectBatchIds(unique).stream().collect(Collectors.toMap(QuotationDO::getId, QuotationDO::getQuotationNo));
    }

    private Long currentUserId() {
        Long id = currentUser.resolve();
        return id == null ? 0L : id;
    }
}
