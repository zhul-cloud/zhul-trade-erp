package com.zhul.erp.modules.sales.support;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.security.DataScopeResolver;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.sales.constants.SalesConstants;
import com.zhul.erp.modules.sales.entity.PiFeeDO;
import com.zhul.erp.modules.sales.entity.PiItemDO;
import com.zhul.erp.modules.sales.entity.PiVersionDO;
import com.zhul.erp.modules.sales.entity.ProformaInvoiceDO;
import com.zhul.erp.modules.sales.entity.SalesOrderDO;
import com.zhul.erp.modules.sales.repository.PiFeeMapper;
import com.zhul.erp.modules.sales.repository.PiItemMapper;
import com.zhul.erp.modules.sales.repository.PiVersionMapper;
import com.zhul.erp.modules.sales.repository.ProformaInvoiceMapper;
import com.zhul.erp.modules.sales.repository.SalesOrderMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.Objects;
import java.util.List;

/** PI 读取：数据范围、行锁、版本与行 */
@Component
@RequiredArgsConstructor
public class PiStore {

    private final ProformaInvoiceMapper piMapper;
    private final PiVersionMapper versionMapper;
    private final PiItemMapper itemMapper;
    private final PiFeeMapper feeMapper;
    private final SalesOrderMapper orderMapper;
    private final com.zhul.erp.modules.sales.repository.SalesOrderItemMapper orderItemMapper;
    private final DataScopeResolver dataScopeResolver;
    private final ObjectMapper objectMapper;

    /** 当前用户数据范围内的 PI（按创建人） */
    public ProformaInvoiceDO visible(Long id) {
        ProformaInvoiceDO pi = id == null ? null : piMapper.selectById(id);
        if (pi == null || pi.getDeletedAt() != null || !Objects.equals(pi.getTenantId(), tenantId())
                || !dataScopeResolver.current().canSee(pi.getOwnerId())) {
            throw new BizException("PI 不存在");
        }
        return pi;
    }

    /** 锁住 PI 行后再读 */
    public ProformaInvoiceDO lockVisible(Long id) {
        visible(id);
        piMapper.lockById(id);
        return visible(id);
    }

    public PiVersionDO version(Long piId, Integer versionNo) {
        if (versionNo == null) {
            return null;
        }
        return versionMapper.selectOne(new LambdaQueryWrapper<PiVersionDO>()
                .eq(PiVersionDO::getPiId, piId)
                .eq(PiVersionDO::getVersionNo, versionNo)
                .isNull(PiVersionDO::getDeletedAt));
    }

    /**
     * 订单还能不能修改成交内容（openspec sales-order-edit-before-payment）：客户还没付款（没有水单也没有到账）的有效订单可以改；
     * 返回不能修改的原因，可以修改时为 null。pi 为订单的来源 PI（手动订单传 null，收款状态取订单的）。
     */
    public String orderEditBlock(SalesOrderDO o, ProformaInvoiceDO pi) {
        if (o == null || o.getStatus() != SalesConstants.SO_ACTIVE) {
            return "订单已取消";
        }
        if (Objects.equals(o.getMigrated(), 1)) {
            return "历史迁移的订单不能修改";
        }
        if (SalesConstants.PROGRESS_COMPLETED.equals(o.getProgressCode())) {
            return "订单已完成，不能修改";
        }
        if (Objects.equals(o.getSource(), SalesConstants.SO_FEE) || Objects.equals(o.getSource(), SalesConstants.SO_REPLACEMENT)) {
            return "这类订单不能修改型号与金额";
        }
        Integer receipt = pi != null ? pi.getReceiptStatus() : o.getReceiptStatus();
        if (Objects.equals(receipt, SalesConstants.RECEIPT_SLIP_ONLY)) {
            return "客户已上传水单，订单不能再改；少要的型号请用部分取消";
        }
        if (!Objects.equals(receipt, SalesConstants.RECEIPT_NONE)) {
            return "订单已有到账，不能再改；少要的型号请用部分取消";
        }
        boolean cancelled = orderItemMapper.selectList(new LambdaQueryWrapper<com.zhul.erp.modules.sales.entity.SalesOrderItemDO>()
                        .select(com.zhul.erp.modules.sales.entity.SalesOrderItemDO::getCancelledQuantity)
                        .eq(com.zhul.erp.modules.sales.entity.SalesOrderItemDO::getSoId, o.getId())
                        .isNull(com.zhul.erp.modules.sales.entity.SalesOrderItemDO::getDeletedAt))
                .stream().anyMatch(i -> Objects.requireNonNullElse(i.getCancelledQuantity(), 0) > 0);
        if (cancelled) {
            return "订单做过部分取消，不能再修改；需要改请取消订单后重新转";
        }
        return null;
    }

    /** 已转订单的 PI：订单还能修改时返回订单，不能时按原因报错 */
    public SalesOrderDO requireOrderEditable(ProformaInvoiceDO pi) {
        SalesOrderDO o = activeOrder(pi.getId());
        String block = orderEditBlock(o, pi);
        if (block != null) {
            throw new BizException("PI 已转成订单 " + (o == null ? "" : o.getSoNo()) + "，" + block);
        }
        return o;
    }

    /** 正在编辑的版本；没有时提示原因（已转订单的，订单还没付款时可以出新版本修改订单） */
    public PiVersionDO requireEditing(ProformaInvoiceDO pi) {
        if (pi.getStatus() == SalesConstants.PI_CONVERTED) {
            requireOrderEditable(pi);
        }
        if (pi.getStatus() == SalesConstants.PI_VOID) {
            throw new BizException("PI 已作废，不能修改");
        }
        if (pi.getStatus() == SalesConstants.PI_CLOSED) {
            throw new BizException(SalesConstants.CLOSED_MESSAGE);
        }
        PiVersionDO v = version(pi.getId(), pi.getEditingVersionNo());
        if (v == null) {
            throw new BizException("PI 已发送，需要修改请先点「修改」生成新版本");
        }
        return v;
    }

    public String convertedMessage(ProformaInvoiceDO pi) {
        SalesOrderDO order = activeOrder(pi.getId());
        return "PI 已转成订单 " + (order == null ? "" : order.getSoNo()) + "，需要修改请先取消订单";
    }

    /** PI 的应收合计：有有效订单时取订单合计（部分取消后少于 PI 合计），否则取 PI 合计 */
    public java.math.BigDecimal receivable(ProformaInvoiceDO pi) {
        SalesOrderDO o = activeOrder(pi.getId());
        return o != null ? o.getTotalAmount() : pi.getTotalAmount();
    }

    public SalesOrderDO activeOrder(Long piId) {
        return orderMapper.selectOne(new LambdaQueryWrapper<SalesOrderDO>()
                .eq(SalesOrderDO::getPiId, piId)
                .eq(SalesOrderDO::getStatus, SalesConstants.SO_ACTIVE)
                .isNull(SalesOrderDO::getDeletedAt)
                .last("LIMIT 1"));
    }

    public List<PiVersionDO> versions(Long piId) {
        return versionMapper.selectList(new LambdaQueryWrapper<PiVersionDO>()
                .eq(PiVersionDO::getPiId, piId)
                .isNull(PiVersionDO::getDeletedAt)
                .orderByAsc(PiVersionDO::getVersionNo));
    }

    public List<PiItemDO> items(Long versionId) {
        return itemMapper.selectList(new LambdaQueryWrapper<PiItemDO>()
                .eq(PiItemDO::getVersionId, versionId)
                .isNull(PiItemDO::getDeletedAt)
                .orderByAsc(PiItemDO::getLineNo)
                .orderByAsc(PiItemDO::getId));
    }

    public List<PiFeeDO> fees(Long versionId) {
        return feeMapper.selectList(new LambdaQueryWrapper<PiFeeDO>()
                .eq(PiFeeDO::getVersionId, versionId)
                .isNull(PiFeeDO::getDeletedAt)
                .orderByAsc(PiFeeDO::getSortOrder)
                .orderByAsc(PiFeeDO::getId));
    }

    public String toJson(Object value) {
        if (value == null) {
            return null;
        }
        try {
            return objectMapper.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("PI 快照序列化失败", e);
        }
    }

    public <T> T fromJson(String json, Class<T> type) {
        if (json == null || json.isBlank()) {
            return null;
        }
        try {
            return objectMapper.readValue(json, type);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("PI 快照解析失败", e);
        }
    }

    /** 待收款：已发送或已转订单、还没付清；PI 列表「待收款」与工作台「PI 待收款」共用 */
    public static LambdaQueryWrapper<ProformaInvoiceDO> unpaid(LambdaQueryWrapper<ProformaInvoiceDO> w) {
        return w.in(ProformaInvoiceDO::getStatus, SalesConstants.PI_SENT, SalesConstants.PI_CONVERTED)
                .ne(ProformaInvoiceDO::getReceiptStatus, SalesConstants.RECEIPT_PAID);
    }

    public static int tenantId() {
        Integer t = TenantContext.getTenantId();
        return t == null ? 0 : t;
    }
}
