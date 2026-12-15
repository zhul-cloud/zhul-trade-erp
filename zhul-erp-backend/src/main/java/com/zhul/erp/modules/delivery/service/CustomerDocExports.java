package com.zhul.erp.modules.delivery.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.modules.attachment.dto.AttachmentVO;
import com.zhul.erp.modules.attachment.service.AttachmentService;
import com.zhul.erp.modules.delivery.dto.ExportRecordVO;
import com.zhul.erp.modules.delivery.entity.CustomerDocExportDO;
import com.zhul.erp.modules.delivery.repository.CustomerDocExportMapper;
import com.zhul.erp.modules.delivery.support.DeliveryConstants;
import com.zhul.erp.modules.inquiry.support.InquiryLookups;
import com.zhul.erp.modules.sales.support.PiStore;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** 客户清单导出留档的查询 */
@Component
@RequiredArgsConstructor
public class CustomerDocExports {

    private static final int MAX_RECORDS = 50;

    private final CustomerDocExportMapper mapper;
    private final AttachmentService attachments;
    private final InquiryLookups lookups;

    /** 订单 → 最近一次到货清单 */
    public Map<Long, CustomerDocExportDO> latestByOrder(Collection<Long> soIds) {
        return latest(DeliveryConstants.DOC_ARRIVAL, soIds);
    }

    /** 出库单（组内第一张）→ 最近一次发货清单 */
    public Map<Long, CustomerDocExportDO> latestByOutbound(Collection<Long> anchorIds) {
        return latest(DeliveryConstants.DOC_SHIPPING, anchorIds);
    }

    private Map<Long, CustomerDocExportDO> latest(int kind, Collection<Long> keys) {
        Map<Long, CustomerDocExportDO> out = new HashMap<>();
        if (keys.isEmpty()) {
            return out;
        }
        LambdaQueryWrapper<CustomerDocExportDO> w = new LambdaQueryWrapper<CustomerDocExportDO>()
                .select(CustomerDocExportDO::getId, CustomerDocExportDO::getSoId, CustomerDocExportDO::getOutboundId,
                        CustomerDocExportDO::getArrivedQty, CustomerDocExportDO::getOperatorId, CustomerDocExportDO::getCreateTime)
                .eq(CustomerDocExportDO::getTenantId, PiStore.tenantId())
                // 生成中、失败的还没给到客户，不算导出过
                .eq(CustomerDocExportDO::getStatus, DeliveryConstants.EXPORT_DONE)
                .eq(CustomerDocExportDO::getDocKind, kind)
                .isNull(CustomerDocExportDO::getDeletedAt)
                .orderByAsc(CustomerDocExportDO::getId);
        if (kind == DeliveryConstants.DOC_ARRIVAL) {
            w.in(CustomerDocExportDO::getSoId, keys);
        } else {
            w.in(CustomerDocExportDO::getOutboundId, keys);
        }
        for (CustomerDocExportDO e : mapper.selectList(w)) {
            out.put(kind == DeliveryConstants.DOC_ARRIVAL ? e.getSoId() : e.getOutboundId(), e);
        }
        return out;
    }

    /** 抽屉里的导出记录（最近的在前） */
    public List<ExportRecordVO> records(int kind, Long key) {
        LambdaQueryWrapper<CustomerDocExportDO> w = new LambdaQueryWrapper<CustomerDocExportDO>()
                .select(CustomerDocExportDO::getId, CustomerDocExportDO::getDocKind, CustomerDocExportDO::getSummary,
                        CustomerDocExportDO::getArrivedQty, CustomerDocExportDO::getHasPdf, CustomerDocExportDO::getStatus,
                        CustomerDocExportDO::getError, CustomerDocExportDO::getOperatorId,
                        CustomerDocExportDO::getCreateTime)
                .eq(CustomerDocExportDO::getTenantId, PiStore.tenantId())
                .eq(CustomerDocExportDO::getDocKind, kind)
                .eq(kind == DeliveryConstants.DOC_ARRIVAL ? CustomerDocExportDO::getSoId : CustomerDocExportDO::getOutboundId, key)
                .isNull(CustomerDocExportDO::getDeletedAt)
                .orderByDesc(CustomerDocExportDO::getId)
                .last("LIMIT " + MAX_RECORDS);
        return toVos(mapper.selectList(w));
    }

    public List<ExportRecordVO> toVos(List<CustomerDocExportDO> rows) {
        if (rows.isEmpty()) {
            return List.of();
        }
        Map<Long, List<AttachmentVO>> files = attachments.list(AttachmentService.CUSTOMER_DOC,
                rows.stream().map(CustomerDocExportDO::getId).toList());
        Map<Long, String> names = lookups.userNames(rows.stream().map(CustomerDocExportDO::getOperatorId).toList());
        List<ExportRecordVO> out = new ArrayList<>(rows.size());
        for (CustomerDocExportDO e : rows) {
            ExportRecordVO v = new ExportRecordVO();
            v.setId(e.getId());
            v.setDocKind(e.getDocKind());
            v.setSummary(e.getSummary());
            v.setArrivedQty(e.getArrivedQty());
            v.setOperatorName(names.get(e.getOperatorId()));
            v.setCreateTime(e.getCreateTime());
            v.setHasPdf(Integer.valueOf(1).equals(e.getHasPdf()));
            v.setStatus(e.getStatus());
            v.setError(e.getError());
            for (AttachmentVO a : files.getOrDefault(e.getId(), List.of())) {
                String name = a.getFileName() == null ? "" : a.getFileName().toLowerCase();
                if (name.endsWith(".pdf")) {
                    v.setPdfAttachmentId(a.getId());
                } else if (name.endsWith(".xlsx")) {
                    v.setXlsxAttachmentId(a.getId());
                }
            }
            out.add(v);
        }
        return out;
    }
}
