package com.zhul.erp.modules.document.constants;

import java.util.List;
import java.util.Map;
import java.util.Set;

/** 单据模板类型（document_template.doc_type） */
public final class DocTypes {

    public static final int QUOTATION = 1;
    public static final int PI = 2;
    public static final int CI = 3;
    public static final int PL = 4;
    public static final int TEXT_QUOTE = 5;
    /** 到货清单（Order Status Report），交付跟进导出；模板只排页头 */
    public static final int ARRIVAL_LIST = 6;
    /** 发货清单（Packing Details），交付跟进导出；模板只排页头 */
    public static final int SHIPPING_LIST = 7;

    public static final List<Integer> ALL = List.of(QUOTATION, TEXT_QUOTE, PI, CI, PL, ARRIVAL_LIST, SHIPPING_LIST);

    public static final Map<Integer, String> NAMES = Map.of(
            QUOTATION, "报价单 Quotation", PI, "形式发票 PI", CI, "商业发票 CI", PL, "装箱单 PL", TEXT_QUOTE, "文字报价",
            ARRIVAL_LIST, "到货清单 Order Status", SHIPPING_LIST, "发货清单 Packing Details");

    /** 已实现生成的类型（CI、PL 在出运单上生成，两份清单在交付跟进里生成） */
    public static final Set<Integer> GENERATABLE = Set.of(QUOTATION, TEXT_QUOTE, PI, CI, PL, ARRIVAL_LIST, SHIPPING_LIST);

    /** 平台内置模版所在租户 */
    public static final int PLATFORM_TENANT = 0;

    public static final long MAX_BYTES = 5L * 1024 * 1024;
    public static final int TEXT_MAX_LENGTH = 2000;
    public static final String CLASSPATH_PREFIX = "classpath:";

    public static final String PERM_EDIT = "system:document-template:edit";

    private DocTypes() {
    }

    public static boolean isText(int docType) {
        return docType == TEXT_QUOTE;
    }

    /** 到货清单、发货清单：模板只排页头，正文由系统写 */
    public static boolean isList(int docType) {
        return docType == ARRIVAL_LIST || docType == SHIPPING_LIST;
    }
}
