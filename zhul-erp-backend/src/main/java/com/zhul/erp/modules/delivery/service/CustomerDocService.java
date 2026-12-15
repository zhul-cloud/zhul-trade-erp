package com.zhul.erp.modules.delivery.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.storage.FileStorageService;
import com.zhul.erp.modules.attachment.entity.BizAttachmentDO;
import com.zhul.erp.modules.attachment.repository.BizAttachmentMapper;
import com.zhul.erp.modules.delivery.dto.ArrivalExportRequest;
import com.zhul.erp.modules.delivery.dto.ArrivalLineVO;
import com.zhul.erp.modules.delivery.dto.BoxVO;
import com.zhul.erp.modules.delivery.dto.ExportRecordVO;
import com.zhul.erp.modules.delivery.dto.PhotoVO;
import com.zhul.erp.modules.delivery.dto.ShipItemVO;
import com.zhul.erp.modules.delivery.dto.ShippingDetailVO;
import com.zhul.erp.modules.delivery.entity.CustomerDocExportDO;
import com.zhul.erp.modules.delivery.entity.SalesItemEtaDO;
import com.zhul.erp.modules.delivery.repository.CustomerDocExportMapper;
import com.zhul.erp.modules.delivery.repository.SalesItemEtaMapper;
import com.zhul.erp.modules.delivery.support.ArrivalEstimator;
import com.zhul.erp.modules.document.constants.DocTypes;
import com.zhul.erp.modules.document.service.DocumentTemplateService;
import com.zhul.erp.modules.document.support.CustomerDocWriter;
import com.zhul.erp.modules.document.support.ListTemplate;
import com.zhul.erp.modules.delivery.support.DeliveryConstants;
import com.zhul.erp.modules.inquiry.support.CurrentUserResolver;
import com.zhul.erp.modules.logistics.entity.OutboundOrderDO;
import com.zhul.erp.modules.quotation.support.QuotationRenderModels;
import com.zhul.erp.modules.sales.entity.SalesOrderDO;
import com.zhul.erp.modules.sales.entity.SalesOrderItemDO;
import com.zhul.erp.modules.sales.support.PiStore;
import com.zhul.erp.modules.system.entity.UserBasicDO;
import com.zhul.erp.modules.system.repository.UserBasicMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.apache.poi.ooxml.POIXMLException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;

import java.io.UncheckedIOException;
import java.util.function.Function;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 导出客户清单（决策 8）：请求里校验并取好当时的数据，连同风险天数、「生成中」的导出记录一起保存后马上返回；
 * 文件由 {@link CustomerDocJobs} 在后台生成。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class CustomerDocService {

    private static final String TBA = "To be advised";
    /** 清单照片引用的前缀：附件（箱照、合照） */
    private static final String ATTACHMENT = "a";

    private final DeliveryService delivery;
    private final DocPhotos docPhotos;
    private final CustomerDocExports exports;
    private final CustomerDocExportMapper exportMapper;
    private final SalesItemEtaMapper etaMapper;
    private final BizAttachmentMapper attachmentMapper;
    private final FileStorageService files;
    private final CustomerDocJobs jobs;
    private final DocumentTemplateService templates;
    private final UserBasicMapper userMapper;
    private final CurrentUserResolver currentUser;
    private final ObjectMapper json;

    // ================================================================ 到货清单

    public ExportRecordVO exportArrival(Long soId, ArrivalExportRequest req) {
        SalesOrderDO o = delivery.visibleOrder(soId);
        List<SalesOrderItemDO> items = delivery.orderItems(soId);
        List<ArrivalLineVO> lines = delivery.arrivalLines(o, items);
        Map<Long, ArrivalExportRequest.EtaLine> edits = new HashMap<>();
        if (req != null && req.getLines() != null) {
            Set<Long> own = items.stream().map(SalesOrderItemDO::getId).collect(Collectors.toSet());
            for (ArrivalExportRequest.EtaLine l : req.getLines()) {
                if (!own.contains(l.getSoItemId())) {
                    throw new BizException("型号不属于这张订单，请刷新后重试");
                }
                edits.put(l.getSoItemId(), l);
            }
        }
        for (ArrivalLineVO l : lines) {
            ArrivalExportRequest.EtaLine e = edits.get(l.getSoItemId());
            if (e != null) {
                // 新填的日期不能早于今天（上次存的保持不动，过期了照样带出）
                if (e.getManualDate() != null && !e.getManualDate().equals(l.getManualDate())
                        && e.getManualDate().isBefore(LocalDate.now())) {
                    throw new BizException(l.getModel() + " 给客户的日期不能早于今天");
                }
                l.setBufferDays(ArrivalEstimator.clampBuffer(e.getBufferDays()));
                l.setManualDate(e.getManualDate());
            }
            if (l.getPending() > 0) {
                l.setCustomerDate(ArrivalEstimator.customerDate(new ArrivalEstimator.Estimate(l.getBaseDate(), l.getBasis(),
                        Boolean.TRUE.equals(l.getLate())), l.getBufferDays(), l.getManualDate()));
            }
        }
        if (lines.isEmpty()) {
            throw new BizException("订单没有要列出的型号");
        }
        List<CustomerDocWriter.ArrivalRow> received = new ArrayList<>();
        List<CustomerDocWriter.ArrivalRow> pending = new ArrayList<>();
        List<CustomerDocWriter.PhotoRow> photos = new ArrayList<>();
        int no = 0;
        List<ArrivalLineVO> ordered = new ArrayList<>(lines.stream().filter(l -> l.getPending() == 0).toList());
        ordered.addAll(lines.stream().filter(l -> l.getPending() > 0).toList());
        for (ArrivalLineVO l : ordered) {
            no++;
            String partNo = l.getCustomerModel() == null ? l.getModel() : l.getCustomerModel();
            String ready = l.getPending() == 0 ? "Received" : l.getCustomerDate() == null ? "TBC" : l.getCustomerDate().toString();
            CustomerDocWriter.ArrivalRow row = new CustomerDocWriter.ArrivalRow(no, partNo, l.getModel(), nz(l.getBrand()),
                    l.getQuantity(), l.getArrived(), l.getPending(), ready);
            (l.getPending() == 0 ? received : pending).add(row);
            if (l.getArrived() > 0 && !l.getPhotos().isEmpty()) {
                String qty = l.getPending() == 0 ? "Received " + l.getArrived() + " pcs"
                        : "Received " + l.getArrived() + " of " + l.getQuantity() + " pcs";
                photos.add(new CustomerDocWriter.PhotoRow(no, partNo, l.getModel(), nz(l.getBrand()), qty,
                        l.getPhotos().stream().map(PhotoVO::getRef).toList()));
            }
        }
        int total = lines.stream().mapToInt(ArrivalLineVO::getQuantity).sum();
        int arrived = lines.stream().mapToInt(ArrivalLineVO::getArrived).sum();
        long fullLines = lines.stream().filter(l -> l.getPending() == 0).count();
        String piNo = delivery.piNo(o);
        CustomerDocWriter.ArrivalDoc doc = new CustomerDocWriter.ArrivalDoc(header(o.getSoNo(), o, piNo, null),
                "Summary: " + lines.size() + " items, " + total + " pcs — " + arrived + " pcs received at our warehouse, "
                        + (total - arrived) + " pcs pending",
                received, pending, photos);
        CustomerDocExportDO e = new CustomerDocExportDO();
        e.setTenantId(PiStore.tenantId());
        e.setDocKind(DeliveryConstants.DOC_ARRIVAL);
        e.setSoId(soId);
        e.setOutboundId(0L);
        e.setOutboundIds("");
        e.setSummary("已到 " + fullLines + "/" + lines.size() + " 个型号 · " + arrived + " 件");
        e.setArrivedQty(arrived);
        e.setSnapshot(snapshot(doc));
        e.setOperatorId(me());
        jobs.start(new CustomerDocJobs.Job(e, "到货清单 " + o.getSoNo(), nz(delivery.customerName(o)),
                "Order Status Report " + o.getSoNo() + " " + LocalDate.now(),
                () -> render(DocTypes.ARRIVAL_LIST, t -> CustomerDocWriter.arrival(doc, t, this::imageBytes)),
                List.of(soId), e.getSummary()), () -> saveEtas(lines, edits.keySet()));
        return exports.toVos(List.of(e)).get(0);
    }

    /** 改过的行保存风险天数与手填日期（按型号行唯一，下次打开带出） */
    private void saveEtas(List<ArrivalLineVO> lines, Set<Long> edited) {
        if (edited.isEmpty()) {
            return;
        }
        Map<Long, SalesItemEtaDO> existing = etaMapper.selectList(new LambdaQueryWrapper<SalesItemEtaDO>()
                        .eq(SalesItemEtaDO::getTenantId, PiStore.tenantId())
                        .in(SalesItemEtaDO::getSoItemId, edited))
                .stream().collect(Collectors.toMap(SalesItemEtaDO::getSoItemId, x -> x, (a, b) -> a));
        for (ArrivalLineVO l : lines) {
            if (!edited.contains(l.getSoItemId())) {
                continue;
            }
            SalesItemEtaDO x = existing.get(l.getSoItemId());
            if (x == null) {
                x = new SalesItemEtaDO();
                x.setTenantId(PiStore.tenantId());
                x.setSoItemId(l.getSoItemId());
                x.setBufferDays(l.getBufferDays());
                x.setManualDate(l.getManualDate());
                try {
                    etaMapper.insert(x);
                    continue;
                } catch (DuplicateKeyException dup) {
                    // 两人同时第一次导出同一张订单：对方刚插入，改为更新
                    x = etaMapper.selectOne(new LambdaQueryWrapper<SalesItemEtaDO>()
                            .eq(SalesItemEtaDO::getTenantId, PiStore.tenantId())
                            .eq(SalesItemEtaDO::getSoItemId, l.getSoItemId()));
                }
            }
            {
                etaMapper.update(null, new LambdaUpdateWrapper<SalesItemEtaDO>()
                        .set(SalesItemEtaDO::getBufferDays, l.getBufferDays())
                        .set(SalesItemEtaDO::getManualDate, l.getManualDate())
                        .set(SalesItemEtaDO::getDeletedAt, null)
                        .set(SalesItemEtaDO::getUpdateTime, LocalDateTime.now())
                        .eq(SalesItemEtaDO::getId, x.getId()));
            }
        }
    }

    // ================================================================ 发货清单

    public ExportRecordVO exportShipping(Long outboundId) {
        List<OutboundOrderDO> group = delivery.visibleGroup(outboundId);
        OutboundOrderDO anchor = group.get(0);
        ShippingDetailVO d = delivery.shipping(outboundId);
        SalesOrderDO o = delivery.groupOrder(group);
        List<CustomerDocWriter.Carton> cartons = new ArrayList<>();
        for (BoxVO b : d.getBoxes()) {
            String dims = b.getLength() == null ? "" : b.getLength() + " × " + b.getWidth() + " × " + b.getHeight();
            cartons.add(new CustomerDocWriter.Carton(b.getBoxNo(), dims, b.getGrossWeight(), b.getNetWeight(),
                    b.getContents().stream().map(c -> (c.getCustomerModel() == null ? c.getModel() : c.getCustomerModel())
                            + " × " + c.getQuantity()).toList(),
                    b.getPhotos().isEmpty() ? null : ATTACHMENT + b.getPhotos().get(0).getAttachmentId()));
        }
        List<CustomerDocWriter.ItemRow> rows = new ArrayList<>();
        List<CustomerDocWriter.PhotoRow> productPhotos = new ArrayList<>();
        int no = 0;
        for (ShipItemVO i : d.getItems()) {
            String partNo = i.getCustomerModel() == null ? i.getModel() : i.getCustomerModel();
            rows.add(new CustomerDocWriter.ItemRow(++no, partNo, i.getModel(),
                    nz(i.getBrand()), i.getOrdered(), i.getThisQty(), i.getShippedToDate(), i.getRemaining()));
            if (!i.getPhotos().isEmpty()) {
                productPhotos.add(new CustomerDocWriter.PhotoRow(no, partNo, i.getModel(), nz(i.getBrand()),
                        "This shipment " + i.getThisQty() + " pcs", i.getPhotos().stream().map(PhotoVO::getRef).toList()));
            }
        }
        CustomerDocWriter.Ship ship = new CustomerDocWriter.Ship(blank(d.getCarrier()) ? TBA : d.getCarrier(),
                blank(d.getWaybillNo()) ? TBA : d.getWaybillNo(), d.getShippedDate() == null ? TBA : d.getShippedDate().toString());
        String ref = String.join(", ", d.getObNos());
        CustomerDocWriter.ShippingDoc doc = new CustomerDocWriter.ShippingDoc(
                header(ref, o, d.getPiNos(), ship),
                "Total: " + d.getBoxCount() + " carton" + (d.getBoxCount() == 1 ? "" : "s") + " · G.W. " + plain(d.getGrossWeight())
                        + " kg · N.W. " + plain(d.getNetWeight()) + " kg · " + d.getVolume().toPlainString() + " CBM",
                cartons, rows, d.getGroupPhotos().stream().map(p -> ATTACHMENT + p.getAttachmentId()).toList(), productPhotos);
        CustomerDocExportDO e = new CustomerDocExportDO();
        e.setTenantId(PiStore.tenantId());
        e.setDocKind(DeliveryConstants.DOC_SHIPPING);
        e.setSoId(anchor.getSoId());
        e.setOutboundId(anchor.getId());
        e.setOutboundIds(d.getOutboundIds().stream().map(String::valueOf).collect(Collectors.joining(",")));
        e.setSummary(d.getBoxCount() + " 箱 · " + plain(d.getGrossWeight()) + " kg");
        e.setArrivedQty(0);
        e.setSnapshot(snapshot(doc));
        e.setOperatorId(me());
        jobs.start(new CustomerDocJobs.Job(e, "发货清单 " + anchor.getObNo(), nz(delivery.customerName(o)),
                "Packing Details " + anchor.getObNo() + " " + LocalDate.now(),
                () -> render(DocTypes.SHIPPING_LIST, t -> CustomerDocWriter.shipping(doc, t, this::imageBytes)),
                group.stream().map(OutboundOrderDO::getSoId).distinct().toList(), ref + "，" + e.getSummary()), () -> { });
        return exports.toVos(List.of(e)).get(0);
    }

    /** 一次导出的进度，按单据的可见范围校验 */
    public ExportRecordVO exportRecord(Long id) {
        CustomerDocExportDO e = exportMapper.selectById(id);
        if (e == null || e.getDeletedAt() != null || !Objects.equals(e.getTenantId(), PiStore.tenantId())) {
            throw new BizException("导出记录不存在");
        }
        if (Objects.equals(e.getDocKind(), DeliveryConstants.DOC_ARRIVAL)) {
            delivery.visibleOrder(e.getSoId());
        } else {
            delivery.visibleGroup(e.getOutboundId());
        }
        return exports.toVos(List.of(e)).get(0);
    }

    // ================================================================ 公共

    /**
     * 用默认模板生成；默认版本的文件丢失、打不开或套不上时退回内置 V1（不带公司抬头），不让业务员导不出清单。
     * 内置版本也失败（如照片读取出错）时照常抛出。
     */
    private byte[] render(int docType, Function<byte[], byte[]> write) {
        try {
            return write.apply(templates.resolveDefault(docType).file());
        } catch (BizException | UncheckedIOException | IllegalStateException | IllegalArgumentException | POIXMLException e) {
            log.warn("清单模板套用失败，改用内置版本，docType={}", docType, e);
            return write.apply(ListTemplate.builtin(docType));
        }
    }

    private CustomerDocWriter.Header header(String ref, SalesOrderDO o, String piNo, CustomerDocWriter.Ship ship) {
        UserBasicDO owner = o.getOwnerId() == null || o.getOwnerId() == 0 ? null : userMapper.selectById(o.getOwnerId().intValue());
        String customer = delivery.customerName(o);
        return new CustomerDocWriter.Header(ref, LocalDate.now(), customer, piNo, QuotationRenderModels.sellerName(owner),
                owner == null ? "" : nz(owner.getEmail()), owner == null ? "" : nz(owner.getPhone()), ship);
    }

    /** 照片原图；读不到的跳过（清单上这一格留空） */
    /** 清单照片：a+附件 ID 为箱照、合照；m、p 开头为素材库里选的照片（DocPhotos） */
    private byte[] imageBytes(String ref) {
        if (!ref.startsWith(ATTACHMENT)) {
            return docPhotos.bytes(ref);
        }
        Long attachmentId = Long.valueOf(ref.substring(ATTACHMENT.length()));
        BizAttachmentDO a = attachmentMapper.selectById(attachmentId);
        if (a == null || a.getDeletedAt() != null || !Objects.equals(a.getTenantId(), PiStore.tenantId())) {
            return null;
        }
        try {
            return files.readAll(a.getStorage(), a.getFileKey());
        } catch (UncheckedIOException e) {
            log.warn("清单照片读取失败，attachmentId={}", attachmentId);
            return null;
        }
    }

    private String snapshot(Object doc) {
        try {
            return json.writeValueAsString(doc);
        } catch (JsonProcessingException e) {
            throw new UncheckedIOException("清单留档失败", e);
        }
    }

    private Long me() {
        Long id = currentUser.resolve();
        return id == null ? 0L : id;
    }

    private static String plain(BigDecimal v) {
        return v == null ? "0.00" : v.toPlainString();
    }

    private static boolean blank(String s) {
        return s == null || s.isBlank();
    }

    private static String nz(String s) {
        return s == null ? "" : s;
    }
}
