package com.zhul.erp.modules.website.support;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class IndexUrlsTest {

    @Test
    void normalize_lowercasesHost_dropsQuery_keepsSlash() {
        assertEquals("https://fouwell.com/products/a/", IndexUrls.normalize(" https://FOUWELL.com/products/a/?utm=1#top "));
        assertEquals("https://fouwell.com/products/a", IndexUrls.normalize("https://fouwell.com/products/a"));
        assertEquals("https://fouwell.com/", IndexUrls.normalize("https://fouwell.com"));
        assertEquals("https://fouwell.com/Products/A/", IndexUrls.normalize("https://fouwell.com/Products/A/"), "路径大小写保留");
        assertNull(IndexUrls.normalize("/products/a/"));
        assertNull(IndexUrls.normalize("ftp://fouwell.com/a"));
    }

    @Test
    void belongsTo_andLang_andTypes() {
        assertTrue(IndexUrls.belongsTo("https://fouwell.com/ru/brands/abb/", "https://fouwell.com"));
        assertFalse(IndexUrls.belongsTo("https://fouwell.com.evil.com/a/", "https://fouwell.com"));
        assertFalse(IndexUrls.belongsTo("https://fouwell-drives.com/a/", "https://fouwell.com"));
        assertEquals("ru", IndexUrls.langOf("https://fouwell.com/ru/products/a/", "en"));
        assertEquals("en", IndexUrls.langOf("https://fouwell.com/products/ru-x/", "en"));
        assertEquals("product", IndexUrls.trackerType("型号页"));
        assertEquals("brand", IndexUrls.trackerType("品牌 Hub"));
        assertEquals("category", IndexUrls.trackerType("品类Hub"));
        assertEquals("other", IndexUrls.trackerType("核心页面"));
        assertEquals("other", IndexUrls.pageType("weird"));
        assertEquals(64, IndexUrls.hash("https://fouwell.com/").length());
    }

    @Test
    void gscNote_translatesKnownStates() {
        assertEquals("已发现，尚未编入索引", GscClient.note("Discovered - currently not indexed"));
        assertEquals("Something new", GscClient.note("Something new"));
    }
}
