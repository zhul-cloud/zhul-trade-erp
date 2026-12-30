package com.zhul.erp.modules.listing.support;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** spec product/listing-sheet「店内分组维护」「公司介绍模板」「中心词」 */
class ListingTemplateTest {

    private static ListingTemplate read(String json) throws Exception {
        return new ObjectMapper().readValue(json, ListingTemplate.class).normalize();
    }

    @Test
    void oldTemplate_convertsAndKeepsMeaning() throws Exception {
        ListingTemplate t = read("{\"groups\":{\"5\":\"With PLC\",\"6\":\"Industrial/HMI\",\"7\":\"Industrial / VFD\",\"8\":\" \"},\"companyIntro\":\"About us\"}");
        assertEquals(List.of("With PLC", "Industrial"), t.getGroupTree().stream().map(ListingTemplate.Group::getName).toList());
        assertEquals(Map.of(5L, "With PLC", 6L, "Industrial / HMI", 7L, "Industrial / VFD"), t.getGroups());
        assertEquals("About us", t.introOf(List.of(5L)).getText());
        assertTrue(t.introOf(List.of(5L)).isFallback());
        // 存回去再读，编号和内容都不变
        String saved = new ObjectMapper().writeValueAsString(t);
        assertEquals(t, read(saved));
    }

    @Test
    void emptyTemplate_andClearedOnes_stayEmpty() throws Exception {
        ListingTemplate t = read("{}");
        assertTrue(t.getGroupTree().isEmpty() && t.getIntros().isEmpty());
        assertNull(t.introOf(List.of(1L)));
        // 删光之后，旧字段里留着的内容不会再转回来
        t = read("{\"groupTree\":[],\"intros\":[],\"groups\":{\"5\":\"A\"},\"companyIntro\":\"x\"}");
        assertTrue(t.getGroups().isEmpty() && t.getIntros().isEmpty());
        assertNull(t.getCompanyIntro());
    }

    @Test
    void intro_matchesCategoryThenFallback() throws Exception {
        ListingTemplate t = read("{\"intros\":[{\"id\":\"a\",\"name\":\"通用\",\"text\":\"A\",\"fallback\":true},"
                + "{\"id\":\"b\",\"name\":\"变频器\",\"text\":\"B\",\"categoryIds\":[7]}]}");
        assertEquals("B", t.introOf(List.of(7L)).getText());
        assertEquals("A", t.introOf(List.of(5L)).getText());
        assertEquals("B", t.introOf(List.of(5L, 7L)).getText(), "自己没有对应的，看上级品类");
        assertEquals("A", t.getCompanyIntro(), "旧字段同步为默认那份，退回旧版本时仍有内容");
    }

    @Test
    void centerWord_isTheLastProductWord() {
        assertEquals("Panel", word("DEMO-HMI-007 Industrial Touch Panel for Machine Control"));
        assertEquals("Inverter", word("DEMO-HMI-007 7.5kW Three Phase Frequency Inverter, Brand New"));
        assertEquals("Module", word("Demo-hmi-007 PLC Module Brand New"), "成色词不算");
        assertEquals("Controller", word("Programmable Controller DEMO-HMI-007 (24V DC)"), "没有介词，型号在后面");
        assertNull(word("DEMO-HMI-007"), "只有型号");
        assertNull(word("DEMO-HMI-007 24V 16DI"));
        assertNull(word(""));
        assertNull(word(null));
    }

    private static String word(String title) {
        return ListingSheetBuilder.centerWord(title, "DEMO-HMI-007");
    }
}
