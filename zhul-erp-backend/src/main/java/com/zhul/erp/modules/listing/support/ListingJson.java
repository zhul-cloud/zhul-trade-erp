package com.zhul.erp.modules.listing.support;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.function.Supplier;

/** 发品单各 JSON 列的读写；内容由系统写入，解析失败说明数据损坏，直接报错 */
@Component
@RequiredArgsConstructor
public class ListingJson {

    private final ObjectMapper mapper;

    public String write(Object v) {
        try {
            return mapper.writeValueAsString(v);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("发品单内容序列化失败", e);
        }
    }

    public <T> T read(String json, TypeReference<T> type, Supplier<T> empty) {
        if (json == null || json.isBlank()) {
            return empty.get();
        }
        try {
            return mapper.readValue(json, type);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("发品单内容解析失败", e);
        }
    }
}
