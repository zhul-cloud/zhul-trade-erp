package com.zhul.erp.modules.delivery.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.storage.FileStorageService;
import com.zhul.erp.modules.attachment.dto.AttachmentVO;
import com.zhul.erp.modules.attachment.entity.BizAttachmentDO;
import com.zhul.erp.modules.attachment.repository.BizAttachmentMapper;
import com.zhul.erp.modules.attachment.service.AttachmentService;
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
import com.zhul.erp.modules.document.support.DocumentConverter;
import com.zhul.erp.modules.inquiry.support.CurrentUserResolver;
import com.zhul.erp.modules.logistics.entity.OutboundOrderDO;
import com.zhul.erp.modules.quotation.support.QuotationRenderModels;
import com.zhul.erp.modules.sales.entity.SalesOrderDO;
import com.zhul.erp.modules.sales.entity.SalesOrderItemDO;
import com.zhul.erp.modules.sales.support.PiStore;
import com.zhul.erp.modules.system.constants.DocumentType;
import com.zhul.erp.modules.system.doclog.DocLogs;
import com.zhul.erp.modules.system.entity.UserBasicDO;
import com.zhul.erp.modules.system.migration.service.LocalMultipartFile;
import com.zhul.erp.modules.system.repository.UserBasicMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.apache.poi.ooxml.POIXMLException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.function.Function;
import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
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
 * 导出客户清单（决策 8）：先在事务外生成 Excel 与 PDF（PDF 失败时只出 Excel），再在一个事务里保存文件、导出记录、
 * 风险天数与订单操作日志。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class CustomerDocService {

    private static final String XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    private static final String PDF = "application/pdf";
    private static final String TBA = "To be advised";
    /** 清单照片引用的前缀：附件（箱照、合照） */
    private static final String ATTACHMENT = "a";

    private final DeliveryService delivery;
    private final DocPhotos docPhotos;
    private final CustomerDocExports exports;
    private final CustomerDocExportMapper exportMapper;
    private final SalesItemEtaMapper etaMapper;
    private final AttachmentService attachments;
    private final BizAttachmentMapper attachmentMapper;
    private final FileStorageService files;
    private final DocumentConverter converter;
    private final DocumentTemplateService templates;
    private final UserBasicMapper userMapper;
    private final CurrentUserResolver currentUser;
    private final DocLogs docLogs;
    private final ObjectMapper json;
    private final TransactionTemplate tx;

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
        byte[] xlsx = render(DocTypes.ARRIVAL_LIST, t -> CustomerDocWriter.arrival(doc, t, this::imageBytes));
        String base = "Order Status Report " + o.getSoNo() + " " + LocalDate.now();
        Generated g = generate(xlsx);
        List<Long> files = upload(base, g);

        CustomerDocExportDO e = new CustomerDocExportDO();
        e.setTenantId(PiStore.tenantId());
        e.setDocKind(DeliveryConstants.DOC_ARRIVAL);
        e.setSoId(soId);
        e.setOutboundId(0L);
        e.setOutboundIds("");
        e.setSummary("已到 " + fullLines + "/" + lines.size() + " 个型号 · " + arrived + " 件");
        e.setArrivedQty(arrived);
        e.setSnapshot(snapshot(doc));
        e.setHasPdf(g.pdf() == null ? 0 : 1);
        e.setOperatorId(me());
        ExportRecordVO vo = tx.execute(s -> {
            saveEtas(lines, edits.keySet());
            exportMapper.insert(e);
            attachments.attach(AttachmentService.CUSTOMER_DOC, e.getId(), files);
            docLogs.add(DocumentType.SO, soId, "导出到货清单", e.getSummary() + (g.pdf() == null ? "（PDF 没生成，只有 Excel）" : ""));
            return exports.toVos(List.of(e)).get(0);
        });
        Objects.requireNonNull(vo).setPdfError(g.error());
        return vo;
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
        byte[] xlsx = render(DocTypes.SHIPPING_LIST, t -> CustomerDocWriter.shipping(doc, t, this::imageBytes));
        String base = "Packing Details " + anchor.getObNo() + " " + LocalDate.now();
        Generated g = generate(xlsx);
        List<Long> files = upload(base, g);

        CustomerDocExportDO e = new CustomerDocExportDO();
        e.setTenantId(PiStore.tenantId());
        e.setDocKind(DeliveryConstants.DOC_SHIPPING);
        e.setSoId(anchor.getSoId());
        e.setOutboundId(anchor.getId());
        e.setOutboundIds(d.getOutboundIds().stream().map(String::valueOf).collect(Collectors.joining(",")));
        e.setSummary(d.getBoxCount() + " 箱 · " + plain(d.getGrossWeight()) + " kg");
        e.setArrivedQty(0);
        e.setSnapshot(snapshot(doc));
        e.setHasPdf(g.pdf() == null ? 0 : 1);
        e.setOperatorId(me());
        ExportRecordVO vo = tx.execute(s -> {
            exportMapper.insert(e);
            attachments.attach(AttachmentService.CUSTOMER_DOC, e.getId(), files);
            String content = ref + "，" + e.getSummary() + (g.pdf() == null ? "（PDF 没生成，只有 Excel）" : "");
            group.stream().map(OutboundOrderDO::getSoId).distinct().forEach(so -> docLogs.add(DocumentType.SO, so, "导出发货清单", content));
            return exports.toVos(List.of(e)).get(0);
        });
        Objects.requireNonNull(vo).setPdfError(g.error());
        return vo;
    }

    // ================================================================ 公共

    private record Generated(byte[] xlsx, byte[] pdf, String error) {
    }

    private Generated generate(byte[] xlsx) {
        try {
            return new Generated(xlsx, converter.toPdf(xlsx), null);
        } catch (BizException | UncheckedIOException e) {
            log.warn("客户清单转 PDF 失败，只导出 Excel：{}", e.getMessage());
            return new Generated(xlsx, null, e.getMessage());
        }
    }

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

    /** 文件先上传到存储（事务外，附件还没挂到单据上），返回附件 ID；事务内再挂到导出记录上 */
    private List<Long> upload(String base, Generated g) {
        List<Long> ids = new ArrayList<>(2);
        ids.add(upload(base + ".xlsx", XLSX, g.xlsx()));
        if (g.pdf() != null) {
            ids.add(upload(base + ".pdf", PDF, g.pdf()));
        }
        return ids;
    }

    private Long upload(String name, String contentType, byte[] content) {
        Path tmp = null;
        try {
            tmp = Files.createTempFile("customer-doc-", name.endsWith(".pdf") ? ".pdf" : ".xlsx");
            Files.write(tmp, content);
            AttachmentVO a = attachments.upload(AttachmentService.CUSTOMER_DOC, null, new LocalMultipartFile(tmp, name, contentType));
            return a.getId();
        } catch (IOException e) {
            throw new UncheckedIOException("保存清单文件失败", e);
        } finally {
            if (tmp != null) {
                try {
                    Files.deleteIfExists(tmp);
                } catch (IOException e) {
                    log.warn("删除临时文件失败：{}", tmp);
                }
            }
        }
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
