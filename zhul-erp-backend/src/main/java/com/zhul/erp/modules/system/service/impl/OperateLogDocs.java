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
 * 日志写入时只记了单号（soNo、asNo、settleNo 等，客户、询盘等是编码），没有单据类型和 id，所以只取号、不跳转。
 * 只认白名单里的键：不能按 No / Code 后缀猜，收款账户日志的 accountNo（脱敏银行账号）、品类日志的 parentCode（上级品类编码）
 * 都不是单据。先取操作后的内容，再取操作前的；单号优先于编码；最多 3 个。
 * 前端操作日志详情的中文名（contentDiff.tsx 的 DOC_FIELD_LABEL）用同一份清单，契约测试 operateLogDocKeys.test.ts 比对。
 */
final class OperateLogDocs {

    static final int MAX = 3;
    /** 单据号的键（各业务写操作日志时用的名称）；新增单据写日志时在这里和前端 DOC_FIELD_LABEL 一起补 */
    static final Set<String> NO_KEYS = Set.of("soNo", "quotationNo", "piNo", "poNo", "shNo", "obNo", "sdNo", "grNo",
            "asNo", "returnNo", "receiptNo", "requestNo", "refundNo", "settleNo", "paymentNo", "reimburseNo",
            "expenseNo", "incomeNo", "originalSoNo", "docNo", "sheetNo");
    /** 编码类的键：客户、询盘、商机、任务 */
    static final Set<String> CODE_KEYS = Set.of("customerCode", "inquiryCode", "opportunityCode", "taskCode");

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
                if (!v.isTextual() || v.asText().isBlank()) {
                    continue;
                }
                if (NO_KEYS.contains(key)) {
                    nos.add(v.asText().trim());
                } else if (CODE_KEYS.contains(key)) {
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
