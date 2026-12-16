package com.zhul.erp.modules.product.support;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** spec product/brand「新建品牌先查重」、product/category「新建品类先查重」的相同、相似规则 */
class NameDedupeTest {

    @Test
    void same_ignoresCaseSpacesAndSymbols() {
        assertTrue(NameDedupe.same("LS-Electric", "LS Electric"));
        assertTrue(NameDedupe.same(" ls electric ", "LS ELECTRIC"));
        assertTrue(NameDedupe.same("台达（Delta）", "台达Delta"));
        assertFalse(NameDedupe.same("Bauer", "Baumer"));
        assertFalse(NameDedupe.same("", ""), "空名称不算相同");
        assertFalse(NameDedupe.same(null, "ABB"));
    }

    @Test
    void same_symbolOnlyNamesCompareAsIs() {
        assertTrue(NameDedupe.same("+", " + "));
        assertFalse(NameDedupe.same("+", "-"));
    }

    @Test
    void similar_spellingNeedsFiveChars() {
        assertEquals(NameDedupe.SPELLING, NameDedupe.similar("Bauer", "Baumer"));
        assertEquals(NameDedupe.SPELLING, NameDedupe.similar("Beckhof", "Beckhoff"));
        assertNull(NameDedupe.similar("SMC", "SMT"), "短名称差一个字母就是另一个品牌");
        assertNull(NameDedupe.similar("Siemens", "Schneider"));
    }

    @Test
    void similar_containsNeedsFourChars() {
        assertEquals(NameDedupe.CONTAINS, NameDedupe.similar("Schneider", "Schneider Electric"));
        assertNull(NameDedupe.similar("ABB", "ABB Robotics"));
        assertNull(NameDedupe.similar("", "Siemens"));
    }

    @Test
    void similarZh_onlyContains() {
        assertEquals(NameDedupe.CONTAINS, NameDedupe.similarZh("交流伺服电机", "伺服电机"));
        assertNull(NameDedupe.similarZh("步进电机", "伺服电机"));
        assertNull(NameDedupe.similarZh("附件", "其他附件"), "两个字太短，不提示");
        assertNull(NameDedupe.similarZh(null, "伺服电机"));
    }
}
