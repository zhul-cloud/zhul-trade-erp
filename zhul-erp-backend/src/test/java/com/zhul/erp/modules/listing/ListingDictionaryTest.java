package com.zhul.erp.modules.listing;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.io.InputStream;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.stream.StreamSupport;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** spec product/listing-sheet「平台类目与属性」：内置字典的字段数、选项原文与运营整理的两份平台文档一致 */
class ListingDictionaryTest {

    private static JsonNode dictionary() throws Exception {
        try (InputStream in = ListingDictionaryTest.class.getResourceAsStream("/listing/platform-dictionary.json")) {
            return new ObjectMapper().readTree(in);
        }
    }

    private static JsonNode category(String platform, String key) throws Exception {
        return find(dictionary().path("platforms").path(platform).path("categories"), "key", key);
    }

    private static JsonNode find(JsonNode list, String name, String value) {
        return StreamSupport.stream(list.spliterator(), false).filter(n -> value.equals(n.path(name).asText())).findFirst().orElseThrow();
    }

    private static List<String> options(JsonNode category, String label) {
        return StreamSupport.stream(find(category.path("attributes"), "label", label).path("options").spliterator(), false)
                .map(JsonNode::asText).toList();
    }

    @Test
    void fieldCounts_matchTheDocuments() throws Exception {
        assertEquals(8, category("alibaba", "plc").path("attributes").size());
        assertEquals(8, category("alibaba", "hmi").path("attributes").size());
        assertEquals(11, category("alibaba", "vfd").path("attributes").size());
        assertEquals(13, category("mic", "ecs").path("attributes").size());
        assertEquals(14, category("mic", "vfd").path("attributes").size());
        assertEquals(257, dictionary().path("origin").size());
    }

    @Test
    void options_keepPlatformSpelling() throws Exception {
        assertEquals(List.of("1", "8", "16", "32", "64", "128", "256", "other"), options(category("alibaba", "plc"), "I/O 编号"));
        assertTrue(options(category("alibaba", "plc"), "通信接口").contains("RS485"), "PLC 类目没有连字符");
        assertTrue(options(category("alibaba", "hmi"), "通信接口").contains("RS-485"), "触摸屏类目有连字符");
    }

    @Test
    void everyCategory_noDuplicates_choicesHaveOptions_mapsPointToCategories() throws Exception {
        for (JsonNode platform : dictionary().path("platforms")) {
            Set<String> keys = new HashSet<>();
            for (JsonNode c : platform.path("categories")) {
                keys.add(c.path("key").asText());
                Set<String> labels = new HashSet<>();
                for (JsonNode a : c.path("attributes")) {
                    String at = c.path("path").asText() + " / " + a.path("label").asText();
                    assertTrue(labels.add(a.path("label").asText()), at + " 重复");
                    if ("text".equals(a.path("control").asText())) {
                        continue;
                    }
                    if ("@origin".equals(a.path("options").asText())) {
                        continue;
                    }
                    assertFalse(a.path("options").isEmpty(), at + " 没有选项");
                    Set<String> seen = new HashSet<>();
                    a.path("options").forEach(o -> assertTrue(seen.add(o.asText()), at + " 选项重复：" + o.asText()));
                }
            }
            platform.path("map").forEach(k -> assertTrue(keys.contains(k.asText()), "对应到不存在的类目：" + k.asText()));
        }
    }
}
