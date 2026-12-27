package com.zhul.erp.modules.crm.review.support;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zhul.erp.modules.crm.review.dto.CoachPoint;
import com.zhul.erp.modules.crm.review.dto.ItemEvidence;
import com.zhul.erp.modules.crm.review.dto.ReviewStats;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.List;

/** 复盘几张表里 JSON 列的读写 */
@Component
@RequiredArgsConstructor
public class ReviewJson {

    private final ObjectMapper mapper;

    public String write(Object o) {
        try {
            return mapper.writeValueAsString(o);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("复盘数据转 JSON 失败", e);
        }
    }

    public String ids(Collection<Long> ids) {
        return write(ids == null ? List.of() : ids.stream().distinct().toList());
    }

    public ItemEvidence evidence(String json) {
        return json == null ? new ItemEvidence() : read(json, new TypeReference<>() { });
    }

    public ReviewStats stats(String json) {
        return json == null ? new ReviewStats() : read(json, new TypeReference<>() { });
    }

    public List<Long> readIds(String json) {
        return json == null ? List.of() : read(json, new TypeReference<>() { });
    }

    public List<ItemEvidence.Check> checks(String json) {
        return json == null ? List.of() : read(json, new TypeReference<>() { });
    }

    public CoachPoint point(String json) {
        return json == null ? null : read(json, new TypeReference<>() { });
    }

    private <T> T read(String json, TypeReference<T> type) {
        try {
            return mapper.readValue(json, type);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("复盘数据格式不对", e);
        }
    }
}
