package com.zhul.erp.modules.listing;

import com.zhul.erp.modules.listing.support.ListingSpecs;
import com.zhul.erp.modules.listing.support.ListingSpecs.Match;
import com.zhul.erp.modules.listing.support.ListingSpecs.Spec;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

/** spec product/listing-sheet「属性填写」：换算后精确相等才选中 */
class ListingSpecsTest {

    private static final List<String> POWER = List.of("200 W", "750 W", "7500W", "11 kW", "18.5 kW", "other");
    private static final List<String> VOLT = List.of("110 V", "220 V", "380 V", "400 V", "480V", "other");

    private static Spec s(String label, String value, String unit) {
        return new Spec(1L, label, value, unit, "官方确认");
    }

    private static Match m(List<String> options, Spec... specs) {
        return ListingSpecs.match(List.of(specs), "额定功率,额定输出功率,电压,接口,相数,分辨率,点数,防护等级", options, false);
    }

    @Test
    void power_convertsUnits() {
        assertEquals(List.of("7500W"), m(POWER, s("额定功率", "7.5", "kW")).values());
        assertEquals(List.of("7500W"), m(POWER, s("额定功率", "7.50 kW；10 HP", "")).values());
        assertEquals(List.of("18.5 kW"), m(POWER, s("额定功率", "18.5kW", "")).values());
        assertEquals(List.of("750 W"), m(POWER, s("额定功率", "0.75 kW", ""), s("额定输出功率", "750", "W")).values(), "两条相等不算冲突");
        assertNull(m(POWER, s("额定功率", "7.5", "kW")).confirm());
    }

    @Test
    void power_neverPicksNearest_orMultipleRatings() {
        Match near = m(POWER, s("额定功率", "5.5 kW", ""));
        assertEquals(List.of("other"), near.values());
        assertEquals("5.5 kW", near.real());
        assertTrue(near.confirm().contains("平台没有对应选项"));
        assertEquals(List.of(), m(POWER, s("额定功率", "LD 11 kW；ND 7.5 kW", "")).values());
        assertEquals(List.of(), m(POWER, s("额定功率", "ND 7.5 kW", "")).values(), "带工况的单个值也要人工确认");
        assertEquals(List.of(), m(POWER, s("额定功率", "7.5 kW", ""), s("额定输出功率", "11 kW", "")).values(), "资料冲突");
        assertTrue(m(POWER, s("额定功率", "见样本", "")).confirm().contains("没有自动匹配"));
    }

    @Test
    void voltage_rangeIsOther() {
        assertEquals(List.of("220 V"), m(VOLT, s("电压", "220 V AC", "")).values());
        assertEquals(List.of("400 V"), m(VOLT, s("电压", "三相 400V 级", "")).values());
        Match range = m(VOLT, s("电压", "380–480 V", ""));
        assertEquals(List.of("other"), range.values());
        assertEquals("380-480 V", range.real());
        assertTrue(range.confirm().contains("范围值"));
        assertEquals(List.of(), m(VOLT, s("电压", "380/400 V", "")).values());
        Match dc = m(List.of("110 V", "220 V", "240 V", "other"), s("电压", "24 V DC", ""));
        assertEquals(List.of("other"), dc.values());
        assertTrue(dc.confirm().contains("24 V DC"));
    }

    @Test
    void sameField_differentSpellingPerCategory() {
        assertEquals(List.of("RS485"), m(List.of("Ethernet", "RS485", "other"), s("接口", "RS-485", "")).values());
        assertEquals(List.of("RS-485", "Ethernet"), m(List.of("Ethernet", "RS-485", "other"), s("接口", "RS485、Ethernet", "")).values());
        Match partly = m(List.of("Ethernet", "RS-485", "other"), s("接口", "RS485、USB", ""));
        assertEquals(List.of("RS-485"), partly.values());
        assertTrue(partly.confirm().contains("USB"));
        assertEquals(List.of(), ListingSpecs.match(List.of(s("接口", "RS485、Ethernet", "")), "接口", List.of("Ethernet", "RS-485"), true).values());
        assertEquals(List.of("IP20"), m(List.of("IP20", "IP21", "other"), s("防护等级", "ip 20", "")).values());
        assertEquals(List.of(), m(List.of("IP20", "other"), s("防护等级", "IP00", "")).values(), "文字对不上时留空，不自动填 other");
    }

    @Test
    void phase_resolution_count() {
        List<String> phase = List.of("Single Phase", "Three Phase", "other");
        assertEquals(List.of("Three Phase"), m(phase, s("相数", "3 AC，380–480 V；+10%", "")).values());
        assertEquals(List.of("Single Phase"), m(phase, s("相数", "单相 220 V", "")).values());
        assertEquals(List.of(), m(phase, s("相数", "单相/三相", "")).values());
        assertEquals(List.of(), m(phase, s("相数", "380 V", "")).values());
        List<String> res = List.of("800*480", "1024*768", "other");
        assertEquals(List.of("800*480"), m(res, s("分辨率", "800 × 480 像素", "")).values());
        assertEquals(List.of("other"), m(res, s("分辨率", "480×800", "")).values(), "宽高不能互换");
        assertEquals("800 x 600", m(res, s("分辨率", "800×600像素", "")).real());
        List<String> io = List.of("1", "8", "16", "other");
        assertEquals(List.of("16"), m(io, s("点数", "16 点", "")).values());
        assertEquals("14", m(io, s("点数", "14点", "")).real());
        assertEquals(List.of(), m(io, s("点数", "8 入 6 出", "")).values());
    }

    @Test
    void evidence_labels_text_origin() {
        Spec pending = new Spec(2L, "额定功率", "7.5 kW", "", "待确认");
        assertEquals(List.of(), m(POWER, pending).values());
        assertNull(m(POWER, pending).basis());
        assertEquals(List.of(), m(POWER, s("额定电流", "7.5 kW", "")).values());
        assertEquals(List.of(), ListingSpecs.match(List.of(s("额定功率", "1 kW", "")), "", POWER, false).values());
        assertEquals("W 130 x H 240 x D 180 mm", ListingSpecs.english("宽130×高240×深180 mm"));
        assertNull(ListingSpecs.english("需另购"));
        assertNull(ListingSpecs.english(null));
        assertEquals("China", ListingSpecs.origin("CN"));
        assertEquals("Germany", ListingSpecs.origin("de"));
        assertEquals("Taiwan, China", ListingSpecs.origin("TW"));
        assertNull(ListingSpecs.origin("ZZ"));
        assertNull(ListingSpecs.origin(""));
    }
}
