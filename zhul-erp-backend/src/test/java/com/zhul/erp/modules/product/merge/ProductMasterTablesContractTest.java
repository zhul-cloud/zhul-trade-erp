package com.zhul.erp.modules.product.merge;

import com.zhul.erp.support.IntegrationTestBase;
import com.zhul.erp.modules.product.support.DocumentProductTables;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 带 product_id 的表都要有归属（openspec product-merge-archived D1）：单据明细（DocumentProductTables）、库存（inv_）、
 * 资料（ProductMasterTables）或写明理由排除；资料表登记的分组列、唯一键、软删除标记与表结构一致。
 */
class ProductMasterTablesContractTest extends IntegrationTestBase {

    @Test
    void everyTableWithProductId_hasAnOwner() {
        List<String> tables = jdbc.queryForList("select table_name from information_schema.columns "
                + "where table_schema = database() and column_name = 'product_id'", String.class);
        Set<String> owned = new HashSet<>(ProductMasterTables.EXCLUDED.keySet());
        DocumentProductTables.ENTRIES.forEach(e -> owned.add(e.table()));
        ProductMasterTables.ENTRIES.forEach(e -> owned.add(e.table()));
        List<String> missing = tables.stream()
                .filter(t -> !owned.contains(t) && !ProductMasterTables.inventory(t))
                .sorted().toList();
        assertTrue(missing.isEmpty(), "这些表有 product_id 但合并时没人处理，登记到 ProductMasterTables 或 EXCLUDED：" + missing);
    }

    @Test
    void entries_matchTableStructure() {
        List<String> wrong = new ArrayList<>();
        for (ProductMasterTables.Entry e : ProductMasterTables.ENTRIES) {
            for (String c : e.keys()) {
                if (!hasColumn(e.table(), c)) {
                    wrong.add(e.table() + " 没有分组列 " + c);
                }
            }
            if (!hasColumn(e.table(), "id")) {
                wrong.add(e.table() + " 没有 id 列");
            }
            if (e.soft() != hasColumn(e.table(), "deleted_at")) {
                wrong.add(e.table() + " 的 soft 与 deleted_at 列不一致");
            }
            if (e.unique()) {
                Set<String> cols = new HashSet<>(e.keys());
                cols.add("product_id");
                Integer n = jdbc.queryForObject("select count(*) from (select index_name, group_concat(column_name order by column_name) cols"
                        + " from information_schema.statistics where table_schema = database() and table_name = ? and non_unique = 0"
                        + " group by index_name) x where x.cols = ?", Integer.class, e.table(),
                        String.join(",", cols.stream().sorted().toList()));
                if (n == null || n == 0) {
                    wrong.add(e.table() + " 没有唯一键 " + cols);
                }
            }
        }
        assertTrue(wrong.isEmpty(), String.join("；", wrong));
    }

    private boolean hasColumn(String table, String column) {
        Integer n = jdbc.queryForObject("select count(*) from information_schema.columns where table_schema = database() "
                + "and table_name = ? and column_name = ?", Integer.class, table, column);
        return n != null && n > 0;
    }
}
