package com.zhul.erp.modules.website.support;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.jsonwebtoken.Jwts;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.PrivateKey;
import java.security.spec.PKCS8EncodedKeySpec;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Search Console 网址检查（URL Inspection API，design 第 3 条）。服务账号密钥只在内存中使用：用私钥签 JWT 换取访问令牌，
 * 再逐条查询。只读权限（webmasters.readonly），不能请求编入索引。日志不记录密钥和令牌。
 */
@Slf4j
@Component
public class GscClient {

    private static final String SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
    private static final String DEFAULT_TOKEN_URI = "https://oauth2.googleapis.com/token";
    private static final String INSPECT = "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect";
    private static final Map<String, String> NOTES = Map.of(
            "Submitted and indexed", "已提交并编入索引",
            "Indexed, not submitted in sitemap", "已编入索引，未在站点地图中",
            "Discovered - currently not indexed", "已发现，尚未编入索引",
            "Crawled - currently not indexed", "已抓取，尚未编入索引",
            "URL is unknown to Google", "Google 还不知道这个网址",
            "Duplicate, Google chose different canonical than user", "重复网页，Google 选了其他规范网址",
            "Page with redirect", "网页会重定向",
            "Excluded by 'noindex' tag", "被 noindex 标记排除",
            "Not found (404)", "未找到（404）");

    /** 查询出错：status 为 HTTP 状态码（令牌换取失败记为 401） */
    public static class GscException extends RuntimeException {
        private final int status;

        public GscException(int status, String message) {
            super(message);
            this.status = status;
        }

        public int status() {
            return status;
        }
    }

    public record Inspection(boolean indexed, String note) {
    }

    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
    private final ObjectMapper objectMapper;

    public GscClient(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    /** 服务账号密钥里的邮箱；不是有效的服务账号密钥时返回 null（保存设置时校验用） */
    public String accountEmail(String keyJson) {
        try {
            JsonNode k = objectMapper.readTree(keyJson);
            if (!"service_account".equals(k.path("type").asText()) || !k.hasNonNull("private_key")
                    || !k.path("client_email").asText("").contains("@")) {
                return null;
            }
            privateKey(k.path("private_key").asText());
            return k.path("client_email").asText();
        } catch (JsonProcessingException | GeneralSecurityException | IllegalArgumentException e) {
            return null;
        }
    }

    /** 用服务账号换取访问令牌（有效一小时，一个站点一次查询用一个） */
    public String token(String keyJson) {
        try {
            JsonNode k = objectMapper.readTree(keyJson);
            String tokenUri = k.path("token_uri").asText(DEFAULT_TOKEN_URI);
            Instant now = Instant.now();
            String assertion = Jwts.builder().issuer(k.path("client_email").asText())
                    .audience().add(tokenUri).and()
                    .claim("scope", SCOPE)
                    .issuedAt(Date.from(now)).expiration(Date.from(now.plusSeconds(3600)))
                    .signWith(privateKey(k.path("private_key").asText()), Jwts.SIG.RS256).compact();
            String form = "grant_type=" + enc("urn:ietf:params:oauth:grant-type:jwt-bearer") + "&assertion=" + enc(assertion);
            HttpResponse<String> r = http.send(HttpRequest.newBuilder(URI.create(tokenUri)).timeout(Duration.ofSeconds(30))
                    .header("Content-Type", "application/x-www-form-urlencoded")
                    .POST(HttpRequest.BodyPublishers.ofString(form)).build(), HttpResponse.BodyHandlers.ofString());
            if (r.statusCode() / 100 != 2) {
                log.warn("Search Console 令牌换取失败，状态码={}", r.statusCode());
                throw new GscException(401, "服务账号密钥无效或已被停用");
            }
            return objectMapper.readTree(r.body()).path("access_token").asText();
        } catch (JsonProcessingException | GeneralSecurityException | IllegalArgumentException e) {
            throw new GscException(401, "服务账号密钥无效");
        } catch (IOException e) {
            throw new GscException(503, "连不上 Google");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new GscException(503, "查询被中断");
        }
    }

    public Inspection inspect(String token, String property, String url) {
        Map<String, String> body = new LinkedHashMap<>();
        body.put("inspectionUrl", url);
        body.put("siteUrl", property);
        try {
            HttpResponse<String> r = http.send(HttpRequest.newBuilder(URI.create(INSPECT)).timeout(Duration.ofSeconds(30))
                    .header("Authorization", "Bearer " + token)
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body))).build(),
                    HttpResponse.BodyHandlers.ofString());
            int s = r.statusCode();
            if (s / 100 != 2) {
                throw new GscException(s, switch (s) {
                    case 403 -> "服务账号没有这个资源的权限，请在 Search Console 把它加为资源用户";
                    case 404 -> "Search Console 里没有这个资源，检查资源名称";
                    case 429 -> "今天的查询配额已用完";
                    default -> "Search Console 返回 " + s;
                });
            }
            JsonNode st = objectMapper.readTree(r.body()).path("inspectionResult").path("indexStatusResult");
            return new Inspection("PASS".equals(st.path("verdict").asText()), note(st.path("coverageState").asText("")));
        } catch (JsonProcessingException e) {
            throw new GscException(502, "Search Console 返回的内容看不懂");
        } catch (IOException e) {
            throw new GscException(503, "连不上 Search Console");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new GscException(503, "查询被中断");
        }
    }

    static String note(String coverageState) {
        String n = NOTES.getOrDefault(coverageState, coverageState);
        return n.length() > 200 ? n.substring(0, 200) : n;
    }

    private static PrivateKey privateKey(String pem) throws GeneralSecurityException {
        String body = pem.replaceAll("-----[A-Z ]+-----", "").replaceAll("\\s", "");
        return KeyFactory.getInstance("RSA").generatePrivate(new PKCS8EncodedKeySpec(Base64.getDecoder().decode(body)));
    }

    private static String enc(String s) {
        return URLEncoder.encode(s, StandardCharsets.UTF_8);
    }
}
