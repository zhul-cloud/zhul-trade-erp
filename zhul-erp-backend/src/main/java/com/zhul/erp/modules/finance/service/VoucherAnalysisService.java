package com.zhul.erp.modules.finance.service;

import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.modules.finance.dto.VoucherAnalysisRowVO;
import com.zhul.erp.modules.finance.support.VoucherRules;
import com.zhul.erp.modules.sales.support.PiStore;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 业务凭证汇总查询（spec「分录的分析维度与汇总查询」，design 决策 8）：按日期范围与分组返回有效凭证的借方、贷方、净额（人民币）。
 * 只读；JdbcTemplate 不经租户拦截器，SQL 里手写租户条件。分组列来自白名单，不拼接用户输入。
 */
@Service
@RequiredArgsConstructor
public class VoucherAnalysisService {

    /** 一次最多查一年，避免大范围汇总拖慢库 */
    private static final long MAX_DAYS = 366;

    /** 分组 → 分录上的列 */
    private static final Map<String, List<String>> GROUPS = Map.of(
            "item", List.of("e.item_key"),
            "partner", List.of("e.partner_type", "e.partner_id", "e.partner_name"),
            "businessUnit", List.of("e.business_unit_id"),
            "salesperson", List.of("e.salesperson_id"),
            "order", List.of("e.so_id"));

    private final JdbcTemplate jdbc;

    public List<VoucherAnalysisRowVO> summarize(LocalDate from, LocalDate to, List<String> groupBy) {
        if (from == null || to == null || to.isBefore(from)) {
            throw new BizException("请选择日期范围");
        }
        if (ChronoUnit.DAYS.between(from, to) >= MAX_DAYS) {
            throw new BizException("日期范围最多一年");
        }
        Set<String> groups = new LinkedHashSet<>(groupBy == null || groupBy.isEmpty() ? List.of("item") : groupBy);
        List<String> cols = new ArrayList<>();
        for (String g : groups) {
            List<String> c = GROUPS.get(g);
            if (c == null) {
                throw new BizException("不支持的分组：" + g + "（可选 item、partner、businessUnit、salesperson、order）");
            }
            cols.addAll(c);
        }
        String select = String.join(", ", cols);
        int tenant = PiStore.tenantId();
        String sql = "SELECT " + select + ", SUM(CASE WHEN e.direction = 1 THEN e.amount ELSE 0 END) AS debit,"
                + " SUM(CASE WHEN e.direction = 2 THEN e.amount ELSE 0 END) AS credit"
                + " FROM fin_voucher_entry e JOIN fin_voucher v ON v.id = e.voucher_id AND v.tenant_id = ?"
                + " WHERE e.tenant_id = ? AND e.deleted_at IS NULL AND v.status = 1 AND v.deleted_at IS NULL"
                + " AND v.voucher_date >= ? AND v.voucher_date <= ?"
                + " GROUP BY " + select + " ORDER BY " + select;
        return jdbc.query(sql, (rs, i) -> row(rs, groups), tenant, tenant, java.sql.Date.valueOf(from), java.sql.Date.valueOf(to));
    }

    private static VoucherAnalysisRowVO row(ResultSet rs, Set<String> groups) throws SQLException {
        VoucherAnalysisRowVO v = new VoucherAnalysisRowVO();
        if (groups.contains("item")) {
            v.setItemKey(rs.getString("item_key"));
            v.setItemName(VoucherRules.itemLabel(v.getItemKey()));
        }
        if (groups.contains("partner")) {
            v.setPartnerType(rs.getInt("partner_type"));
            v.setPartnerId(longOrNull(rs, "partner_id"));
            v.setPartnerName(rs.getString("partner_name"));
        }
        if (groups.contains("businessUnit")) {
            long u = rs.getLong("business_unit_id");
            v.setBusinessUnitId(rs.wasNull() ? null : (int) u);
        }
        if (groups.contains("salesperson")) {
            v.setSalespersonId(longOrNull(rs, "salesperson_id"));
        }
        if (groups.contains("order")) {
            v.setSoId(longOrNull(rs, "so_id"));
        }
        v.setDebit(money(rs.getBigDecimal("debit")));
        v.setCredit(money(rs.getBigDecimal("credit")));
        v.setNet(v.getDebit().subtract(v.getCredit()));
        v.setCurrencyCode("CNY");
        return v;
    }

    private static Long longOrNull(ResultSet rs, String col) throws SQLException {
        long x = rs.getLong(col);
        return rs.wasNull() ? null : x;
    }

    private static BigDecimal money(BigDecimal v) {
        return (v == null ? BigDecimal.ZERO : v).setScale(2, RoundingMode.HALF_UP);
    }
}
