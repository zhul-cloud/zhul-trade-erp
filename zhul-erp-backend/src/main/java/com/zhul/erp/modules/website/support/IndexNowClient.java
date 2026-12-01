package com.zhul.erp.modules.website.support;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * IndexNow 推送（design 第 5 条）：重新推送很轻，后端直接调用，不经过发布服务。密钥只在请求体里，不记日志。
 * 返回 null 表示成功，否则为失败原因。
 */
@Slf4j
@Component
public class IndexNowClient {

    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
    private final ObjectMapper objectMapper;
    private final String endpoint;

    public IndexNowClient(ObjectMapper objectMapper,
                          @Value("${zhul.website.indexnow-endpoint:https://api.indexnow.org/indexnow}") String endpoint) {
        this.objectMapper = objectMapper;
        this.endpoint = endpoint;
    }

    public String push(String siteUrl, String key, List<String> urls) {
        String base = siteUrl.replaceAll("/+$", "");
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("host", URI.create(base).getHost());
        body.put("key", key);
        body.put("keyLocation", base + "/" + key + ".txt");
        body.put("urlList", urls);
        try {
            HttpRequest r = HttpRequest.newBuilder(URI.create(endpoint)).timeout(Duration.ofSeconds(30))
                    .header("Content-Type", "application/json; charset=utf-8")
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body))).build();
            int status = http.send(r, HttpResponse.BodyHandlers.discarding()).statusCode();
            if (status / 100 == 2) {
                return null;
            }
            log.warn("IndexNow 返回 {}，链接数={}", status, urls.size());
            return "IndexNow 返回 " + status + reason(status);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("IndexNow 请求序列化失败", e);
        } catch (IOException e) {
            log.warn("IndexNow 推送失败：{}", e.getClass().getSimpleName());
            return "IndexNow 推送失败：连不上";
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return "IndexNow 推送被中断";
        }
    }

    private static String reason(int status) {
        return switch (status) {
            case 400 -> "（请求格式不对）";
            case 403 -> "（密钥无效，检查站点上的密钥文件）";
            case 422 -> "（链接不属于这个站点）";
            case 429 -> "（请求太频繁）";
            default -> "";
        };
    }
}
