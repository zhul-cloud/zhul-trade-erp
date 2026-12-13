package com.zhul.erp.modules.system.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.zhul.erp.common.exception.BizException;
import com.zhul.erp.framework.tenant.TenantContext;
import com.zhul.erp.modules.system.entity.DictItemDO;
import com.zhul.erp.modules.system.repository.DictItemMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.util.Locale;
import java.util.Set;

/**
 * 费用行的类型解析（openspec fee-type-dictionary，BUS-114）：按字典把前端传来的类型编码解析成
 * 类型编码、中文名快照、对客名称（采购侧另带方向）。报价单、PI、销售订单、采购订单保存费用行时都经过这里；
 * 开 PI、转订单、出新版本等复制场景直接复制三个字段，不再经过字典。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class FeeTypeResolver {

    public static final String SALES = "sales_fee_type";
    public static final String PURCHASE = "purchase_fee_type";

    public static final String SHIPPING = "SHIPPING";
    public static final String BANK_CHARGE = "BANK_CHARGE";
    public static final String OTHER = "OTHER";
    public static final String CARD_FEE = "CARD_FEE";
    public static final String OTHER_FEE = "OTHER_FEE";
    public static final String SUPPLIER_DISCOUNT = "SUPPLIER_DISCOUNT";
    public static final String PLATFORM_DISCOUNT = "PLATFORM_DISCOUNT";
    public static final String CARD_DISCOUNT = "CARD_DISCOUNT";
    public static final String OTHER_DISCOUNT = "OTHER_DISCOUNT";

    /** 「其他」类：手填名称，不能停用、删除 */
    public static final Set<String> OTHER_CODES = Set.of(OTHER, OTHER_FEE, OTHER_DISCOUNT);

    /** 采购费用方向：1-费用、2-优惠（与 purchase_order_fee.fee_type 一致） */
    public static final int CHARGE = 1;
    public static final int DISCOUNT = 2;

    private static final int LABEL_MAX = 32;

    /** 运费写法：与 OrderCostService 原来按名称识别运费的规则一致 */
    private static final java.util.regex.Pattern FREIGHT =
            java.util.regex.Pattern.compile("shipping|freight|运费|(^|[^a-z])(dhl|fedex|ups)([^a-z]|$)");

    private final DictItemMapper dictItemMapper;

    /** 销售费用行：code 类型编码，label 中文名（只有「其他」用），name 对客名称 */
    public record Sales(String code, String label, String name) {
    }

    /** 采购费用行：name 同中文名，direction 1-费用、2-优惠 */
    public record Purchase(String code, String label, String name, int direction) {
    }

    public Sales sales(String code, String label, String name) {
        return sales(code, label, name, Set.of());
    }

    /**
     * kept：这张单据上已有的类型编码。已停用的类型不能新选，但单据上原有的行照常能保存（spec「停用已用过的类型」）。
     */
    public Sales sales(String code, String label, String name, Set<String> kept) {
        String customer = trim(name);
        if (!StringUtils.hasText(code)) {
            // 兼容旧调用方：没传类型时按历史归类规则推断（下一个版本改成必填）
            String inferred = inferSales(customer);
            log.warn("费用行没有传类型编码，按名称推断为 {}，name={}", inferred, customer);
            code = inferred;
            if (OTHER.equals(inferred)) {
                label = cut(customer);
            }
        }
        DictItemDO item = require(SALES, code, kept);
        if (!StringUtils.hasText(customer)) {
            customer = trim(item.getItemNameEn());
        }
        if (!StringUtils.hasText(customer)) {
            throw new BizException("请填写对客名称");
        }
        String cn = OTHER.equals(item.getItemCode()) ? requireLabel(label) : item.getItemName();
        return new Sales(item.getItemCode(), cn, customer);
    }

    /** PI 默认费用行用：类型启用时按字典带出中文名和英文名，停用或没有英文名时返回 null（不加这一行） */
    public Sales defaultSales(String code) {
        DictItemDO item = find(SALES, code);
        if (item == null || !StringUtils.hasText(item.getItemNameEn())) {
            return null;
        }
        return new Sales(item.getItemCode(), item.getItemName(), item.getItemNameEn().trim());
    }

    public Purchase purchase(String code, String name, Integer legacyType) {
        return purchase(code, name, legacyType, Set.of());
    }

    /** kept 同 {@link #sales(String, String, String, Set)} */
    public Purchase purchase(String code, String name, Integer legacyType, Set<String> kept) {
        String text = trim(name);
        if (!StringUtils.hasText(code)) {
            String inferred = inferPurchase(text, legacyType == null ? CHARGE : legacyType);
            log.warn("采购费用行没有传类型编码，按名称推断为 {}，name={}", inferred, text);
            code = inferred;
            if (OTHER_CODES.contains(inferred)) {
                text = cut(text);
            }
        }
        DictItemDO item = require(PURCHASE, code, kept);
        int direction = direction(item);
        String cn = OTHER_CODES.contains(item.getItemCode()) ? requireLabel(text) : item.getItemName();
        return new Purchase(item.getItemCode(), cn, cn, direction);
    }

    /** 采购费用类型的方向；字典值不是 1、2 时报错（字典管理保存时已校验） */
    public static int direction(DictItemDO item) {
        String v = item.getItemValue() == null ? "" : item.getItemValue().trim();
        if ("1".equals(v)) {
            return CHARGE;
        }
        if ("2".equals(v)) {
            return DISCOUNT;
        }
        throw new BizException("费用类型「" + item.getItemName() + "」没有设置方向，请在字典管理里设置");
    }

    /**
     * 销售侧历史归类（与迁移 V1.5.88、订单成本识别运费的规则一致）：不分大小写，含 shipping、freight、运费，
     * 或单词 dhl、fedex、ups 的归运费；含 bank 归银行手续费；其余归其他
     */
    public static String inferSales(String name) {
        String n = name == null ? "" : name.trim().toLowerCase(Locale.ROOT);
        if (FREIGHT.matcher(n).find()) {
            return SHIPPING;
        }
        if (n.contains("bank")) {
            return BANK_CHARGE;
        }
        return OTHER;
    }

    /** 采购侧历史归类（与迁移 V1.5.88 的回填规则一致） */
    public static String inferPurchase(String name, int legacyType) {
        String n = name == null ? "" : name.trim();
        if (legacyType != DISCOUNT) {
            if (Set.of("运费", "邮费", "运费i", "顺丰到付").contains(n) || n.contains("运费") || n.contains("邮费") || n.contains("快递")) {
                return SHIPPING;
            }
            return "信用卡".equals(n) ? CARD_FEE : OTHER_FEE;
        }
        if (n.contains("信用卡")) {
            return CARD_DISCOUNT;
        }
        if (n.contains("平台")) {
            return PLATFORM_DISCOUNT;
        }
        if (n.contains("减免") || n.contains("优惠") || n.contains("供应商") || n.contains("让利")) {
            return SUPPLIER_DISCOUNT;
        }
        return OTHER_DISCOUNT;
    }

    private DictItemDO require(String dictType, String code, Set<String> kept) {
        DictItemDO item = find(dictType, code, true);
        if (item != null) {
            return item;
        }
        DictItemDO any = find(dictType, code, false);
        if (any != null && kept.contains(any.getItemCode())) {
            return any;
        }
        throw new BizException(any != null ? "费用类型「" + any.getItemName() + "」已停用，请重新选择"
                : "费用类型「" + code + "」不存在，请重新选择");
    }

    private DictItemDO find(String dictType, String code) {
        return find(dictType, code, true);
    }

    private DictItemDO find(String dictType, String code, boolean enabledOnly) {
        LambdaQueryWrapper<DictItemDO> w = new LambdaQueryWrapper<DictItemDO>()
                .eq(DictItemDO::getDictType, dictType).eq(DictItemDO::getItemCode, code.trim())
                .eq(enabledOnly, DictItemDO::getStatus, 1).isNull(DictItemDO::getDeletedAt)
                // 本公司的项优先于平台内置项
                .orderByDesc(DictItemDO::getTenantId).last("LIMIT 1");
        Integer tenantId = TenantContext.getTenantId();
        if (tenantId != null) {
            w.and(x -> x.eq(DictItemDO::getTenantId, tenantId).or().eq(DictItemDO::getTenantId, 0));
        }
        return dictItemMapper.selectOne(w);
    }

    private static String requireLabel(String label) {
        String v = trim(label);
        if (!StringUtils.hasText(v)) {
            throw new BizException("请填写费用名称");
        }
        if (v.length() > LABEL_MAX) {
            throw new BizException("费用名称不能超过 " + LABEL_MAX + " 个字");
        }
        return v;
    }

    /** 系统推断出的「其他」中文名：超过 32 字截断（人填的名称超长时报错，不截断） */
    private static String cut(String s) {
        return s.length() > LABEL_MAX ? s.substring(0, LABEL_MAX) : s;
    }

    private static String trim(String s) {
        return s == null ? "" : s.trim();
    }
}
