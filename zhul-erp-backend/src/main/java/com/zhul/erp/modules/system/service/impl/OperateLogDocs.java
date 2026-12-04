package com.zhul.erp.modules.system.service.impl;

import com.fasterxml.jackson.databind.JsonNode;

import java.util.ArrayList;
import java.util.Iterator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 从操作日志内容里取出涉及的单据号，列表「单据」列显示，不用逐条打开详情找单号。
 * 日志写入时只记了单号（soNo、asNo、settleNo 等以 No 结尾的字段，客户、询盘等以 Code 结尾），没有单据类型和 id，
 * 所以只取号、不跳转。先取操作后的内容，再取操作前的；No 优先于 Code；最多 3 个。
 */
final class OperateLogDocs {

    static final int MAX = 3;
    /** 外部平台的单号，不是本系统的单据 */
    private static final Set<String> EXCLUDED = Set.of("platformOrderNo");

    private OperateLogDocs() {
    }

    static List<String> of(JsonNode content) {
        if (content == null || !content.isObject()) {
            return List.of();
        }
        Set<String> nos = new LinkedHashSet<>();
        Set<String> codes = new LinkedHashSet<>();
        for (String side : new String[] {"after", "before"}) {
            JsonNode node = content.get(side);
            if (node == null || !node.isObject()) {
                continue;
            }
            for (Iterator<Map.Entry<String, JsonNode>> it = node.fields(); it.hasNext(); ) {
                Map.Entry<String, JsonNode> e = it.next();
                String key = e.getKey();
                JsonNode v = e.getValue();
                if (EXCLUDED.contains(key) || !v.isTextual() || v.asText().isBlank()) {
                    continue;
                }
                if (key.endsWith("No")) {
                    nos.add(v.asText().trim());
                } else if (key.endsWith("Code")) {
                    codes.add(v.asText().trim());
                }
            }
        }
        List<String> out = new ArrayList<>(nos);
        for (String c : codes) {
            if (!out.contains(c)) {
                out.add(c);
            }
        }
        return out.size() > MAX ? List.copyOf(out.subList(0, MAX)) : out;
    }
}
